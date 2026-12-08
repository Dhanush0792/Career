(function (root, factory) {
  const node = typeof module === "object" && module.exports;
  const api = factory(node ? require("./resume-roles") : root.JXA_ResumeRoles,
    node ? require("./parsing/skill-taxonomy") : root.JXA_SkillTaxonomy);
  if (node) module.exports = api;
  else root.JXA_ResumeIntelligence = api;
})(globalThis, function (catalog, taxonomy) {
  "use strict";
  const levels = {
    student: "Student / Intern", fresher: "Fresher", early_career: "Early career", intermediate: "Intermediate",
    experienced: "Experienced", senior: "Senior", career_switcher: "Career switcher",
    returning: "Returning professional", freelance: "Freelance / Independent"
  };
  const key = value => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  const index = catalog.roles.map(role => ({role, terms: [role.title, ...role.aliases].map(key), category: key(role.category)}));
  function closeTypo(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length >= b.length) i++;
      if (a.length <= b.length) j++;
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }
  function search(query) {
    const q = key(query);
    if (!q) return catalog.roles.slice(0, 8);
    return index.map(entry => {
      const { terms, category, role } = entry;
      const exact = terms.includes(q);
      const rank = exact ? 0 : terms.some(t => t.startsWith(q)) ? 1 :
        terms.some(t => t.includes(q)) ? 2 : category.includes(q) ? 3 :
        q.length >= 4 && terms.some(t => closeTypo(t, q) || t.split(" ").some(word => closeTypo(word, q))) ? 4 : 5;
      return { role, rank };
    }).filter(x => x.rank < 5).sort((a,b) => a.rank - b.rank).slice(0, 18).map(x => x.role);
  }
  function resolve(title, savedId) {
    const q = key(title);
    const exact = index.filter(entry => entry.terms.includes(q));
    return exact.find(x => x.role.id === savedId)?.role || exact.find(x => key(x.role.title) === q)?.role ||
      (exact.length === 1 ? exact[0].role : null);
  }
  function section(model, name) {
    return model.sectionVisibility?.[name] === false ? [] : (model[name] || []).filter(x => x?.selected !== false);
  }
  function canonicalSkill(value) {
    const parsed = taxonomy?.parseExplicitSkillList(String(value || ""));
    return key(parsed?.recognized?.[0]?.canonical || value);
  }
  function skillsFor(model, role) {
    const existing = [...new Map(section(model, "skillGroups").filter(() => model.sectionVisibility?.skills !== false)
      .flatMap(group => group.items).map(skill => [canonicalSkill(skill), skill])).values()];
    const wanted = new Set((role?.skills || []).map(canonicalSkill));
    const evidence = new Set(existing.map(canonicalSkill));
    return {
      matching: existing.filter(skill => wanted.has(canonicalSkill(skill))),
      transferable: existing.filter(skill => !wanted.has(canonicalSkill(skill))),
      recommended: (role?.skills || []).filter(skill => !evidence.has(canonicalSkill(skill)))
    };
  }
  function recommendLevel(model) {
    const classification = model.professional.careerClassification || {};
    const months = classification.totalProfessionalMonths || 0;
    if (months >= 120) return "senior";
    if (months >= 60) return "experienced";
    if (months >= 24) return "intermediate";
    if (months > 0) return "early_career";
    if (classification.recommendedLevel === "student" || classification.internshipCount) return "student";
    if (section(model, "experience").some(x => /freelanc|self.employ/i.test(x.employmentType))) return "freelance";
    return "fresher";
  }
  function summaries(model, role, experienceLevel) {
    const employment = section(model, "experience").find(x => x.role && x.organization);
    const education = section(model, "education").find(x => x.degree);
    const project = section(model, "projects").find(x => x.name && x.bullets?.length);
    const skills = skillsFor(model, role);
    const evidence = [...skills.matching, ...skills.transferable].slice(0, 4);
    const target = model.professional.targetRole;
    const work = employment && `Experience as ${employment.role} at ${employment.organization}.`;
    const studies = education && `${education.pursuing ? "Currently pursuing" : "Education:"} ${education.degree}${education.institution ? " at " + education.institution : ""}.`;
    const projectText = project && `Project: ${project.name}.`;
    const skillText = evidence.length && `Skills include ${evidence.join(", ")}.`;
    const focus = skills.matching.length && `Relevant skills include ${skills.matching.slice(0, 4).join(", ")}.`;
    const early = ["student", "fresher", "early_career"].includes(experienceLevel);
    if (!work && !studies && !projectText && !skillText) return [];
    const variants = [
      ["professional", early ? [studies, projectText, work, skillText] : [work, skillText, studies]],
      ["concise", [work || studies || projectText, skillText]],
      ["role-focused", [target && `Seeking a role as ${target}.`, focus || skillText, work || projectText || studies]]
    ];
    const seen = new Set();
    return variants.map(([style, parts]) => ({style, text: parts.filter(Boolean).join(" ")}))
      .filter(x => x.text && !seen.has(x.text) && seen.add(x.text));
  }
  function assess(model, role, level) {
    const experience = section(model, "experience"), projects = section(model, "projects"), education = section(model, "education");
    const summary = model.sectionVisibility?.summary === false ? "" : model.professional.summary;
    const skills = skillsFor(model, role);
    const records = [...experience, ...projects];
    const readers = [];
    const areas = [];
    const evaluation = (name, weight, checks) => {
      if (!checks.length) return;
      const passed = checks.filter(([ok]) => ok).length;
      areas.push({ name, points: weight * passed / checks.length, weight });
      for (const [ok, text, field, strength] of checks) readers.push({ ok, text, field, strength });
    };
    const supported = experience.length || projects.length || education.length;
    if (!supported) return { schemaVersion: 1, assessmentType: "resume_readiness", status: "unavailable", score: null, breakdown: [], recommendations: [] };
    const bullets = records.flatMap(x => x.bullets || []);
    const unique = new Set(bullets.map(key));
    const hasContribution = bullets.some(text => String(text).trim().split(/\s+/).length >= 5);
    const early = ["student", "fresher", "early_career"].includes(level);
    evaluation("Structure and formatting", 25, [
      [Boolean(model.templateId), "Choose a supported template.", "res-template-id", "Supported template selected."],
      [Boolean(education.length || records.length), "Add a relevant education, project, or employment record.", "res-title", "An evidence section is visible."],
      [!bullets.some(x => /\[(?:insert|company|metric|your)\b|lorem ipsum/i.test(x)), "Resolve placeholder text in descriptions.", "experience-list", "No common placeholders found in descriptions."]
    ]);
    evaluation("Content quality", 25, [
      [Boolean(summary?.trim()), "Add a short professional summary.", "res-summary", "Professional summary is visible."],
      [hasContribution, "Describe what you did in a project, internship, job or other verified activity.", experience.length ? "resume-add-experience" : "resume-add-project", "At least one record describes a contribution."],
      ...(records.length ? [[records.every(x => x.bullets?.some(Boolean)), "Complete descriptions for visible experience and projects.", "experience-list", "Experience and project records have descriptions."]] : []),
      ...(bullets.length ? [[unique.size === bullets.length, "Remove repeated bullets.", "experience-list", "Description bullets are distinct."]] : [])
    ]);
    evaluation("Target-role relevance", 25, role ? [
      [skills.matching.length > 0, "If applicable, add a verified skill from the role guidance.", "res-skills", "At least one suggested role skill is already evidenced."],
      [skills.matching.length >= new Set(role.skills.map(canonicalSkill)).size, "Review which additional role skills you can demonstrate.", "res-skills", "The role guidance skills are evidenced."]
    ] : []);
    evaluation("Relevant profile completeness", 15, [
      [skills.matching.length + skills.transferable.length > 0, "List skills you can demonstrate.", "res-skills", "Skills are visible."],
      [early ? Boolean(education.length || projects.length || experience.length) : Boolean(records.length), "Add a relevant record you can verify.", "res-title", "Background evidence is visible."]
    ]);
    evaluation("Contact information", 10, [
      [Boolean(model.contact.fullName), "Add your name.", "res-name", "Name is present."],
      [/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(model.contact.email) || (model.contact.phone.match(/\d/g)?.length || 0) >= 7,
        "Add a valid email or phone number.", "res-email", "A contact method is present."]
    ]);
    const max = areas.reduce((n, area) => n + area.weight, 0);
    return {
      schemaVersion: 1, scoringVersion: 2, assessmentType: "resume_readiness", status: "assessed",
      score: Math.round(100 * areas.reduce((n, area) => n + area.points, 0) / max),
      roleId: role?.id || null, experienceLevel: level, coverage: role ? "role and document" : "document only",
      breakdown: areas, strengths: readers.filter(x => x.ok).map(x => x.strength),
      recommendations: readers.filter(x => !x.ok).map(({text, field}) => ({text, field}))
    };
  }
  return { version: 1, levels, search, resolve, recommendLevel, skillsFor, summaries, assess };
});
