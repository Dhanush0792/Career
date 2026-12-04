(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JXA_ProfileMapper = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAPPING_REGISTRY = Object.freeze([
    { source: "contact.fullName", target: "fullName", label: "Full Name" },
    { source: "contact.firstName", target: "firstName", label: "First Name" },
    { source: "contact.lastName", target: "lastName", label: "Last Name" },
    { source: "contact.email", target: "email", label: "Primary Email" },
    { source: "contact.phoneCode", target: "phoneCode", label: "Country Dial Code" },
    { source: "contact.phone", target: "phone", label: "Phone Number" },
    { source: "contact.city", target: "city", label: "City" },
    { source: "contact.state", target: "state", label: "State" },
    { source: "contact.country", target: "country", label: "Country" },
    { source: "contact.linkedin", target: "linkedin", label: "LinkedIn URL" },
    { source: "contact.github", target: "github", label: "GitHub URL" },
    { source: "contact.portfolio", target: "portfolio", label: "Portfolio / Website" },
    { source: "summary", target: "summary", label: "Professional Summary" },
    { source: "skills", target: "skillsList / skills", label: "Skills" },
    { source: "experience", target: "experienceList / experience", label: "Work Experience" },
    { source: "projects", target: "projectsList / projects", label: "Projects" },
    { source: "education", target: "education / edu*_*", label: "Education" },
    { source: "certifications", target: "certificationsList / certifications", label: "Certifications" },
    { source: "languages", target: "languages", label: "Languages" },
    { source: "achievements", target: "achievements", label: "Achievements" }
  ]);

  function normalizeOrgName(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/\b(?:pvt\.?|private|ltd\.?|limited|inc\.?|corp\.?|llc|llp)\b/g, "")
      .replace(/[^a-z0-9]/g, "")
      .trim();
  }

  /**
   * Map parsedResume into JobXApply profile fields without truncating descriptions.
   */
  function mapParsedResumeToProfileDraft(parsedResume) {
    if (!parsedResume || typeof parsedResume !== "object") return {};
    const c = parsedResume.contact || {};
    const draft = {
      fullName: c.fullName || "",
      firstName: c.firstName || "",
      lastName: c.lastName || "",
      email: c.email || "",
      phoneCode: c.phoneCode || "",
      phone: c.phone || "",
      city: c.city || "",
      state: c.state || "",
      country: c.country || "",
      linkedin: c.linkedin || "",
      github: c.github || "",
      portfolio: c.portfolio || "",
      summary: parsedResume.summary || "",
      skillsList: Array.isArray(parsedResume.skills) ? parsedResume.skills : [],
      skills: Array.isArray(parsedResume.skills) ? parsedResume.skills.join(", ") : "",
      skillGroups: Array.isArray(parsedResume.skillGroups) ? parsedResume.skillGroups : [],
      experienceList: Array.isArray(parsedResume.experience) ? parsedResume.experience : [],
      experience: Array.isArray(parsedResume.experience)
        ? parsedResume.experience.map(e => `${e.role || ""}${e.organization ? " — " + e.organization : ""}${e.startDate || e.endDate ? ` (${e.startDate || ""} - ${e.endDate || ""})` : ""}\n${(e.bullets || []).map(b => "• " + b).join("\n")}`).join("\n\n")
        : "",
      projectsList: Array.isArray(parsedResume.projects) ? parsedResume.projects : [],
      certificationsList: Array.isArray(parsedResume.certifications) ? parsedResume.certifications : [],
      certifications: Array.isArray(parsedResume.certifications) ? parsedResume.certifications : [],
      languages: Array.isArray(parsedResume.languages) ? parsedResume.languages : [],
      achievements: Array.isArray(parsedResume.achievements) ? parsedResume.achievements : [],
      customSections: Array.isArray(parsedResume.customSections) ? parsedResume.customSections : []
    };

    // Map education entries to both structured array and legacy eduGrad/edu12/edu10 fields
    const edus = Array.isArray(parsedResume.education) ? parsedResume.education : [];
    draft.educationEntries = edus;
    for (const ed of edus) {
      if ((ed.level === "Graduation" || ed.level === "Masters" || !draft.eduGrad_college) && ed.level !== "Class 12" && ed.level !== "Class 10") {
        if (!draft.eduGrad_degree) {
          draft.eduGrad_degree = ed.degree || "";
          draft.eduGrad_stream = ed.stream || "";
          draft.eduGrad_college = ed.institution || "";
          draft.eduGrad_year = ed.graduationYear || "";
          draft.eduGrad_cgpa = ed.cgpa || ed.percentage || "";
        }
      } else if (ed.level === "Class 12" && !draft.edu12_school) {
        draft.edu12_school = ed.institution || "";
        draft.edu12_year = ed.graduationYear || "";
        draft.edu12_cgpa = ed.percentage || ed.cgpa || "";
      } else if (ed.level === "Class 10" && !draft.edu10_school) {
        draft.edu10_school = ed.institution || "";
        draft.edu10_year = ed.graduationYear || "";
        draft.edu10_cgpa = ed.percentage || ed.cgpa || "";
      }
    }
    return draft;
  }

  /**
   * Safe profile merge plan:
   * - Adds missing fields
   * - Never overwrites a complete existing description with a shorter imported fragment
   * - Flags conflicts & potential duplicate organizations for user review
   */
  function computeProfileMergePlan(existingProfile = {}, parsedResume) {
    const incoming = mapParsedResumeToProfileDraft(parsedResume);
    const scalarKeys = [
      "fullName", "firstName", "lastName", "email", "phoneCode", "phone",
      "city", "state", "country", "linkedin", "github", "portfolio", "summary",
      "eduGrad_degree", "eduGrad_stream", "eduGrad_college", "eduGrad_year", "eduGrad_cgpa",
      "edu12_school", "edu12_year", "edu12_cgpa",
      "edu10_school", "edu10_year", "edu10_cgpa"
    ];

    const fieldProposals = [];
    for (const key of scalarKeys) {
      const curVal = String(existingProfile[key] || "").trim();
      const newVal = String(incoming[key] || "").trim();
      if (!newVal) continue;
      if (!curVal) {
        fieldProposals.push({ field: key, action: "add", existingValue: "", proposedValue: newVal, selected: true });
      } else if (curVal.toLowerCase() === newVal.toLowerCase()) {
        fieldProposals.push({ field: key, action: "unchanged", existingValue: curVal, proposedValue: newVal, selected: false });
      } else if (key === "summary" && curVal.length > newVal.length) {
        fieldProposals.push({ field: key, action: "conflict_keep_longer", existingValue: curVal, proposedValue: newVal, selected: false, note: "Existing summary is longer than imported text." });
      } else {
        fieldProposals.push({ field: key, action: "conflict", existingValue: curVal, proposedValue: newVal, selected: false });
      }
    }

    // Repeatable experience duplicate detection
    const existingExps = Array.isArray(existingProfile.experienceList) ? existingProfile.experienceList : [];
    const expProposals = (incoming.experienceList || []).map(imp => {
      const dup = existingExps.find(ex => normalizeOrgName(ex.organization) && normalizeOrgName(ex.organization) === normalizeOrgName(imp.organization));
      return {
        entry: imp,
        action: dup ? "potential_duplicate" : "add",
        matchedExisting: dup || null,
        selected: !dup
      };
    });

    return {
      fieldProposals,
      expProposals,
      incomingDraft: incoming
    };
  }

  function applyConfirmedMerge(existingProfile = {}, mergePlan, selectedFieldsSet = null) {
    const merged = { ...existingProfile };
    const draft = mergePlan.incomingDraft || {};

    for (const p of mergePlan.fieldProposals || []) {
      const use = selectedFieldsSet ? selectedFieldsSet.has(p.field) : p.selected;
      if (use && p.proposedValue) {
        merged[p.field] = p.proposedValue;
      }
    }

    // Merge skills union without deleting manually entered skills
    const existingSkills = Array.isArray(existingProfile.skillsList) ? existingProfile.skillsList : [];
    const mergedSkills = Array.from(new Set([...existingSkills, ...(draft.skillsList || [])]));
    merged.skillsList = mergedSkills;
    if (mergedSkills.length) merged.skills = mergedSkills.join(", ");
    if ((draft.skillGroups || []).length) merged.skillGroups = draft.skillGroups;

    const existingExps = Array.isArray(existingProfile.experienceList) ? existingProfile.experienceList : [];
    const addedExps = (mergePlan.expProposals || []).filter(ep => ep.selected).map(ep => ep.entry);
    if (addedExps.length) {
      merged.experienceList = [...existingExps, ...addedExps];
      merged.experience = merged.experienceList.map(e => `${e.role || ""}${e.organization ? " — " + e.organization : ""}${e.startDate || e.endDate ? ` (${e.startDate || ""} - ${e.endDate || ""})` : ""}\n${(e.bullets || []).map(b => "• " + b).join("\n")}`).join("\n\n");
    }

    if ((draft.projectsList || []).length) {
      const curProj = Array.isArray(existingProfile.projectsList) ? existingProfile.projectsList : [];
      const curNames = new Set(curProj.map(p => String(p.name || "").toLowerCase()));
      merged.projectsList = [...curProj, ...draft.projectsList.filter(p => !curNames.has(String(p.name || "").toLowerCase()))];
    }
    if ((draft.certificationsList || []).length) {
      const curCerts = Array.isArray(existingProfile.certificationsList) ? existingProfile.certificationsList : [];
      const curNames = new Set(curCerts.map(c => String(c.name || "").toLowerCase()));
      merged.certificationsList = [...curCerts, ...draft.certificationsList.filter(c => !curNames.has(String(c.name || "").toLowerCase()))];
      merged.certifications = merged.certificationsList;
    }
    if ((draft.languages || []).length && (!existingProfile.languages || !existingProfile.languages.length)) {
      merged.languages = draft.languages;
    }
    if ((draft.achievements || []).length && (!existingProfile.achievements || !existingProfile.achievements.length)) {
      merged.achievements = draft.achievements;
    }
    if ((draft.educationEntries || []).length && (!existingProfile.educationEntries || !existingProfile.educationEntries.length)) {
      merged.educationEntries = draft.educationEntries;
    }

    return merged;
  }

  return {
    MAPPING_REGISTRY,
    mapParsedResumeToProfileDraft,
    computeProfileMergePlan,
    applyConfirmedMerge
  };
});
