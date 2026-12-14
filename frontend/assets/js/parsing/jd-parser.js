(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(
      require("./layout-normalizer"),
      require("./section-classifier"),
      require("./skill-taxonomy")
    );
  } else {
    root.JXA_JdParser = factory(
      root.JXA_LayoutNormalizer,
      root.JXA_SectionClassifier,
      root.JXA_SkillTaxonomy
    );
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Layout, Classifier, Taxonomy) {
  "use strict";

  const REQUIRED_CUE_RE = /\b(?:must\s+(?:have|be|join|reside|live|possess|hold|demonstrate|know|complete)|required|mandatory|essential|minimum\s+requirement|candidates\s+must\s+possess|proficiency\s+required|is\s+required|are\s+required|strictly\s+required)\b/i;
  const PREFERRED_CUE_RE = /\b(?:preferred|desirable|nice\s+to\s+have|advantageous|bonus|added\s+advantage|familiarity\s+is\s+a\s+plus|good\s+to\s+have|plus)\b/i;
  const NEGATION_CUE_RE = /\b(?:no\s+prior\s+experience|freshers\s+are\s+welcome|not\s+mandatory|not\s+required|no\s+degree\s+requirement|without\s+prior\s+experience|optional)\b/i;

  function isNegatedRequirement(text) {
    if (PREFERRED_CUE_RE.test(text) && /(?:\b(?:preferred|desirable|a plus|nice to have)\b[^.;]{0,40}\bnot\s+(?:required|mandatory)\b|\bnot\s+(?:required|mandatory)\b[^.;]{0,40}\bbut\s+(?:preferred|desirable)\b)/i.test(text)) return false;
    return NEGATION_CUE_RE.test(text);
  }

  function addEvidence(evidence, field, value, sourceText, sourceSection, rule, confidence) {
    evidence.push({ field, value, sourceText: String(sourceText || "").slice(0, 300), sourceSection, rule, confidence });
  }

  function extractCompanyAndTitle(text, portalMeta = {}, evidence = []) {
    let jobTitle = String(portalMeta.title || "").trim();
    let companyName = String(portalMeta.company || "").trim();

    if (jobTitle) addEvidence(evidence, "jobTitle", jobTitle, jobTitle, "portalMeta", "structured-portal-title", "high");
    if (companyName) addEvidence(evidence, "companyName", companyName, companyName, "portalMeta", "structured-portal-company", "high");

    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

    if (!jobTitle) {
      const labelM = text.match(/^(?:Job\s+Title|Position|Role|Designation)\s*:\s*(.+)$/im);
      if (labelM) {
        jobTitle = labelM[1].trim();
        addEvidence(evidence, "jobTitle", jobTitle, labelM[0], "header", "explicit-title-label", "high");
      }
    }

    if (!companyName) {
      const compLabel = text.match(/^(?:Company|Employer|Organization|Hiring\s+Organization)\s*:\s*(.+)$/im);
      if (compLabel) {
        companyName = compLabel[1].trim();
        addEvidence(evidence, "companyName", companyName, compLabel[0], "header", "explicit-company-label", "high");
      }
    }

    // Check hiring statements: "Acme Technologies is hiring a Backend Developer"
    if (!companyName || !jobTitle) {
      const hiringM = text.match(/\b([A-Z][A-Za-z0-9&., ]{1,45}?)\s+(?:is\s+hiring|are\s+hiring|is\s+looking\s+for)\s+(?:a|an)?\s*([A-Z][A-Za-z0-9/& -]{2,55}?)(?:\.|,|\n|$)/);
      if (hiringM) {
        if (!companyName) {
          companyName = hiringM[1].trim();
          addEvidence(evidence, "companyName", companyName, hiringM[0], "header", "hiring-statement-company", "high");
        }
        if (!jobTitle) {
          jobTitle = hiringM[2].trim();
          addEvidence(evidence, "jobTitle", jobTitle, hiringM[0], "header", "hiring-statement-title", "high");
        }
      }
    }

    // "Join the ... team at Example Industries" (case-sensitive capitalized org)
    if (!companyName) {
      const joinM = text.match(/\b(?:at|join)\s+([A-Z][A-Za-z0-9&.-]+(?:\s+[A-Z][A-Za-z0-9&.-]+){0,3})\b/);
      if (joinM && !/^(?:The|Our|This|Your|A|An)\b/.test(joinM[1])) {
        companyName = joinM[1].trim();
        addEvidence(evidence, "companyName", companyName, joinM[0], "header", "join-at-company", "medium");
      }
    }

    // First line fallback for job title if short and clean
    if (!jobTitle && lines.length > 0 && lines[0].length <= 80 && !/^(?:about|overview|responsibilities|requirements)/i.test(lines[0])) {
      const [firstPart] = lines[0].split(/\s*(?:\||--|—|@)\s*/);
      if (firstPart && firstPart.length >= 3 && firstPart.length <= 70) {
        jobTitle = firstPart.trim();
        addEvidence(evidence, "jobTitle", jobTitle, lines[0], "header", "header-first-line", "medium");
      }
    }

    return { jobTitle, companyName };
  }

  function extractExperienceRequirements(text, evidence = []) {
    let minYears = null, maxYears = null, isFresher = false;
    const skillExperience = [];

    if (/\b(?:fresher|freshers\s+are\s+welcome|entry[- ]level|no\s+prior\s+experience(?:\s+required)?|0\s*[-–]\s*1\s+years?)\b/i.test(text)) {
      isFresher = true;
      minYears = 0;
      addEvidence(evidence, "experienceRequirement", "Fresher / 0 years", "Fresher/Entry-level", "Requirements", "fresher-cue", "high");
    }

    const rangeM = text.match(/\b(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\+?\s*years?\b(?:\s+of\s+(?:[a-z]+\s+){0,3}experience)?/i);
    if (rangeM) {
      minYears = Number(rangeM[1]);
      maxYears = Number(rangeM[2]);
      addEvidence(evidence, "experienceRequirement", `${minYears}-${maxYears} years`, rangeM[0], "Requirements", "experience-range", "high");
    } else {
      const minM = text.match(/\b(?:minimum\s+of\s+|at\s+least\s+)?(\d{1,2})\+?\s*years?\s+of\s+(?:[a-z]+\s+){0,3}experience\b/i);
      if (minM) {
        minYears = Number(minM[1]);
        addEvidence(evidence, "experienceRequirement", `${minYears}+ years`, minM[0], "Requirements", "experience-min", "high");
      }
    }

    return { minYears, maxYears, isFresher, skillExperience };
  }

  function extractLocationAndEmployment(text, portalMeta = {}) {
    let workArrangement = "unspecified";
    if (/\bremote\b/i.test(text) && !/\bremote\s+work\s+is\s+not\s+available\b/i.test(text)) workArrangement = "remote";
    else if (/\bhybrid\b/i.test(text)) workArrangement = "hybrid";
    else if (/\bon[- ]?site\b|\bin[- ]?office\b/i.test(text)) workArrangement = "onsite";

    let employmentType = "";
    const empM = text.match(/\b(Full[- ]?Time|Part[- ]?Time|Internship|Contract|Temporary|Permanent)\b/i);
    if (empM) employmentType = empM[1];

    const locations = [];
    if (portalMeta.location) locations.push(String(portalMeta.location).trim());
    const locLabel = text.match(/^(?:Location|Work\s+Location|Job\s+Location)\s*:\s*(.+)$/im);
    if (locLabel) {
      locLabel[1].split(/[|;/]/).map(s => s.trim()).filter(Boolean).forEach(l => {
        if (!locations.includes(l)) locations.push(l);
      });
    }

    return {
      location: locations[0] || "",
      locations,
      workArrangement,
      employmentType
    };
  }

  function extractCompensation(text, evidence = []) {
    const compM = text.match(/(?:₹|INR|USD|\$|EUR|€|£)\s*\d[\d,.]*(?:\s*(?:-|–|to)\s*(?:₹|INR|USD|\$|EUR|€|£)?\s*\d[\d,.]*)?(?:\s*(?:LPA|CTC|per\s+annum|p\.a\.|\/year|\/month|\/hour|hr))?|\b\d+(?:\.\d+)?\s*(?:-|–|to)\s*\d+(?:\.\d+)?\s*(?:LPA|CTC)\b/i);
    if (!compM) return null;
    addEvidence(evidence, "compensation", compM[0], compM[0], "Compensation", "explicit-compensation", "high");
    return { raw: compM[0].trim() };
  }

  const proficiency = /^(?:(advanced|expert|intermediate|basic|beginner)(?:[ -]level)?(?:\s+(?:proficiency|knowledge|skills?|familiarity))?(?:\s+(?:of|in|with))?\s+)|\s*\((advanced|expert|intermediate|basic|beginner)\)$/i;
  const requirementIntro = /^(?:(?:demonstrated|working|strong|hands-on)\s+)?(?:experience|knowledge|proficiency|familiarity|understanding|competency|skills?)\s+(?:of|in|with)\s+/i;
  const nonSkillClause = /^(?:(?:we|you|our|the (?:role|company|candidate|ideal candidate)|candidates?|apply|join|this (?:role|position|job)|equal opportunity|job description|key requirements|please|working at|successful candidates)\b|.*:\s*$)/i;
  const educationCue = /\b(?:bachelor\w*|master\w*|b\.?(?:tech|sc|des|eng)|b\.(?:a|e)|m\.?(?:tech|sc|des|eng|ba)|ph\.?d|doctorate|associate(?:'s)? degree|degree|high school diploma)\b/i;

  const isExplicitSkillSection = section => /(?:skills|nice to have|must have)/i.test(section.rawHeading);

  function explicitSkills(sentence, section, strength, buckets, evidence) {
    const body = sentence.trim().replace(/^\d+[.)]\s+/, "").replace(/[.!]$/, "")
      .replace(/^(?:must have|required skills?\s*:|preferred skills?\s*:)\s*/i, "")
      .replace(/\s+(?:is |are )?(?:required|preferred|desirable|mandatory)(?:,? not required)?$/i, "")
      .replace(requirementIntro, "");
    if (!body || nonSkillClause.test(body) || /\b(?:years? of|visa sponsorship|security clearance|work authori[sz]ation)\b/i.test(body)) return false;
    const add = (value, qualifier, standalone) => {
      buckets[strength + "Skills"].add(value);
      if (standalone) buckets.standaloneSkills[strength].add(value);
      evidence.push({ field: strength + "Skills", value, sourceText: sentence, sourceSection: section,
        rule: "explicit-skill-phrase", confidence: "high", proficiency: qualifier });
    };
    const read = phrase => {
      let text = phrase.trim().replace(requirementIntro, "");
      const qualifiers = [...text.matchAll(new RegExp(proficiency.source, "gi"))];
      text = text.replace(new RegExp(proficiency.source, "gi"), "").trim();
      const exact = Taxonomy.extractSkillsFromText(text, { isSkillsSection: true }).find(hit => hit.matchedSurface.length === text.length);
      return { name: exact?.canonical || text, proficiency: qualifiers.at(-1)?.slice(1).find(Boolean)?.toLowerCase() || "" };
    };
    let added = false;
    // Preserve the comma series in "AWS, Azure or GCP" as one alternative group.
    const alternativeSeries = /\bor\b/i.test(body) && !/\band\b|;/i.test(body);
    for (const item of (alternativeSeries ? [body] : body.split(/[,;|•](?![^()]*\))/))) {
      const trimmed = item.trim();
      if (!trimmed) continue;
      const exactPhrase = Taxonomy.extractSkillsFromText(trimmed, { isSkillsSection: true }).some(hit => hit.matchedSurface.length === trimmed.length);
      const compound = /\b(?:health and safety|financial planning and analysis|monitoring and evaluation|research and development|cutting and sewing|teaching and learning|learning and development)\b/i;
      const units = exactPhrase || compound.test(trimmed) ? [trimmed] : trimmed.split(/\s+and\s+(?![^()]*\))/i);
      for (const unit of units) {
        const options = (exactPhrase ? [unit] : unit.split(/,?\s+or\s+|,(?![^()]*\))/i)).map(read)
          .filter(option => option.name && option.name.length <= 140 && /[\p{L}]/u.test(option.name));
        if (!options.length) continue;
        added = true;
        for (const option of options) add(option.name, option.proficiency, options.length === 1);
        if (options.length > 1) buckets.alternativeGroups.push({ label: sentence.trim(), options: options.map(o => o.name),
          proficiencies: options.map(o => o.proficiency), strength });
      }
    }
    return added;
  }

  function qualificationStrength(sentence, section) {
    if (isNegatedRequirement(sentence)) return "negated";
    if (["responsibilities", "benefits", "about_company", "about_role", "eligibility"].includes(section)) return section;
    if (PREFERRED_CUE_RE.test(sentence)) return "preferred";
    if (REQUIRED_CUE_RE.test(sentence)) return "required";
    if (section === "preferred_qualifications") return "preferred";
    return section === "required_qualifications" ? "required" : "unspecified";
  }

  function classifySentenceSkills(sentence, sectionCanonical, buckets, evidence) {
    const hits = Taxonomy.extractSkillsFromText(sentence, { isSkillsSection: sectionCanonical === "required_qualifications" || sectionCanonical === "preferred_qualifications" });
    if (!hits.length) return;

    const isNegated = isNegatedRequirement(sentence);
    if (isNegated) {
      buckets.negatedRequirements.push(sentence.trim());
      addEvidence(evidence, "negatedRequirements", sentence.trim(), sentence, sectionCanonical, "negation-cue", "high");
      return;
    }

    let strength = "unspecified";
    if (PREFERRED_CUE_RE.test(sentence)) strength = "preferred";
    else if (REQUIRED_CUE_RE.test(sentence) || sectionCanonical === "required_qualifications") strength = "required";
    else if (sectionCanonical === "preferred_qualifications") strength = "preferred";

    const ordered = [...hits].sort((a, b) => a.index - b.index);
    const alternativeSkills = new Set();
    for (let i = 0; i < ordered.length - 1; i++) {
      const first = ordered[i];
      let last = i;
      while (last < ordered.length - 1 &&
        /^\s*(?:,|,?\s*\bor\b)\s*$/i.test(sentence.slice(ordered[last].index + ordered[last].matchedSurface.length, ordered[last + 1].index))) last++;
      const phrase = sentence.slice(first.index, ordered[last].index + ordered[last].matchedSurface.length);
      if (last === i || !/\bor\b/i.test(phrase)) continue;
      const options = ordered.slice(i, last + 1).map(hit => hit.canonical);
      options.forEach(skill => alternativeSkills.add(skill));
      buckets.alternativeGroups.push({ label: sentence.trim(), options, strength });
      addEvidence(evidence, "alternativeGroups", options.join(" OR "), sentence, sectionCanonical, "alternative-group", "high");
      i = last;
    }

    for (const h of hits) {
      if (strength === "required") buckets.requiredSkills.add(h.canonical);
      else if (strength === "preferred") buckets.preferredSkills.add(h.canonical);
      else buckets.unspecifiedSkills.add(h.canonical);
      if (!alternativeSkills.has(h.canonical)) buckets.standaloneSkills[strength].add(h.canonical);
      addEvidence(evidence, `${strength}Skills`, h.canonical, sentence, sectionCanonical, `explicit-${strength}-skill`, "high");
    }
  }

  function parseJobDescription(rawText, portalMeta = {}) {
    const cleanText = String(rawText || "").replace(/\*\*|__/g, "").replace(/^\s*#{1,6}[ \t]+/gm, "");
    const normalizedText = Layout.reconstructWrappedLines(cleanText, line => Classifier.isSectionHeading(line, "jd"));
    const classification = Classifier.classifyDocumentType(normalizedText, "jd");
    // Generic line reconstruction can merge consecutive lowercase skill items.
    const rawSections = Classifier.detectSections(Layout.normalizeUnicodeAndTypography(cleanText), "jd");
    const sections = Classifier.detectSections(normalizedText, "jd").map((section, index) => {
      const raw = rawSections[index];
      if (!isExplicitSkillSection(section) || section.rawHeading !== raw?.rawHeading) return section;
      // Keep list lines, while joining explicit conjunction continuations and hyphenation.
      const lines = raw.lines.reduce((result, line) => {
        const value = line.trim();
        const previous = result.at(-1);
        if (previous && /[a-z]-$/i.test(previous) && /^[a-z]/.test(value)) result[result.length - 1] = previous.slice(0, -1) + value;
        else if (previous && /^(?:and|or)\s/i.test(value)) result[result.length - 1] += " " + value;
        else result.push(value);
        return result;
      }, []);
      return { ...section, text: lines.join("\n") };
    });
    const evidence = [];

    const { jobTitle, companyName } = extractCompanyAndTitle(normalizedText, portalMeta, evidence);
    const expReq = extractExperienceRequirements(normalizedText, evidence);
    const locEmp = extractLocationAndEmployment(normalizedText, portalMeta);
    const compensation = extractCompensation(normalizedText, evidence);

    const buckets = {
      requiredSkills: new Set(),
      preferredSkills: new Set(),
      unspecifiedSkills: new Set(),
      alternativeGroups: [],
      standaloneSkills: { required: new Set(), preferred: new Set(), unspecified: new Set() },
      negatedRequirements: []
    };
    const responsibilities = [];
    const benefits = [];
    const requiredEducation = [];
    const qualificationClauses = [];

    for (const sec of sections) {
      const lines = sec.text.split(/\r?\n/).map(l => l.replace(/^(?:•|-|\*)\s+/, "").trim()).filter(Boolean);
      for (const ln of lines) {
        // Split multi-sentence lines cleanly on period+space
        const sentences = ln.split(/;\s+|(?<=[.!?])\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean);
        for (const sent of sentences) {
          const strength = qualificationStrength(sent, sec.canonical);
          const explicitList = isExplicitSkillSection(sec);
          const clause = { text: sent, section: sec.canonical, strength, kind: "" };
          qualificationClauses.push(clause);
          if (strength === "responsibilities") { responsibilities.push(sent); continue; }
          if (strength === "benefits") { benefits.push(sent); continue; }
          if (["about_company", "about_role", "eligibility"].includes(strength)) continue;
          if (educationCue.test(sent) && !nonSkillClause.test(sent)) {
            if (strength === "required" || strength === "preferred") {
              clause.kind = "education";
              if (strength === "required") requiredEducation.push(sent);
            }
            continue;
          }
          if (/\b(?:work authori[sz]ation|visa sponsorship|security clearance|driver.s licen[cs]e|notice period|relocat|night shifts?|weekends?|must (?:be willing to travel|join|reside|live|be based))\b/i.test(sent) &&
              ["required", "preferred"].includes(strength)) { clause.kind = "condition"; continue; }
          if (explicitList && ["required", "preferred"].includes(strength) &&
              !/^experience\s*:/i.test(sent) && !/\b\d+\+?\s+years?\b/i.test(sent)) {
            if (explicitSkills(sent, sec.canonical, strength, buckets, evidence)) clause.kind = "skill";
            else if (nonSkillClause.test(sent)) clause.kind = "context";
            continue;
          }
          if (/^\s*[A-Za-z][A-Za-z -]{0,70}:\s*$/.test(sent)) { clause.kind = "context"; continue; }
          if (nonSkillClause.test(sent) && !/^(?:candidates?\s+must|you\s+must)\b/i.test(sent)) { clause.kind = "context"; continue; }
          classifySentenceSkills(sent, sec.canonical, buckets, evidence);
        }
      }
    }

    // Remove preferred/required overlaps (required takes precedence)
    for (const r of buckets.requiredSkills) {
      buckets.preferredSkills.delete(r);
      buckets.unspecifiedSkills.delete(r);
    }
    for (const p of buckets.preferredSkills) {
      buckets.unspecifiedSkills.delete(p);
    }

    return {
      schemaVersion: "2026-11-27-v1.0",
      classification,
      jobTitle,
      companyName,
      ...locEmp,
      minExperienceYears: expReq.minYears,
      maxExperienceYears: expReq.maxYears,
      isFresher: expReq.isFresher,
      requiredEducation,
      qualificationClauses,
      standaloneSkills: Object.fromEntries(Object.entries(buckets.standaloneSkills).map(([key, values]) => [key, [...values]])),
      requiredSkills: Array.from(buckets.requiredSkills),
      preferredSkills: Array.from(buckets.preferredSkills),
      unspecifiedSkills: Array.from(buckets.unspecifiedSkills),
      alternativeGroups: buckets.alternativeGroups,
      negatedRequirements: buckets.negatedRequirements,
      responsibilities,
      compensation,
      benefits,
      applicationUrl: portalMeta.url || "",
      evidence,
      originalText: String(rawText || ""),
      normalizedText
    };
  }

  return {
    parseJobDescription
  };
});
