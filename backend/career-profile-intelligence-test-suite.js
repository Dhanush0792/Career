"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const records = require("../frontend/assets/js/career-records");
const improvements = require("../frontend/assets/js/resume-improvements");
const engine = require("./resume-engine");
const readiness = require("../frontend/assets/js/resume-readiness");
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "jxa-career-test-"));
process.env.JOBXAPPLY_DATA_DIR = directory;
delete process.env.DATABASE_URL;
const db = require("./db");

(async () => {
  const start = performance.now();
  const legacy = { fullName: "Fixture", experience: "Original notes only", projects: "Do not discard.", projectsList: [{name: "Existing project", bullets: ["Built a fixture."]}] };
  assert.equal(records.legacyNotes(legacy, "experience"), "Original notes only");
  const first = records.read(legacy, "projectsList");
  assert.equal(first[0].name, "Existing project");
  assert.deepEqual(first, records.read(legacy, "projectsList"));
  assert.equal(engine.normalizeProfileToResume({...legacy, careerRecordsVersion: 1, experienceList: [], projectsList: []}).projects.length, 0);
  const structured = {careerRecordsVersion: 1,
    experienceList: [
      { id: "role_a", role: "Assistant", organization: "Fixture Org", employmentType: "Full-time", startDate: "2020-01", endDate: "2022-01" },
      { id: "role_b", role: "Intern", employmentType: "Internship", startDate: "2021-01", endDate: "2021-06" },
      { id: "role_c", role: "Freelancer" }
    ],
    projectsList: [{ id: "project_a", name: "Fixture project", liveUrl: "https://example.org" }] };
  assert.deepEqual(records.validate(structured), []);
  const months = records.experienceSummary(structured.experienceList);
  assert.equal(months.months, 24);
  assert.equal(months.byType.internship, 5);
  assert.equal(months.undated, 1);
  assert(records.validate({...structured, projectsList: [{id: "bad", name: "Fixture", liveUrl: "file:///private"}]}).length);
  assert(records.validate({...structured, experienceList: [structured.experienceList[0], structured.experienceList[0]]}).length);
  assert(records.validate({...structured, experienceList: [{...structured.experienceList[0], endDate: "2019-01"}]}).length);
  const userId = "fixture-user";
  const snapshot = { version: 1, profiles: { default: { ...legacy, ...structured } }, activeProfileId: "default" };
  assert(await db.saveProfile(userId, snapshot, 0));
  const updates = await Promise.all([db.saveProfile(userId, {...snapshot, version: 2, origin: "first"}, 1),
    db.saveProfile(userId, {...snapshot, version: 2, origin: "second"}, 1)]);
  assert.deepEqual(updates, [true, false]);
  assert.equal((await db.getProfile(userId)).origin, "first");
  assert.equal(await db.getProfile("other-fixture-user"), null);

  const changes = improvements.safeChanges([{field: "bullets", section: "projects", record: "p", value: " One item  \nOne item\nSecond item", kind: "lines"}], 7);
  assert.equal(changes[0].replacement, "One item\nSecond item");
  assert(improvements.checkChanges(changes, 7, () => changes[0].current).ok);
  assert.equal(improvements.checkChanges(changes, 8, () => changes[0].current).status, "outdated");
  assert.equal(improvements.checkChanges(changes, 7, () => "changed").status, "conflicting");
  const model = engine.normalizeProfileToResume({...structured, fullName: "Example Candidate", email: "fixture@example.org",
    summary: "Saved report effort cost €85."});
  const pdf = readiness.validateDocument(readiness.documentSnapshot(model), { text: "Summary\nSaved report effort cost EUR 85." });
  assert(pdf.missingFragments.some(item => item.record === "project_a"));
  assert(!pdf.missingFragments.some(item => item.section === "summary"));
  console.log(`PASS structured records, exact edits, PDF recovery and atomic profile revision checks (${Math.round(performance.now() - start)} ms).`);
})().catch(error => { console.error(error); process.exitCode = 1; });
