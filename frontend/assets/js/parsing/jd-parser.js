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

  const REQUIRED_CUE_RE = /\b(?:must\s+have|required|mandatory|essential|minimum\s+requirement|candidates\s+must\s+possess|proficiency\s+required|is\s+required|are\s+required|strictly\s+required)\b/i;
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
    const sections = Classifier.detectSections(normalizedText, "jd");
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
          qualificationClauses.push({ text: sent, section: sec.canonical, strength: isNegatedRequirement(sent) ? "negated" :
            PREFERRED_CUE_RE.test(sent) || sec.canonical === "preferred_qualifications" ? "preferred" :
            REQUIRED_CUE_RE.test(sent) || sec.canonical === "required_qualifications" || sec.canonical === "eligibility" ? "required" : "unspecified" });
          if (sec.canonical === "responsibilities") {
            responsibilities.push(sent);
            continue; // Do not auto-convert pure responsibility sentences into mandatory skills without cue
          }
          if (sec.canonical === "benefits") {
            benefits.push(sent);
            continue;
          }
          if (/\b(?:bachelor|master|b\.?tech|b\.?e\.?|b\.?sc|mba|degree|graduate)\b/i.test(sent)) {
            if (!isNegatedRequirement(sent) && !PREFERRED_CUE_RE.test(sent) && sec.canonical !== "preferred_qualifications") requiredEducation.push(sent);
            continue;
          }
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
