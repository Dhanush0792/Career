const {parseResume}=require('../frontend/assets/js/parsing/resume-parser');
const {parseJobDescription}=require('../frontend/assets/js/parsing/jd-parser');
const {assess}=require('../frontend/assets/js/parsing/ats-assessment');
const resume=`Alex Morgan
alex@example.test
Education
B.Tech
Electronics and Communication Engineering
Example College
Projects
Order Portal
- Tested API responses and implemented role-based access control.
Skills
Java, Collections, Exception Handling, basic SQL
Certifications
- Oracle Cloud Infrastructure Foundations Associate`;
const jobs={
  java:`Job Title: Junior Java Backend Developer
Required Skills
- Java, Collections, Exception Handling, API response testing and RBAC
- Advanced SQL
Preferred Skills
- OCI Foundations certification
Educational Qualifications
Bachelor's degree in Computer Science or Electronics and Communication Engineering.`,
  fashion:`Job Title: Senior Fashion Designer
Required Skills
- Adobe Illustrator, garment draping, fashion trend forecasting
Preferred Skills
- Digital pattern grading
Educational Qualifications
Bachelor's degree in Fashion Design, Textile Design or Apparel Technology.`
};

const assert = require("node:assert/strict");
const run = (draft, jd) => assess(parseResume(draft), parseJobDescription(jd));
const byLabel = (result, label) => result.skillRows.find(row => row.label === label);
const java = run(resume, jobs.java);
const fashion = run(resume, jobs.fashion);
assert.equal(java.education[0].levelStatus,"met");
assert.equal(java.education[0].disciplineStatus,"met");
assert.equal(fashion.education[0].levelStatus,"met");
assert.equal(fashion.education[0].disciplineStatus,"missing");
assert.equal(fashion.education[0].status,"missing");
assert.equal(byLabel(java,"SQL").status,"partial");
assert.equal(byLabel(java,"Collections").status,"exact");
assert.equal(byLabel(java,"Exception Handling").status,"exact");
assert.equal(byLabel(java,"API Response Testing").status,"equivalent");
assert.equal(byLabel(java,"Role-Based Access Control").status,"exact");
assert.equal(byLabel(java,"OCI Foundations Certification").status,"equivalent");
assert.equal(fashion.skillRows.length,4);
assert(fashion.skillRows.every(item=>item.status==="missing"));
assert.equal(run(resume,jobs.fashion.replace("Apparel Technology","a related field")).education[0].status,"unconfirmed");
assert.equal(run(resume,jobs.java.replace("Bachelor's","Master's")).education[0].status,"missing");
assert.equal(run(resume,jobs.java.replace("Bachelor's degree in Computer Science or Electronics and Communication Engineering.",
  "Bachelor's degree in Computer Science or a Master's degree in Electronics and Communication Engineering.")).education[0].status,"missing");
assert.equal(run(resume,jobs.java.replace("Advanced SQL","Basic SQL")).skillRows.find(item=>item.label==="SQL").status,"exact");
assert(java.summaries.length >= 2 && java.summaries.every(item=>!item.text.includes("Advanced SQL")));
assert(fashion.summaries.every(item=>!item.text.includes("Fashion Designer") && !item.text.includes("Adobe Illustrator")));
console.log("Software", java.score, java.skillRows.length, "skill requirements");
console.log("Fashion", fashion.score, fashion.skillRows.length, "skill requirements");
for(const [role,required,preferred] of [
  ["Finance analyst","variance reconciliation","treasury settlement"],
  ["Care coordinator","patient discharge planning","clinical appointment coordination"],
  ["Fashion designer","garment draping","digital pattern grading"],
  ["Sales representative","territory prospecting","channel partner enablement"],
  ["Manufacturing technician","fixture alignment","production line balancing"],
  ["Teacher","formative assessment design","curriculum mapping"],
  ["Office administrator","records retention scheduling","committee minute taking"],
  ["Library assistant","archival accessioning","interlibrary loan routing"]
]){
  const jd = `Job Title: ${role}
About us
We use Java and Git to run this website.
Required Skills
1. ${required}
- We are building a welcoming team with Git.
Preferred Skills: ${preferred}
Responsibilities
- Maintain customer records in Microsoft Excel.
Eligibility
- Work authorization in India.`;
  const result=run(`Sam Taylor
sam@example.test
Skills
- ${required}
Projects
Practice Portfolio
- Documented an example project.`,jd);
  assert.equal(result.skillRows.length,2,JSON.stringify(result.skillRows));
  assert.equal(byLabel(result,required).status,"exact");
  assert.equal(byLabel(result,required).strength,"required");
  assert.equal(byLabel(result,preferred).status,"missing");
  assert.equal(byLabel(result,preferred).strength,"preferred");
  assert.equal(result.other[0].status,"unconfirmed");
  assert(!result.unscoredClauses.includes(required));
  assert(result.breakdown.find(group=>group.id==="other").rows.length);
  console.log("PASS",role);
}
const alternative = run("Sam Taylor\nSkills\n- garment draping",
  "Job Title: Fashion Designer\nRequired Skills\n- digital pattern grading or garment draping");
assert.equal(alternative.skillRows.length,1);
assert.equal(alternative.skillRows[0].status,"exact");
assert.equal(alternative.skillRows[0].options.length,2);
const plain = run("Sam Taylor\nSkills\n- garment draping",
  "Job Title: Fashion Designer\nRequired Skills\ngarment draping\nfashion trend forecasting");
assert.deepEqual(plain.skillRows.map(item=>item.status),["exact","missing"]);
const designer = run("Sam Taylor\nEducation\nB.Des in Fashion Design\nExample College",jobs.fashion);
assert.equal(designer.education[0].status,"equivalent");
const differentLevel = run("Sam Taylor\nEducation\nM.Des in Fashion Design\nExample College",jobs.fashion);
assert.equal(differentLevel.education[0].status,"missing");
assert.equal(differentLevel.education[0].disciplineStatus,"met");
console.log("PASS targeted ATS corrections");
