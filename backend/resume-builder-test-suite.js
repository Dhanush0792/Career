/**
 * JobXApply Resume Builder Comprehensive Verification Suite
 * Covers 20 synthetic profiles, all 6 templates (F01..E03), sensitive data exclusion,
 * zero demo leakage, XSS/LaTeX-injection safety, multi-page A4 PDF generation,
 * ATS text/link verification, and backend API/security/quota checks.
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");
const jwt = require("jsonwebtoken");

try {
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
} catch (e) {}

const resumeEngine = require("./resume-engine");
const resumePdf = require("./resume-pdf");

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) {
    console.log(`  [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${msg}`);
    failed++;
  }
}

function reqRaw(port, method, pathname, body = null, token = null, origin = null) {
  return new Promise((resolve, reject) => {
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (origin) headers.Origin = origin;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);
    const req = http.request({ hostname: "127.0.0.1", port, path: `/api${pathname}`, method, headers }, (res) => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(buf.toString("utf8")); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString("utf8"), json });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  console.log("======================================================");
  console.log("JOBXAPPLY RESUME BUILDER RECONSTRUCTION TEST SUITE");
  console.log("======================================================");

  // 1. Template Registry & Routing
  const tplIds = Object.keys(resumeEngine.TEMPLATE_REGISTRY);
  assert(tplIds.length === 16 && tplIds.slice(0, 6).join(",") === "F01,E01,F02,E02,F03,E03" && tplIds.slice(6).join(",") === "J01,J02,J03,J04,J05,J06,J07,J08,J09,J10", "Registry preserves all 6 legacy IDs and adds J01–J10");
  assert(resumeEngine.routeTemplate({ designFamily: "modern", careerVariant: "experienced" }).id === "E02", "Routes modern+experienced -> E02");
  assert(resumeEngine.routeTemplate({ designFamily: "technical", careerVariant: "fresher" }).id === "F03", "Routes technical+fresher -> F03");
  assert(resumeEngine.routeTemplate({ explicitTemplateId: "__proto__" }).id === "F01", "Prototype key __proto__ does not resolve as template");

  // 2. Complete Fresher Profile + Sensitive Exclusion + Object Certs + Class 10/12 + Links
  const fresherProfile = {
    fullName: "Priya Nair",
    email: "priya.nair@example.org",
    phoneCode: "+91",
    phone: "9876501234",
    city: "Kochi",
    country: "India",
    linkedin: "https://linkedin.com/in/priya-nair-dev",
    github: "https://github.com/priya-nair",
    portfolio: "https://priyanair.dev",
    headline: "Computer Science Graduate",
    eduGrad_degree: "B.Tech, Computer Science",
    eduGrad_college: "Cochin Tech University",
    eduGrad_year: "2022 - 2026",
    eduGrad_cgpa: "8.9",
    edu12_school: "St. Marys Junior College",
    edu12_board: "CBSE",
    edu12_year: "2022",
    edu12_cgpa: "92%",
    edu10_school: "National Public High School",
    edu10_board: "CBSE",
    edu10_year: "2020",
    edu10_cgpa: "9.6",
    experience: [
      { role: "Software Intern", organization: "Kochi Labs", employmentType: "Internship", startDate: "May 2025", endDate: "Jul 2025", bullets: ["Built REST endpoints."] }
    ],
    projects: [
      { name: "Campus Transit API", technologies: ["Java", "PostgreSQL"], liveUrl: "https://transit.example.org", bullets: ["Built schedule endpoints."] }
    ],
    skills: "Java, Python, React, PostgreSQL, Docker, Git, System Design",
    certifications: [
      { name: "Cloud Foundations", issuer: "AWS Academy", issueDate: "2025", credentialUrl: "https://cred.example.org/1" }
    ],
    languages: [{ name: "English", proficiency: "C1" }, { name: "Malayalam", proficiency: "Native" }],
    willingToRelocate: true,
    // Sensitive fields that MUST be excluded
    aadhaar: "1234-5678-9012",
    pan: "ABCDE1234F",
    dob: "2004-05-12",
    maritalStatus: "Single",
    currentSalary: "600000",
    expectedSalary: "900000",
    q_why_hire: "Private answer text"
  };

  const normFresher = resumeEngine.normalizeProfileToResume(fresherProfile, {}, { templateId: "F01" });
  assert(normFresher.education.some(e => e.level === "class10" && e.institution.includes("National Public High School")), "Class 10 education preserved");
  assert(normFresher.education.some(e => e.level === "undergraduate" && e.grade.includes("8.9")), "UG CGPA preserved");
  assert(normFresher.contact.links.some(l => l.type === "linkedin" && l.url.includes("priya-nair-dev")), "LinkedIn link preserved (not replaced)");
  assert(normFresher.contact.links.some(l => l.type === "github" && l.url.includes("priya-nair")), "GitHub link preserved");
  assert(normFresher.skillGroups.length >= 3, "Flat skills deterministically categorized into groups");
  assert(normFresher.professional.careerClassification.recommendedLevel === "fresher", "Internship-only profile classified as fresher");

  const htmlF01 = resumeEngine.renderResumeHtml(normFresher, "F01");
  const texF01 = resumeEngine.renderResumeLatex(normFresher, "F01");
  const pdfF01 = resumePdf.generateResumePdfBuffer(normFresher, "F01");
  const pdfF01Str = pdfF01.toString("latin1");

  assert(!htmlF01.includes("[object Object]") && !texF01.includes("[object Object]") && !pdfF01Str.includes("[object Object]"), "No [object Object] in HTML, LaTeX, or PDF");
  assert(!htmlF01.includes("Alex Morgan") && !pdfF01Str.includes("Alex Morgan"), "Zero demo data leakage into real resume");
  assert(!htmlF01.includes("1234-5678-9012") && !htmlF01.includes("ABCDE1234F") && !htmlF01.includes("Private answer text"), "Sensitive fields excluded from resume");
  assert(pdfF01Str.startsWith("%PDF-1.4") && pdfF01Str.includes("595.28 841.89"), "Valid A4 PDF 1.4 generated");
  assert(pdfF01Str.includes("mailto:priya.nair@example.org") && pdfF01Str.includes("linkedin.com/in/priya-nair-dev"), "Clickable mailto and LinkedIn URI annotations embedded in PDF");

  // 3. Non-technical role preservation (no "Software Engineer @" prefix!)
  const nonTechProfile = {
    fullName: "Rohan Verma",
    email: "rohan.verma@example.org",
    experience: [
      { role: "Listing Partner", organization: "Example Exchange", employmentType: "Freelance", startDate: "Jan 2022", endDate: "Dec 2024", bullets: ["Onboarded regional merchants."] }
    ],
    skills: "Vendor Onboarding, Excel, Client Relations"
  };
  const normNonTech = resumeEngine.normalizeProfileToResume(nonTechProfile, {}, { templateId: "E01" });
  const htmlNonTech = resumeEngine.renderResumeHtml(normNonTech, "E01");
  assert(htmlNonTech.includes("Listing Partner") && htmlNonTech.includes("Example Exchange") && !htmlNonTech.includes("Software Engineer"), "Actual non-tech role & org preserved without Software Engineer prefix");

  // 4. Overlapping employment periods not double-counted
  const overlapProfile = {
    fullName: "Overlap Tester",
    email: "overlap@example.org",
    experience: [
      { role: "Analyst", organization: "Co A", startDate: "Jan 2023", endDate: "Dec 2024" },
      { role: "Consultant", organization: "Co B", startDate: "Jun 2023", endDate: "Dec 2024" }
    ]
  };
  const normOverlap = resumeEngine.normalizeProfileToResume(overlapProfile, {}, {});
  assert(normOverlap.professional.careerClassification.totalProfessionalMonths === 23, `Overlapping experience merged cleanly (23 months, got ${normOverlap.professional.careerClassification.totalProfessionalMonths})`);

  // 5. 10+ projects & multi-page PDF pagination + XSS/LaTeX injection safety
  const longProfile = {
    fullName: "Multi Page <script>alert(1)</script> \\write18{id}",
    email: "multi@example.org",
    portfolio: "javascript:alert(1)",
    experience: Array.from({ length: 15 }, (_, i) => ({
      role: `Senior Engineer ${i + 1}`,
      organization: `Org ${i + 1}`,
      startDate: `Jan ${2010 + i}`,
      endDate: `Dec ${2010 + i}`,
      bullets: ["Designed distributed backend workflows and automated integration testing across microservices.", "Reduced database query latency through composite indexing and connection pooling."]
    })),
    projects: Array.from({ length: 10 }, (_, i) => ({
      name: `Project ${i + 1}`,
      technologies: ["Node.js", "PostgreSQL"],
      bullets: ["Implemented API and schema migrations."]
    }))
  };
  const normLong = resumeEngine.normalizeProfileToResume(longProfile, {}, { templateId: "E03" });
  const htmlLong = resumeEngine.renderResumeHtml(normLong, "E03");
  const texLong = resumeEngine.renderResumeLatex(normLong, "E03");
  const pdfLong = resumePdf.generateResumePdfBuffer(normLong, "E03").toString("latin1");
  assert(!htmlLong.includes("<script>") && normLong.contact.links.length === 0, "XSS script escaped and javascript: URL rejected");
  assert(!texLong.includes("\\write18{"), "LaTeX command injection escaped");
  assert(/\/Count\s+[2-9]/.test(pdfLong), "Long profile automatically paginates to multi-page PDF");

  // 6. Generate sample PDFs for all 6 templates (F01..E03).
  const sampleDir = process.env.JOBXAPPLY_RESUME_TEST_PDFS || fs.mkdtempSync(path.join(os.tmpdir(), "jxa-resume-pdfs-"));
  fs.mkdirSync(sampleDir, { recursive: true });
  for (const tid of tplIds) {
    const prof = tid.startsWith("E") ? { ...fresherProfile, experience: [{ role: "Backend Developer", organization: "Example Systems", employmentType: "Full-time", startDate: "Jul 2021", current: true, bullets: ["Designed REST APIs for account workflows.", "Reduced query latency by 25%."] }] } : fresherProfile;
    const n = resumeEngine.normalizeProfileToResume(prof, {}, { templateId: tid });
    const buf = resumePdf.generateResumePdfBuffer(n, tid);
    fs.writeFileSync(path.join(sampleDir, `${tid}.pdf`), buf);
    assert(buf.toString("latin1").startsWith("%PDF-1.4") && buf.length > 1000, `Generated valid sample PDF for ${tid} (${buf.length} bytes)`);
  }

  const recoveryProfile = {
    fullName: "Example Candidate",
    education: [{ degree: "BSc", grade: "8.83/10/10" }],
    experienceList: [{ role: "Developer", company: "Example Systems", bullets: [], description: "Maintained internal services." }],
    projectsList: [{ name: "Queue Monitor", bullets: [], description: "Built queue health reports." }],
    noticePeriodDays: "Immediately",
    skills: "HTML/CSS, Docker"
  };
  const legacyDraft = {
    experience: [{ role: "[object Object],[object Object]" }],
    projects: "Queue Monitor\nBuilt queue health reports.",
    additionalInformation: ["Immediately days notice period"],
    skills: "HTML/CSS, Docker"
  };
  for (const [label, draft] of [["fresh", {}], ["legacy", legacyDraft]]) {
    const profile = label === "fresh" ? recoveryProfile : {
      ...recoveryProfile, skillGroups: [{ category: "Domain & Professional", items: ["HTML/CSS"] }]
    };
    const normalized = resumeEngine.normalizeProfileToResume(profile, draft, { templateId: "F01" });
    const markers = ["Maintained internal services.", "Built queue health reports.", "8.83/10", "Available immediately."];
    const html = resumeEngine.renderResumeHtml(normalized, "F01");
    const latex = resumeEngine.renderResumeLatex(normalized, "F01");
    const pdf = resumePdf.generateResumePdfBuffer(normalized, "F01");
    assert(markers.every(marker => html.includes(marker) && latex.includes(marker) && pdf.includes(marker)),
      `${label} draft preserves recovered content in HTML, LaTeX and PDF`);
    assert(!/\[object Object\]|8\.83\/10\/10|Immediately days notice period/.test(html) &&
      normalized.skillGroups.some(group => group.category === "Frontend" && group.items.includes("HTML/CSS")) &&
      normalized.skillGroups.some(group => group.category === "Cloud & DevOps" && group.items.includes("Docker")),
      `${label} draft repairs invalid text and categorizes the supplied skills`);
    fs.writeFileSync(path.join(sampleDir, `recovery-${label}.pdf`), pdf);
  }
  const intentionallyEmpty = resumeEngine.normalizeProfileToResume(recoveryProfile, { experience: [], projects: [], skills: "" });
  assert(!intentionallyEmpty.experience.length && !intentionallyEmpty.projects.length && !intentionallyEmpty.skillGroups.length,
    "Explicitly cleared draft sections stay empty");
  const selectedAchievements = resumeEngine.normalizeProfileToResume({
    ...recoveryProfile,
    education: [{ degree: "BSc", achievements: ["Earned a research scholarship."] }],
    achievements: ["Presented a technical talk."]
  });
  const completeOutputs = [
    resumeEngine.renderResumeHtml(selectedAchievements),
    resumeEngine.renderResumeLatex(selectedAchievements),
    resumePdf.generateResumePdfBuffer(selectedAchievements).toString("latin1")
  ];
  assert(completeOutputs.every(output => output.includes("Earned a research scholarship.") && output.includes("Presented a technical talk.")),
    "Education and stand-alone achievements are visible in all three output formats");
  const unicodeDraft = resumeEngine.normalizeProfileToResume({ ...recoveryProfile, fullName: "\u0905\u0928\u0941" });
  let rejectedUnsupportedPdf = false;
  try {
    resumePdf.generateResumePdfBuffer(unicodeDraft);
  } catch (error) {
    rejectedUnsupportedPdf = error.code === "UNSUPPORTED_PDF_CHARACTERS";
  }
  assert(rejectedUnsupportedPdf && resumeEngine.renderResumeHtml(unicodeDraft).includes(unicodeDraft.contact.fullName),
    "A name outside the PDF font encoding stays intact in HTML and fails PDF export explicitly");
  console.log(`Sample PDFs: ${sampleDir}`);

  // 7. Backend HTTP API & Security Integration
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-res-test-"));
  const PORT = 8796;
  const jwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET || "resume_test_secret_123456";
  const srv = spawn(process.execPath, [path.join(__dirname, "sync-server.js")], {
    env: { ...process.env, PORT: String(PORT), NODE_ENV: "test", DATABASE_URL: "", JOBXAPPLY_DATA_DIR: tmpDir,
      JWT_SECRET: jwtSecret, SUPABASE_JWT_SECRET: jwtSecret, ALLOWED_EXTENSION_IDS: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
    stdio: ["ignore", "pipe", "pipe"]
  });

  try {
    for (let i = 0; i < 40; i++) {
      try { await reqRaw(PORT, "GET", "/health"); break; } catch (_) { await new Promise(r => setTimeout(r, 150)); }
    }
    const uid = `u_res_${Date.now()}`;
    const tok = jwt.sign({ sub: uid, email: "res@example.org", role: "authenticated", email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "google" } }, jwtSecret, { expiresIn: "1h" });

    const tRes = await reqRaw(PORT, "GET", "/resume/templates");
    assert(tRes.status === 200 && Array.isArray(tRes.json) && tRes.json.length === 16, "API GET /api/resume/templates returns all 16 templates");

    await reqRaw(PORT, "GET", "/profile", null, tok);
    const legalAcc = await reqRaw(PORT, "POST", "/legal/accept", { acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: true, analyticsOptIn: false }, tok);
    assert(legalAcc.status === 200, "POST /api/legal/accept succeeds for synthetic test user");
    const cleanSavedProfile = { ...fresherProfile };
    delete cleanSavedProfile.aadhaar;
    delete cleanSavedProfile.pan;
    delete cleanSavedProfile.q_why_hire;
    const usageBefore = await reqRaw(PORT, "GET", "/usage", null, tok);
    const saved = await reqRaw(PORT, "POST", "/profile", { profile: cleanSavedProfile, version: 1 }, tok);
    assert(saved.status === 200, `POST /api/profile saves the synthetic profile (HTTP ${saved.status})`);

    const normApi = await reqRaw(PORT, "POST", "/resume/normalize", { templateId: "F03" }, tok);
    const usageAfter = await reqRaw(PORT, "GET", "/usage", null, tok);
    assert(normApi.status === 200 && normApi.json?.normalized?.contact?.fullName === cleanSavedProfile.fullName &&
      normApi.json?.profileRevision === saved.json?.state?.updatedAt && usageBefore.status === 200 &&
      usageAfter.status === 200 && usageBefore.json?.usage?.resumeExports?.used === usageAfter.json?.usage?.resumeExports?.used,
      `POST /api/resume/normalize reads authoritative saved profile without deducting export quota (HTTP ${normApi.status}${normApi.json?.error ? `: ${normApi.json.error}` : ""})`);

    const normUnauth = await reqRaw(PORT, "POST", "/resume/normalize", { templateId: "F01" });
    assert(normUnauth.status === 401, "POST /api/resume/normalize rejects unauthenticated requests (401)");
    const normBadArr = await reqRaw(PORT, "POST", "/resume/normalize", [], tok);
    assert(normBadArr.status === 400, "POST /api/resume/normalize rejects non-object array payload (400)");

    const staleProfile = await reqRaw(PORT, "POST", "/profile", { profile: { ...cleanSavedProfile, fullName: "Stale client" }, expectedVersion: 0 }, tok);
    const unchangedProfile = await reqRaw(PORT, "GET", "/profile", null, tok);
    assert(staleProfile.status === 409 && unchangedProfile.json?.profile?.fullName === cleanSavedProfile.fullName,
      "POST /api/profile rejects a stale revision without replacing the saved profile");
    const invalidRecords = await reqRaw(PORT, "POST", "/profile", { profile: {
      ...cleanSavedProfile, careerRecordsVersion: 1, experienceList: [],
      projectsList: [{ id: "test-project", name: "Example", liveUrl: "file:///private" }]
    }, expectedVersion: saved.json.state.version }, tok);
    assert(invalidRecords.status === 400, "POST /api/profile validates versioned career records");

    const badProto = await reqRaw(PORT, "POST", "/resume/generate", { templateId: "constructor" }, tok);
    assert(badProto.status === 400, "POST /api/resume/generate rejects prototype property templateId");

    const restrictedTemplate = await reqRaw(PORT, "POST", "/resume/generate", { templateId: "F02", format: "pdf" }, tok);
    assert(restrictedTemplate.status === 403 && restrictedTemplate.json?.code === "FEATURE_REQUIRES_PRO", "Free account cannot export a Pro template directly");
    const restrictedLatex = await reqRaw(PORT, "POST", "/resume/generate", { templateId: "F01", format: "latex" }, tok);
    assert(restrictedLatex.status === 403 && restrictedLatex.json?.code === "FEATURE_REQUIRES_PRO", "Free account cannot export LaTeX directly");

    const pdfApi = await reqRaw(PORT, "POST", "/resume/generate", { templateId: "F01", format: "pdf", targetRole: "Backend Developer" }, tok);
    assert(pdfApi.status === 200 && pdfApi.headers["content-type"] === "application/pdf" && pdfApi.text.startsWith("%PDF-1.4"), "POST /api/resume/generate format=pdf returns genuine PDF binary");
    assert((pdfApi.headers["content-disposition"] || "").includes("Priya_Nair_Backend_Developer_Resume.pdf"), "PDF Content-Disposition uses sanitized user+role filename");

    const prevBypass = await reqRaw(PORT, "POST", "/resume/generate", { templateId: "F01", preview: true, data: { fullName: "Anon" } });
    assert(prevBypass.status === 200 && prevBypass.headers["x-jobxapply-preview"] === "truncated", "Preview mode remains truncated and cannot bypass export");

    const targeted = { templateId: "J03", format: "pdf", mode: "targeted",
      jdText: "Job Title: Backend Developer\nWe are hiring a full-time engineer. Responsibilities include building REST APIs. Requirements: Java or Python and PostgreSQL." };
    const websiteTargeted = await reqRaw(PORT, "POST", "/resume/generate", targeted, tok, "https://jobxapply.netlify.app");
    assert(websiteTargeted.status === 403, "Website origin cannot request an extension-only targeted export");

    const extensionAccount = jwt.sign({
      sub: "extension_resume_fixture", email: "extension-fixture@example.org", role: "authenticated",
      email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "google" }
    }, jwtSecret, { expiresIn: "1h" });
    const extensionOrigin = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    await reqRaw(PORT, "GET", "/profile", null, extensionAccount);
    await reqRaw(PORT, "POST", "/legal/accept", { acceptTerms: true, acceptPrivacy: true, ageConfirmed18Plus: true }, extensionAccount);
    const extensionProfile = { ...recoveryProfile, email: "extension-fixture@example.org", skills: "HTML/CSS, Docker, PostgreSQL" };
    const storedExtension = await reqRaw(PORT, "POST", "/profile", { profile: extensionProfile, version: 1 }, extensionAccount);
    assert(storedExtension.status === 200, "Synthetic extension profile saved");
    const invalidJd = await reqRaw(PORT, "POST", "/resume/generate", {
      ...targeted, jdText: "Ocean currents distribute heat around the planet and affect the habitat of fish and coral reefs."
    }, extensionAccount, extensionOrigin);
    assert(invalidJd.status === 400 && invalidJd.json?.code === "INVALID_JOB_DESCRIPTION", "Extension rejects an unrelated article before export");
    const validJd = await reqRaw(PORT, "POST", "/resume/generate", targeted, extensionAccount, extensionOrigin);
    assert(validJd.status === 200 && validJd.text.startsWith("%PDF-") && validJd.text.includes("PostgreSQL") &&
      !validJd.text.includes("(Python)"), "Extension-origin PDF uses the saved profile and does not add an unmet requirement");
    if (validJd.status === 200) fs.writeFileSync(path.join(sampleDir, "targeted-extension.pdf"), validJd.buf);
    const usage = await reqRaw(PORT, "GET", "/usage", null, extensionAccount);
    assert(usage.json?.usage?.tailoredResumeExports?.used === 1 && usage.json?.usage?.resumeExports?.used === 1,
      "Only successful targeted export consumes the nested and total allowances");
  } finally {
    srv.kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log("------------------------------------------------------");
  console.log(`RESUME BUILDER SUITE SUMMARY: TOTAL: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  if (failed > 0) process.exit(1);
}

run().catch(e => { console.error(e); process.exit(1); });
