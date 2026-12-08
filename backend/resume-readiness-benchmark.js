"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const engine = require("./resume-engine");
const intelligence = require("../frontend/assets/js/resume-intelligence");
const readiness = require("../frontend/assets/js/resume-readiness");
const { generateResumePdfBuffer } = require("./resume-pdf");

const occupations = [
  ["Java Developer", "Java", "SQL", "catalog search tool", "the internal records team", "test cases"],
  ["Frontend Developer", "React", "HTML", "registration form", "event organizers", "keyboard navigation"],
  ["Data Analyst", "SQL", "Microsoft Excel", "reconciliation report", "the billing team", "source records"],
  ["Software Test Engineer", "Software Testing", "Selenium", "regression test suite", "release reviewers", "fixture results"],
  ["Digital Marketing Specialist", "SEO", "Google Analytics", "campaign report", "the content team", "search query data"],
  ["Customer Care Executive", "Customer Service", "Communication", "support workflow", "the help desk team", "ticket notes"],
  ["Financial Analyst", "Microsoft Excel", "Financial Analysis", "budget dashboard", "the finance team", "account balances"],
  ["HR Executive", "Recruitment", "Communication", "interview schedule", "hiring coordinators", "candidate availability"],
  ["Graphic Designer", "Adobe Photoshop", "Graphic Design", "campaign asset library", "the editorial team", "design specifications"],
  ["Business Analyst", "Business Analysis", "Microsoft Excel", "requirements document", "process owners", "interview notes"],
  ["SEO Specialist", "SEO", "Google Analytics", "site audit report", "the publishing team", "index coverage"],
  ["Electronics Engineer", "Embedded Systems", "C", "test fixture", "the lab team", "signal readings"]
];
const scenarios = [
  ["empty", "student"], ["contact-only", "fresher"], ["skills-only", "fresher"],
  ["student-coursework", "student"], ["internship", "internship"], ["project", "fresher"],
  ["experienced", "experienced"], ["freelance", "freelance"], ["career-switch", "career_switcher"],
  ["senior", "senior"], ["vocational", "vocational"], ["returning", "returning"]
];
const templates = ["F01", "F02", "F03", "E01", "E02", "E03"];
function fixture(occupation, scenario, id) {
  const [title, skill, tool, deliverable, audience, context] = occupation;
  const [kind, stage] = scenario;
  const contact = { fullName: "Example Candidate", email: "candidate@example.org" };
  const contributions = [
    `Built a ${deliverable} using ${skill} for ${audience}.`,
    `Documented the ${deliverable} using ${tool} and checked it against ${context}.`
  ];
  const education = [{ degree: stage === "vocational" ? "Vocational Certificate" : "Bachelor of Applied Studies", institution: "Example College", pursuing: stage === "student" }];
  const profile = { ...contact, education, skills: [skill, tool], summary: `I am pursuing ${title} roles and bring practical knowledge of ${skill} and ${tool}.` };
  const record = { role: title, organization: "Example Organization", employmentType: "Full-time", startDate: "Jan 2020", endDate: "Jan 2024", bullets: contributions };
  const project = { name: "Example Portfolio", bullets: contributions };
  if (kind === "empty") return { id, stage, title, profile: {} };
  if (kind === "contact-only") return { id, stage, title, profile: contact };
  if (kind === "skills-only") return { id, stage, title, profile: { ...profile, certifications: [{ name: "Example Credential" }] } };
  if (kind === "student-coursework") profile.customSections = [{ id: "coursework", title: "Relevant Coursework", items: contributions }];
  if (kind === "internship") profile.experience = [{ ...record, role: title + " Intern", employmentType: "Internship", startDate: "Jan 2024", endDate: "May 2024" }];
  if (kind === "project") profile.projects = [project];
  if (kind === "experienced") profile.experience = [record];
  if (kind === "freelance") profile.experience = [{ ...record, employmentType: "Freelance" }];
  if (kind === "career-switch") { profile.projects = [project]; profile.experience = [{ ...record, role: "Operations Assistant", bullets: ["Documented the handover checklist for the scheduling team."] }]; }
  if (kind === "senior") profile.experience = [{ ...record, role: "Lead " + title, startDate: "Jan 2014", bullets: [...contributions, "Mentored colleagues using the documented review workflow."] }];
  if (kind === "vocational") profile.customSections = [{ id: "training", title: "Training", items: contributions }];
  if (kind === "returning") profile.experience = [{ ...record, endDate: "Jan 2022" }];
  return { id, stage, title, profile };
}

function run(item, draft = {}, options) {
  const role = intelligence.resolve(item.title);
  const model = engine.normalizeProfileToResume(item.profile, { targetRole: item.title, ...draft });
  return readiness.assess(model, role, item.stage, options);
}
function score(result, id) { return result.breakdown.find(item => item.id === id).points; }

const profiles = occupations.flatMap((occupation, index) => scenarios.map((scenario, i) => ({
  ...fixture(occupation, scenario, `scenario-${index + 1}-${i + 1}`),
  split: index < 8 ? "development" : "held-out", template: templates[(index + i) % templates.length]
})));
assert.equal(profiles.length, 144);
const rows = [], times = [];
const byFamily = {};
let rankCorrect = 0;
for (let i = 0; i < profiles.length; i++) {
  const item = profiles[i];
  const t = performance.now();
  const assessment = run(item, { templateId: item.template });
  times.push(performance.now() - t);
  assert.deepEqual(assessment, run(item, { templateId: item.template }));
  rows.push({ id: item.id, split: item.split, stage: item.stage, profession: item.title, template: item.template,
    score: assessment.score, coverage: assessment.evaluationCoverage, evidencePoints: score(assessment, "evidence") });
  if (item.id.endsWith("-6")) {
    const sparse = run(profiles[i - 3]);
    const stronger = score(assessment, "evidence") > score(sparse, "evidence") && assessment.score > sparse.score;
    assert(stronger);
    rankCorrect += Number(stronger);
    const cohort = byFamily[item.split] ||= { correct: 0, total: 0 };
    cohort.correct += Number(stronger);
    cohort.total++;
  }
}
assert.equal(readiness.fieldState("", { selected: false }), "intentionally_excluded");
assert.equal(readiness.fieldState("Not applicable"), "explicitly_not_applicable");
assert.equal(readiness.fieldState("Candidate", { imported: true }), "imported_awaiting_review");
assert.equal(readiness.fieldState("Candidate", { suggested: true }), "unconfirmed_suggestion");
assert.equal(readiness.fieldState("Candidate", { confirmed: true }), "user_confirmed");
const base = profiles[5];
const original = run(base);
const model = engine.normalizeProfileToResume(base.profile, { targetRole: base.title });
const empty = run(base, { experience: [{ role: "", bullets: [] }], sectionOrder: ["summary", "education", "experience", "projects", "skills"] });
assert.equal(empty.score, original.score);
assert.equal(run(base, { skills: ["Java", "SQL", "Java", "SQL", "Java"] }).score, original.score);
assert.equal(score(run(base, { skills: ["Java", "SQL", "Surfing"] }), "role"), score(original, "role"));
assert.equal(score(run(base, { projects: [{ name: "Example Portfolio", bullets: base.profile.projects[0].bullets.map(bullet => bullet + " 300% 500 users") }] }), "evidence"), score(original, "evidence"));
assert.equal(score(run(base, { projects: [{ name: "Example Portfolio" }] }), "evidence"), 0);
assert.equal(score(run(base, { sectionVisibility: { projects: false } }), "evidence"), 0);
assert.equal(score(run(base, { sectionOrder: ["summary", "education", "skills"] }), "evidence"), 0);
assert.equal(score(run(base, { projects: [{ ...base.profile.projects[0], selected: false }] }), "evidence"), 0);
assert.equal(run(base, { fullName: "" }).individualChecks.find(check => check.id === "name").evaluationStatus, "FAIL");
assert.equal(run(profiles[2]).individualChecks.find(check => check.id === "application").evaluationStatus, "FAIL");
assert.equal(original.individualChecks.find(check => check.id === "text-recovery").evaluationStatus, "NOT_EVALUATED");
assert.equal(original.documentRevision, null);
assert.equal(run(base, {}, { documentRevision: 12 }).documentRevision, 12);
assert.deepEqual(readiness.compose(model, "fresher").sectionOrder.slice(0, 3), ["summary", "education", "projects"]);
assert(!engine.renderResumeHtml(engine.normalizeProfileToResume({ experience: "No Experience" })).includes(">Experience<"));
assert.equal(score(run(base, { templateId: "F01" }), "content"), score(run(base, { templateId: "E03" }), "content"));
const pdf = readiness.validateDocument(original.document, {
  text: [...original.document.headings, ...original.document.fragments].join("\n"),
  geometry: { outside: false, overlap: false, smallestBodyPt: 10 }
});
const clean = run(base, {}, { documentValidation: pdf });
const broken = run(base, {}, { documentValidation: { ...pdf, recovery: 0.5, bounds: 0 } });
assert(score(clean, "document") > score(broken, "document"));
assert(clean.score > original.score);
assert.equal(clean.status, "assessed");
const complete = run({ ...base, profile: {
  ...base.profile, skills: ["Java", "Spring Boot"],
  summary: "I am seeking Java developer roles where I can apply Java and Spring Boot to library tools.",
  projects: [{ name: "Library Dashboard", bullets: [
    "Built a records portal using Java for the library team.",
    "Documented a search service using Spring Boot for the library team."
  ] }]
} }, {}, { documentValidation: { recovery: 1, order: 1, bounds: 1, typography: 1, lostLinks: 0 } });
assert.equal(complete.score, 100);
assert.equal(complete.evaluationCoverage, 1);

assert.equal(readiness.validateDocument(original.document, { text: "" }).recovery, 0);
assert.equal(run({ ...base, profile: { ...base.profile, projects: [{ name: "Example", bullets: ["Built a Java portal for the finance team."] }] } }).evidence.skills.find(x => /java/i.test(x.label)).sources.length, 2);
const comparable = [run(fixture(occupations[0], scenarios[5], "tech")), run(fixture(occupations[5], scenarios[5], "non-tech"))];
assert.equal(score(comparable[0], "evidence"), score(comparable[1], "evidence"));

function groupStats(key) {
  const groups = Object.groupBy(rows, row => row[key]);
  return Object.fromEntries(Object.entries(groups).map(([name, group]) => {
    const values = group.map(row => row.score).filter(value => value !== null);
    return [name, { count: group.length, assessed: values.length, min: values.length ? Math.min(...values) : null,
      max: values.length ? Math.max(...values) : null, mean: values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)) : null }];
  }));
}
times.sort((a, b) => a - b);
const result = { algorithmVersion: readiness.algorithmVersion, sampleCount: rows.length,
  reference: "Internal directional rubric: described practical work should outrank the paired skills-only resume",
  pairwise: { correct: rankCorrect, total: occupations.length, bySplit: byFamily },
  timingMs: { median: +times[Math.floor(times.length * 0.5)].toFixed(3), p95: +times[Math.floor(times.length * 0.95)].toFixed(3) },
  byStage: groupStats("stage"), byProfession: groupStats("profession"), rows };
if (process.argv.includes("--write-results")) {
  fs.writeFileSync(path.join(__dirname, "../docs/ats-readiness-v2-benchmark.json"), JSON.stringify(result, null, 2) + "\n");
  fs.writeFileSync(path.join(__dirname, "../docs/ats-readiness-v2-scoring.json"), JSON.stringify({
    algorithmVersion: readiness.algorithmVersion, schemaVersion: 2, totalPoints: 100,
    statuses: ["PASS", "PARTIAL", "FAIL", "NOT_APPLICABLE", "UNKNOWN", "NOT_EVALUATED"],
    dimensions: readiness.spec.map(([id, name, checks]) => ({ id, name, checks: checks.map(([id, points, description, editorField]) => ({id, points, description, editorField})) })),
    computation: "Sum full precision earned points, divide by applicable maximum, multiply by 100 and round down. Unassessed applicable checks earn zero pending evaluation. Produce separate coverage and possible score."
  }, null, 2) + "\n");
}
const pdfDirectory = process.env.JXA_READINESS_PDF_DIR;
if (pdfDirectory) {
  fs.mkdirSync(pdfDirectory, { recursive: true });
  const examples = [profiles[2], profiles[5], profiles[3], profiles[4], profiles[65], profiles[66],
    profiles[54], profiles[6], profiles[8], profiles[7], profiles[9], profiles[18]];
  for (const [i, item] of examples.entries()) {
    const id = templates[i % templates.length];
    const profile = { ...item.profile };
    if (i === 11) profile.experience = Array.from({length: 14}, (_, j) => ({ role: "Frontend Developer", organization: `Example Organization ${j + 1}`, bullets: Array.from({length: 4}, (_, k) => `Built and documented form workflow ${k + 1} for service group ${j + 1} using React.`) }));
    const normalized = engine.normalizeProfileToResume(profile, { targetRole: item.title, templateId: id });
    const composed = readiness.compose(normalized, item.stage);
    normalized.sectionOrder = composed.sectionOrder;
    const bytes = generateResumePdfBuffer(normalized, id);
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
    fs.writeFileSync(path.join(pdfDirectory, `sample-${String(i + 1).padStart(2, "0")}-${id}.pdf`), bytes);
  }
}
console.log(JSON.stringify({ sampleCount: result.sampleCount, pairwise: result.pairwise, timingMs: result.timingMs }));
