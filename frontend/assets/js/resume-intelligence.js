(function (root, factory) {
  const node = typeof module === "object" && module.exports;
  const api = factory(node ? require("./resume-roles") : root.JXA_ResumeRoles,
    node ? require("./parsing/skill-taxonomy") : root.JXA_SkillTaxonomy,
    node ? require("./resume-readiness") : root.JXA_ResumeReadiness);
  if (node) module.exports = api;
  else root.JXA_ResumeIntelligence = api;
})(globalThis, function (catalog, taxonomy, readiness) {
  "use strict";
  const levels = {
    student: "Student", internship: "Internship candidate", vocational: "Vocational / Non-degree", fresher: "Fresher", early_career: "Early career", intermediate: "Intermediate",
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
    return model.sectionVisibility?.[name] === false || (model.sectionOrder?.length && !model.sectionOrder.includes(name === "skillGroups" ? "skills" : name)) ? [] : (model[name] || []).filter(x => x?.selected !== false);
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
  function skillsToReview(model) {
    const listed = new Set((model.skillGroups || []).flatMap(group => group.items || []).map(canonicalSkill));
    const suggestions = new Map();
    for (const field of ["projects", "experience"]) {
      for (const row of section(model, field)) {
        const title = row.name || row.role || row.organization;
        const exact = (row.technologies || []).filter(item => String(item).trim() && !/^(?:none|n\/?a)$/i.test(String(item).trim()));
        const text = (row.bullets || []).filter(bullet => !/\b(?:no|not|never|without|learning|planned|considered)\b/i.test(bullet));
        const tokens = text.flatMap(bullet => {
          const hits = taxonomy.extractSkillsFromText(bullet).filter(hit => key(hit.matchedSurface) !== "rest");
          if (/\b(?:jwt|json web tokens?)\b/i.test(bullet)) hits.push({ canonical: "JWT" });
          return hits.map(hit => hit.canonical);
        });
        for (const skill of [...exact, ...tokens]) {
          const id = canonicalSkill(skill);
          if (listed.has(id) || suggestions.has(id)) continue;
          suggestions.set(id, { skill, title });
        }
      }
    }
    return [...suggestions.values()];
  }

  function recommendLevel(model) {
    const classification = model.professional.careerClassification || {};
    const months = classification.totalProfessionalMonths || 0;
    const work = section(model, "experience");
    if (work.length && work.every(x => /freelanc|self.employ|independent contractor/i.test(x.employmentType + " " + x.role))) return "freelance";
    if (months >= 84 && work.some(x => /\b(?:senior|lead|manager|head|director)\b/i.test(x.role) && x.bullets?.length)) return "senior";
    if (months >= 60) return "experienced";
    if (months >= 24) return "intermediate";
    if (months > 0) return "early_career";
    if (classification.internshipCount) return "internship";
    if (classification.recommendedLevel === "student") return "student";
    if (section(model, "education").some(x => /vocational|trade school|apprenticeship/i.test(x.degree + " " + x.institution))) return "vocational";
    return "fresher";
  }
  function summaries(model, role, experienceLevel) {
    const employment = section(model, "experience").find(item => item.role && item.organization);
    const education = section(model, "education").find(item => item.degree);
    const project = section(model, "projects").find(item => item.name && item.bullets?.length);
    const skills = skillsFor(model, role);
    const highlights = [...skills.matching, ...skills.transferable].slice(0, 4);
    const clean = value => String(value || "").trim().replace(/^[•*–-]\s*/, "").replace(/[.!?]+$/, "");
    const list = items => items.length <= 1 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
    const sentence = value => value ? clean(value) + "." : "";
    const work = employment && clean(employment.role) + " at " + clean(employment.organization);
    const studies = education && clean(education.degree) +
      (education.stream && !clean(education.degree).toLowerCase().includes(clean(education.stream).toLowerCase()) ? " in " + clean(education.stream) : "") +
      (education.institution ? " at " + clean(education.institution) : "");
    const workDetail = clean(employment?.bullets?.[0]);
    const projectDetail = clean(project?.bullets?.[0]);
    const early = ["student", "internship", "vocational", "fresher", "early_career"].includes(experienceLevel);
    const skillsSentence = highlights.length ? "Documented skills include " + list(highlights) : "";
    const alternatives = [];
    if (work) {
      alternatives.push(["professional", [work, workDetail || skillsSentence]]);
    }
    if (studies) {
      const academic = (education.pursuing ? "Currently pursuing " : "Academic background includes ") + studies;
      alternatives.push([early ? "entry-level" : "education-focus", [academic, project ? "Projects include the " + clean(project.name) + " project" : skillsSentence]]);
    }
    if (project) {
      alternatives.push(["project-focus", ["Contributed to " + clean(project.name), projectDetail]]);
    }
    if (highlights.length) {
      alternatives.push(["specialist-focus", [skillsSentence, work ? "Background includes a role as " + work : ""]]);
    }
    if (!alternatives.length) return [];
    const seen = new Set();
    return alternatives.map(([style, parts]) => ({ style, text: parts.filter(Boolean).map(sentence).join(" ") }))
      .filter(item => item.text && !seen.has(item.text) && seen.add(item.text)).slice(0, 4);
  }
  function assess(model, role, level, options) {
    return readiness.assess(model, role, level, options);
  }
  return { version: 1, levels, search, resolve, recommendLevel, skillsFor, skillsToReview, summaries, assess };
});
