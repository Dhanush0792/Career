const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const catalog = require("../frontend/assets/js/resume-roles");
const intelligence = require("../frontend/assets/js/resume-intelligence");
const engine = require("./resume-engine");

assert.equal(catalog.roles.length, 300);
assert.equal(catalog.categories.length, 25);
assert.equal(new Set(catalog.roles.map(role => role.id)).size, 300);
assert.equal(new Set(catalog.roles.map(role => role.title)).size, 300);
assert(catalog.roles.every(role => role.skills.length && role.prompt && catalog.categories.some(category => category.id === role.contentPackId)));
for (const [query, title] of [
  ["SDE", "Software Development Engineer"], ["Java Develper", "Java Developer"], ["SEO", "SEO Specialist"],
  ["HR", "HR Executive"], ["ECE", "Electronics Engineer"], ["QA", "Software Test Engineer"],
  ["Finance", "Financial Analyst"], ["BPO", "Customer Care Executive"]
]) assert(intelligence.search(query).some(role => role.title === title), query);
assert.equal(intelligence.resolve("QA"), null);
assert.equal(intelligence.resolve("SDE").title, "Software Development Engineer");
assert.equal(intelligence.resolve("Independent Conservation Researcher"), null);
const role = intelligence.resolve("Java Developer");
const profile = {
  fullName: "Synthetic Candidate", email: "fixture@example.org", skills: "JavaScript, PostgreSQL",
  education: [{ degree: "BSc", institution: "Example College" }],
  projects: [{ name: "Records Portal", bullets: ["Documented the project and added browser tests."] }]
};
const draft = { targetRole: role.title, summary: "My manual summary.", experienceCategory: "career_switcher" };
const normalized = engine.normalizeProfileToResume(profile, draft);
assert.equal(normalized.professional.experienceCategory, "career_switcher");
assert.equal(normalized.professional.summary, draft.summary);
assert.equal(intelligence.skillsFor(normalized, role).matching.length, 0);
assert(intelligence.skillsFor(normalized, role).recommended.includes("Java"));
for (const level of Object.keys(intelligence.levels)) {
  const alternatives = intelligence.summaries(normalized, role, level);
  assert(alternatives.length >= 2);
  assert(alternatives.every(x => !/spring boot|hibernate|leadership|years of experience|employee of/i.test(x.text)));
  const result = intelligence.assess(normalized, role, level);
  assert(result.score > 0 && result.score <= 100);
}
const sparseProfile = {
  fullName: "Synthetic Candidate", email: "fixture@example.org",
  summary: "Java developer with a foundation in software development.",
  skills: role.skills.join(", "),
  education: [{ degree: "BSc", institution: "Example College" }]
};
const sparse = intelligence.assess(engine.normalizeProfileToResume(sparseProfile), role, "fresher");
assert(sparse.score > 0 && sparse.score < 100);
assert(sparse.recommendations.some(x => x.field === "resume-add-project" && x.text.includes("Describe what you did")));
const withProject = intelligence.assess(engine.normalizeProfileToResume({
  ...sparseProfile, projects: [{ name: "Records Portal", bullets: ["Built a search form for local records."] }]
}), role, "fresher");
assert(withProject.score > sparse.score);
const noProfile = engine.normalizeProfileToResume({}, { targetRole: role.title });
assert.equal(intelligence.assess(noProfile, role, "fresher").score, null);
assert.deepEqual(intelligence.summaries(noProfile, role, "fresher"), []);
assert.equal(intelligence.assess(engine.normalizeProfileToResume({ skills: "Java" }), role, "fresher").score, null);
assert(!intelligence.assess(normalized, role, "fresher").recommendations.some(x => x.text.includes("employment")));
const hidden = engine.normalizeProfileToResume(profile, { ...draft, sectionVisibility: { summary: false, projects: false, skills: false, education: false } });
assert.equal(intelligence.assess(hidden, role, "fresher").status, "unavailable");
for (const templateId of Object.keys(engine.TEMPLATE_REGISTRY)) {
  const model = engine.normalizeProfileToResume(profile, draft, {templateId});
  assert(engine.renderResumeHtml(model, templateId).includes(draft.summary));
  assert(engine.renderResumeLatex(model, templateId).includes(draft.summary));
  assert(require("./resume-pdf").generateResumePdfBuffer(model, templateId).subarray(0,5).equals(Buffer.from("%PDF-")));
}
const t = performance.now();
for (let i = 0; i < 500; i++) {
  intelligence.search("Java Develper");
  intelligence.assess(normalized, role, "fresher");
  intelligence.summaries(normalized, role, "fresher");
}
console.log(`PASS: 300 roles, 25 categories, aliases, nine categories, evidence, scoring and six exports. Mean combined probe: ${((performance.now() - t) / 500).toFixed(2)} ms`);
