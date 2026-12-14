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
    "Software Testing": ["Unit Testing", "Integration Testing", "API Testing", "API Response Testing"],
    "API Testing": ["API Response Testing"]
  };
  const degreePatterns = [
    [5, /\b(?:doctorate|ph\.?\s*d)\b/i],
    [4, /\b(?:master\w*|m\.?\s*(?:tech|sc|eng|ba|des|com|ed|ca)|m\.(?:a|e|s)|ma)\b/i],
    [3, /\b(?:bachelor\w*|b\.?\s*(?:tech|sc|eng|ba|des|com|ed|fa|ca)|b\.(?:e|a)|undergraduate degree)\b/i],
    [2, /\b(?:associate(?:'s)? degree|diploma)\b/i]
  ];
  const degree = /\b(?:degree|doctorate|ph\.?d|master\w*|bachelor\w*|[bm]\.?\s*(?:tech|sc|eng|ba|des|com|ed|fa)|b\.e|diploma)\b/i;
  const disciplineAliases = new Map(Object.entries({
    cse: "computer science", "computer science and engineering": "computer science",
    it: "information technology", ece: "electronics and communication engineering",
    "electronics and communications engineering": "electronics and communication engineering",
    eee: "electrical and electronics engineering", bba: "business administration"
  }));
  const missing = new Set(["missing", "partial", "unconfirmed"]);
  const statusPoints = { exact: 1, equivalent: 1, partial: 0.5, unconfirmed: 0, missing: 0 };
  const nonClaims = /\b(?:no\s+(?:experience|knowledge|proficiency)|not\s+(?:familiar|experienced|proficient)|never\s+(?:used|worked)|looking to learn|interested in learning|seeking to learn)\b/i;
  const exposure = /\b(?:exposure to|basic familiarity|currently learning|introductory|observed|familiarity with)\b/i;
  const bullets = /^[ \t]*(?:[-*•◦▪●‣·]|\d+[.)])\s+(.+)/;
  const take = (value, limit = 280) => String(value || "").trim().slice(0, limit);
  const key = text => String(text || "").toLowerCase().trim();

  const levels = { beginner: 1, basic: 1, intermediate: 2, advanced: 3, expert: 4 };
  const phraseKey = value => key(value).normalize("NFKC").replace(/[‐‑–—-]/g, " ").replace(/\s+/g, " ");
  const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function compareSkill(skill, evidence, proficiency = "") {
    const sources = evidence.get(phraseKey(skill)) || [];
    const qualifies = source => {
      if (levels[proficiency] === 1) return !source.limited || source.level > 0;
      if (source.limited) return false;
      return !proficiency || source.level >= levels[proficiency];
    };
    const direct = sources.find(qualifies);
    if (direct) return { status: phraseKey(direct.surface) === phraseKey(skill) ? "exact" : "equivalent", evidence: direct };
    const developedApis = skill === "REST APIs" && !proficiency && evidence.get(phraseKey("REST API Development"))?.find(qualifies);
    if (developedApis) return { status: "equivalent", evidence: developedApis };
    const part = sources[0] || (partialSkills[skill] || []).map(name => evidence.get(phraseKey(name))?.[0]).find(Boolean);
    if (part) return { status: "partial", evidence: part, proficiency };
    return { status: "missing", proficiency };
  }

  function skillEvidence(resume, sections, requested = []) {
    const found = new Map();
    const phrases = [...new Set(requested)].map(skill => ({
      skill, pattern: new RegExp("(?<![\\p{L}\\p{N}])" + escapeRegExp(skill.trim()).replace(/[ -]+/g, "[\\s‐‑–—-]+") + "(?![\\p{L}\\p{N}])", "iu")
    }));
    const record = (text, section) => {
      for (const clause of String(text || "").split(/\r?\n|;|(?<=[.!?])\s+(?=[A-Z])/)) {
        if (nonClaims.test(clause)) continue;
        const hits = Taxonomy.extractSkillsFromText(clause, { isSkillsSection: ["skills", "certifications"].includes(section) });
        for (const {skill, pattern} of phrases) {
          if (hits.some(hit => phraseKey(hit.canonical) === phraseKey(skill))) continue;
          const match = clause.match(pattern);
          if (!match) continue;
          // Honor the taxonomy's ambiguity checks for known aliases in prose.
          if (Taxonomy.extractSkillsFromText(match[0], { isSkillsSection: true }).some(hit => hit.matchedSurface.length === match[0].length)) continue;
          hits.push({ canonical: skill, matchedSurface: match[0], index: match.index });
        }
        for (const hit of hits) {
          const before = clause.slice(0, hit.index).split(/[,;•]/).at(-1).slice(-65);
          const after = clause.slice(hit.index + hit.matchedSurface.length);
          if (/\b(?:no|not using|without|lack of)\s+(?:prior\s+)?$/i.test(before)) continue;
          const qualifier = before.match(/\b(beginner|basic|intermediate|advanced|expert)(?:[ -]level)?(?:\s+(?:proficiency|skills?|knowledge)(?:\s+(?:of|in))?)?\s*$/i)
            || after.match(/^\s*[(–—:-]\s*(beginner|basic|intermediate|advanced|expert)\b/i);
          const level = levels[qualifier?.[1]?.toLowerCase()] || 0;
          const limited = level === 1 || exposure.test(before) || /^(?:\s+only)?\s+(?:basics|fundamentals)\b/i.test(after);
          const name = phraseKey(hit.canonical);
          const sources = found.get(name) || [];
          const source = { excerpt: take(clause), section, surface: hit.matchedSurface, limited, level, label: hit.canonical };
          if (!sources.some(item => item.excerpt === source.excerpt)) sources.push(source);
          found.set(name, sources);
        }
      }
    };
    for (const section of sections) if (["skills", "summary", "experience", "projects", "certifications"].includes(section.canonical)) record(section.text, section.canonical);
    for (const item of resume.experience) for (const bullet of item.bullets) record(bullet, "experience");
    for (const item of resume.projects) for (const bullet of item.bullets) record(bullet, "projects");
    for (const item of resume.certifications || []) record(typeof item === "string" ? item : item.name || item.title, "certifications");
    return found;
  }

  const requestedSkills = jd => [...jd.requiredSkills, ...jd.preferredSkills, ...jd.unspecifiedSkills];
  function skillRequirements(jd, evidence) {
    const requirements = [];
    for (const strength of ["required", "preferred", "unspecified"]) {
      const standalone = jd.standaloneSkills[strength];
      for (const skill of standalone) {
        if (strength !== "required" && jd.standaloneSkills.required.includes(skill)) continue;
        if (strength === "unspecified" && jd.standaloneSkills.preferred.includes(skill)) continue;
        const source = jd.evidence.filter(item => item.field === strength + "Skills" && phraseKey(item.value) === phraseKey(skill))
          .sort((a, b) => (levels[b.proficiency] || 0) - (levels[a.proficiency] || 0))[0];
        requirements.push({ strength, label: skill, source: source?.sourceText, ...compareSkill(skill, evidence, source?.proficiency) });
      }
      for (const group of jd.alternativeGroups.filter(item => item.strength === strength)) {
        const stronger = strength === "required" ? [] : jd.standaloneSkills.required;
        if (group.options.some((skill, index) => !group.proficiencies?.[index] && (standalone.includes(skill) || stronger.includes(skill)))) continue;
        const label = group.options.join(" or ");
        if (requirements.some(item => key(item.label) === key(label))) continue;
        const options = group.options.map((skill, index) => ({ skill, ...compareSkill(skill, evidence, group.proficiencies?.[index]) }));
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
    const clauses = jd.qualificationClauses.filter(item => !item.kind && !["responsibilities", "benefits", "about_company", "about_role", "eligibility"].includes(item.section));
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

  const disciplineKey = text => {
    const normalized = phraseKey(text).replace(/&/g, "and").replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
    return disciplineAliases.get(normalized) || normalized;
  };

  function educationParts(text) {
    const levels = degreePatterns.filter(([, pattern]) => pattern.test(text)).map(([rank]) => rank);
    const marker = text.match(/\b(?:in|major(?:ing)? in|discipline:)\s+(.+)/i);
    const related = /\b(?:related (?:academic )?(?:field|discipline|degree)|equivalent)\b/i.test(text);
    const field = (marker?.[1] || "").replace(/\s+or (?:above|higher)\b/gi, "")
      .replace(/\s+(?:and|with)\s+(?:at least |minimum )?\d+.*$/i, "");
    const disciplines = field.split(/[,;]|\s+or\s+|\s+and\/or\s+|\s+\/\s+/i)
      .map(item => item.replace(/^\s*(?:or|and)\s+/i, "").replace(/\s+(?:is\s+)?(?:required|preferred|mandatory).*$/i, "")
        .replace(/\s*\((?:[a-z]{2,5}|or related[^)]*)\)\s*$/i, "").trim())
      .filter(item => item && !/^(?:(?:an?\s+)?related\b|(?:an?\s+)?equivalent\b)/i.test(item))
      .map(disciplineKey).filter(Boolean);
    return { levels, disciplines, related, minimum: /\b(?:at least|minimum|or higher|or above)\b/i.test(text) };
  }

  function evaluateEducation(jd, resume) {
    const clauses = jd.qualificationClauses.filter(item => item.kind === "education");
    return clauses.map(({text, strength}) => {
      const alternatives = text.split(/\s+or\s+(?=(?:an?\s+)?(?:bachelor|master|associate|doctorate|[bm]\.(?:tech|sc|des)|ph\.?d)\b)/i)
        .map(educationParts);
      const accepted = [...new Set(alternatives.flatMap(option => option.disciplines))];
      const related = alternatives.some(option => option.related);
      const records = resume.education.filter(item => item.degree && !item.pursuing).map(item => {
        const rank = degreePatterns.find(([, pattern]) => pattern.test(item.degree))?.[0];
        const inlineField = item.degree.match(/\bin\s+(.+)/i)?.[1];
        const trailing = inlineField || degreePatterns.reduce((value, [, pattern]) => value.replace(pattern, ""), item.degree)
          .replace(/^\s*(?:degree|of (?:science|arts|design|engineering|technology|commerce|education))?\s*(?:in|,|[-–—])?\s*/i, "");
        const fields = [...new Set([item.stream, trailing].filter(Boolean).map(disciplineKey))];
        return alternatives.map(option => {
          const level = Boolean(rank && (option.levels.length ? option.levels.some(wanted => rank === wanted || option.minimum && rank > wanted) : rank >= 3));
          const discipline = option.disciplines.length ? fields.some(field => option.disciplines.includes(field)) : !option.related;
          return { item, level, discipline, fields };
        });
      }).flat();
      const full = records.find(record => record.level && record.discipline);
      const closest = full || records.find(record => record.level) || records.find(record => record.discipline) || records[0];
      const levelStatus = closest?.level ? "met" : "missing";
      const disciplineStatus = closest?.discipline ? (accepted.length ? "met" : "not specified") :
        related || closest?.level && !closest.fields.length ? "unconfirmed" : "missing";
      const reason = "Degree level " + levelStatus + ". Discipline " + disciplineStatus +
        (accepted.length ? " (accepted: " + accepted.join(", ") + ")" : "") + ".";
      const excerpt = closest && [closest.item.degree, closest.item.stream && !key(closest.item.degree).includes(key(closest.item.stream)) ? closest.item.stream : ""].filter(Boolean).join(" — ");
      return { label: take(text), strength, status: full ? "equivalent" : disciplineStatus === "unconfirmed" ? "unconfirmed" : "missing",
        levelStatus, disciplineStatus, reason, source: reason,
        evidence: excerpt ? { section: "education", excerpt: take(excerpt + ". " + reason) } : { section: "education", excerpt: reason } };
    });
  }

  function evaluateOther(jd, resume) {
    return jd.qualificationClauses.filter(item => ["required", "eligibility"].includes(item.strength) && item.kind !== "skill" &&
      /\b(?:work authori[sz]ation|visa sponsorship|security clearance|driver.s licen[cs]e|certified|certification|weekend|night shifts?|relocat|notice period|must (?:currently )?(?:reside|live|be based))/i.test(item.text))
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
    const evidence = skillEvidence(resume, sections, requestedSkills(jd));
    const unscoredClauses = [...new Set(jd.qualificationClauses.filter(item =>
      ["required", "preferred", "eligibility"].includes(item.strength) && !item.kind && !degree.test(item.text) &&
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
      alignment, preferred: [...skillRows.filter(item => item.strength === "preferred"), ...experience.filter(item => item.strength === "preferred"), ...education.filter(item => item.strength === "preferred")],
      education: education.filter(item => item.strength !== "preferred"), other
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
    const gaps = [...groups.experience, ...groups.education, ...other, ...groups.required].filter(item => missing.has(item.status));
    const readiness = assessDocument(resume, sections, layout, fileType);
    const summaries = summaryOptions(resume, evidence, role);
    const summarySkills = [...evidence].filter(([, sources]) => sources.some(item => item.section === "summary"));
    const summaryOnly = summarySkills.filter(([, sources]) => sources.every(item => item.section === "summary")).map(([, sources]) => sources[0].label);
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
      sources.some(source => !source.limited) && !skillRows.some(row => phraseKey(row.label) === skill || row.options?.some(option => phraseKey(option.skill) === skill)))
      .map(([skill, sources]) => ({ label: sources[0].label || skill, evidence: sources.find(source => !source.limited) }));
    return { score, breakdown, coverage, gaps, readiness, recommendations, skillRows, transferables, experience, education, other, unscoredClauses,
      originalTitle: jd.jobTitle, normalizedRole: role?.title || titleOverride || normalizedTitle, titleOverride,
      summaries, summaryChecks, summary: take(resume.summary, 1600) };
  }
  function assessQualifications(candidate, jd, title, now = new Date()) {
    const sections = [{ canonical: "skills", text: candidate.skills.join("\n") }];
    const evidence = skillEvidence(candidate, sections, requestedSkills(jd));
    return {
      skills: skillRequirements(jd, evidence),
      experience: evaluateExperience(jd, candidate, title || jd.jobTitle, now),
      education: evaluateEducation(jd, candidate)
    };
  }

  return { assess, assessQualifications };
});
