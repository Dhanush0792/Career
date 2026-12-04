(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JXA_SectionClassifier = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RESUME_HEADINGS = [
    { canonical: "summary", patterns: [/^(?:professional\s+summary|executive\s+summary|career\s+summary|summary|profile|career\s+objective|objective|about\s+me)$/i] },
    { canonical: "education", patterns: [/^(?:education|academic\s+background|academic\s+qualifications|educational\s+qualifications|qualifications|academics)$/i] },
    { canonical: "experience", patterns: [/^(?:work\s+experience|professional\s+experience|employment\s+history|experience|internships|internship\s+experience|work\s+history|career\s+history|training)$/i] },
    { canonical: "projects", patterns: [/^(?:projects|personal\s+projects|academic\s+projects|key\s+projects|selected\s+projects|notable\s+projects)$/i] },
    { canonical: "skills", patterns: [/^(?:technical\s+skills|core\s+competencies|skills|technologies|skills\s*&\s*tools|key\s+skills|technical\s+proficiencies|competencies)$/i] },
    { canonical: "certifications", patterns: [/^(?:certifications|certificates|licenses\s*&\s*certifications|credentials|licenses)$/i] },
    { canonical: "achievements", patterns: [/^(?:achievements|awards|honors|awards\s*&\s*achievements|accomplishments)$/i] },
    { canonical: "publications", patterns: [/^(?:publications|research\s+publications|papers|research)$/i] },
    { canonical: "volunteering", patterns: [/^(?:volunteering|volunteer\s+experience|leadership|extracurricular\s+activities|community\s+involvement)$/i] },
    { canonical: "languages", patterns: [/^(?:languages|spoken\s+languages|language\s+proficiency)$/i] },
    { canonical: "interests", patterns: [/^(?:interests|hobbies|additional\s+information|coursework|relevant\s+coursework|professional\s+memberships)$/i] }
  ];

  const JD_HEADINGS = [
    { canonical: "about_company", patterns: [/^(?:about\s+the\s+company|about\s+us|company\s+overview|who\s+we\s+are)$/i] },
    { canonical: "about_role", patterns: [/^(?:about\s+the\s+role|job\s+overview|role\s+summary|job\s+summary|overview|position\s+summary|the\s+opportunity)$/i] },
    { canonical: "responsibilities", patterns: [/^(?:responsibilities|key\s+responsibilities|what\s+you\s+will\s+do|role\s+responsibilities|duties|day\s+to\s+day|your\s+impact)$/i] },
    { canonical: "required_qualifications", patterns: [/^(?:requirements|required\s+qualifications|minimum\s+qualifications|essential\s+skills|mandatory\s+skills|must\s+have|what\s+we\s+are\s+looking\s+for|basic\s+qualifications|required\s+skills)$/i] },
    { canonical: "preferred_qualifications", patterns: [/^(?:preferred\s+qualifications|desirable\s+skills|nice\s+to\s+have|bonus\s+points|preferred\s+skills|good\s+to\s+have|added\s+advantage)$/i] },
    { canonical: "benefits", patterns: [/^(?:benefits|perks|compensation|salary\s*&\s*benefits|what\s+we\s+offer|rewards)$/i] },
    { canonical: "eligibility", patterns: [/^(?:eligibility|work\s+location|employment\s+type|how\s+to\s+apply|application\s+instructions)$/i] }
  ];

  function matchHeading(line, catalog) {
    const cleaned = String(line || "")
      .trim()
      .replace(/^#+\s*/, "")
      .replace(/^[*_]+|[*_]+$/g, "")
      .replace(/[:\-–—]+$/, "")
      .trim();
    if (!cleaned || cleaned.length > 48 || cleaned.split(/\s+/).length > 5) return null;
    // Reject lines that look like full sentences ending in period
    if (/\.$/.test(cleaned) && cleaned.split(/\s+/).length > 3) return null;
    for (const item of catalog) {
      if (item.patterns.some(p => p.test(cleaned))) {
        return { canonical: item.canonical, rawHeading: cleaned };
      }
    }
    return null;
  }

  /**
   * Detect sections in normalized text for either 'resume' or 'jd'.
   */
  function detectSections(text, docType = "resume") {
    const catalog = docType === "jd" ? JD_HEADINGS : RESUME_HEADINGS;
    const lines = String(text || "").split(/\r?\n/);
    const sections = [];
    let current = { canonical: "header", rawHeading: "", startLine: 0, lines: [] };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();
      const matched = matchHeading(trimmed, catalog);
      if (matched) {
        if (current.lines.length > 0 || current.canonical !== "header") {
          sections.push({ ...current, endLine: i - 1, text: current.lines.join("\n").trim() });
        }
        current = { canonical: matched.canonical, rawHeading: matched.rawHeading, startLine: i + 1, lines: [] };
        continue;
      }
      // Support single-line inline headings like "Skills: Python, SQL" or "Required Skills: Java, Docker"
      const colonIdx = trimmed.indexOf(":");
      if (colonIdx > 0 && colonIdx <= 48) {
        const inlinePrefix = trimmed.slice(0, colonIdx).trim();
        const inlineRest = trimmed.slice(colonIdx + 1).trim();
        const inlineMatched = inlineRest ? matchHeading(inlinePrefix, catalog) : null;
        if (inlineMatched) {
          if (current.lines.length > 0 || current.canonical !== "header") {
            sections.push({ ...current, endLine: i - 1, text: current.lines.join("\n").trim() });
          }
          current = { canonical: inlineMatched.canonical, rawHeading: inlineMatched.rawHeading, startLine: i, lines: [inlineRest] };
          continue;
        }
      }
      // Also detect uppercase custom heading (2-4 words, not in catalog) in resumes
      if (docType === "resume" && /^[A-Z][A-Z &/+-]{3,35}$/.test(trimmed) && !/[0-9]{4}/.test(trimmed) && trimmed.split(/\s+/).length <= 4) {
        if (current.lines.length > 0 || current.canonical !== "header") {
          sections.push({ ...current, endLine: i - 1, text: current.lines.join("\n").trim() });
        }
        current = { canonical: "custom", rawHeading: trimmed, startLine: i + 1, lines: [] };
        continue;
      }
      current.lines.push(line);
    }
    if (current.lines.length > 0 || current.canonical !== "header") {
      sections.push({ ...current, endLine: lines.length - 1, text: current.lines.join("\n").trim() });
    }
    return sections;
  }

  /**
   * Classify document type ('resume' | 'job_description' | 'ambiguous' | 'unsupported')
   * and check for conflict with destinationHint ('resume' | 'jd').
   */
  function classifyDocumentType(text, destinationHint = null) {
    const s = String(text || "").trim();
    if (s.length < 30) {
      return { docType: "unsupported", confidence: "high", reason: "Document text is too short or empty.", conflict: false };
    }

    const resSections = detectSections(s, "resume");
    const jdSections = detectSections(s, "jd");
    const resHits = resSections.filter(x => x.canonical !== "header" && x.canonical !== "custom").length;
    const jdHits = jdSections.filter(x => x.canonical !== "header").length;

    let resumeScore = resHits * 2;
    let jdScore = jdHits * 2;

    if (/@/.test(s.slice(0, 500))) resumeScore += 2;
    if (/linkedin\.com\/in\//i.test(s)) resumeScore += 2;
    if (/\b(?:cgpa|gpa|b\.tech|b\.e\.|bachelor|intermediate|ssc|hsc)\b/i.test(s)) resumeScore += 1;

    if (/\b(?:is\s+hiring|we\s+are\s+looking\s+for|candidates\s+must|minimum\s+qualifications|what\s+you\s+will\s+do|apply\s+now|equal\s+opportunity\s+employer|ctc|per\s+annum)\b/i.test(s)) {
      jdScore += 3;
    }
    if (/^(?:job\s+title|position|role|company|location)\s*:/im.test(s)) jdScore += 2;

    let docType = "ambiguous";
    let confidence = "low";
    if (resumeScore >= jdScore + 2 && resumeScore >= 3) {
      docType = "resume";
      confidence = resumeScore >= 5 ? "high" : "medium";
    } else if (jdScore >= resumeScore + 2 && jdScore >= 3) {
      docType = "job_description";
      confidence = jdScore >= 5 ? "high" : "medium";
    }

    const conflict = Boolean(
      destinationHint &&
      ((destinationHint === "resume" && docType === "job_description") ||
       (destinationHint === "jd" && docType === "resume"))
    );

    return {
      docType,
      confidence,
      resumeScore,
      jdScore,
      conflict,
      conflictWarning: conflict
        ? `Uploaded document looks like a ${docType.replace("_", " ")}, which conflicts with the selected ${destinationHint} destination.`
        : null
    };
  }

  return {
    RESUME_HEADINGS,
    JD_HEADINGS,
    detectSections,
    classifyDocumentType
  };
});
