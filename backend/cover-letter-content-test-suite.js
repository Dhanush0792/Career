"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { create, professionalUrl } = require("../frontend/assets/js/cover-letter-content");
const extension = require("../extension/cover-letter-engine.js").default;
const text = result => [result.openingParagraph, result.bodyParagraph1, result.bodyParagraph2, result.closingParagraph].join(" ");
const profile = {
  fullName: "Sam Taylor", email: "sam@candidate.test", phone: "+91 12345 67890",
  linkedin: "linkedin.com/in/sam-taylor?trk=footer", portfolio: "https://gmail.com", github: "github.com/sam-taylor",
  summary: "Copied summary marker about microservice architecture and expanding revenue by 900%.",
  skills: ["Java", "SQL", "Variance reconciliation", "Garment draping"],
  experienceList: [
    { role: "Finance Analyst", organization: "Sample Finance", bullets: ["Reconciled monthly cash balances using variance reconciliation."] },
    { role: "Java Developer Intern", organization: "Example Studio", bullets: ["Tested API responses with Java."] }
  ],
  projectsList: [{ name: "Garment draping portfolio", bullets: ["Designed garment draping samples for a studio collection."] }],
  certificationsList: [{ name: "SQL Fundamentals Certificate" }]
};
const base = { role: "Finance Analyst", companyName: "Sample Employer", recipientName: "Hiring Team", recipientTitle: "Hiring Manager" };
const finance = create(profile, base);
assert.match(finance.bodyParagraph1, /Finance Analyst at Sample Finance/);
assert.match(finance.bodyParagraph1, /I reconciled monthly cash balances/);
assert.match(finance.bodyParagraph2, /practical use of Variance reconciliation in the Finance Analyst position/);
assert.doesNotMatch(text(finance), /Java Developer|microservice|900%|Garment draping|collaborative culture/i);
assert.equal(finance.recipientName, "");
assert.equal(finance.recipientTitle, "");
assert.equal(finance.salutation, "Dear Hiring Team,");
assert.equal(finance.linkedinUrl, "https://linkedin.com/in/sam-taylor");
assert.equal(finance.portfolioUrl, "https://github.com/sam-taylor");
assert.equal(create(profile, {...base, recipientName:"Jordan Lee",recipientTitle:"Recruitment Lead"}).recipientTitle, "Recruitment Lead");
const fashion = create(profile, {role:"Garment Draping Designer",tone:"narrative"});
assert.match(fashion.bodyParagraph1,/I designed garment draping samples/);
assert.doesNotMatch(text(fashion),/Sample Finance|variance reconciliation|Sample Employer/);
const technical = create(profile, {role:"Junior Java Developer",experienceLevel:"Fresher",tone:"technical"});
assert.match(technical.bodyParagraph1,/internship.*Tested|internship.*tested/s);
const minimal = create({email:"wrong",phone:"111",portfolio:"javascript:alert(1)"},{role:"Care Coordinator"});
assert.equal(minimal.email + minimal.phone + minimal.portfolioUrl, "");
assert.equal(minimal.bodyParagraph1 + minimal.bodyParagraph2, "");
assert.doesNotMatch(text(minimal),/Java|Sample Employer|track record|headquarters/i);
for (const url of ["gmail.com","https://linkedin.com/feed/","https://github.com/","https://github.com/explore","http://localhost","https://example.com","javascript:alert(1)","https://user:pass@site.com"]) {
  assert.equal(professionalUrl(url), "", url);
}
assert.equal(professionalUrl("linkedin.com/in/sample-handle","linkedin"),"https://linkedin.com/in/sample-handle");
const stale = create({careerRecordsVersion:1,experienceList:[],experience:profile.experienceList},base);
assert.equal(stale.bodyParagraph1,"");
const extensionLetter = extension.generateCoverLetter(profile,{verifiedOnly:true,role:"Associate",companyName:"Sample Employer",matchedSkills:["Garment draping"]});
assert.match(extensionLetter,/garment draping/i);
assert.doesNotMatch(extensionLetter,/900%|microservice architecture/i);
assert.deepEqual(fs.readFileSync("extension/cover-letter-content.js"),fs.readFileSync("frontend/assets/js/cover-letter-content.js"));
for(const [role, verb, evidence] of [
  ["Classroom Teacher","Prepared","classroom lesson plans"],
  ["Ward Coordinator","Coordinated","ward discharge schedules"],
  ["Warehouse Supervisor","Tracked","warehouse stock counts"],
  ["Sales Associate","Managed","sales appointment records"]
]){
  const result = create({experienceList:[{role,organization:"Example Unit",bullets:[verb+" "+evidence+"."]}]},{role});
  assert(result.bodyParagraph1.includes("I "+verb.toLowerCase()+" "+evidence+"."));
  assert(!result.bodyParagraph2.includes("technology"));
}
const mixed = {experienceList:[{role:"Office Assistant",organization:"Example Office",bullets:["Prepared monthly records."]}],
  projectsList:[{name:"Records Archive",bullets:["Organized files for review."]}]};
assert.match(create(mixed,{role:"Associate",experienceLevel:"Fresher"}).bodyParagraph1,/Records Archive/);
assert.match(create(mixed,{role:"Associate",experienceLevel:"Experienced"}).bodyParagraph1,/Office Assistant/);
assert.notEqual(create(mixed,{role:"Associate",tone:"pivot"}).closingParagraph,create(mixed,{role:"Associate"}).closingParagraph);
console.log("PASS deterministic evidence selection, stage and tone, contact, sparse and legacy profiles, and extension JD tailoring.");
