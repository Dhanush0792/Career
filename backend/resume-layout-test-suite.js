"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const engine = require("./resume-engine");
const { renderPass, wrapLines, measureWidth } = require("../frontend/assets/js/resume-layout-flow");
const { generateResumePdfBuffer } = require("./resume-pdf");
const intelligence = require("../frontend/assets/js/resume-intelligence");
const { performance } = require("node:perf_hooks");

const profile = {
  fullName: "Example Candidate", email: "candidate@example.org",
  linkedin: "https://www.linkedin.com/in/" + "example-long-public-profile-".repeat(5),
  github: "https://github.com/example-candidate", portfolio: "https://example.org/portfolio",
  summary: "I develop reports and web tools for small teams and document implementation choices.",
  education: [
    { degree: "B.Tech", stream: "Electronics and Communication Engineering", institution: "Example College",
      board: "Example University", startDate: "2023", endDate: "2027", pursuing: true, grade: "8.6/10" },
    { degree: "SSC (Class 10) (SSC)", institution: "Example School", grade: "9/10" }
  ],
  skills: "Java, SQL",
  certifications: [{ name: "Example Certificate", issuer: "Example Board", credentialUrl: "https://example.org/certificate" }]
};
const projects = Array.from({length: 2}, (_, i) => ({
  name: "Example project " + (i + 1) + " " + "for reporting and records ".repeat(i + 1),
  duration: "Mar–May 2025", liveUrl: "https://example.org/project/" + i, githubUrl: "https://github.com/example/project-" + i,
  technologies: ["Docker", "Java", "JWT"],
  bullets: Array.from({length: 5}, (_, j) => `Built report workflow ${i + 1}.${j + 1} using explicitly documented test records.`)
}));
const jobs = Array.from({length: 9}, (_, i) => ({
  role: "Customer Support Associate", organization: `Example Organization ${i + 1}`, startDate: "Jan 2020", endDate: "Jan 2022",
  bullets: Array.from({length: 4}, (_, j) => `Documented resolution ${i + 1}.${j + 1} for incoming tickets and validated the record against the service workflow.`)
}));
const cases = {
  sparse: {fullName: profile.fullName, email: profile.email, education: profile.education.slice(0, 1)},
  projects: {...profile, projects},
  internship: {...profile, experience: [{...jobs[0], role: "Engineering Intern", employmentType: "Internship"}]},
  nontechnical: {...profile, skills: "Communication, Microsoft Excel", experience: [jobs[0]]},
  experienced: {...profile, experience: jobs.slice(0, 3)},
  switcher: {...profile, experience: jobs.slice(0, 1), projects},
  dense: {...profile, projects, experience: jobs.slice(0, 2)},
  multipage: {...profile, projects, experience: jobs}
};
const out = process.env.JXA_LAYOUT_V3_DIR;
const checks = [];
const t = performance.now();
for (const [name, data] of Object.entries(cases)) {
  for (const templateId of Object.keys(engine.TEMPLATE_REGISTRY)) {
    const normalized = engine.normalizeProfileToResume(data, {templateId});
    const tpl = engine.TEMPLATE_REGISTRY[templateId];
    const selected = engine.computeAdaptiveLayout(normalized, tpl);
    assert(selected.layout.bodySizePt >= 10 && selected.layout.bodySizePt <= 12);
    if (name === "sparse") assert(selected.layout.bodySizePt >= 11);
    if (name === "multipage") assert(selected.estimatedPages > 1);
    const flow = renderPass(normalized, tpl, selected.layout, true);
    const rendered = renderPass(normalized, tpl, selected.layout);
    assert.deepEqual(flow.pages.map(page => [page.usedPt,page.textCount]), rendered.pages.map(page => [page.usedPt,page.textCount]));
    assert.equal(rendered.pages.length, selected.estimatedPages);
    const latex = engine.renderResumeLatex(normalized);
    assert(latex.startsWith("\\documentclass"));
    assert(latex.includes(`\\fontsize{${selected.layout.bodySizePt}}`));
    assert(engine.renderResumeHtml(normalized).includes(`font-size:${selected.layout.bodySizePt}pt`));
    if (data.certifications) {
      assert(latex.includes("https://example.org/certificate"));
      assert(rendered.pages.flatMap(page => page.annots).some(annot => annot.uri === "https://example.org/certificate"));
    }
    if (data.projects) {
      assert(latex.includes("Mar–May 2025") && latex.includes("Docker"));
      assert.equal(rendered.pages.flatMap(page => page.annots).filter(annot => /example.org\/project|github.com\/example\/project/.test(annot.uri)).length, 4);
      const skills = intelligence.skillsToReview(normalized);
      assert(skills.some(item => item.skill === "Docker") && skills.some(item => item.skill === "JWT"));
      assert(!skills.some(item => item.skill === "Java"));
    }
    if (data.education && name !== "sparse") assert(latex.includes("Expected 2027") && !latex.includes("(SSC)"));
    const pdf = generateResumePdfBuffer(normalized, templateId);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    checks.push({ name, templateId, pages: selected.estimatedPages, size: selected.layout.bodySizePt });
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(path.join(out, `${name}-${templateId}.pdf`), pdf);
    }
  }
}
const width = 130;
const lines = wrapLines("W".repeat(180), 11, width, true, true);
assert.equal(lines.join(""), "W".repeat(180));
assert(lines.every(line => measureWidth(line, 11, true, true) <= width));
const manual = engine.normalizeProfileToResume(profile, { layout: { manualLayout: true, bodySizePt: 9.5,
  marginIn: 0.7, pageSize: "LETTER" }, sectionVisibility: { certifications: false } });
const manualLayout = engine.computeAdaptiveLayout(manual, engine.TEMPLATE_REGISTRY[manual.templateId]).layout;
assert.equal(manualLayout.bodySizePt, 9.5);
assert.equal(manualLayout.verticalMarginIn, 0.7);
assert(engine.renderResumeLatex(manual).includes("letterpaper"));
assert(!engine.renderResumeLatex(manual).includes("\\section*{Certifications}"));
console.log(`PASS ${checks.length} layout and cross-renderer fixtures in ${Math.round(performance.now() - t)} ms.`);
