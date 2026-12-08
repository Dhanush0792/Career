"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { parseResume } = require("../frontend/assets/js/parsing/resume-parser");
const { parseJobDescription } = require("../frontend/assets/js/parsing/jd-parser");
const { assess } = require("../frontend/assets/js/parsing/ats-assessment");

const resumeText = `Sample Applicant
sample@example.test
Summary
Software graduate with Java and SQL skills.
Education
B.Tech
Electronics and Communication Engineering
Example College
Experience
Cloud Intern | Example Company | Jan 2024 - Jun 2024
• Observed Microsoft Azure deployments during training.
• Tested APIs using sample requests.
Projects
Inventory Demo
• Built a Java search tool for catalog records.
• Wrote a query to validate sample data.
Skills
Java, JavaScript, SQL, OOP, Data Structures, Azure
Certifications
• Linux Course
Languages
• English`;

const sde = `**Job Title:** Software Development Engineer (SDE)
**Experience:** 3+ years
## Responsibilities
- Build REST APIs and Spring Boot services.
## Required skills
- Java and Python.
- Object-Oriented Programming and DSA.
- SQL and PostgreSQL.
- REST API development is required.
## Preferred skills
- AWS or Microsoft Azure.
- Docker preferred.
- Mockito and JUnit.
## Educational qualifications
Bachelor's degree in Computer Science, IT or Electronics and Communication Engineering.`;
const retail = `Job Title: Retail Store Manager
Requirements
- 3–5 years of relevant retail experience.
- Inventory management, sales management and team leadership.
- Customer service.
Preferred skills
- Microsoft Excel.
Responsibilities
- Supervise store operations and handle customer escalations.`;

const settings = { now: new Date("2026-12-08T00:00:00Z") };
const run = (resume, jd) => assess(parseResume(resume), parseJobDescription(jd), settings);
const row = (result, label) => result.skillRows.find(item => item.label === label);

assert.equal(parseResume(resumeText.replace("Sample Applicant\nsample", "Sample Applicant | sample")).contact.fullName, "Sample Applicant");
const result = run(resumeText, sde);
assert.equal(result.originalTitle, "Software Development Engineer (SDE)");
assert.equal(result.normalizedRole, "Software Development Engineer");
assert.equal(row(result, "Object-Oriented Programming").status, "equivalent");
assert.equal(row(result, "Data Structures and Algorithms").status, "partial");
assert.match(row(result, "Data Structures and Algorithms").evidence.excerpt, /Data Structures/);
assert.equal(row(result, "Java").status, "exact");
assert.equal(row(result, "Python").status, "missing");
assert.equal(row(result, "PostgreSQL").status, "missing");
assert.equal(row(result, "REST API Development").status, "partial");
assert.equal(row(result, "Amazon Web Services or Microsoft Azure").status, "equivalent");
assert.equal(row(result, "Docker").strength, "preferred");
assert.equal(row(result, "Mockito").status, "missing");
assert.equal(result.experience[0].months, 0);
assert.equal(result.experience[0].status, "unconfirmed");
assert.equal(result.education[0].status, "equivalent");
assert.equal(result.readiness.counts.experience.length, 2);
assert.equal(result.readiness.counts.projects.length, 2);
assert(!result.skillRows.some(item => item.label === "Spring Boot"));
assert(result.summaries.length > 1);
assert(result.summaries.every(item => !/Python|Docker|REST API development|PostgreSQL|30%/.test(item.text)));
const weighted = result.breakdown.filter(item => item.percent !== null).reduce((sum, item) => sum + item.percent * item.weight, 0);
assert.equal(result.score, Math.round(weighted / result.coverage));

const retailResult = run(resumeText, retail);
assert.equal(retailResult.experience[0].max, 5);
assert.equal(retailResult.experience[0].months, 0);
assert.equal(row(retailResult, "Inventory Management").status, "missing");
assert(retailResult.summaries.every(item => !/inventory management|sales management|team leadership/i.test(item.text)));
assert.equal(retailResult.readiness.score, result.readiness.score);

const requireJava = `Job Title: Software Development Engineer
Requirements
- Java, Java and Java.
- Docker is not required.
- Docker preferred, not required.
- AWS or Azure.
- Azure is required.`;
const dedup = run(resumeText, requireJava);
assert.equal(dedup.skillRows.filter(item => item.label === "Java").length, 1);
assert.equal(dedup.skillRows.filter(item => /Azure/.test(item.label)).length, 1);
assert.equal(row(dedup, "Docker").strength, "preferred");
assert.equal(row(run(resumeText.replace(/\bJava\b/g, "Kotlin"), requireJava), "Java").status, "missing");
const cloudOnly = run(resumeText.replace(", Azure", ""), sde);
assert.equal(row(cloudOnly, "Amazon Web Services or Microsoft Azure").status, "partial");
const noExperience = run(resumeText, "Job Title: Software Development Engineer\nRequirements\n- No prior experience required.\n- Java is required.");
assert.equal(noExperience.experience[0].min, 0);
assert.equal(noExperience.experience[0].status, "exact");

const experienced = resumeText.replace("Cloud Intern | Example Company | Jan 2024 - Jun 2024",
  "Software Engineer | Example Company | Jan 2020 - Jan 2023\n• Built Java services for a reporting portal.\nSoftware Engineer | Other Company | Jan 2022 - Jan 2024");
assert.equal(run(experienced, sde).experience[0].months, 48);
assert.equal(run(experienced, sde).experience[0].status, "exact");
assert.equal(run(experienced, retail).experience[0].months, 0);
const freelance = experienced.replaceAll("Software Engineer |", "Freelance Software Engineer |");
assert.equal(run(freelance, sde).experience[0].months, 0);
assert.equal(run(freelance, sde.replace("3+ years", "3+ years of freelance software experience")).experience[0].months, 48);
const longJd = sde + "\n" + ("\nUnmapped background details for the vacancy.\n").repeat(200) + "\nAdditional Requirements\n- Git is required.";
assert.equal(row(run(resumeText, longJd), "Git").strength, "required");
const sparse = run("Example Applicant\nSkills\nJavaScript\nEducation\nExample College", "Job Title: Software Engineer\nMust have Java.\nResponsibilities\nDevelop internal applications.");
assert(sparse.score < 100);
assert.equal(sparse.readiness.quality, 0);
const negated = run(resumeText.replace("Java, JavaScript", "JavaScript").replace("Java and SQL skills", "SQL skills") + "\nProjects\nExample\n• Worked without Python.", sde);
assert.equal(row(negated, "Python").status, "missing");
const ambiguous = run(resumeText.replace("Java, JavaScript", "JavaScript").replace("Java and SQL skills", "SQL skills") + "\nProjects\nExample\n• React to customer feedback and go to weekly meetings.", "Job Title: Frontend Developer\nRequired skills\n- React and Go.");
assert(ambiguous.skillRows.every(item => item.status === "missing"));
const start = performance.now();
for (let iteration = 0; iteration < 150; iteration++) run(resumeText, sde);
console.log(`PASS assessment regressions. Mean technical parse and score: ${((performance.now() - start) / 150).toFixed(2)} ms.`);
