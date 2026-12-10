(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./skill-taxonomy"), require("./section-classifier"),
      require("../resume-intelligence"));
  } else {
    root.JXA_AtsAssessment = factory(root.JXA_SkillTaxonomy, root.JXA_SectionClassifier, root.JXA_ResumeIntelligence);
  }
})(globalThis, function (Taxonomy, Sections, Intelligence) {
  "use strict";

  const labels = {
    required: "Required skills", experience: "Relevant experience", alignment: "Role and responsibilities",
    preferred: "Preferred skills", education: "Education", other: "Other stated conditions"
  };
  const weights = { required: 35, experience: 25, alignment: 15, preferred: 10, education: 10, other: 5 };
  const partialSkills = {
    "Data Structures and Algorithms": ["Data Structures", "Algorithms"],
    "REST API Development": ["REST APIs", "API Testing"],
    "REST APIs": ["REST API Development", "API Testing"],
    "Software Testing": ["Unit Testing", "Integration Testing", "API Testing"]
  };
  const degree = /\b(bachelor\w*|b\.?\s*(?:tech|sc|eng)\b|b\.e\b|master\w*|m\.?\s*(?:tech|sc|eng|ba)\b|doctorate|ph\.?d\b)/i;
  const disciplines = [
    /\b(?:computer science(?: and engineering)?|cse)\b/i,
    /\b(?:information technology|IT(?=\s*(?:,|\/|\bor\b|\band\b|\.|$)))\b/i,
    /\b(?:electronics\s*(?:and|&)\s*communication(?:s)?(?: engineering)?|ece)\b/i,
    /\b(?:electrical(?: engineering)?|eee)\b/i, /\bmechanical(?: engineering)?\b/i,
    /\b(?:business administration|bba)\b/i, /\b(?:finance|accounting|commerce)\b/i
  ];
  const missing = new Set(["missing", "partial", "unconfirmed"]);
  const statusPoints = { exact: 1, equivalent: 1, partial: 0.5, unconfirmed: 0, missing: 0 };
  const nonClaims = /\b(?:no\s+(?:experience|knowledge|proficiency)|not\s+(?:familiar|experienced|proficient)|never\s+(?:used|worked)|looking to learn|interested in learning|seeking to learn)\b/i;
  const exposure = /\b(?:exposure to|basic familiarity|currently learning|introductory|observed|familiarity with)\b/i;
  const bullets = /^[ \t]*(?:[-*•◦▪●‣·]|\d+[.)])\s+(.+)/;
  const take = (value, limit = 280) => String(value || "").trim().slice(0, limit);
  const key = text => String(text || "").toLowerCase().trim();

  function compareSkill(skill, evidence) {
    const sources = evidence.get(skill) || [];
    const developedApis = skill === "REST APIs" && evidence.get("REST API Development")?.find(source => !source.limited);
    if (developedApis) return { status: "equivalent", evidence: developedApis };
    const direct = sources.find(source => !source.limited);
    if (direct) return { status: key(direct.surface) === key(skill) ? "exact" : "equivalent", evidence: direct };
    const part = sources[0] || (partialSkills[skill] || []).map(name => evidence.get(name)?.[0]).find(Boolean);
    if (part) return { status: "partial", evidence: part };
    return { status: "missing" };
  }

  function skillEvidence(resume, sections) {
    const found = new Map();
    const record = (text, section) => {
      for (const clause of String(text || "").split(/\r?\n|;|(?<=[.!?])\s+(?=[A-Z])/)) {
        if (nonClaims.test(clause)) continue;
        for (const hit of Taxonomy.extractSkillsFromText(clause, { isSkillsSection: section === "skills" })) {
          const around = clause.slice(Math.max(0, hit.index - 45), hit.index + hit.matchedSurface.length + 20);
          if (/\b(?:no|not using|without|lack of)\s+(?:prior\s+)?$/i.test(clause.slice(Math.max(0, hit.index - 45), hit.index))) continue;
          const sources = found.get(hit.canonical) || [];
          const source = { excerpt: take(clause), section, surface: hit.matchedSurface, limited: exposure.test(around) };
          if (!sources.some(item => item.excerpt === source.excerpt)) sources.push(source);
          found.set(hit.canonical, sources);
        }
      }
    };
    for (const section of sections) if (["skills", "summary", "experience", "projects"].includes(section.canonical)) record(section.text, section.canonical);
    for (const item of resume.experience) for (const bullet of item.bullets) record(bullet, "experience");
    for (const item of resume.projects) for (const bullet of item.bullets) record(bullet, "projects");
    return found;
  }

  function skillRequirements(jd, evidence) {
    const requirements = [];
    for (const strength of ["required", "preferred", "unspecified"]) {
      const standalone = jd.standaloneSkills[strength];
      for (const skill of standalone) {
        if (strength !== "required" && jd.standaloneSkills.required.includes(skill)) continue;
        if (strength === "unspecified" && jd.standaloneSkills.preferred.includes(skill)) continue;
        const source = jd.evidence.find(item => item.field === strength + "Skills" && item.value === skill);
        requirements.push({ strength, label: skill, source: source?.sourceText, ...compareSkill(skill, evidence) });
      }
      for (const group of jd.alternativeGroups.filter(item => item.strength === strength)) {
        const stronger = strength === "required" ? [] : jd.standaloneSkills.required;
        if (group.options.some(skill => standalone.includes(skill) || stronger.includes(skill))) continue;
        const label = group.options.join(" or ");
        if (requirements.some(item => key(item.label) === key(label))) continue;
        const options = group.options.map(skill => ({ skill, ...compareSkill(skill, evidence) }));
        const best = [...options].sort((a, b) => statusPoints[b.status] - statusPoints[a.status])[0];
        requirements.push({ strength, label, source: group.label, options, ...best });
      }
    }
    return requirements;
  }

  function monthIndex(value, end) {
    const text = String(value || "");
    const year = text.match(/\b(?:19|20)\d{2}\b/);
    if (!year) return null;
    const iso = text.match(/^(?:19|20)\d{2}[-/](0?[1-9]|1[0-2])(?:$|[-/])/) || text.match(/^(0?[1-9]|1[0-2])\/(?:19|20)\d{2}$/);
    const month = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").findIndex(m => new RegExp("\\b" + m + "[a-z]*\\b", "i").test(text));
    // Year-only dates get conservative bounds. Duration is confirmed only when the conservative interval is long enough.
    return Number(year[0]) * 12 + (iso ? Number(iso[1]) - 1 : month >= 0 ? month : end ? 0 : 11);
  }

  function roleFamily(title) {
    if (/\b(?:sde|software (?:development )?engineer|software developer|backend(?: developer| engineer)?|back-end|frontend|front-end|full[- ]stack|(?:java|python|web) developer)\b/i.test(title)) return "software";
    if (/\b(?:store manager|retail manager|retail operations|shop manager)\b/i.test(title)) return "retail";
    return "";
  }

  function evaluateExperience(jd, resume, title, now) {
    const dates = now.getUTCFullYear() * 12 + now.getUTCMonth();
    const clauses = jd.qualificationClauses.filter(item => !["responsibilities", "benefits", "about_company"].includes(item.section));
    const evaluated = clauses.flatMap(clause => {
      if (clause.strength === "negated" && !/\bno\s+(?:prior\s+)?experience(?:\s+is)?\s+required\b/i.test(clause.text)) return [];
      if (clause.strength === "unspecified" && !/^experience\s*:/i.test(clause.text) && !/\b(?:relevant|must|required|minimum)\b/i.test(clause.text)) return [];
      const requirement = clause.text.match(/\b(\d{1,2})\s*(?:(?:[-–—]|to)\s*(\d{1,2})|\+)?\s*years?\b(?=[^.]{0,95}\bexperience\b)|\bexperience\s*:\s*(\d{1,2})\s*(?:(?:[-–—]|to)\s*(\d{1,2})|\+)?\s*years?\b/i);
      const entryLevel = /\b(?:freshers?\b|no\s+(?:prior\s+)?experience(?:\s+is)?\s+required)\b/i.test(clause.text);
      if (!requirement && !entryLevel) return [];
      const min = Number(requirement?.[1] || requirement?.[3] || 0);
      const max = Number(requirement?.[2] || requirement?.[4]) || null;
      const type = /\binternship\b/i.test(clause.text) ? "internship" :
        /\b(?:freelance|contract)\b/i.test(clause.text) ? "contract" :
        /\b(?:leadership|managerial|managing teams)\b/i.test(clause.text) ? "leadership" : "employment";
      const scoped = Boolean(roleFamily(title)) || /\b(?:relevant|industry|role-specific|in\s+|as\s+(?:an?\s+)?|sde|software|retail)\b/i.test(clause.text);
      const scopeTitle = roleFamily(clause.text) ? clause.text : title;
      const scope = roleFamily(scopeTitle);
      const months = new Set();
      const records = [];
      let incomplete = false;
      for (const item of resume.experience) {
        const recordType = /intern|trainee/i.test(item.employmentType + " " + item.role) ? "internship" :
          /freelance|contract|self.employ/i.test(item.employmentType + " " + item.role) ? "contract" : "employment";
        if (type === "leadership" ? !/\b(?:manager|supervisor|lead|head|director)\b/i.test(item.role) : recordType !== type) continue;
        if (scoped && type !== "leadership" && !(scope ? roleFamily(item.role) === scope : key(item.role).includes(key(title)) && Boolean(title))) continue;
        const start = monthIndex(item.startDate, false);
        const end = item.isCurrent ? dates : monthIndex(item.endDate, true);
        records.push({ title: item.role, start: item.startDate, end: item.isCurrent ? "Present" : item.endDate, type: recordType });
        if (start === null || end === null || end < start || end > dates) {
          incomplete = true;
          continue;
        }
        for (let month = start; month < end; month++) months.add(month);
      }
      const status = months.size < min * 12 ? (incomplete || !records.length ? "unconfirmed" : "partial") :
        max !== null && months.size > max * 12 ? "unconfirmed" : "exact";
      return [{ label: take(clause.text), min, max, status, months: months.size, records, type, scope: scoped ? scope || key(scopeTitle) : "", strength: clause.strength === "preferred" ? "preferred" : "required" }];
    });
    return [...new Map(evaluated.map(item => [[item.min, item.max, item.type, item.scope, item.strength].join("|"), item])).values()];
  }

  function evaluateEducation(jd, resume) {
    return jd.requiredEducation.filter(text => degree.test(text)).map(text => {
      const accepted = disciplines.filter(pattern => pattern.test(text));
      const higher = /\b(?:master|m\.?\s*(?:tech|sc|eng|ba)\b|ph\.?d|doctorate)/i;
      const acceptsBachelor = /\b(?:bachelor|b\.?\s*(?:tech|sc|eng)\b|b\.e\b)/i.test(text);
      const hasDegree = item => degree.test(item.degree) && (acceptsBachelor || !higher.test(text) || higher.test(item.degree));
      const credential = resume.education.find(item => !item.pursuing && hasDegree(item) && (!accepted.length || accepted.some(pattern => pattern.test(item.degree + " " + (item.stream || "")))));
      const equivalent = /\b(?:equivalent|related (?:discipline|field))\b/i.test(text);
      return { label: take(text), status: credential ? "equivalent" : equivalent ? "unconfirmed" : "missing",
        evidence: credential ? { section: "education", excerpt: take(credential.degree + (credential.stream && !key(credential.degree).includes(key(credential.stream)) ? " — " + credential.stream : "")) } : null };
    });
  }

  function evaluateOther(jd, resume) {
    return jd.qualificationClauses.filter(item => item.strength === "required" &&
      /\b(?:work authori[sz]ation|visa sponsorship|security clearance|driver.s licen[cs]e|certified|certification|weekend|night shifts?|relocat)/i.test(item.text))
      .map(item => {
        const cert = resume.certifications.find(record => {
          const title = typeof record === "string" ? record : record.name || record.title;
          return title?.length > 4 && key(item.text).includes(key(title));
        });
        return { label: take(item.text), status: cert ? "exact" : "unconfirmed",
          evidence: cert ? { section: "certifications", excerpt: take(typeof cert === "string" ? cert : cert.name || cert.title) } : null };
      });
  }

  function assessDocument(resume, sections, layout, fileType) {
    const counts = { experience: [], projects: [] };
    for (const section of sections) {
      if (!Object.hasOwn(counts, section.canonical)) continue;
      for (const line of section.text.split(/\r?\n/)) {
        const match = line.match(bullets);
        if (!match || !/^(?:[A-Za-z]+(?:ed|ing)|led|built|wrote|ran|made|set|held|drove|taught|took|oversaw|coordinated|responsible|collaborate|develop|manage|design|support|test|maintain|implement|create)\b/i.test(match[1])) continue;
        if (!counts[section.canonical].some(item => key(item) === key(match[1]))) counts[section.canonical].push(match[1]);
      }
    }
    const statements = [...counts.experience, ...counts.projects];
    const quality = statements.length ? statements.reduce((sum, text) => {
      const words = text.trim().split(/\s+/).length;
      const context = /\b(?:using|with|for|across|via|by|to)\b/i.test(text);
      const outcome = /\b(?:reduced|improved|saved|increased|delivered|resolved|prevented|enabled|completed)\b/i.test(text);
      return sum + 0.4 + (words >= 6 ? 0.25 : 0) + (context ? 0.2 : 0) + (outcome ? 0.15 : 0);
    }, 0) / statements.length : 0;
    const checks = [
      { label: "Recognized resume structure", weight: 25, value: resume.coverageReport.mappedSectionsCount >= 3 ? 1 : 0.5 },
      { label: "Document layout", weight: 15, value: fileType === "pdf" ? (layout.isScanned ? 0 : layout.hasColumns ? 0.5 : null) : null },
      { label: "Contribution descriptions", weight: 25, value: quality },
      { label: "Core sections", weight: 20, value: [resume.education.length, resume.experience.length || resume.projects.length, resume.skills.length, resume.summary].filter(Boolean).length / 4 },
      { label: "Contact details and readable text", weight: 15, value: [resume.contact.fullName, resume.contact.email || resume.contact.phone, !/\uFFFD/.test(resume.normalizedText)].filter(Boolean).length / 3 }
    ];
    const assessed = checks.filter(item => item.value !== null);
    const coverage = assessed.reduce((sum, item) => sum + item.weight, 0);
    return { score: Math.round(100 * assessed.reduce((sum, item) => sum + item.value * item.weight, 0) / coverage),
      coverage, checks, counts, quality: Math.round(quality * 100) };
  }

  function summaryOptions(resume, evidence, role) {
    // Use only stated skills and parsed records, with no inference from the listing.
    const model = {
      professional: { targetRole: role?.title || "", careerClassification: {} },
      experience: resume.experience,
      education: resume.education,
      projects: resume.projects,
      skillGroups: [{ items: [...evidence.values()].map(mentions => mentions.find(item => item.section === "skills" && !item.limited)?.surface).filter(Boolean) }]
    };
    return Intelligence.summaries(model, role, model.experience.length ? "early_career" : "fresher");
  }

  function assess(resume, jd, { layout = {}, fileType = "txt", titleOverride = "", now = new Date() } = {}) {
    const title = titleOverride || jd.jobTitle;
    const normalizedTitle = jd.jobTitle.replace(/\s*\([^)]*\)\s*$/, "");
    const role = Intelligence.resolve(title.replace(/\s*\([^)]*\)\s*$/, ""));
    const sections = Sections.detectSections(resume.normalizedText, "resume");
    const evidence = skillEvidence(resume, sections);
    const unscoredClauses = [...new Set(jd.qualificationClauses.filter(item =>
      ["required", "preferred"].includes(item.strength) && !degree.test(item.text) &&
      !/\byears?\b/i.test(item.text) && !Taxonomy.extractSkillsFromText(item.text).length
    ).map(item => take(item.text)))];
    const skillRows = skillRequirements(jd, evidence);
    const experience = evaluateExperience(jd, resume, title, now);
    const education = evaluateEducation(jd, resume);
    const other = evaluateOther(jd, resume);
    const roles = resume.experience.map(item => item.role).filter(Boolean);
    const alignedRole = roles.find(item => key(item) === key(title) || (roleFamily(title) && roleFamily(item) === roleFamily(title)));
    const duties = jd.responsibilities.flatMap(duty => Taxonomy.extractSkillsFromText(duty).map(hit => hit.canonical));
    const alignment = [...new Set(duties)].map(skill => ({ label: skill, ...compareSkill(skill, evidence) }));
    if (title && roles.length) alignment.unshift({ label: title, status: key(alignedRole) === key(title) ? "exact" : alignedRole ? "partial" : "unconfirmed",
      evidence: alignedRole ? { section: "experience", excerpt: alignedRole } : null });
    const groups = {
      required: skillRows.filter(item => item.strength === "required"),
      experience: experience.filter(item => item.strength !== "preferred"),
      alignment, preferred: [...skillRows.filter(item => item.strength === "preferred"), ...experience.filter(item => item.strength === "preferred")],
      education, other
    };
    const breakdown = Object.entries(groups).map(([id, rows]) => {
      const value = row => row.months !== undefined && row.status !== "exact"
        ? (row.min && row.months < row.min * 12 ? row.months / (row.min * 12) : 0)
        : statusPoints[row.status];
      return { id, label: labels[id], weight: weights[id], percent: rows.length ? 100 * rows.reduce((sum, row) => sum + value(row), 0) / rows.length : null, rows };
    });
    const applicable = breakdown.filter(item => item.percent !== null);
    const coverage = applicable.reduce((sum, row) => sum + row.weight, 0);
    const score = coverage ? Math.round(applicable.reduce((sum, row) => sum + row.percent * row.weight, 0) / coverage) : null;
    const gaps = [...groups.experience, ...education, ...other, ...groups.required].filter(item => missing.has(item.status));
    const readiness = assessDocument(resume, sections, layout, fileType);
    const summaries = summaryOptions(resume, evidence, role);
    const summarySkills = [...evidence].filter(([, sources]) => sources.some(item => item.section === "summary"));
    const summaryOnly = summarySkills.filter(([, sources]) => sources.every(item => item.section === "summary")).map(([skill]) => skill);
    const clauses = resume.summary.split(/(?<=[.!?])\s+/).map(text => key(text).replace(/[^a-z0-9 ]/g, "")).filter(Boolean);
    const summaryChecks = [];
    if (summaryOnly.length) summaryChecks.push("Summary-only skill claims to corroborate where possible: " + summaryOnly.join(", ") + ".");
    if (clauses.length > new Set(clauses).size) summaryChecks.push("The summary repeats a sentence. Keep the clearest version.");
    if (resume.summary.split(/\s+/).length > 100) summaryChecks.push("The summary exceeds 100 words. Review it for repetition and keep the most relevant facts.");
    const recommendations = gaps.map(item => ({
      issue: item.label, evidence: item.evidence?.excerpt || item.source || "The resume does not establish this requirement.",
      severity: groups.required.includes(item) ? "Required skill" : "Eligibility",
      action: item.status === "partial" ? "Clarify the documented evidence if it accurately reflects your work."
        : "Verify whether you meet this requirement. Add supporting details only if you can substantiate them."
    }));
    if (!resume.summary) recommendations.push({ issue: "No distinct summary", evidence: "No summary section was extracted.", severity: "Resume writing", action: "Use the documented experience, projects or education to write a short summary." });
    const transferables = [...evidence.entries()].filter(([skill, sources]) =>
      sources.some(source => !source.limited) && !skillRows.some(row => row.label === skill || row.options?.some(option => option.skill === skill)))
      .map(([skill, sources]) => ({ label: skill, evidence: sources.find(source => !source.limited) }));
    return { score, breakdown, coverage, gaps, readiness, recommendations, skillRows, transferables, experience, education, other, unscoredClauses,
      originalTitle: jd.jobTitle, normalizedRole: role?.title || titleOverride || normalizedTitle, titleOverride,
      summaries, summaryChecks, summary: take(resume.summary, 1600) };
  }
  function assessQualifications(candidate, jd, title, now = new Date()) {
    const sections = [{ canonical: "skills", text: candidate.skills.join("\n") }];
    const evidence = skillEvidence(candidate, sections);
    return {
      skills: skillRequirements(jd, evidence),
      experience: evaluateExperience(jd, candidate, title || jd.jobTitle, now),
      education: evaluateEducation(jd, candidate)
    };
  }

  return { assess, assessQualifications };
});
