import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { assessProfileMatch } from "../extension/profile-match.js";

const require = createRequire(import.meta.url);
globalThis.JXA_SkillTaxonomy = require("../frontend/assets/js/parsing/skill-taxonomy");
globalThis.JXA_JdParser = require("../frontend/assets/js/parsing/jd-parser");
globalThis.JXA_AtsAssessment = require("../frontend/assets/js/parsing/ats-assessment");

const now = new Date("2026-12-10T00:00:00Z");
const job = { title: "Software Development Engineer", description: `Job Title: Software Development Engineer
Location: Bengaluru, India
Experience: 3+ years
Required Qualifications
- Java and Spring Boot.
- Bachelor's degree in Electronics and Communication Engineering or Computer Science.
- Must be willing to relocate.
- Must join within 30 days.
- Visa sponsorship is not available.
Preferred Qualifications
- Docker.` };
const profile = {
  skills: ["Java", "Spring Boot"], city: "Bengaluru", country: "India", noticePeriodDays: 0,
  education: [{ degree: "B.Tech", specialization: "Electronics and Communication Engineering" }],
  experienceList: [{ role: "Software Engineer", startDate: "2024-01", endDate: "2024-12" }],
  willingToRelocate: true,
  workAuthorization: [{ country: "India", status: "Authorized", requireSponsorship: true }]
};
const assessment = assessProfileMatch(job, profile, now);
const rows = assessment.groups.flatMap(group => group.rows);
assert.ok(rows.some(item => item.label === "Java" && item.status === "meets"), JSON.stringify(rows));
assert.ok(rows.some(item => item.category === "education" && item.status === "meets"), JSON.stringify(rows));
assert.ok(assessment.conflicts.some(item => item.category === "experience"), JSON.stringify(rows));
assert.ok(assessment.conflicts.some(item => /sponsorship/.test(item.label)), JSON.stringify(rows));
assert.ok(rows.some(item => item.evidence === "Notice period: 0 days"), JSON.stringify(rows));
assert.ok(assessment.coverage > 0 && assessment.coverage <= 100);
const foreign = assessProfileMatch(job, { ...profile, workAuthorization: [{ country: "United States", requireSponsorship: false }] }, now);
assert.ok(foreign.unknown.some(item => /sponsorship/.test(item.label)));
assert.equal(foreign.score, null);
assert.equal(assessProfileMatch({ description: "Welcome to our careers website." }, {}, now).score, null);

const retail = assessProfileMatch({
  title: "Retail assistant",
  description: "Job Title: Retail assistant\nRequirements\n- Must be willing to travel.\n- Must join within 15 days."
}, { willingToTravel: true, noticePeriodDays: 30 }, now);
assert.equal(retail.score, 50);
assert.equal(retail.coverage, 100);
const remote = assessProfileMatch({
  title: "Retail assistant",
  description: "Job Title: Retail assistant\nRequirements\n- Must reside in the United Kingdom."
}, { country: "India" }, now);
assert.equal(remote.score, 0);
assert.equal(remote.conflicts[0].category, "location");
const pursuing = assessProfileMatch(job, {
  ...profile, education: [{ ...profile.education[0], pursuing: true }]
}, now);
assert.ok(pursuing.unknown.some(item => item.category === "education"));
console.log("PASS profile match: skills, education, experience, sponsorship scope, zero-day notice, sparse evidence and nontechnical job.");
