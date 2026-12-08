/**
 * JobXApply Centralized Resume Normalization, Routing, Relevance & Rendering Engine
 * Derived from authoritative LaTeX reference specifications in latex_code_demo/ (F01..E03).
 * Zero external dependencies, zero paid APIs, deterministic and XSS/LaTeX-injection safe.
 */

const TEMPLATE_VERSION = "2026-11-27-v1.0";

const PROFESSIONAL_TEMPLATE_SPECS = [
  ["J01", "Executive Slate", "#263B4B", "left", "experienced", "Strategy, analytics and general professional roles", ["summary","skills","experience","projects","education"], { skills:"Core skills", experience:"Professional experience", projects:"Selected projects" }],
  ["J02", "Graduate Professional", "#263B4B", "left", "fresher", "Graduates, students and early-career applicants", ["summary","education","skills","projects","experience"], { skills:"Core skills", projects:"Academic projects" }],
  ["J03", "Technical Specialist", "#233E56", "left", "experienced", "Software, engineering and IT roles", ["summary","skills","experience","projects","education"], { skills:"Technical skills", projects:"Technical projects" }],
  ["J04", "Corporate Professional", "#343C45", "center", "experienced", "Operations, HR, sales and customer support", ["summary","experience","skills","achievements","education"], { skills:"Core competencies", experience:"Professional experience" }],
  ["J05", "Finance & Consulting", "#243E39", "left", "experienced", "Finance, economics and advisory roles", ["summary","skills","experience","education","projects"], { skills:"Core skills" }],
  ["J06", "Academic & Research", "#263B4B", "left", "experienced", "Academic, postgraduate and research roles", ["summary","education","experience","projects","skills"], {}],
  ["J07", "Leadership Executive", "#303A46", "left", "experienced", "Leadership and management roles", ["summary","experience","achievements","skills","education","projects"], { achievements:"Key achievements", skills:"Competencies" }],
  ["J08", "Project Professional", "#304B51", "left", "fresher", "Freelance, design and portfolio-based roles", ["summary","projects","skills","experience","education"], { skills:"Core skills", projects:"Selected projects" }],
  ["J09", "Career Transition", "#263B4B", "left", "experienced", "Career changers with transferable experience", ["summary","skills","projects","experience","education"], { skills:"Transferable skills", projects:"Relevant projects" }],
  ["J10", "Modern Minimal", "#292929", "center", "experienced", "A neutral layout for technical and non-technical roles", ["summary","skills","experience","education","projects"], {}]
];

const PROFESSIONAL_TEMPLATES = Object.fromEntries(PROFESSIONAL_TEMPLATE_SPECS.map(
  ([id, name, headingColor, headerAlign, careerVariant, description, order, sectionTitles]) => {
    const defaultSectionOrder = [...new Set([...order, "skills", "education", "experience", "projects", "certifications", "achievements", "additional", "languages"])];
    return [id, Object.freeze({
      id, name, headingColor, headerAlign, careerVariant, description, sectionTitles,
      designFamily: "professional", collection: "professional", version: "V4",
      splitHeader: ["J01", "J05", "J07"].includes(id),
      thumbnail: `assets/resume-templates/${id}.png`, pageSize: "A4",
      margins: { topIn: 12 / 25.4, rightIn: 13 / 25.4, bottomIn: 12 / 25.4, leftIn: 13 / 25.4 },
      typography: { fontFamily: "sans", baseSizePt: 10.8, nameSizePt: 24, sectionSizePt: 10.5, smallSizePt: 9 },
      showHeadline: true, sectionRule: true, sectionUppercase: true,
      defaultSectionOrder, supportedSections: [...defaultSectionOrder, "custom"]
    })];
  }
));

function recommendProfessionalTemplate(role, careerVariant) {
  const text = String(role || "").toLowerCase();
  if (/career chang|career transition/.test(text)) return PROFESSIONAL_TEMPLATES.J09;
  if (/academic|research|doctoral|postdoc/.test(text)) return PROFESSIONAL_TEMPLATES.J06;
  if (/freelanc|portfolio|designer/.test(text)) return PROFESSIONAL_TEMPLATES.J08;
  if (careerVariant === "fresher") return PROFESSIONAL_TEMPLATES.J02;
  if (/director|head of|vice president|chief|manager/.test(text)) return PROFESSIONAL_TEMPLATES.J07;
  if (/finance|accountant|investment|consulting|economist/.test(text)) return PROFESSIONAL_TEMPLATES.J05;
  if (/software|developer|engineer|devops|security/.test(text)) return PROFESSIONAL_TEMPLATES.J03;
  if (/customer|operations|sales|human resources|administrator/.test(text)) return PROFESSIONAL_TEMPLATES.J04;
  return PROFESSIONAL_TEMPLATES.J01;
}

const TEMPLATE_REGISTRY = Object.freeze({
  F01: Object.freeze({
    id: "F01",
    name: "Classic Professional (Fresher)",
    designFamily: "classic",
    careerVariant: "fresher",
    version: TEMPLATE_VERSION,
    referenceFile: "latex_code_demo/F01.tex",
    pageSize: "A4",
    margins: { topIn: 0.65, rightIn: 0.65, bottomIn: 0.65, leftIn: 0.65 },
    typography: { fontFamily: "serif", baseSizePt: 10, nameSizePt: 17.22, sectionSizePt: 12, smallSizePt: 9 },
    headerAlign: "center",
    showHeadline: false,
    sectionRule: true,
    sectionUppercase: false,
    headingColor: "#000000",
    defaultSectionOrder: ["summary", "education", "experience", "projects", "skills", "certifications", "additional", "languages"],
    supportedSections: ["summary", "education", "experience", "projects", "skills", "certifications", "achievements", "additional", "languages", "custom"]
  }),
  E01: Object.freeze({
    id: "E01",
    name: "Classic Professional (Experienced)",
    designFamily: "classic",
    careerVariant: "experienced",
    version: TEMPLATE_VERSION,
    referenceFile: "latex_code_demo/E01.tex",
    pageSize: "A4",
    margins: { topIn: 0.65, rightIn: 0.65, bottomIn: 0.65, leftIn: 0.65 },
    typography: { fontFamily: "serif", baseSizePt: 10, nameSizePt: 17.22, sectionSizePt: 12, smallSizePt: 9 },
    headerAlign: "center",
    showHeadline: false,
    sectionRule: true,
    sectionUppercase: false,
    headingColor: "#000000",
    defaultSectionOrder: ["summary", "experience", "skills", "projects", "education", "certifications", "additional", "languages"],
    supportedSections: ["summary", "experience", "skills", "projects", "education", "certifications", "achievements", "additional", "languages", "custom"]
  }),
  F02: Object.freeze({
    id: "F02",
    name: "Modern Minimal (Fresher)",
    designFamily: "modern",
    careerVariant: "fresher",
    version: TEMPLATE_VERSION,
    referenceFile: "latex_code_demo/F02.tex",
    pageSize: "A4",
    margins: { topIn: 0.65, rightIn: 0.65, bottomIn: 0.65, leftIn: 0.65 },
    typography: { fontFamily: "sans", baseSizePt: 10, nameSizePt: 17.22, sectionSizePt: 12, smallSizePt: 9 },
    headerAlign: "left",
    showHeadline: false,
    sectionRule: false,
    sectionUppercase: false,
    headingColor: "#000000",
    defaultSectionOrder: ["summary", "education", "projects", "experience", "skills", "certifications", "additional", "languages"],
    supportedSections: ["summary", "education", "projects", "experience", "skills", "certifications", "achievements", "additional", "languages", "custom"]
  }),
  E02: Object.freeze({
    id: "E02",
    name: "Modern Minimal (Experienced)",
    designFamily: "modern",
    careerVariant: "experienced",
    version: TEMPLATE_VERSION,
    referenceFile: "latex_code_demo/E02.tex",
    pageSize: "A4",
    margins: { topIn: 0.65, rightIn: 0.65, bottomIn: 0.65, leftIn: 0.65 },
    typography: { fontFamily: "sans", baseSizePt: 10, nameSizePt: 17.22, sectionSizePt: 12, smallSizePt: 9 },
    headerAlign: "left",
    showHeadline: false,
    sectionRule: false,
    sectionUppercase: false,
    headingColor: "#000000",
    defaultSectionOrder: ["summary", "experience", "skills", "projects", "education", "certifications", "additional", "languages"],
    supportedSections: ["summary", "experience", "skills", "projects", "education", "certifications", "achievements", "additional", "languages", "custom"]
  }),
  F03: Object.freeze({
    id: "F03",
    name: "Technical Professional (Fresher)",
    designFamily: "technical",
    careerVariant: "fresher",
    version: TEMPLATE_VERSION,
    referenceFile: "latex_code_demo/F03.tex",
    pageSize: "A4",
    margins: { topIn: 0.65, rightIn: 0.65, bottomIn: 0.65, leftIn: 0.65 },
    typography: { fontFamily: "serif", baseSizePt: 10, nameSizePt: 17.22, sectionSizePt: 12, smallSizePt: 9 },
    headerAlign: "center",
    showHeadline: true,
    sectionRule: true,
    sectionUppercase: true,
    headingColor: "#243B53",
    defaultSectionOrder: ["summary", "education", "projects", "experience", "skills", "certifications", "additional", "languages"],
    supportedSections: ["summary", "education", "projects", "experience", "skills", "certifications", "achievements", "additional", "languages", "custom"]
  }),
  E03: Object.freeze({
    id: "E03",
    name: "Technical Professional (Experienced)",
    designFamily: "technical",
    careerVariant: "experienced",
    version: TEMPLATE_VERSION,
    referenceFile: "latex_code_demo/E03.tex",
    pageSize: "A4",
    margins: { topIn: 0.65, rightIn: 0.65, bottomIn: 0.65, leftIn: 0.65 },
    typography: { fontFamily: "serif", baseSizePt: 10, nameSizePt: 17.22, sectionSizePt: 12, smallSizePt: 9 },
    headerAlign: "center",
    showHeadline: true,
    sectionRule: true,
    sectionUppercase: true,
    headingColor: "#243B53",
    defaultSectionOrder: ["summary", "experience", "skills", "projects", "education", "certifications", "additional", "languages"],
    supportedSections: ["summary", "experience", "skills", "projects", "education", "certifications", "achievements", "additional", "languages", "custom"]
  }),
  ...PROFESSIONAL_TEMPLATES
});

const SENSITIVE_FIELDS = new Set([
  "aadhaar", "aadhar", "pan", "panNumber", "passport", "passportNumber",
  "password", "passwordHash", "passcode", "passcodeHash", "token", "refreshToken",
  "dob", "dateOfBirth", "gender", "genderIdentity", "maritalStatus",
  "disabilityStatus", "handicapped", "veteranStatus", "raceEthnicity",
  "caste", "religion", "bankDetails", "bankAccount", "ifsc",
  "currentSalary", "expectedSalary", "currentFixedSalary", "expectedFixedSalary",
  "currentSalaryCurrency", "expectedSalaryCurrency", "salaryNegotiable",
  "q_why_company", "q_why_hire", "q_achievement", "q_challenge",
  "address", "streetAddress", "pincode", "zip", "healthIssues", "hasRelativesHere",
  "previouslyEmployedHere", "securityClearance", "otherDocuments"
]);

function cleanStr(val, maxLen = 600) {
  if (val === null || val === undefined) return "";
  if (typeof val === "number") return Number.isFinite(val) ? String(val) : "";
  if (typeof val === "boolean") return "";
  if (typeof val === "object") return "";
  const s = String(val).replace(/\s+/g, " ").trim();
  if (/^(\[object Object\]|\[object Array\]|undefined|null|NaN)$/i.test(s)) return "";
  return s.slice(0, maxLen);
}

// Remove explicit absence markers from the document, without changing the source profile.
function documentField(value, maxLen) {
  const text = cleanStr(value, maxLen);
  return /^(?:n\/?a|none|nil|not applicable|no (?:experience|employment|projects?|education)|[-–—]+)$/i.test(text) ? "" : text;
}

function cleanMultiline(val, maxLen = 3000) {
  if (val === null || val === undefined || typeof val === "object") return "";
  const s = String(val)
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map(l => l.replace(/\s+/g, " ").trim())
    .filter(l => l && !/^(\[object Object\]|undefined|null|NaN)$/i.test(l))
    .join("\n");
  return s.slice(0, maxLen);
}

function sanitizeUrl(raw) {
  const s = cleanStr(raw, 500);
  if (!s) return "";
  if (/^mailto:/i.test(s)) return "";
  const candidate = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(candidate);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (!u.hostname || !u.hostname.includes(".")) return "";
    return u.toString();
  } catch {
    return "";
  }
}

function splitBullets(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(item => {
      if (typeof item === "string") return cleanStr(item.replace(/^[\-\*•]\s*/, ""), 400);
      if (item && typeof item === "object") return cleanStr(item.text || item.description || item.title || "", 400);
      return "";
    }).filter(Boolean);
  }
  return String(raw)
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map(l => cleanStr(l.replace(/^[\-\*•]\s*/, ""), 400))
    .filter(Boolean);
}

function formatDateRange(start, end, isCurrent) {
  const s = cleanStr(start, 40);
  const e = isCurrent ? "Present" : cleanStr(end, 40);
  if (s && e) return `${s} -- ${e}`;
  return s || e || "";
}

function parseMonthYearToMonths(str) {
  const s = cleanStr(str, 40);
  if (!s) return null;
  if (/^(present|current|now|ongoing)$/i.test(s)) {
    const d = new Date();
    return d.getFullYear() * 12 + d.getMonth();
  }
  const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const m = s.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,/-]*(\d{4})\b/i);
  if (m) return Number(m[2]) * 12 + months[m[1].toLowerCase().slice(0, 3)];
  const ym = s.match(/\b(\d{4})[-/](\d{1,2})\b/);
  if (ym) return Number(ym[1]) * 12 + Math.max(0, Math.min(11, Number(ym[2]) - 1));
  const y = s.match(/\b(19\d{2}|20\d{2})\b/);
  if (y) return Number(y[1]) * 12;
  return null;
}

const SKILL_CATEGORIES = [
  { name: "Programming", rx: /^(java|python|javascript|typescript|c\+\+|c#|c|go|golang|rust|ruby|php|swift|kotlin|scala|r|sql|bash|shell|perl|matlab|dart)$/i },
  { name: "Frontend", rx: /^(html|html5|css|css3|html\/css|html\s*&\s*css|html5\/css3|react|reactjs|next\.js|nextjs|vue|vuejs|angular|svelte|tailwind|tailwindcss|tailwind css|bootstrap|redux|webpack|vite|sass|scss|jquery)$/i },
  { name: "Backend", rx: /^(node\.js|nodejs|express|expressjs|spring|spring boot|django|flask|fastapi|rails|laravel|asp\.net|\.net|graphql|rest|rest api|rest apis|microservices|grpc)$/i },
  { name: "Databases", rx: /^(postgresql|postgres|mysql|sqlite|mongodb|redis|oracle|mssql|sql server|dynamodb|cassandra|firebase|supabase|elasticsearch|mariadb)$/i },
  { name: "Cloud & DevOps", rx: /^(aws|azure|gcp|google cloud|docker|kubernetes|k8s|terraform|ansible|jenkins|github actions|ci\/cd|linux|nginx|netlify|render|heroku|vercel)$/i },
  { name: "AI & ML", rx: /^(machine learning|deep learning|nlp|computer vision|pytorch|tensorflow|scikit-learn|keras|pandas|numpy|llm|langchain|openai|hugging face|data science)$/i },
  { name: "Tools", rx: /^(git|github|gitlab|postman|jira|figma|vs code|vscode|intellij|eclipse|maven|gradle|npm|yarn|pytest|jest|junit|selenium|cypress|playwright)$/i },
  { name: "Concepts", rx: /^(oop|object-oriented programming|data structures|algorithms|dsa|system design|unit testing|agile|scrum|mvc|tdd|rdbms|os|operating systems|networking|dbms)$/i }
];

function categorizeSkills(rawSkills, existingGroups) {
  if (Array.isArray(existingGroups) && existingGroups.length > 0) {
    return existingGroups
      .map(g => ({
        category: cleanStr(g.category || g.name || "Skills", 60),
        items: Array.from(new Set((Array.isArray(g.items) ? g.items : splitCommaList(g.skills)).map(s => cleanStr(s, 60)).filter(Boolean)))
      }))
      .filter(g => g.category && g.items.length > 0);
  }
  if (rawSkills && typeof rawSkills === "object" && !Array.isArray(rawSkills)) {
    return Object.entries(rawSkills)
      .map(([cat, val]) => ({
        category: cleanStr(cat, 60),
        items: Array.from(new Set((Array.isArray(val) ? val : splitCommaList(val)).map(s => cleanStr(s, 60)).filter(Boolean)))
      }))
      .filter(g => g.category && g.items.length > 0);
  }
  const flat = Array.isArray(rawSkills) ? rawSkills.map(s => cleanStr(s, 60)).filter(Boolean) : splitCommaList(rawSkills);
  const deduped = [];
  const seen = new Set();
  for (const s of flat) {
    const key = s.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(s);
    }
  }
  if (deduped.length === 0) return [];
  const buckets = new Map();
  const other = [];
  for (const skill of deduped) {
    let matched = false;
    for (const cat of SKILL_CATEGORIES) {
      if (cat.rx.test(skill)) {
        if (!buckets.has(cat.name)) buckets.set(cat.name, []);
        buckets.get(cat.name).push(skill);
        matched = true;
        break;
      }
    }
    if (!matched) other.push(skill);
  }
  const result = [];
  for (const cat of SKILL_CATEGORIES) {
    if (buckets.has(cat.name)) result.push({ category: cat.name, items: buckets.get(cat.name) });
  }
  if (other.length > 0) {
    result.push({ category: result.length > 0 ? "Domain & Professional" : "Skills", items: other });
  }
  return result;
}

function splitCommaList(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(v => cleanStr(v, 80)).filter(Boolean);
  return String(val).split(/[,;|•\n]+/).map(s => cleanStr(s, 80)).filter(Boolean);
}

function stripRepeatedGradeScale(grade) {
  return grade.replace(/^(\s*(?:(?:CGPA|GPA|Grade)\s*:?\s*)?\d+(?:\.\d+)?\s*\/\s*(\d+(?:\.\d+)?))(?:\s*\/\s*\2)+$/i, "$1");
}

function normalizeEducation(profile) {
  const entries = [];
  if (Array.isArray(profile.education) && profile.education.length > 0) {
    profile.education.forEach((e, idx) => {
      if (!e || typeof e !== "object") return;
      const degree = documentField(e.degree || e.qualification || e.area || "", 160);
      const stream = cleanStr(e.stream || e.specialization || e.branch || "", 120);
      const institution = documentField(e.institution || e.school || e.college || e.university || "", 180);
      const board = cleanStr(e.board || (e.university && e.university !== institution ? e.university : ""), 80);
      const startDate = cleanStr(e.startDate || "", 30);
      const endDate = cleanStr(e.endDate || e.year || e.graduationYear || "", 30);
      const pursuing = Boolean(e.pursuing || e.isPursuing);
      const gradeScale = cleanStr(e.gradeScale || e.cgpaScale || "", 20);
      const cgpa = cleanStr(e.cgpa, 20);
      const percentage = cleanStr(e.percentage, 20);
      const grade = stripRepeatedGradeScale(cleanStr(e.grade || (cgpa ? (gradeScale && !cgpa.includes("/") ? `${cgpa}/${gradeScale}` : cgpa) : percentage ? `${percentage.replace(/%$/, "")}%` : ""), 40));
      const level = cleanStr(e.level || "", 40);
      if (!degree && !institution) return;
      entries.push({
        id: cleanStr(e.id || `edu_${idx + 1}`, 64),
        level: level || "other",
        degree: stream && !degree.toLowerCase().includes(stream.toLowerCase()) ? `${degree}, ${stream}` : degree,
        stream,
        institution,
        board,
        startDate,
        endDate,
        pursuing,
        grade,
        gradeScale,
        achievements: splitBullets(e.achievements),
        selected: e.selected !== false
      });
    });
    return entries;
  }

  const structuredLevels = [
    { prefix: "eduPhD", level: "phd", defaultDegree: "Ph.D." },
    { prefix: "eduPG", level: "postgraduate", defaultDegree: "Postgraduate Degree" },
    { prefix: "eduMasters", level: "postgraduate", defaultDegree: "Master's Degree" },
    { prefix: "eduGrad", level: "undergraduate", defaultDegree: "Bachelor's Degree" },
    { prefix: "eduDiploma", level: "diploma", defaultDegree: "Diploma" },
    { prefix: "edu12", level: "class12", defaultDegree: "Intermediate (Class 12)" },
    { prefix: "edu10", level: "class10", defaultDegree: "SSC (Class 10)" }
  ];

  const seenPG = new Set();
  for (const cfg of structuredLevels) {
    const inst = cleanStr(profile[`${cfg.prefix}_college`] || profile[`${cfg.prefix}_school`] || "", 180);
    const deg = cleanStr(profile[`${cfg.prefix}_degree`] || "", 140);
    const stream = cleanStr(profile[`${cfg.prefix}_stream`] || "", 120);
    const board = cleanStr(profile[`${cfg.prefix}_board`] || "", 80);
    const year = cleanStr(profile[`${cfg.prefix}_year`] || "", 30);
    const startYear = cleanStr(profile[`${cfg.prefix}_startYear`] || "", 30);
    const pursuing = Boolean(profile[`${cfg.prefix}_pursuing`]);
    const rawGrade = cleanStr(profile[`${cfg.prefix}_cgpa`] || profile[`${cfg.prefix}_percentage`] || "", 40);

    if (!inst && !deg && !board && !year && !rawGrade) continue;

    if (cfg.level === "postgraduate") {
      const pgKey = `${inst.toLowerCase()}|${deg.toLowerCase()}|${year}`;
      if (seenPG.has(pgKey)) continue;
      seenPG.add(pgKey);
    }

    let formattedDegree = deg || cfg.defaultDegree;
    if (stream && !formattedDegree.toLowerCase().includes(stream.toLowerCase())) {
      formattedDegree = `${formattedDegree}, ${stream}`;
    }
    if ((cfg.level === "class12" || cfg.level === "class10") && board && !inst.toLowerCase().includes(board.toLowerCase())) {
      formattedDegree = `${formattedDegree} (${board})`;
    }

    let grade = stripRepeatedGradeScale(rawGrade);
    if (grade) {
      if (/\//.test(grade)) {
        if (!/cgpa|gpa|grade|%/i.test(grade)) {
          const num = parseFloat(grade);
          if (Number.isFinite(num) && num <= 10) grade = `CGPA: ${grade}`;
        }
      } else if (!/%|cgpa|gpa|grade/i.test(grade)) {
        const num = parseFloat(grade);
        if (Number.isFinite(num)) {
          grade = num <= 10 ? `CGPA: ${grade}/10` : `${grade}%`;
        }
      }
    }

    entries.push({
      id: `edu_${cfg.prefix}`,
      level: cfg.level,
      degree: formattedDegree,
      stream,
      institution: inst,
      board,
      startDate: startYear,
      endDate: pursuing && !year ? "Pursuing" : year,
      pursuing,
      grade,
      gradeScale: "",
      achievements: [],
      selected: true
    });
  }
  return entries;
}

function isObjectPlaceholder(value) {
  return typeof value === "string" && /^\s*\[object Object\](?:\s*,\s*\[object Object\])*\s*$/i.test(value);
}

function normalizeExperience(profile) {
  const list = [];
  const raw = Array.isArray(profile.experienceList) && (profile.careerRecordsVersion === 1 || profile.experienceList.length) ? profile.experienceList : profile.experience;
  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const role = [item.role, item.position, item.title]
        .map(value => documentField(value, 140))
        .find(value => value && !isObjectPlaceholder(value)) || "";
      const organization = documentField(item.organization || item.company || item.employer || "", 140);
      const employmentType = cleanStr(item.employmentType || item.type || "", 40);
      const location = cleanStr(item.location || "", 100);
      const startDate = cleanStr(item.startDate || item.dates || "", 40);
      const current = Boolean(item.current || item.isCurrent || item.currentlyWorking || /present|current/i.test(String(item.endDate || "")));
      const endDate = current ? "Present" : cleanStr(item.endDate || "", 40);
      const detailBullets = splitBullets(item.bullets);
      const bullets = [
        ...splitBullets(item.responsibilities),
        ...splitBullets(item.achievements),
        ...(detailBullets.length ? detailBullets : [...splitBullets(item.summary), ...splitBullets(item.description)])
      ];
      const technologies = splitCommaList(item.technologies || item.tech);
      if (!role && !organization && bullets.length === 0) return;
      list.push({
        id: cleanStr(item.id || `exp_${idx + 1}`, 64),
        role,
        organization,
        employmentType,
        location,
        startDate,
        endDate,
        current,
        bullets: Array.from(new Set(bullets)),
        technologies,
        selected: item.selected !== false
      });
    });
    return list;
  }

  if (typeof raw === "string" && raw.trim()) {
    if (/\[object\s+Object\]/i.test(raw)) return list;
    const blocks = raw.replace(/\r\n/g, "\n").split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
    blocks.forEach((blk, idx) => {
      const lines = blk.split("\n").map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) return;
      const header = documentField(lines[0], 400);
      if (!header) return;
      const bulletLines = lines.slice(1).map(l => cleanStr(l.replace(/^[\-\*•]\s*/, ""), 400)).filter(Boolean);
      const dateMatch = header.match(/((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)?\s*\d{4}\s*(?:--|–|-|to)\s*(?:present|current|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)?\s*\d{4}))$/i);
      const dateStr = dateMatch ? dateMatch[1].trim() : "";
      const titlePart = dateMatch ? header.slice(0, dateMatch.index).trim() : header;
      let role = titlePart;
      let organization = "";
      const sepMatch = titlePart.match(/^(.+?)\s+(?:--|–|-|@|at)\s+(.+)$/i);
      if (sepMatch) {
        role = cleanStr(sepMatch[1], 140);
        organization = cleanStr(sepMatch[2], 140);
      }
      const empType = /\b(intern|internship)\b/i.test(role) ? "Internship" : /\bfreelance\b/i.test(role) ? "Freelance" : "";
      list.push({
        id: `exp_txt_${idx + 1}`,
        role,
        organization,
        employmentType: empType,
        location: "",
        startDate: dateStr,
        endDate: "",
        current: /present|current/i.test(dateStr),
        bullets: bulletLines,
        technologies: [],
        selected: true
      });
    });
  }
  return list;
}

function normalizeProjects(profile) {
  const list = [];
  const raw = (Array.isArray(profile.projectsList) && (profile.careerRecordsVersion === 1 || profile.projectsList.length))
    ? profile.projectsList
    : ((Array.isArray(profile.projects) && profile.projects.length)
        ? profile.projects
        : (typeof profile.projects === "string" && profile.projects.trim() ? profile.projects : profile.projectsList));
  if (typeof raw === "string" && /\[object\s+Object\]/i.test(raw)) return list;
  if (Array.isArray(raw)) {
    raw.forEach((p, idx) => {
      if (!p) return;
      if (typeof p === "string") {
        const name = documentField(p, 160);
        if (name) list.push({ id: `proj_${idx + 1}`, name, description: "", bullets: [], technologies: [], githubUrl: "", liveUrl: "", duration: "", teamType: "", selected: true });
        return;
      }
      if (typeof p === "object") {
        const name = documentField(p.name || p.title || "", 160);
        const description = cleanStr(p.description || "", 500);
        const suppliedBullets = splitBullets(p.bullets);
        const summaryBullets = splitBullets(p.summary);
        const bullets = suppliedBullets.length ? suppliedBullets : [
          ...([p.responsibilities, p.features, p.outcomes].map(splitBullets).find(items => items.length > 0) || summaryBullets),
          ...(summaryBullets.length ? [] : splitBullets(p.description))
        ];
        const technologies = splitCommaList(p.technologies || p.tech || p.stack);
        const githubUrl = sanitizeUrl(p.githubUrl || p.repoUrl || p.github || "");
        const liveUrl = sanitizeUrl(p.liveUrl || p.demoUrl || p.url || p.link || "");
        if (!name && bullets.length === 0) return;
        list.push({
          id: cleanStr(p.id || `proj_${idx + 1}`, 64),
          name: name || `Project ${idx + 1}`,
          description,
          bullets: Array.from(new Set(bullets)),
          technologies,
          githubUrl,
          liveUrl,
          duration: cleanStr(p.duration || "", 40),
          teamType: cleanStr(p.teamType || "", 40),
          selected: p.selected !== false
        });
      }
    });
  } else if (typeof raw === "string" && raw.trim()) {
    const blocks = raw.replace(/\r\n/g, "\n").split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
    blocks.forEach((blk, idx) => {
      const lines = blk.split("\n").map(l => l.trim()).filter(Boolean);
      const name = cleanStr(lines[0].replace(/^[\-\*•\d\.\)]\s*/, ""), 160);
      const bullets = lines.slice(1).map(l => cleanStr(l.replace(/^[\-\*•]\s*/, ""), 400)).filter(Boolean);
      if (name) {
        list.push({ id: `proj_txt_${idx + 1}`, name, description: "", bullets, technologies: [], githubUrl: "", liveUrl: "", duration: "", teamType: "", selected: true });
      }
    });
  }
  return list;
}

function isNonCertNoise(str) {
  const s = cleanStr(str, 200);
  if (!s || /\[object\s+Object\]/i.test(s)) return true;
  if (/^(additional\s+information|certifications?|skills?|projects?|experience|education|summary|languages?|achievements?|references?)\s*:?$/i.test(s)) return true;
  if (/\b(open\s+to\s+relocat|willing\s+to\s+relocat|rotational\s+shift|notice\s+period|available\s+immediately|immediate\s+joiner)\b/i.test(s)) return true;
  return false;
}

function normalizeCertifications(profile) {
  const raw = (Array.isArray(profile.certificationsList) && profile.certificationsList.length) ? profile.certificationsList : profile.certifications;
  const list = [];
  if (Array.isArray(raw)) {
    raw.forEach((c, idx) => {
      if (!c) return;
      if (typeof c === "string") {
        const name = cleanStr(c, 180);
        if (name && !isNonCertNoise(name)) list.push({ id: `cert_${idx + 1}`, name, issuer: "", issueDate: "", expiryDate: "", credentialId: "", credentialUrl: "", selected: true });
        return;
      }
      if (typeof c === "object") {
        const name = cleanStr(c.name || c.title || c.certification || c.label || "", 180);
        const issuer = cleanStr(c.issuer || c.organization || c.authority || "", 140);
        const issueDate = cleanStr(c.issueDate || c.date || c.year || "", 40);
        const expiryDate = cleanStr(c.expiryDate || "", 40);
        const credentialId = cleanStr(c.credentialId || c.idNumber || "", 80);
        const credentialUrl = sanitizeUrl(c.credentialUrl || c.url || "");
        if ((!name && !issuer) || isNonCertNoise(name || issuer)) return;
        list.push({
          id: cleanStr(c.id || `cert_${idx + 1}`, 64),
          name: name || issuer,
          issuer: name ? issuer : "",
          issueDate,
          expiryDate,
          credentialId,
          credentialUrl,
          selected: c.selected !== false
        });
      }
    });
  } else if (typeof raw === "string" && raw.trim()) {
    raw.split(/\n|;/).map(s => cleanStr(s, 180)).filter(s => s && !isNonCertNoise(s)).forEach((name, idx) => {
      list.push({ id: `cert_txt_${idx + 1}`, name, issuer: "", issueDate: "", expiryDate: "", credentialId: "", credentialUrl: "", selected: true });
    });
  }
  return list;
}

function normalizeLanguages(profile) {
  const raw = profile.languages;
  const list = [];
  if (Array.isArray(raw)) {
    raw.forEach(l => {
      if (!l) return;
      if (typeof l === "string") {
        const name = cleanStr(l, 60);
        if (name) list.push({ name, proficiency: "" });
      } else if (typeof l === "object") {
        const name = cleanStr(l.name || l.language || "", 60);
        const proficiency = cleanStr(l.proficiency || l.level || "", 60);
        if (name) list.push({ name, proficiency });
      }
    });
  } else if (typeof raw === "string" && raw.trim()) {
    raw.split(/[,;\n]+/).map(s => cleanStr(s, 80)).filter(Boolean).forEach(entry => {
      const m = entry.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (m) list.push({ name: cleanStr(m[1], 60), proficiency: cleanStr(m[2], 60) });
      else list.push({ name: entry, proficiency: "" });
    });
  }
  return list;
}

function classifyCareerLevel(normalized, userOverride = "") {
  const override = cleanStr(userOverride, 40).toLowerCase();
  const nonInternIntervals = [];
  let internshipCount = 0;
  let freelanceCount = 0;

  for (const exp of (normalized.experience || [])) {
    if (exp.selected === false) continue;
    const typeLower = `${exp.employmentType || ""} ${exp.role || ""}`.toLowerCase();
    if (/\b(intern|internship|trainee|apprentice|apprenticeship)\b/.test(typeLower)) {
      internshipCount++;
      continue;
    }
    if (/\bfreelance\b/.test(typeLower)) freelanceCount++;
    const s = parseMonthYearToMonths(exp.startDate);
    const e = parseMonthYearToMonths(exp.endDate) ?? (exp.current ? parseMonthYearToMonths("Present") : null);
    if (s !== null && e !== null && e >= s) {
      nonInternIntervals.push([s, Math.max(s + 1, e)]);
    }
  }

  // Merge overlapping employment intervals so concurrent roles are never double-counted
  nonInternIntervals.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const iv of nonInternIntervals) {
    if (!merged.length || iv[0] > merged[merged.length - 1][1]) merged.push([...iv]);
    else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
  }
  const totalProfessionalMonths = merged.reduce((acc, [s, e]) => acc + (e - s), 0);

  let recommendedLevel = "fresher";
  let reason = "No full-time post-graduation professional employment detected.";
  if (totalProfessionalMonths >= 24) {
    recommendedLevel = "experienced";
    reason = `Detected ~${Math.round(totalProfessionalMonths / 12)} year(s) of non-overlapping professional experience.`;
  } else if (totalProfessionalMonths >= 6) {
    recommendedLevel = "early_career";
    reason = `Detected ${totalProfessionalMonths} months of professional experience.`;
  } else if ((normalized.education || []).some(e => e.pursuing)) {
    recommendedLevel = "student";
    reason = internshipCount > 0 ? `Current student with ${internshipCount} internship(s).` : "Currently pursuing education.";
  } else if (internshipCount > 0 || freelanceCount > 0) {
    recommendedLevel = "fresher";
    reason = `Fresher profile with ${internshipCount} internship(s) and ${freelanceCount} freelance entry(s).`;
  }

  const effectiveLevel = override || recommendedLevel;
  const careerVariant = (effectiveLevel === "experienced" || effectiveLevel === "early_career" || effectiveLevel === "career_switcher" || effectiveLevel === "returning")
    ? (totalProfessionalMonths >= 12 || override === "experienced" ? "experienced" : "fresher")
    : "fresher";

  return {
    recommendedLevel,
    effectiveLevel,
    careerVariant,
    totalProfessionalMonths,
    internshipCount,
    reason
  };
}

function routeTemplate({ designFamily = "classic", careerVariant = "fresher", explicitTemplateId = "" }) {
  const exp = cleanStr(explicitTemplateId, 16).toUpperCase();
  if (exp && Object.hasOwn(TEMPLATE_REGISTRY, exp)) {
    return TEMPLATE_REGISTRY[exp];
  }
  const fam = cleanStr(designFamily, 24).toLowerCase();
  const isExp = careerVariant === "experienced";
  if (fam === "modern") return isExp ? TEMPLATE_REGISTRY.E02 : TEMPLATE_REGISTRY.F02;
  if (fam === "technical") return isExp ? TEMPLATE_REGISTRY.E03 : TEMPLATE_REGISTRY.F03;
  return isExp ? TEMPLATE_REGISTRY.E01 : TEMPLATE_REGISTRY.F01;
}

function buildDeterministicSummary(profile, experience, education, skillGroups) {
  const existing = cleanMultiline(profile.summary || profile.objective || "", 1200);
  if (existing) return existing;
  const role = cleanStr(profile.targetRole || (typeof profile.targetRoles === "string" ? profile.targetRoles.split(",")[0] : "") || profile.headline || "", 100);
  const topSkills = skillGroups.flatMap(g => g.items).slice(0, 5);
  const topEdu = education[0];
  const parts = [];
  if (role) parts.push(`${role} candidate`);
  else if (topEdu && topEdu.degree) parts.push(topEdu.pursuing ? `Currently pursuing ${topEdu.degree}` : `Education includes ${topEdu.degree}`);
  if (experience.length > 0 && experience[0].role) {
    parts.push(`with experience as ${experience[0].role}${experience[0].organization ? ` at ${experience[0].organization}` : ""}`);
  }
  if (topSkills.length > 0) {
    parts.push(`with listed skills in ${topSkills.join(", ")}`);
  }
  return parts.length > 0 ? `${parts.join(" ")}.` : "";
}

function normalizeProfileToResume(rawProfile = {}, draftOverrides = {}, config = {}) {
  const safeProfile = {};
  if (rawProfile && typeof rawProfile === "object") {
    for (const [k, v] of Object.entries(rawProfile)) {
      if (!SENSITIVE_FIELDS.has(k)) safeProfile[k] = v;
    }
  }
  const overrides = (draftOverrides && typeof draftOverrides === "object") ? draftOverrides : {};

  const fullName = cleanStr(overrides.fullName ?? (safeProfile.fullName || safeProfile.name || `${cleanStr(safeProfile.firstName, 60)} ${cleanStr(safeProfile.lastName, 60)}`.trim()), 120);
  const email = cleanStr(overrides.email ?? safeProfile.email, 160);
  const phoneCode = cleanStr(overrides.phoneCode || safeProfile.phoneCode || "", 12);
  const rawPhone = cleanStr(overrides.phone ?? safeProfile.phone, 32);
  const phone = rawPhone ? (phoneCode && !rawPhone.startsWith("+") ? `${phoneCode}-${rawPhone}` : rawPhone) : "";
  const locationParts = [cleanStr(safeProfile.city, 60), cleanStr(safeProfile.state, 60), cleanStr(safeProfile.country, 60)].filter(Boolean);
  const location = cleanStr(overrides.location ?? (locationParts.join(", ") || safeProfile.location || safeProfile.currentLocation), 120);

  const links = [];
  const linkedinUrl = sanitizeUrl(overrides.linkedinUrl ?? (safeProfile.linkedin || safeProfile.linkedinUrl || safeProfile.linkedInUrl || ""));
  if (linkedinUrl) links.push({ type: "linkedin", label: "LinkedIn", url: linkedinUrl });
  const githubUrl = sanitizeUrl(overrides.githubUrl ?? (safeProfile.github || safeProfile.githubUrl || ""));
  if (githubUrl) links.push({ type: "github", label: "GitHub", url: githubUrl });
  const rawPortfolio = sanitizeUrl(overrides.portfolioUrl ?? (safeProfile.portfolio || safeProfile.portfolioUrl || safeProfile.website || ""));
  const isBareWebmail = /^https?:\/\/(?:www\.)?(?:gmail\.com|yahoo\.com|outlook\.com|hotmail\.com|icloud\.com|proton\.me|protonmail\.com)\/?$/i.test(rawPortfolio);
  const portfolioUrl = isBareWebmail ? "" : rawPortfolio;
  if (portfolioUrl) links.push({ type: "portfolio", label: "Portfolio", url: portfolioUrl });

  const eduSource = (Array.isArray(safeProfile.education) && safeProfile.education.length)
    ? safeProfile.education
    : ((Array.isArray(safeProfile.educationEntries) && safeProfile.educationEntries.length) ? safeProfile.educationEntries : null);
  const education = Array.isArray(overrides.education)
    ? normalizeEducation({ education: overrides.education })
    : (eduSource ? normalizeEducation({ ...safeProfile, education: eduSource }) : normalizeEducation(safeProfile));
  for (const row of education) row.degree = row.degree
    .replace(/^(SSC|SSLC)\s*\(Class 10\)\s*\(\1\)$/i, "$1 (Class 10)")
    .replace(/^(HSC|PUC)\s*\(Class 12\)\s*\(\1\)$/i, "$1 (Class 12)");
  let experience = normalizeExperience(safeProfile);
  if (Array.isArray(overrides.experience) || typeof overrides.experience === "string") {
    const draftExperience = normalizeExperience({ experience: overrides.experience });
    const containsPlaceholder = Array.isArray(overrides.experience)
      ? overrides.experience.some(item => isObjectPlaceholder(item?.role || item?.position || item?.title || item))
      : isObjectPlaceholder(overrides.experience);
    if (draftExperience.length || !containsPlaceholder) experience = draftExperience;
  }
  const projects = Array.isArray(overrides.projects) || typeof overrides.projects === "string"
    ? normalizeProjects({ projects: overrides.projects })
    : normalizeProjects(safeProfile);
  const skillInput = overrides.skills !== undefined
    ? overrides.skills
    : ((Array.isArray(safeProfile.skillsList) && safeProfile.skillsList.length) ? safeProfile.skillsList : safeProfile.skills);
  const skillGroups = categorizeSkills(skillInput, overrides.skillGroups ??
    (overrides.skills === undefined ? safeProfile.skillGroups : undefined));
  const certifications = Array.isArray(overrides.certifications) ? normalizeCertifications({ certifications: overrides.certifications }) : normalizeCertifications(safeProfile);
  const languages = overrides.languages !== undefined ? normalizeLanguages({ languages: overrides.languages }) : normalizeLanguages(safeProfile);
  const achievements = splitBullets(overrides.achievements ?? safeProfile.achievements);

  const additionalInformation = [];
  if (Array.isArray(overrides.additionalInformation)) {
    overrides.additionalInformation.forEach(a => {
      const s = cleanStr(a, 240);
      if (/^immediately days notice period\.?$/i.test(s)) additionalInformation.push("Available immediately.");
      else if (s) additionalInformation.push(s);
    });
  } else {
    if (safeProfile.willingToRelocate === true || String(safeProfile.willingToRelocate).toLowerCase() === "yes") {
      additionalInformation.push("Open to relocation.");
    }
    const rawNp = cleanStr(safeProfile.noticePeriod || safeProfile.noticePeriodDays || "", 80);
    if (rawNp) {
      if (/^(immediately|immediate|0\s*days?)$/i.test(rawNp)) {
        additionalInformation.push("Available immediately.");
      } else {
        const np = /^\d+$/.test(rawNp) ? `${rawNp} days` : rawNp;
        additionalInformation.push(`Notice period: ${np}`);
      }
    }
    const extraNotes = splitBullets(overrides.additional || safeProfile.additionalInformation || "");
    extraNotes.forEach(n => additionalInformation.push(n));
  }

  const targetRole = cleanStr(config.targetRole ?? overrides.targetRole ?? (typeof safeProfile.targetRoles === "string" ? safeProfile.targetRoles.split(",")[0] : ""), 120);
  const headline = cleanStr(overrides.headline ?? (safeProfile.headline || targetRole), 140);
  const selectedForDocument = (key, entries) =>
    overrides.sectionVisibility?.[key] === false || (overrides.sectionOrder?.length && !overrides.sectionOrder.includes(key)) ?
      [] : entries.filter(entry => entry.selected !== false);
  const summary = overrides.summary !== undefined
    ? cleanMultiline(overrides.summary, 1500)
    : buildDeterministicSummary({ ...safeProfile, targetRole },
      selectedForDocument("experience", experience), selectedForDocument("education", education), selectedForDocument("skills", skillGroups));

  const customSections = overrides.customSections ?? safeProfile.customSections;
  const baseNormalized = {
    schemaVersion: 1,
    contact: { fullName, email, phone, location, links, headerMetadata: cleanMultiline(overrides.headerMetadata, 240).split("\n").filter(Boolean).slice(0, 4) },
    professional: { headline, summary, targetRole, careerLevel: "", experienceCategory: cleanStr(overrides.experienceCategory, 32) },
    education,
    experience,
    projects,
    skillGroups,
    certifications,
    achievements,
    languages,
    additionalInformation: Array.from(new Set(additionalInformation)),
    customSections: Array.isArray(customSections)
      ? customSections.slice(0, 12).map((cs, i) => ({
          id: cleanStr(cs?.id || `custom_${i + 1}`, 64),
          title: cleanStr(cs?.title || cs?.name || "Custom Section", 80),
          paragraphs: cleanMultiline(cs?.paragraphs || cs?.description || "", 1500),
          items: splitBullets(cs?.items || cs?.bullets || []),
          selected: cs?.selected !== false
        })).filter(cs => cs.title && (cs.paragraphs || cs.items.length > 0))
      : [],
    layout: (overrides.layout && typeof overrides.layout === "object") ? { ...overrides.layout } : {},
    manualPageBreaks: (overrides.manualPageBreaks && typeof overrides.manualPageBreaks === "object") ? { ...overrides.manualPageBreaks } : {},
    sectionOrder: Array.isArray(overrides.sectionOrder) ? [...overrides.sectionOrder] : [],
    sectionVisibility: (overrides.sectionVisibility && typeof overrides.sectionVisibility === "object") ? overrides.sectionVisibility : {},
    templateId: ""
  };

  const careerInfo = classifyCareerLevel({
    ...baseNormalized,
    experience: baseNormalized.sectionVisibility.experience === false ? [] : experience,
    education: baseNormalized.sectionVisibility.education === false ? [] : education.filter(entry => entry.selected !== false)
  }, config.careerLevel || overrides.careerLevel);
  const template = routeTemplate({
    designFamily: config.designFamily,
    careerVariant: careerInfo.careerVariant,
    explicitTemplateId: config.templateId || overrides.templateId
  });

  baseNormalized.professional.careerLevel = careerInfo.effectiveLevel;
  baseNormalized.professional.careerClassification = careerInfo;
  baseNormalized.templateId = template.id;
  baseNormalized.sectionOrder = [...new Set(baseNormalized.sectionOrder)];
  if (baseNormalized.sectionOrder.length === 0) {
    baseNormalized.sectionOrder = [...template.defaultSectionOrder];
  }
  if (!baseNormalized.sectionOrder.includes("achievements")) {
    const additionalIndex = baseNormalized.sectionOrder.indexOf("additional");
    baseNormalized.sectionOrder.splice(additionalIndex < 0 ? baseNormalized.sectionOrder.length : additionalIndex, 0, "achievements");
  }
  // Ensure any enabled custom sections are appended to sectionOrder if not already listed
  for (const cs of baseNormalized.customSections) {
    if (!baseNormalized.sectionOrder.includes(cs.id)) {
      baseNormalized.sectionOrder.push(cs.id);
    }
  }
  return baseNormalized;
}

const SAFE_ACCENT_PALETTE = new Set(["#000000", "#243B53", "#0F4C81", "#1E3A8A", "#065F46", "#374151"]);

function clampNum(val, min, max, fallback) {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

const resumeLayoutFlow = typeof module === "object" && module.exports
  ? require("./resume-layout-flow") : globalThis.JobXApplyResumeLayoutFlow;

function computeAdaptiveLayout(normalized, tpl, layoutOverrides = null) {
  const ov = layoutOverrides && Object.keys(layoutOverrides).length ? layoutOverrides : normalized.layout || {};
  const scrollVisible = key => normalized.sectionVisibility?.[key] !== false &&
    (!normalized.sectionOrder?.length || normalized.sectionOrder.includes(key));
  const rows = key => scrollVisible(key) ? (normalized[key] || []).filter(item => item.selected !== false) : [];
  const exps = rows("experience"), projs = rows("projects"), certs = rows("certifications");
  const professional = tpl.collection === "professional";
  const manualLayout = Boolean(ov.manualLayout);
  const densityMode = ["compact", "balanced", "comfortable"].includes(ov.density) ? ov.density : "balanced";
  const common = {
    fontFamily: ["sans", "serif"].includes(ov.fontFamily) ? ov.fontFamily : tpl.typography.fontFamily,
    nameSizePt: clampNum(ov.nameSizePt, 17, 24, professional ? 24 : 19),
    headlineSizePt: clampNum(ov.headlineSizePt, 9.5, 12, 10.2),
    contactSizePt: clampNum(ov.contactSizePt, 8.8, 10.5, professional ? 9.5 : 9.2),
    marginIn: clampNum(ov.marginIn, 0.50, 0.85, tpl.margins.leftIn),
    verticalMarginIn: clampNum(ov.verticalMarginIn ?? ov.marginIn, 0.47, 0.85, professional ? tpl.margins.topIn : 0.55),
    headerAlign: ["left", "center"].includes(ov.headerAlign) ? ov.headerAlign : tpl.headerAlign,
    sectionRule: typeof ov.sectionRule === "boolean" ? ov.sectionRule : tpl.sectionRule,
    bulletStyle: ["disc", "circle", "square", "none"].includes(ov.bulletStyle) ? ov.bulletStyle : "disc",
    accentColor: SAFE_ACCENT_PALETTE.has(ov.accentColor) ? ov.accentColor : tpl.headingColor,
    pageSize: ov.pageSize === "LETTER" ? "LETTER" : "A4",
    density: densityMode,
    autoFit: ov.autoFit !== false,
    manualLayout
  };

  const make = ([body, heading, line, section, entry, bullet]) => ({
    ...common,
    bodySizePt: clampNum(ov.bodySizePt, 9.5, 12, body),
    headingSizePt: clampNum(ov.headingSizePt, professional ? 10.5 : 11, 13, heading),
    lineHeight: clampNum(ov.lineHeight, 1.10, 1.45, line),
    sectionSpacingPt: clampNum(ov.sectionSpacingPt, 6, 14, section),
    entrySpacingPt: clampNum(ov.entrySpacingPt, professional ? 1 : 3, 9, entry),
    bulletGapPt: clampNum(ov.bulletGapPt, 0, 4, bullet),
    headingGapPt: clampNum(ov.headingGapPt, 3, 8, 4.5),
    headerGapPt: clampNum(ov.headerGapPt, 3, 14, 6)
  });
  const measure = values => {
    const layout = make(values);
    const flow = resumeLayoutFlow.renderPass(normalized, tpl, layout, true);
    return { layout, flow, utilization: flow.pages.reduce((sum, page) => sum + page.usedPt, 0) / (flow.PAGE_H * flow.pages.length) };
  };

  const moderate = professional ? [10.8, 10.5, 1.2222, 7, 2, 1.3] : [10.8, 12, 1.32, 10, 6, 2];
  const dense = professional ? [10.25, 10.5, 1.2, 7, 1, 0.8] : [10.25, 11.7, 1.25, 8, 4.5, 1];
  const compact = [10, 11.5, 1.20, 7, 4, 0.5];
  const sparse = professional ? [11, 10.5, 1.28, 8, 3, 1.3] : [11.5, 13, 1.38, 12, 7, 2.5];
  const comfortable = [11, 12.2, 1.36, 11, 7, 2.5];
  let chosen = measure(densityMode === "compact" ? dense : densityMode === "comfortable" ? comfortable : moderate);
  let densityClass = "moderate";
  if (!manualLayout && common.autoFit) {
    if (chosen.flow.pages.length === 1 && chosen.utilization < 0.43 && densityMode !== "compact") {
      const candidate = measure(sparse);
      if (candidate.flow.pages.length === 1) { chosen = candidate; densityClass = "sparse"; }
    } else if (chosen.flow.pages.length > 1) {
      const denser = measure(dense);
      const last = chosen.flow.pages[chosen.flow.pages.length - 1];
      if (denser.flow.pages.length < chosen.flow.pages.length && (densityMode === "compact" || last.usedPt < 175)) {
        chosen = denser;
        densityClass = "dense";
      }
      const trailing = chosen.flow.pages[chosen.flow.pages.length - 1];
      if (chosen.flow.pages.length > 1 && trailing.usedPt < 105 && !Object.values(normalized.manualPageBreaks || {}).some(Boolean)) {
        const tighter = measure(compact);
        if (tighter.flow.pages.length < chosen.flow.pages.length) { chosen = tighter; densityClass = "dense"; }
      }
    }
  }
  const { layout, flow, utilization } = chosen;
  const estimatedPages = flow.pages.length;
  if (estimatedPages > 1) densityClass = "multi-page";
  else if (densityMode === "compact") densityClass = "dense";
  const utilizationPct = Math.round(utilization * 100);
  const sparseGuidance = [];
  if (exps.length === 0) {
    if (projs.length === 0) sparseGuidance.push({ section: "projects", label: "Academic Projects", message: "Add academic or personal projects to demonstrate applied skills." });
    if (certs.length === 0) sparseGuidance.push({ section: "certifications", label: "Certifications", message: "Add verified certifications or coursework." });
    if (!(normalized.languages || []).length) sparseGuidance.push({ section: "additional", label: "Languages", message: "Add spoken languages or volunteer/leadership experience." });
  }

  return { layout, densityClass, estimatedPages, utilizationPct, sparseGuidance };
}

function analyzeTargetRoleRelevance(normalized, targetRole = "", jdText = "", mode = "comprehensive") {
  const roleTokens = cleanStr(targetRole, 120).toLowerCase().split(/\W+/).filter(w => w.length > 2);
  const jdTokens = cleanStr(jdText, 4000).toLowerCase().split(/\W+/).filter(w => w.length > 2);
  const keywords = new Set([...roleTokens, ...jdTokens]);

  const scoreText = (txt) => {
    if (keywords.size === 0) return 1;
    const low = String(txt || "").toLowerCase();
    let hits = 0;
    for (const kw of keywords) if (low.includes(kw)) hits++;
    return hits;
  };

  const recommendedExclusions = [];
  if (mode === "targeted" && keywords.size > 0) {
    (normalized.projects || []).forEach(p => {
      const s = scoreText(`${p.name} ${p.description} ${(p.technologies || []).join(" ")} ${(p.bullets || []).join(" ")}`);
      if (s === 0) recommendedExclusions.push({ section: "projects", id: p.id, title: p.name, reason: "No direct keyword overlap with target role/JD" });
    });
  }
  return {
    mode,
    targetRole: cleanStr(targetRole, 120),
    keywordCount: keywords.size,
    recommendedExclusions
  };
}

function validateNormalizedResume(normalized) {
  const warnings = [];
  if (!normalized.contact.fullName) warnings.push({ code: "MISSING_NAME", message: "Full name is missing." });
  if (!normalized.contact.email) warnings.push({ code: "MISSING_EMAIL", message: "Email address is missing." });
  if (normalized.education.length === 0 && normalized.experience.length === 0 && normalized.projects.length === 0) {
    warnings.push({ code: "EMPTY_CONTENT", message: "Add at least education, experience, or a project before exporting." });
  }
  return { valid: warnings.filter(w => w.code === "MISSING_NAME").length === 0, warnings };
}

function escHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeLatex(str) {
  if (!str) return "";
  const escape = {
    "\\": "\\textbackslash{}", "^": "\\textasciicircum{}", "~": "\\textasciitilde{}",
    "<": "\\textless{}", ">": "\\textgreater{}", "\n": " "
  };
  return String(str)
    .replace(/[\u2600-\u27BF]|[\u{1F300}-\u{1FAFF}]/gu, "")
    .replace(/[\\&%$#_{}^~<>\n]/g, char => escape[char] ?? "\\" + char);
}

function renderResumeHtml(normalized, templateId) {
  const tpl = routeTemplate({ explicitTemplateId: templateId || normalized.templateId });
  const { layout } = computeAdaptiveLayout(normalized, tpl);
  const fontStack = layout.fontFamily === "sans"
    ? (tpl.collection === 'professional' ? 'Helvetica, Arial, sans-serif' : "'Inter', 'Helvetica Neue', Arial, sans-serif")
    : "'Georgia', 'Times New Roman', Times, serif";
  const align = layout.headerAlign === "left" ? "left" : "center";
  const headerMetadata = tpl.splitHeader && align === "left" ? normalized.contact.headerMetadata || [] : [];
  const headingStyle = `font-size:${layout.headingSizePt}pt;font-weight:700;color:${layout.accentColor};margin:${layout.sectionSpacingPt}pt 0 ${layout.headingGapPt}pt;break-after:avoid;${tpl.sectionUppercase ? "text-transform:uppercase;letter-spacing:0.4pt;" : ""}${layout.sectionRule ? `border-bottom:${tpl.collection === "professional" ? "0.45pt solid #D0D2D4" : `1px solid ${layout.accentColor}`};padding-bottom:2pt;` : ""}`;
  const htmlBullet = text => tpl.collection === "professional"
    ? resumeLayoutFlow.evidenceParts(text).map((part, index) => index % 2 ? `<strong>${escHtml(part)}</strong>` : escHtml(part)).join("")
    : escHtml(text);
  const bulletListCss = layout.bulletStyle === "none" ? "list-style-type:none;padding-left:0;" : `list-style-type:${layout.bulletStyle};padding-left:14pt;`;
  const pageBreaks = normalized.manualPageBreaks || {};

  const contactParts = [];
  if (normalized.contact.email) {
    contactParts.push(`<a href="mailto:${escHtml(normalized.contact.email)}" style="color:#000;text-decoration:none;">${escHtml(normalized.contact.email)}</a>`);
  }
  if (normalized.contact.phone) contactParts.push(escHtml(normalized.contact.phone));
  if (normalized.contact.location) contactParts.push(escHtml(normalized.contact.location));
  for (const link of (normalized.contact.links || [])) {
    contactParts.push(`<a href="${escHtml(link.url)}" target="_blank" rel="noopener" style="color:#000;text-decoration:none;">${escHtml(({ linkedin: "LinkedIn", github: "GitHub", portfolio: "Portfolio" })[link.type] || link.label)}</a>`);
  }

  const vis = normalized.sectionVisibility || {};
  const sections = [];
  const customById = new Map((normalized.customSections || []).map(cs => [cs.id, cs]));

  const renderSection = (key) => {
    if (vis[key] === false) return "";
    const breakStyle = pageBreaks[key] ? "page-break-before:always;border-top:1px dashed #cbd5e1;padding-top:6pt;" : "";
    if (key === "summary" && normalized.professional.summary) {
      return `<section class="jxa-sec" style="${breakStyle}">${tpl.collection === "professional" ? "" : `<h2 style="${headingStyle}">Summary</h2>`}<p style="margin:0;line-height:${layout.lineHeight};">${escHtml(normalized.professional.summary)}</p></section>`;
    }
    if (key === "education") {
      const edus = normalized.education.filter(e => e.selected !== false);
      if (!edus.length) return "";
      const rows = edus.map(e => {
        const dt = resumeLayoutFlow.educationDate(e);
        return `<div style="margin-bottom:${layout.entrySpacingPt}pt;">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12pt;">
            <strong style="font-weight:700;">${escHtml(e.degree)}</strong>
            ${dt ? `<span style="flex-shrink:0;white-space:nowrap;">${escHtml(dt)}</span>` : ""}
          </div>
          ${(e.institution || e.board || e.grade) ? `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:12pt;">
            <span>${escHtml([e.institution, e.board].filter(Boolean).join(" | "))}</span>
            ${e.grade ? `<span style="flex-shrink:0;white-space:nowrap;">${escHtml(e.grade)}</span>` : ""}
          </div>` : ""}
          ${e.achievements.length ? `<ul style="margin:2pt 0;${bulletListCss}">${e.achievements.map(item => `<li>${escHtml(item)}</li>`).join("")}</ul>` : ""}
        </div>`;
      }).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">Education</h2>${rows}</section>`;
    }
    if (key === "experience") {
      const exps = normalized.experience.filter(e => e.selected !== false);
      if (!exps.length) return "";
      const rows = exps.map(e => {
        const title = [e.role, e.organization].filter(Boolean).join(" \u2013 ") + (e.employmentType && !String(e.role).toLowerCase().includes(e.employmentType.toLowerCase()) ? ` (${e.employmentType})` : "");
        const dt = formatDateRange(e.startDate, e.endDate, e.current);
        const bullets = (e.bullets || []).length ? `<ul style="margin:2pt 0 ${layout.entrySpacingPt}pt;${bulletListCss}">${e.bullets.map(b => `<li style="margin-bottom:${layout.bulletGapPt}pt;">${htmlBullet(b)}</li>`).join("")}</ul>` : "";
        return `<div style="margin-bottom:${layout.entrySpacingPt}pt;">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12pt;">
            <strong style="font-weight:700;">${escHtml(title)}</strong>
            ${dt ? `<span style="flex-shrink:0;white-space:nowrap;">${escHtml(dt)}</span>` : ""}
          </div>
          ${bullets}
        </div>`;
      }).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">${escHtml(tpl.sectionTitles?.experience || "Experience")}</h2>${rows}</section>`;
    }
    if (key === "projects") {
      const projs = normalized.projects.filter(p => p.selected !== false);
      if (!projs.length) return "";
      const items = projs.map(p => {
        const links = resumeLayoutFlow.projectLinks(p);
        const linkHtml = links.map(link => `<a href="${escHtml(link.url)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline;">${link.label}</a>`).join(" &nbsp;|&nbsp; ");
        const stack = (p.technologies || []).join(", ");
        const sub = (p.bullets || []).length ? `<ul style="margin:0;${bulletListCss}">${p.bullets.map(b => `<li style="margin-bottom:${layout.bulletGapPt}pt;">${htmlBullet(b)}</li>`).join("")}</ul>` : "";
        return `<div style="margin-bottom:${layout.entrySpacingPt}pt;">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10pt;break-after:avoid;">
            <strong>${escHtml(p.name)}</strong>
            ${p.duration ? `<span style="flex-shrink:0">${escHtml(p.duration)}</span>` : ""}
          </div>
          ${linkHtml ? `<div style="font-size:${layout.bodySizePt - 0.5}pt;break-after:avoid;">${linkHtml}</div>` : ""}
          ${stack ? `<div style="color:#404040;font-size:${layout.bodySizePt - 0.5}pt;break-after:avoid;">${escHtml(stack)}</div>` : ""}
          ${sub}
        </div>`;
      }).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">${escHtml(tpl.sectionTitles?.projects || "Projects")}</h2>${items}</section>`;
    }
    if (key === "skills") {
      const groups = (normalized.skillGroups || []).filter(g => g.items && g.items.length > 0);
      if (!groups.length) return "";
      if (groups.length === 1 && groups[0].category === "Skills") {
        return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">${escHtml(tpl.sectionTitles?.skills || "Skills")}</h2><p style="margin:0;line-height:${layout.lineHeight};">${escHtml(groups[0].items.join(", "))}</p></section>`;
      }
      const items = groups.map(g => `<div style="margin-bottom:2pt;"><strong>${escHtml(g.category)}:</strong> ${escHtml(g.items.join(", "))}</div>`).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">${escHtml(tpl.sectionTitles?.skills || "Skills")}</h2>${items}</section>`;
    }
    if (key === "certifications") {
      const certs = (normalized.certifications || []).filter(c => c.selected !== false);
      if (!certs.length) return "";
      const items = certs.map(c => {
        const text = [c.name, c.issuer, c.issueDate].filter(Boolean).join(" \u2013 ");
        return `<li style="margin-bottom:2pt;">${c.credentialUrl ? `<a href="${escHtml(c.credentialUrl)}" target="_blank" rel="noopener" style="color:#000;">${escHtml(text)}</a>` : escHtml(text)}</li>`;
      }).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">Certifications</h2><ul style="margin:0;${bulletListCss}">${items}</ul></section>`;
    }
    if (key === "achievements" && (normalized.achievements || []).length > 0) {
      const items = normalized.achievements.map(a => `<li style="margin-bottom:2pt;">${escHtml(a)}</li>`).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">${escHtml(tpl.sectionTitles?.achievements || "Achievements")}</h2><ul style="margin:0;${bulletListCss}">${items}</ul></section>`;
    }
    if (key === "additional" && (normalized.additionalInformation || []).length > 0) {
      const items = normalized.additionalInformation.map(a => `<li style="margin-bottom:2pt;">${escHtml(a)}</li>`).join("");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">Additional Information</h2><ul style="margin:0;${bulletListCss}">${items}</ul></section>`;
    }
    if (key === "languages" && (normalized.languages || []).length > 0) {
      const line = normalized.languages.map(l => l.proficiency ? `${l.name} (${l.proficiency})` : l.name).join(", ");
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">Languages</h2><p style="margin:0;line-height:${layout.lineHeight};">${escHtml(line)}</p></section>`;
    }
    if (customById.has(key)) {
      const cs = customById.get(key);
      if (cs.selected === false || (!cs.paragraphs && !(cs.items || []).length)) return "";
      const paraHtml = cs.paragraphs ? `<p style="margin:0 0 3pt;line-height:${layout.lineHeight};">${escHtml(cs.paragraphs)}</p>` : "";
      const listHtml = (cs.items || []).length ? `<ul style="margin:0;${bulletListCss}">${cs.items.map(it => `<li style="margin-bottom:2pt;">${escHtml(it)}</li>`).join("")}</ul>` : "";
      return `<section class="jxa-sec" style="${breakStyle}"><h2 style="${headingStyle}">${escHtml(cs.title)}</h2>${paraHtml}${listHtml}</section>`;
    }
    return "";
  };

  for (const key of (normalized.sectionOrder || tpl.defaultSectionOrder)) {
    const html = renderSection(key);
    if (html) sections.push(html);
  }

  const pageW = layout.pageSize === "LETTER" ? "215.9mm" : "210mm";
  const pageH = layout.pageSize === "LETTER" ? "279.4mm" : "297mm";
  return `<div class="jxa-resume-doc" data-template="${escHtml(tpl.id)}" style="width:${pageW};min-height:${pageH};box-sizing:border-box;padding:${layout.verticalMarginIn}in ${layout.marginIn}in;background:#ffffff;color:${tpl.collection === "professional" ? "#292929" : "#000000"};font-family:${fontStack};font-size:${layout.bodySizePt}pt;line-height:${layout.lineHeight};overflow-wrap:anywhere;">
    <header style="text-align:${align};margin-bottom:${layout.headerGapPt}pt;${headerMetadata.length ? "display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:12pt;" : ""}">
      <div>
      <h1 style="margin:0;font-size:${layout.nameSizePt}pt;font-weight:700;color:${tpl.collection === "professional" ? layout.accentColor : "#000000"};line-height:1.2;">${escHtml(normalized.contact.fullName)}</h1>
      ${(tpl.showHeadline && normalized.professional.headline) ? `<div style="font-size:${layout.headlineSizePt}pt;color:#222222;margin-top:2pt;">${escHtml(normalized.professional.headline)}</div>` : ""}
      ${contactParts.length ? `<div style="font-size:${layout.contactSizePt}pt;margin-top:4pt;line-height:1.35;word-break:break-word;">${contactParts.join(" &nbsp;|&nbsp; ")}</div>` : ""}
      </div>
      ${headerMetadata.length ? `<div style="font-size:${layout.contactSizePt}pt;color:#626262">${headerMetadata.map(line => `<div>${escHtml(line)}</div>`).join("")}</div>` : ""}
    </header>
    ${sections.join("\n")}
  </div>`;
}

function renderResumeLatex(normalized, templateId) {
  const tpl = routeTemplate({ explicitTemplateId: templateId || normalized.templateId });
  const { layout } = computeAdaptiveLayout(normalized, tpl, normalized.layout);
  const paper = layout.pageSize === "LETTER" ? "letterpaper" : "a4paper";
  const baseline = (layout.bodySizePt * layout.lineHeight).toFixed(2);
  const headerSize = Math.max(9, layout.contactSizePt);
  const latexBullet = text => tpl.collection === "professional"
    ? resumeLayoutFlow.evidenceParts(text).map((part, index) => index % 2 ? `\\textbf{${escapeLatex(part)}}` : escapeLatex(part)).join("")
    : escapeLatex(text);
  const sectionStyle = `\\fontsize{${layout.headingSizePt}}{${layout.headingSizePt + layout.headingGapPt}}\\selectfont\\bfseries`;
  const lines = [
    `\\documentclass[${paper},10pt]{article}`,
    `\\usepackage[${paper},hmargin=${layout.marginIn}in,vmargin=${layout.verticalMarginIn}in]{geometry}`,
    "\\usepackage[T1]{fontenc}", "\\usepackage{titlesec}", "\\usepackage{enumitem}", "\\usepackage{hyperref}",
    "\\usepackage{tabularx}", "\\usepackage{needspace}", "\\usepackage{xcolor}", "\\setlength{\\parindent}{0pt}",
    `\\definecolor{heading}{HTML}{${layout.accentColor.slice(1)}}`,
    `\\titleformat{\\section}{${sectionStyle}\\color{heading}}{}{0em}{${tpl.sectionUppercase ? "\\MakeUppercase" : ""}}[${layout.sectionRule ? "\\titlerule" : ""}]`,
    `\\titlespacing*{\\section}{0pt}{${layout.sectionSpacingPt}pt}{${layout.headingGapPt}pt}`,
    `\\setlist[itemize]{leftmargin=0.15in,itemsep=${layout.bulletGapPt}pt,topsep=0pt${layout.bulletStyle === "none" ? ",label={}" : ""}}`
  ];
  if (layout.fontFamily === "sans") lines.push(tpl.collection === "professional" ? "\\usepackage{helvet}" : "\\usepackage{lmodern}", "\\renewcommand{\\familydefault}{\\sfdefault}");
  lines.push("\\begin{document}", `\\fontsize{${layout.bodySizePt}}{${baseline}}\\selectfont`);
  const alignEnv = layout.headerAlign === "left" ? "flushleft" : "center";
  const headerMetadata = tpl.splitHeader && alignEnv === "flushleft" ? normalized.contact.headerMetadata || [] : [];
  lines.push(`\\begin{${alignEnv}}`);
  if (headerMetadata.length) lines.push("\\begin{minipage}[t]{.59\\linewidth}\\raggedright");
  if (normalized.contact.fullName) lines.push(`  {\\fontsize{${layout.nameSizePt}}{${layout.nameSizePt * 1.2}}\\selectfont\\textbf{${escapeLatex(normalized.contact.fullName)}}}\\[4pt]`);
  if (tpl.showHeadline && normalized.professional.headline) {
    lines.push(`  {\\fontsize{${layout.headlineSizePt}}{${layout.headlineSizePt * 1.2}}\\selectfont ${escapeLatex(normalized.professional.headline)}}\\[4pt]`);
  }
  const cParts = [];
  if (normalized.contact.email) cParts.push(`\\href{mailto:${escapeLatex(normalized.contact.email)}}{${escapeLatex(normalized.contact.email)}}`);
  if (normalized.contact.phone) cParts.push(escapeLatex(normalized.contact.phone));
  if (normalized.contact.location) cParts.push(escapeLatex(normalized.contact.location));
  (normalized.contact.links || []).forEach(l => cParts.push(`\\href{${escapeLatex(l.url)}}{${escapeLatex(l.label)}}`));
  if (cParts.length) lines.push(`  {\\fontsize{${headerSize}}{${headerSize * 1.35}}\\selectfont ${cParts.join(" \\,|\\, ")}\\par}`);
  if (headerMetadata.length) {
    lines.push("\\end{minipage}\\hfill\\begin{minipage}[t]{.38\\linewidth}\\raggedright",
      `{\\color[HTML]{626262}\\fontsize{${headerSize}}{${headerSize * 1.25}}\\selectfont ${headerMetadata.map(escapeLatex).join("\\par ")}\\par}`,
      "\\end{minipage}");
  }
  lines.push(`\\end{${alignEnv}}`, `\\vspace{${layout.headerGapPt}pt}`);

  const vis = normalized.sectionVisibility || {};
  for (const key of (normalized.sectionOrder || tpl.defaultSectionOrder)) {
    if (vis[key] === false) continue;
    if (normalized.manualPageBreaks?.[key]) lines.push("\\newpage");
    if (key === "summary" && normalized.professional.summary) {
      if (tpl.collection !== "professional") lines.push("\\section*{Summary}");
      lines.push(escapeLatex(normalized.professional.summary) + "\\par");
    } else if (key === "education") {
      const edus = normalized.education.filter(e => e.selected !== false);
      if (edus.length) {
        lines.push("\\section*{Education}");
        edus.forEach(e => {
          lines.push("\\Needspace{3\\baselineskip}", "\\begin{tabularx}{\\linewidth}{X r}");
          const dt = resumeLayoutFlow.educationDate(e);
          lines.push(`\\textbf{${escapeLatex(e.degree)}} & ${escapeLatex(dt)} \\\\`);
          lines.push(`\\textnormal{${escapeLatex([e.institution, e.board].filter(Boolean).join(" | "))}} & ${escapeLatex(e.grade)} \\\\`);
          for (const achievement of e.achievements) {
            lines.push(`\\textbullet{} ${escapeLatex(achievement)} & \\\\`);
          }
          lines.push("\\end{tabularx}", `\\addvspace{${layout.entrySpacingPt}pt}`);
        });
      }
    } else if (key === "experience") {
      const exps = normalized.experience.filter(e => e.selected !== false);
      if (exps.length) {
        lines.push(`\\section*{${escapeLatex(tpl.sectionTitles?.experience || "Experience")}}`);
        exps.forEach(e => {
          const title = [e.role, e.organization].filter(Boolean).join(" -- ");
          const dt = formatDateRange(e.startDate, e.endDate, e.current);
          lines.push("\\Needspace{3\\baselineskip}", "\\begin{tabularx}{\\linewidth}{X r}", `\\textbf{${escapeLatex(title)}} & ${escapeLatex(dt)} \\\\`, "\\end{tabularx}");
          if ((e.bullets || []).length) {
            lines.push("\\begin{itemize}");
            e.bullets.forEach(b => lines.push(`  \\item ${latexBullet(b)}`));
            lines.push("\\end{itemize}");
          }
        });
      }
    } else if (key === "projects") {
      const projs = normalized.projects.filter(p => p.selected !== false);
      if (projs.length) {
        lines.push(`\\section*{${escapeLatex(tpl.sectionTitles?.projects || "Projects")}}`);
        projs.forEach(p => {
          const links = resumeLayoutFlow.projectLinks(p);
          const stack = (p.technologies || []).join(", ");
          lines.push("\\Needspace{3\\baselineskip}",
            `\\textbf{${escapeLatex(p.name)}}${p.duration ? ` \\hfill ${escapeLatex(p.duration)}` : ""}\\par`);
          if (links.length) lines.push(links.map(link => `\\href{${escapeLatex(link.url)}}{${link.label}}`).join(" \\,|\\, ") + "\\par");
          if (stack) lines.push(`{\\small ${escapeLatex(stack)}}\\par`);
          if ((p.bullets || []).length) {
            lines.push("\\begin{itemize}");
            p.bullets.forEach(b => lines.push(`  \\item ${latexBullet(b)}`));
            lines.push("\\end{itemize}");
          }
          lines.push(`\\addvspace{${layout.entrySpacingPt}pt}`);
        });
      }
    } else if (key === "skills" && (normalized.skillGroups || []).length) {
      const groups = normalized.skillGroups.filter(g => g.items && g.items.length > 0);
      if (groups.length === 1 && groups[0].category === "Skills") {
        lines.push(`\\section*{${escapeLatex(tpl.sectionTitles?.skills || "Skills")}}`, escapeLatex(groups[0].items.join(", ")));
      } else if (groups.length) {
        lines.push(`\\section*{${escapeLatex(tpl.sectionTitles?.skills || "Skills")}}`);
        groups.forEach(g => lines.push(`\\textbf{${escapeLatex(g.category)}:} ${escapeLatex(g.items.join(", "))}\\\\`));
      }
    } else if (key === "certifications" && (normalized.certifications || []).some(c => c.selected !== false)) {
      lines.push("\\section*{Certifications}", "\\begin{itemize}");
      normalized.certifications.filter(c => c.selected !== false).forEach(c => {
        const label = escapeLatex([c.name, c.issuer, c.issueDate].filter(Boolean).join(" -- "));
        lines.push(`  \\item ${c.credentialUrl ? `\\href{${escapeLatex(c.credentialUrl)}}{${label}}` : label}`);
      });
      lines.push("\\end{itemize}");
    } else if (key === "achievements" && (normalized.achievements || []).length) {
      lines.push(`\\section*{${escapeLatex(tpl.sectionTitles?.achievements || "Achievements")}}`, "\\begin{itemize}");
      normalized.achievements.forEach(achievement => lines.push("  \\item " + escapeLatex(achievement)));
      lines.push("\\end{itemize}");
    } else if (key === "additional" && (normalized.additionalInformation || []).length) {
      lines.push("\\section*{Additional Information}", "\\begin{itemize}");
      normalized.additionalInformation.forEach(a => lines.push(`  \\item ${escapeLatex(a)}`));
      lines.push("\\end{itemize}");
    } else if (key === "languages" && (normalized.languages || []).length) {
      lines.push("\\section*{Languages}", "\\begin{itemize}");
      const line = normalized.languages.map(l => l.proficiency ? `${l.name} (${l.proficiency})` : l.name).join(", ");
      lines.push(`  \\item ${escapeLatex(line)}`, "\\end{itemize}");
    } else {
      const cs = (normalized.customSections || []).find(c => c.id === key);
      if (cs && cs.selected !== false && (cs.paragraphs || (cs.items || []).length)) {
        lines.push(`\\section*{${escapeLatex(cs.title)}}`);
        if (cs.paragraphs) lines.push(escapeLatex(cs.paragraphs));
        if ((cs.items || []).length) {
          lines.push("\\begin{itemize}");
          cs.items.forEach(it => lines.push(`  \\item ${escapeLatex(it)}`));
          lines.push("\\end{itemize}");
        }
      }
    }
  }

  lines.push("\\end{document}");
  return lines.join("\n");
}

const _exports = {
  TEMPLATE_VERSION,
  TEMPLATE_REGISTRY,
  SENSITIVE_FIELDS,
  normalizeProfileToResume,
  computeAdaptiveLayout,
  classifyCareerLevel,
  routeTemplate,
  analyzeTargetRoleRelevance,
  validateNormalizedResume,
  renderResumeHtml,
  renderResumeLatex,
  recommendProfessionalTemplate,
  escapeLatex,
  escHtml,
  sanitizeUrl
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = _exports;
} else if (typeof window !== "undefined") {
  window.JobXApplyResumeEngine = _exports;
}
