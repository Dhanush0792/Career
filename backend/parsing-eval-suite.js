'use strict';

const assert = require('assert');
const SkillTaxonomy = require('../frontend/assets/js/parsing/skill-taxonomy.js');
const LayoutNormalizer = require('../frontend/assets/js/parsing/layout-normalizer.js');
const SectionClassifier = require('../frontend/assets/js/parsing/section-classifier.js');
const ResumeParser = require('../frontend/assets/js/parsing/resume-parser.js');
const JdParser = require('../frontend/assets/js/parsing/jd-parser.js');
const AtsMatcher = require('../frontend/assets/js/parsing/ats-matcher.js');
const ProfileMapper = require('../frontend/assets/js/parsing/profile-mapper.js');
const ResumeEngine = require('./resume-engine.js');
const ResumePdf = require('./resume-pdf.js');
const ExtJdMatcher = require('../extension/jd-matcher.js');

const results = {
  unitTests: { passed: 0, failed: 0, failures: [] },
  binaryIngestion: { passed: 0, failed: 0, failures: [] },
  resumeCorpus: { dev: [], heldOut: [] },
  jdCorpus: { dev: [], heldOut: [] },
  adversarial: { passed: 0, failed: 0, failures: [] },
  roundTrip: { passed: 0, failed: 0, failures: [] },
  timingsMs: []
};

function runUnit(name, fn) {
  try { fn(); results.unitTests.passed++; }
  catch (err) { results.unitTests.failed++; results.unitTests.failures.push({ name, error: err.message }); }
}

function runAdv(name, fn) {
  try { fn(); results.adversarial.passed++; }
  catch (err) { results.adversarial.failed++; results.adversarial.failures.push({ name, error: err.message }); }
}

function computePRF(predicted, truth) {
  const predSet = new Set((predicted || []).map(s => String(s).toLowerCase()));
  const truthSet = new Set((truth || []).map(s => String(s).toLowerCase()));
  let tp = 0;
  for (const p of predSet) if (truthSet.has(p)) tp++;
  const precision = predSet.size > 0 ? tp / predSet.size : 1;
  const recall = truthSet.size > 0 ? tp / truthSet.size : 1;
  const f1 = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, predCount: predSet.size, truthCount: truthSet.size, precision, recall, f1 };
}

function makeFakeDocxBuffer(xmlText) {
  // Minimal valid ZIP local-file-header signature + OOXML markers for structural validation
  const hdr = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  const markers = Buffer.from('[Content_Types].xml word/document.xml ' + (xmlText || ''), 'utf8');
  return Buffer.concat([hdr, markers]);
}

// ============================================================================
// 1. UNIT & BINARY INGESTION TESTS
// ============================================================================

runUnit('File magic-byte & DOCX OOXML validation', () => {
  const pdfBuf = Buffer.from('%PDF-1.7\n1 0 obj\n', 'utf8');
  assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes('resume.pdf', pdfBuf).ok, true);

  const validDocx = makeFakeDocxBuffer('<w:p><w:r><w:t>Hello</w:t></w:r></w:p>');
  assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes('resume.docx', validDocx).ok, true);

  // Random ZIP renamed to .docx without word/document.xml must be rejected
  const randomZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]), Buffer.from('payload.exe', 'utf8')]);
  assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes('bad.docx', randomZip).ok, false);

  const txtBuf = Buffer.from('Aarav Patel\nSummary\nSoftware Engineer.', 'utf8');
  assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes('resume.txt', txtBuf).ok, true);

  const docBuf = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]);
  assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes('legacy.doc', docBuf).ok, false);

  const spoofBuf = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
  assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes('fake.pdf', spoofBuf).ok, false);
});

runUnit('Sparse 2-column PDF layout reconstruction (R-HELD-04 fix)', () => {
  const items = [
    { str: 'DIVYA MENON', transform: [1, 0, 0, 1, 40, 760], width: 140 },
    { str: 'divya.menon@example.com | +91 98450 99887 | Kochi, India', transform: [1, 0, 0, 1, 40, 740], width: 280 },
    { str: 'SKILLS', transform: [1, 0, 0, 1, 40, 690], width: 50 },
    { str: 'React, TypeScript, Next.js, Tailwind CSS, Jest', transform: [1, 0, 0, 1, 40, 670], width: 170 },
    { str: 'EXPERIENCE', transform: [1, 0, 0, 1, 310, 690], width: 80 },
    { str: 'Frontend Engineer | PixelForge Studio', transform: [1, 0, 0, 1, 310, 670], width: 190 },
    { str: 'Jan 2023 - Present', transform: [1, 0, 0, 1, 310, 655], width: 110 },
    { str: '• Built accessible design system components in React and TypeScript.', transform: [1, 0, 0, 1, 310, 638], width: 240 },
    { str: 'EDUCATION', transform: [1, 0, 0, 1, 310, 590], width: 70 },
    { str: 'B.Tech Computer Science | CUSAT | 2019 - 2023', transform: [1, 0, 0, 1, 310, 572], width: 210 }
  ];
  const page1 = LayoutNormalizer.reconstructPdfPage({ items });
  const rec = LayoutNormalizer.reconstructMultiPagePdf([page1]);
  assert.strictEqual(rec.isImageOnly, false);
  assert.ok(rec.text.indexOf('SKILLS\nReact') !== -1);
  assert.ok(rec.text.indexOf('EXPERIENCE\nFrontend Engineer') !== -1);
});

runUnit('Multi-page PDF repeated header/footer removal & wrapped hyphenation', () => {
  const p1 = LayoutNormalizer.reconstructPdfPage({
    items: [
      { str: 'CONFIDENTIAL RESUME - PAGE 1', transform: [1, 0, 0, 1, 40, 800], width: 180 },
      { str: 'ROHAN MEHTA', transform: [1, 0, 0, 1, 40, 760], width: 120 },
      { str: '• Engineered distributed micro-', transform: [1, 0, 0, 1, 40, 720], width: 200 },
      { str: 'services in Go and PostgreSQL.', transform: [1, 0, 0, 1, 40, 705], width: 200 },
      { str: 'Page 1 of 2', transform: [1, 0, 0, 1, 250, 30], width: 60 }
    ]
  });
  const p2 = LayoutNormalizer.reconstructPdfPage({
    items: [
      { str: 'CONFIDENTIAL RESUME - PAGE 1', transform: [1, 0, 0, 1, 40, 800], width: 180 },
      { str: 'EDUCATION', transform: [1, 0, 0, 1, 40, 740], width: 90 },
      { str: 'B.Tech CS | NIT | 2018 - 2022', transform: [1, 0, 0, 1, 40, 720], width: 180 },
      { str: 'Page 2 of 2', transform: [1, 0, 0, 1, 250, 30], width: 60 }
    ]
  });
  const rec = LayoutNormalizer.reconstructMultiPagePdf([p1, p2]);
  assert.ok(rec.text.includes('microservices in Go and PostgreSQL.'));
  assert.strictEqual(rec.text.includes('Page 1 of 2'), false);
});

runUnit('Tool identity preserved (HubSpot stays HubSpot, Salesforce stays Salesforce)', () => {
  const skills = SkillTaxonomy.extractSkillsFromText('CRM tools: Salesforce, HubSpot, Zoho CRM').map(s => s.canonical);
  assert.ok(skills.includes('Salesforce'));
  assert.ok(skills.includes('HubSpot'));
  assert.ok(skills.includes('CRM'));
});

runUnit('Negative context disambiguates Go, Excel, R, Java vs JavaScript', () => {
  const nonTech = 'We go above and beyond to excel in customer service and R&D.';
  const nonTechSkills = SkillTaxonomy.extractSkillsFromText(nonTech).map(s => s.canonical);
  assert.strictEqual(nonTechSkills.includes('Go'), false);
  assert.strictEqual(nonTechSkills.includes('Microsoft Excel'), false);
  assert.strictEqual(nonTechSkills.includes('R'), false);

  const jsOnly = SkillTaxonomy.extractSkillsFromText('Frontend: JavaScript, React, TypeScript').map(s => s.canonical);
  assert.ok(jsOnly.includes('JavaScript'));
  assert.strictEqual(jsOnly.includes('Java'), false);
});

runUnit('Certifications kept intact and not fragmented into skills', () => {
  const parsed = ResumeParser.parseResume('Aarav Sharma\na@example.com\nCERTIFICATIONS\n• Oracle Cloud Infrastructure AI Foundations Associate (2025)\nSKILLS\nJava, SQL');
  assert.strictEqual(parsed.certifications.length, 1);
  assert.ok(parsed.certifications[0].name.includes('Oracle Cloud Infrastructure AI Foundations Associate'));
  assert.strictEqual(parsed.skills.includes('Oracle Cloud Infrastructure'), false);
});

runUnit('Extension jd-matcher exposes highPriority and avoids substring stem false positives', () => {
  const m = ExtJdMatcher.JDMatcher;
  const jdExt = m.extractKeywordsFromJD('Required: Java, SQL, Docker, React. Preferred: Kubernetes.');
  assert.ok(Array.isArray(jdExt.highPriority) && jdExt.highPriority.length > 0);
  assert.strictEqual(m.checkKeywordCredit('React', 'Built reactive database triggers in SQL'), 0);
});

runUnit('Safe profile merge preserves manual fields & longer descriptions', () => {
  const existing = {
    fullName: 'Manual Name',
    email: 'manual@example.com',
    summary: 'Detailed manually curated 25-word summary describing distributed systems architecture and leadership across multiple teams.',
    skills: 'Java, SQL',
    skillsList: ['Java', 'SQL']
  };
  const parsedImported = {
    contact: { fullName: 'Imported Name', email: 'manual@example.com', phone: '9876500000', phoneCode: '+91' },
    summary: 'Short summary.',
    skills: ['Java', 'SQL', 'Docker'],
    experience: [], education: [], projects: [], certifications: []
  };
  const plan = ProfileMapper.computeProfileMergePlan(existing, parsedImported);
  const mergedKeep = ProfileMapper.applyConfirmedMerge(existing, plan, new Set(['phone']));
  assert.strictEqual(mergedKeep.fullName, 'Manual Name');
  assert.strictEqual(mergedKeep.phone, '9876500000');
  assert.ok(mergedKeep.summary.includes('25-word'));
  assert.ok(mergedKeep.skills.includes('Docker'));
});

runUnit('Title-case headings and adjacent dates preserve separate experience records', () => {
  const parsed = ResumeParser.parseResume([
    "Example Candidate", "fixture@example.org", "Experience", "Developer at Example Systems",
    "Jan 2022 - Dec 2024", "- Maintained internal services.", "Data Intern at Example Labs",
    "Jan 2021 - Jun 2021", "- Created monthly reports.", "Education", "BSc | Example College",
    "2021", "CGPA: 8.83/10", "Additional Information", "Available immediately."
  ].join("\n"));
  assert.strictEqual(parsed.contact.firstName, "");
  assert.deepStrictEqual(parsed.experience.map(item => [item.role, item.startDate, item.bullets[0]]), [
    ["Developer", "Jan 2022", "Maintained internal services."],
    ["Data Intern", "Jan 2021", "Created monthly reports."]
  ]);
  assert.strictEqual(parsed.education[0].cgpaScale, "10");
  assert.strictEqual(parsed.noticePeriodDays, "Immediately");
});

runUnit('Explicit record selection preserves legacy values and prevents repeat import', () => {
  const baseline = {
    skills: "Copy editing",
    experience: "Designer at Studio\nBuilt visual assets.",
    certifications: [{ name: "Existing credential" }]
  };
  const parsed = {
    skills: ["SQL", "SQL"],
    experience: [{ role: "Developer", organization: "Example Company", bullets: ["Created reports."] }],
    certifications: [{ name: "New credential" }]
  };
  const plan = ProfileMapper.computeProfileMergePlan(baseline, parsed);
  assert.deepStrictEqual(ProfileMapper.applyConfirmedMerge(baseline, plan, new Set(), new Set()), baseline);
  const chosen = new Set(plan.recordProposals.filter(proposal => proposal.field !== "experienceList").map(proposal => proposal.id));
  const merged = ProfileMapper.applyConfirmedMerge(baseline, plan, new Set(), chosen);
  assert.deepStrictEqual(merged.skillsList, ["Copy editing", "SQL"]);
  assert.deepStrictEqual(merged.certifications.map(item => item.name), ["Existing credential", "New credential"]);
  assert.strictEqual(merged.experience, baseline.experience);
  const repeat = ProfileMapper.computeProfileMergePlan(merged, parsed);
  assert.ok(repeat.recordProposals.every(proposal => proposal.field === "experienceList"));
});

// ============================================================================
// 2. ADVERSARIAL & INVALID DOCUMENT CHECKS
// ============================================================================

runAdv('Rejects gibberish JD & resume-in-JD swap', () => {
  const gib = JdParser.parseJobDescription('asdfghjkl qwertyuiop zxcvbnm 1234567890');
  assert.strictEqual(gib.requiredSkills.length, 0);
  const cls = SectionClassifier.classifyDocumentType('Job Title: Senior Backend Engineer\nResponsibilities:\n- Design APIs.\nRequired Qualifications:\n- 4+ years Java.\nWhat we offer: Health insurance.', 'resume');
  assert.strictEqual(cls.conflict, true);
});

runAdv('Detects image-only PDF & empty DOCX HTML safely', () => {
  const emptyPdf = LayoutNormalizer.reconstructMultiPagePdf([LayoutNormalizer.reconstructPdfPage({ items: [] })]);
  assert.strictEqual(emptyPdf.isImageOnly, true);
  const docx = LayoutNormalizer.extractStructuredTextFromDocxHtml('<h1>Priya</h1><ul><li>Built SQL pipelines</li></ul>');
  assert.ok(docx.text.includes('Priya') && docx.text.includes('Built SQL pipelines'));
});

// ============================================================================
// 3. 50-RESUME & 50-JD SYNTHETIC CORPUS (30 DEV + 20 HELD-OUT EACH)
// ============================================================================

const DOMAIN_TEMPLATES = [
  { role: 'Senior Backend Engineer', org: 'NexaCloud Systems', deg: 'B.Tech in Computer Science', univ: 'NIT Surathkal', skills: ['Java', 'Spring Boot', 'PostgreSQL', 'Docker', 'Kubernetes', 'Amazon Web Services'], bullet: 'Designed and scaled payment ledger APIs handling 12,000 requests per minute with 99.98% uptime.' },
  { role: 'Full Stack Developer', org: 'OrbitGrid Labs', deg: 'B.E. in Information Technology', univ: 'Anna University', skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Express.js', 'PostgreSQL'], bullet: 'Developed modular React components and integrated REST APIs backed by PostgreSQL.' },
  { role: 'Data Engineer', org: 'Horizon Analytics', deg: 'B.Tech in Data Science', univ: 'VIT Vellore', skills: ['Python', 'SQL', 'Apache Spark', 'Snowflake', 'Docker', 'Amazon Web Services'], bullet: 'Built PySpark ETL pipelines ingesting 400GB daily telemetry into Snowflake.' },
  { role: 'AI & ML Engineer', org: 'VectorMind Tech', deg: 'M.Tech in Artificial Intelligence', univ: 'IIIT Hyderabad', skills: ['Python', 'PyTorch', 'TensorFlow', 'Scikit-learn', 'Natural Language Processing', 'Docker'], bullet: 'Trained domain classification models in PyTorch improving F1 by 11% across evaluation sets.' },
  { role: 'Cybersecurity Analyst', org: 'ShieldNet Security', deg: 'B.Tech in Cyber Security', univ: 'SRM University', skills: ['Cybersecurity', 'OWASP Top 10', 'Penetration Testing', 'SIEM', 'Linux'], bullet: 'Conducted OWASP Top 10 vulnerability assessments and triaged SIEM alerts across 40 endpoints.' },
  { role: 'Embedded Systems Engineer', org: 'SiliconEdge Systems', deg: 'B.E. in Electronics and Communication', univ: 'PSG Tech', skills: ['Embedded Systems', 'Verilog', 'VHDL', 'PCB Design', 'Arduino'], bullet: 'Designed firmware in Embedded C and verified FPGA modules in Verilog.' },
  { role: 'Electrical Design Engineer', org: 'VoltGrid Power', deg: 'B.Tech in Electrical Engineering', univ: 'NIT Trichy', skills: ['Power Electronics', 'Control Systems', 'MATLAB', 'AutoCAD'], bullet: 'Simulated switchgear protection schemes in MATLAB and drafted panel schematics in AutoCAD.' },
  { role: 'Mechanical Design Engineer', org: 'PrecisionForge Industries', deg: 'B.E. in Mechanical Engineering', univ: 'COEP Pune', skills: ['SolidWorks', 'AutoCAD', 'ANSYS', 'CATIA', 'Lean Manufacturing'], bullet: 'Modeled thermal housings in SolidWorks and ran structural FEA simulations in ANSYS.' },
  { role: 'Civil Structural Engineer', org: 'MetroBuild Infra', deg: 'B.Tech in Civil Engineering', univ: 'NIT Warangal', skills: ['STAAD.Pro', 'Revit', 'Structural Analysis', 'AutoCAD'], bullet: 'Performed seismic load analysis in STAAD.Pro and coordinated BIM models in Revit.' },
  { role: 'Chartered Accountant', org: 'Meridian Advisory LLP', deg: 'B.Com in Accounting', univ: 'University of Mumbai', skills: ['Financial Accounting', 'TallyPrime', 'GST Filing', 'TDS Compliance', 'Auditing', 'Microsoft Excel'], bullet: 'Prepared monthly MIS reports, GST filings, and statutory audit schedules for 14 clients.' },
  { role: 'Financial Analyst', org: 'Apex Capital Group', deg: 'MBA in Finance', univ: 'NMIMS Mumbai', skills: ['Financial Modeling', 'Microsoft Excel', 'Power BI', 'SAP FICO'], bullet: 'Built 3-statement valuation models in Microsoft Excel and executive dashboards in Power BI.' },
  { role: 'Retail Banking Officer', org: 'Unity Commercial Bank', deg: 'BBA in Banking and Finance', univ: 'Christ University', skills: ['Retail Banking', 'Financial Accounting', 'Microsoft Excel', 'Customer Support'], bullet: 'Processed KYC verification and retail loan underwriting while maintaining 99% audit accuracy.' },
  { role: 'Insurance Underwriter', org: 'SafeGuard Assurance', deg: 'B.Com in Insurance', univ: 'Delhi University', skills: ['Insurance Operations', 'Financial Modeling', 'Microsoft Excel'], bullet: 'Evaluated commercial policy underwriting risks and streamlined claims processing turnaround by 22%.' },
  { role: 'Talent Acquisition Lead', org: 'PeopleFirst Consulting', deg: 'MBA in Human Resources', univ: 'Symbiosis Pune', skills: ['Talent Acquisition', 'Employee Onboarding', 'Employee Relations', 'Workday', 'HR Operations'], bullet: 'Closed 85+ engineering and corporate roles annually and managed onboarding in Workday.' },
  { role: 'Enterprise Account Executive', org: 'CloudReach India', deg: 'BBA in Marketing', univ: 'Amity University', skills: ['B2B Sales', 'Lead Generation', 'Salesforce', 'HubSpot', 'CRM'], bullet: 'Exceeded annual B2B SaaS quota by 124% managing full-cycle pipelines in Salesforce and HubSpot.' },
  { role: 'Digital Marketing Specialist', org: 'GrowthPulse Media', deg: 'B.A. in Mass Communication', univ: 'Pune University', skills: ['Search Engine Optimization', 'Search Engine Marketing', 'Social Media Marketing', 'Content Marketing', 'Google Analytics'], bullet: 'Scaled organic search traffic by 68% through technical SEO and GA4 attribution.' },
  { role: 'Operations Manager', org: 'SwiftServe Logistics', deg: 'MBA in Operations', univ: 'MDI Gurgaon', skills: ['Operations Management', 'Project Management', 'Lean Manufacturing', 'Microsoft Excel'], bullet: 'Standardized vendor SOPs and reduced fulfillment cycle time by 19%.' },
  { role: 'Supply Chain Analyst', org: 'GlobalFreight Solutions', deg: 'B.Tech in Industrial Engineering', univ: 'NIT Rourkela', skills: ['Supply Chain Management', 'Logistics Operations', 'SQL', 'Microsoft Excel'], bullet: 'Optimized warehouse dispatch routing and inventory replenishment across 6 regional hubs.' },
  { role: 'Clinical Operations Specialist', org: 'MedCore Health Systems', deg: 'B.Sc in Healthcare Management', univ: 'Manipal University', skills: ['Clinical Documentation', 'Operations Management', 'Microsoft Excel'], bullet: 'Audited EHR clinical documentation and maintained HIPAA compliance across outpatient clinics.' },
  { role: 'Executive Administrator', org: 'PrimeCorp Services', deg: 'B.A. in Public Administration', univ: 'Osmania University', skills: ['Office Administration', 'Contract Management', 'Communication'], bullet: 'Coordinated executive schedules, contract review workflows, and vendor onboarding.' },
  { role: 'Academic Curriculum Lead', org: 'EduSpark Academy', deg: 'M.Sc in Mathematics', univ: 'Jadavpur University', skills: ['Curriculum Design', 'Communication', 'Leadership'], bullet: 'Designed structured lesson plans and mentored 18 instructors across STEM cohorts.' },
  { role: 'Technical Support Specialist', org: 'HelpDesk Cloud', deg: 'BCA in Computer Applications', univ: 'IGNOU', skills: ['Customer Support', 'Linux', 'SQL', 'Jira'], bullet: 'Resolved Tier-2 customer ticketing escalations in Zendesk and authored SQL diagnostic queries.' },
  { role: 'Retail Store Manager', org: 'UrbanMart Retail', deg: 'BBA in Retail Management', univ: 'Calcutta University', skills: ['Retail Operations', 'Leadership', 'Customer Support'], bullet: 'Directed daily POS store operations, visual merchandising, and stock audits for 25 staff.' },
  { role: 'Manufacturing Quality Engineer', org: 'AutoCraft Components', deg: 'B.E. in Production Engineering', univ: 'MIT Anna University', skills: ['PLC Programming', 'Lean Manufacturing', 'AutoCAD', 'SolidWorks'], bullet: 'Implemented Six Sigma quality control checks and SCADA line monitoring reducing defects by 31%.' },
  { role: 'DevOps Engineer', org: 'SkyScale Systems', deg: 'B.Tech in Computer Science', univ: 'DTU Delhi', skills: ['Amazon Web Services', 'Terraform', 'Docker', 'Kubernetes', 'Linux', 'CI/CD', 'GitHub Actions'], bullet: 'Automated zero-downtime Kubernetes deployments using Terraform and GitHub Actions.' }
];

const NAMES = [
  'Aarav Patel', 'Priya Nair', 'Rohan Deshmukh', 'Sneha Reddy', 'Vikram Joshi',
  'Ananya Verma', 'Karthik Subramanian', 'Meera Kapoor', 'Divya Menon', 'Siddharth Rao',
  'Neha Kulkarni', 'Arjun Malhotra', 'Kavya Iyer', 'Nikhil Sharma', 'Pooja Gupta',
  'Aditya Bansal', 'Ishita Chatterjee', 'Rahul Saxena', 'Tanvi Deshpande', 'Manish Tiwari',
  'José García', 'Elena Petrova', 'Suresh Krishnan', 'Lakshmi Narayanan', 'Deepak Agarwal'
];

const CITIES = [
  'Bengaluru, India', 'Hyderabad, India', 'Mumbai, Maharashtra', 'Pune, India', 'Chennai, India',
  'Gurugram, India', 'New Delhi, India', 'Kochi, India', 'Kolkata, India', 'Ahmedabad, India'
];

// Build 50 resumes (30 dev + 20 held-out)
const RESUME_CORPUS = [];
for (let i = 0; i < 50; i++) {
  const dom = DOMAIN_TEMPLATES[i % DOMAIN_TEMPLATES.length];
  const name = NAMES[i % NAMES.length];
  const slug = name.toLowerCase().replace(/[^a-z]+/g, '.');
  const city = CITIES[i % CITIES.length];
  const email = `${slug}${i + 1}@example.com`;
  const phone = `+91 98${String(100 + i).padStart(3, '0')} ${String(10000 + i * 7).slice(0, 5)}`;
  const split = i < 30 ? 'dev' : 'heldOut';
  const isTwoCol = i % 10 === 9; // 5 sparse 2-column PDF geometry fixtures

  if (isTwoCol) {
    const pdfItems = [
      { str: name.toUpperCase(), transform: [1, 0, 0, 1, 40, 760], width: 150 },
      { str: `${email} | ${phone} | ${city}`, transform: [1, 0, 0, 1, 40, 740], width: 290 },
      { str: 'SKILLS', transform: [1, 0, 0, 1, 40, 690], width: 55 },
      { str: dom.skills.join(', '), transform: [1, 0, 0, 1, 40, 670], width: 190 },
      { str: 'EXPERIENCE', transform: [1, 0, 0, 1, 310, 690], width: 85 },
      { str: `${dom.role} | ${dom.org}`, transform: [1, 0, 0, 1, 310, 670], width: 200 },
      { str: 'Jan 2023 - Present', transform: [1, 0, 0, 1, 310, 654], width: 110 },
      { str: `• ${dom.bullet}`, transform: [1, 0, 0, 1, 310, 636], width: 250 },
      { str: 'EDUCATION', transform: [1, 0, 0, 1, 310, 590], width: 75 },
      { str: `${dom.deg} | ${dom.univ} | 2018 - 2022`, transform: [1, 0, 0, 1, 310, 572], width: 230 }
    ];
    RESUME_CORPUS.push({
      id: `R-${String(i + 1).padStart(2, '0')}`,
      split,
      pdfItems,
      truth: { fullName: name.toUpperCase(), email, phone, skills: dom.skills, bullet: dom.bullet }
    });
  } else {
    const text = [
      name.toUpperCase(),
      dom.role,
      `${city} | ${email} | ${phone}`,
      '',
      'SUMMARY',
      `${dom.role} with experience at ${dom.org}.`,
      '',
      'EXPERIENCE',
      `${dom.role} | ${dom.org} | ${city}`,
      'Jan 2022 - Present',
      `• ${dom.bullet}`,
      '',
      'EDUCATION',
      `${dom.deg} | ${dom.univ} | 2018 - 2022`,
      '',
      'SKILLS',
      dom.skills.join(', ')
    ].join('\n');
    RESUME_CORPUS.push({
      id: `R-${String(i + 1).padStart(2, '0')}`,
      split,
      text,
      truth: { fullName: name.toUpperCase(), email, phone, skills: dom.skills, bullet: dom.bullet }
    });
  }
}

// Build 50 JDs (30 dev + 20 held-out)
const JD_CORPUS = [];
for (let i = 0; i < 50; i++) {
  const dom = DOMAIN_TEMPLATES[i % DOMAIN_TEMPLATES.length];
  const split = i < 30 ? 'dev' : 'heldOut';
  const reqSkills = dom.skills.slice(0, Math.max(2, dom.skills.length - 1));
  const prefSkills = dom.skills.slice(-1);
  const minY = (i % 5) + 1;
  const maxY = minY + 2;
  const text = [
    `Job Title: ${dom.role}`,
    `Company: ${dom.org}`,
    `Location: ${CITIES[i % CITIES.length]} (Hybrid)`,
    'Responsibilities:',
    `- ${dom.bullet}`,
    'Required Qualifications:',
    `- ${minY}-${maxY} years of experience in ${reqSkills.join(', ')}.`,
    'Preferred Qualifications:',
    `- Experience with ${prefSkills.join(', ')} is a plus.`
  ].join('\n');
  JD_CORPUS.push({
    id: `JD-${String(i + 1).padStart(2, '0')}`,
    split,
    text,
    truth: {
      title: dom.role,
      company: dom.org,
      minYears: minY,
      maxYears: maxY,
      requiredSkills: reqSkills,
      preferredSkills: prefSkills
    }
  });
}

for (const item of RESUME_CORPUS) {
  const t0 = performance.now();
  const rawText = item.pdfItems
    ? LayoutNormalizer.reconstructMultiPagePdf([LayoutNormalizer.reconstructPdfPage({ items: item.pdfItems })]).text
    : item.text;
  const parsed = ResumeParser.parseResume(rawText);
  results.timingsMs.push(performance.now() - t0);

  const nameOk = parsed.contact.fullName.toUpperCase() === item.truth.fullName.toUpperCase();
  const emailOk = parsed.contact.email.toLowerCase() === item.truth.email.toLowerCase();
  const phoneOk = `${parsed.contact.phoneCode || ''}${parsed.contact.phone || ''}`.replace(/\s+/g, '') === item.truth.phone.replace(/\s+/g, '');
  const preserved = parsed.experience.flatMap(e => e.bullets || []).join(' ').includes(item.truth.bullet);
  const prf = computePRF(parsed.skills, item.truth.skills);

  results.resumeCorpus[item.split].push({
    id: item.id, nameOk, emailOk, phoneOk, preserved,
    precision: prf.precision, recall: prf.recall, f1: prf.f1
  });
}

for (const item of JD_CORPUS) {
  const t0 = performance.now();
  const parsed = JdParser.parseJobDescription(item.text);
  results.timingsMs.push(performance.now() - t0);

  const titleOk = (parsed.jobTitle || '').toLowerCase() === item.truth.title.toLowerCase();
  const companyOk = (parsed.companyName || '').toLowerCase() === item.truth.company.toLowerCase();
  const expOk = parsed.minExperienceYears === item.truth.minYears && parsed.maxExperienceYears === item.truth.maxYears;
  const reqPrf = computePRF(parsed.requiredSkills, item.truth.requiredSkills);
  const prefPrf = computePRF(parsed.preferredSkills, item.truth.preferredSkills);

  results.jdCorpus[item.split].push({
    id: item.id, titleOk, companyOk, expOk,
    reqPrecision: reqPrf.precision, reqRecall: reqPrf.recall, reqF1: reqPrf.f1,
    prefF1: prefPrf.f1
  });
}

// ============================================================================
// 4. REAL BINARY ROUND-TRIP ACROSS ALL 6 LATEX TEMPLATES
// ============================================================================

function summarize() {
  const templates = ['F01', 'F02', 'F03', 'E01', 'E02', 'E03'];
  const sampleParsed = ResumeParser.parseResume(RESUME_CORPUS[0].text);
  const draft = ProfileMapper.mapParsedResumeToProfileDraft(sampleParsed);

  for (const tplId of templates) {
    try {
      const norm = ResumeEngine.normalizeProfileToResume(draft, {}, { templateId: tplId });
      const html = ResumeEngine.renderResumeHtml(norm, tplId);
      const latex = ResumeEngine.renderResumeLatex(norm, tplId);
      const pdfBuf = ResumePdf.generateResumePdfBuffer(norm, tplId);
      assert.ok(html.includes(sampleParsed.contact.fullName));
      assert.ok(latex.includes('\\documentclass'));
      assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.slice(0, 5).toString('utf8') === '%PDF-');
      assert.strictEqual(LayoutNormalizer.validateUploadedFileBytes(`${tplId}.pdf`, pdfBuf).ok, true);
      results.roundTrip.passed++;
    } catch (err) {
      results.roundTrip.failed++;
      results.roundTrip.failures.push({ tplId, error: err.message });
    }
  }

  const allRes = [...results.resumeCorpus.dev, ...results.resumeCorpus.heldOut];
  const allJd = [...results.jdCorpus.dev, ...results.jdCorpus.heldOut];
  const avg = (arr, fn) => Number(((arr.reduce((s, x) => s + fn(x), 0) / arr.length) * 100).toFixed(2));

  const summary = {
    unitTests: results.unitTests,
    adversarial: results.adversarial,
    roundTrip: results.roundTrip,
    aggregates: {
      resumeCount: allRes.length,
      devResumeCount: results.resumeCorpus.dev.length,
      heldOutResumeCount: results.resumeCorpus.heldOut.length,
      contactAccuracyPct: avg(allRes, r => (r.nameOk && r.emailOk && r.phoneOk ? 1 : 0)),
      descriptionPreservationPct: avg(allRes, r => (r.preserved ? 1 : 0)),
      avgResumeSkillPrecisionPct: avg(allRes, r => r.precision),
      avgResumeSkillRecallPct: avg(allRes, r => r.recall),
      avgResumeSkillF1Pct: avg(allRes, r => r.f1),
      heldOutResumeSkillF1Pct: avg(results.resumeCorpus.heldOut, r => r.f1),
      jdCount: allJd.length,
      devJdCount: results.jdCorpus.dev.length,
      heldOutJdCount: results.jdCorpus.heldOut.length,
      jdTitleAccuracyPct: avg(allJd, j => (j.titleOk ? 1 : 0)),
      jdCompanyAccuracyPct: avg(allJd, j => (j.companyOk ? 1 : 0)),
      jdExpAccuracyPct: avg(allJd, j => (j.expOk ? 1 : 0)),
      avgJdRequiredSkillF1Pct: avg(allJd, j => j.reqF1),
      heldOutJdRequiredSkillF1Pct: avg(results.jdCorpus.heldOut, j => j.reqF1),
      avgParseMs: Number((results.timingsMs.reduce((a, b) => a + b, 0) / results.timingsMs.length).toFixed(2)),
      maxParseMs: Number(Math.max(...results.timingsMs).toFixed(2))
    }
  };

  console.log(JSON.stringify(summary, null, 2));
  if (results.unitTests.failed > 0 || results.adversarial.failed > 0 || results.roundTrip.failed > 0) {
    process.exitCode = 1;
  }
}

summarize();
