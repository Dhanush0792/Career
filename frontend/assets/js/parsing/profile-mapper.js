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

  const RECORDS = {
    skillsList: { aliases: ["skills"], label: "Skill", key: item => [item] },
    experienceList: { aliases: ["experience"], label: "Experience", key: item => [item.role || item.position || item.title, item.organization || item.company, item.startDate, item.endDate] },
    projectsList: { aliases: ["projects"], label: "Project", key: item => [item.name || item.title] },
    certificationsList: { aliases: ["certifications"], label: "Certification", key: item => [item.name || item.title, item.issuer] },
    educationEntries: { aliases: ["education"], label: "Education", key: item => [item.degree || item.qualification, item.institution || item.college || item.school, item.graduationYear || item.endDate] },
    languages: { aliases: [], label: "Language", key: item => [item.name || item.language || item] },
    achievements: { aliases: [], label: "Achievement", key: item => [item] },
    additionalInformation: { aliases: [], label: "Additional information", key: item => [item] },
    customSections: { aliases: [], label: "Additional section", key: item => [item.title] }
  };

  function identity(definition, entry) {
    if (entry == null) return "";
    return definition.key(entry).map(value => String(value || "").normalize("NFKC").trim().toLowerCase()).join("|");
  }

  function existingRecords(profile, field, definition) {
    if (profile.careerRecordsVersion === 1 && ["experienceList", "projectsList"].includes(field) && Array.isArray(profile[field])) return profile[field];
    for (const key of [field, ...definition.aliases]) {
      if (Array.isArray(profile[key]) && profile[key].length) return profile[key];
    }
    if (field === "skillsList" && typeof profile.skills === "string") {
      return profile.skills.split(/[,;\n]/).map(skill => skill.trim()).filter(Boolean);
    }
    if (field === "certificationsList" && typeof profile.certifications === "string") {
      return profile.certifications.split(/[;\n]/).map(name => name.trim()).filter(Boolean).map(name => ({ name }));
    }
    return [];
  }

  function educationGrade(entry) {
    return entry.grade || (entry.cgpa ? [entry.cgpa, entry.cgpaScale].filter(Boolean).join("/") : entry.percentage ? entry.percentage + "%" : "");
  }

  function formatExperience(entries) {
    return entries.map(entry => {
      const role = entry.role || entry.position || entry.title || "";
      const company = entry.organization || entry.company || "";
      const header = [role, company].filter(Boolean).join(" at ");
      const dates = [entry.startDate, entry.endDate].filter(Boolean).join(" - ");
      const source = entry.bullets?.length ? entry.bullets : entry.summary || entry.description;
      const details = Array.isArray(source) ? source.map(item => typeof item === "string" ? item : item?.text || item?.description || "").filter(Boolean).join("\n") : source || "";
      return [header, dates, details].filter(Boolean).join("\n");
    }).filter(Boolean).join("\n\n");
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
      noticePeriodDays: parsedResume.noticePeriodDays || "",
      skillsList: Array.isArray(parsedResume.skills) ? parsedResume.skills : [],
      skills: Array.isArray(parsedResume.skills) ? parsedResume.skills.join(", ") : "",
      skillGroups: Array.isArray(parsedResume.skillGroups) ? parsedResume.skillGroups : [],
      experienceList: Array.isArray(parsedResume.experience) ? parsedResume.experience : [],
      experience: formatExperience(Array.isArray(parsedResume.experience) ? parsedResume.experience : []),
      projectsList: Array.isArray(parsedResume.projects) ? parsedResume.projects : [],
      certificationsList: Array.isArray(parsedResume.certifications) ? parsedResume.certifications : [],
      certifications: Array.isArray(parsedResume.certifications) ? parsedResume.certifications : [],
      languages: Array.isArray(parsedResume.languages) ? parsedResume.languages : [],
      achievements: Array.isArray(parsedResume.achievements) ? parsedResume.achievements : [],
      additionalInformation: Array.isArray(parsedResume.additionalInformation) ? parsedResume.additionalInformation : [],
      customSections: Array.isArray(parsedResume.customSections) ? parsedResume.customSections : []
    };

    const edus = Array.isArray(parsedResume.education) ? parsedResume.education : [];
    draft.educationEntries = edus.map(entry => ({ ...entry, grade: educationGrade(entry), gradeScale: entry.gradeScale || entry.cgpaScale || "" }));
    const prefixes = {
      "Class 10": "edu10", "Class 12": "edu12", Diploma: "eduDiploma",
      Graduation: "eduGrad", Masters: "eduPG", Doctorate: "eduPhD", PhD: "eduPhD"
    };
    for (const ed of draft.educationEntries) {
      const prefix = prefixes[ed.level];
      if (!prefix || Object.hasOwn(draft, prefix + "_degree")) continue;
      draft[prefix + "_degree"] = ed.degree || "";
      draft[prefix + "_stream"] = ed.stream || "";
      draft[prefix + (prefix === "edu10" || prefix === "edu12" ? "_school" : "_college")] = ed.institution || "";
      draft[prefix + "_year"] = ed.graduationYear || "";
      draft[prefix + "_cgpa"] = ed.grade;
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
      "city", "state", "country", "linkedin", "github", "portfolio", "summary", "noticePeriodDays",
      "eduGrad_degree", "eduGrad_stream", "eduGrad_college", "eduGrad_year", "eduGrad_cgpa",
      "edu12_school", "edu12_year", "edu12_cgpa",
      "edu10_school", "edu10_year", "edu10_cgpa",
      ...["eduPG", "eduPhD", "eduDiploma"].flatMap(prefix => ["degree", "stream", "college", "year", "cgpa"].map(suffix => prefix + "_" + suffix))
    ];

    const fieldProposals = [];
    for (const key of scalarKeys) {
      const curVal = String(existingProfile[key] || "").trim();
      const newVal = String(incoming[key] || "").trim();
      const evidenceKey = ["summary", "noticePeriodDays"].includes(key) ? key : key.startsWith("edu") ? "education" : "contact." + key;
      const evidence = parsedResume?.evidence?.find(item => item.field === evidenceKey && (item.value === newVal || key.startsWith("edu") || key === "summary"));
      const uncertain = ["city", "state", "country"].includes(key) || evidence?.ambiguous || evidence?.confidence === "low";
      if (!newVal) continue;
      if (!curVal) {
        fieldProposals.push({ field: key, action: "add", existingValue: "", proposedValue: newVal, selected: !uncertain, evidence });
      } else if (curVal.toLowerCase() === newVal.toLowerCase()) {
        fieldProposals.push({ field: key, action: "unchanged", existingValue: curVal, proposedValue: newVal, selected: false, evidence });
      } else if (key === "summary" && curVal.length > newVal.length) {
        fieldProposals.push({ field: key, action: "conflict_keep_longer", existingValue: curVal, proposedValue: newVal, selected: false, evidence, note: "Existing summary is longer than imported text." });
      } else {
        fieldProposals.push({ field: key, action: "conflict", existingValue: curVal, proposedValue: newVal, selected: false, evidence });
      }
    }

    const recordProposals = [];
    for (const [field, definition] of Object.entries(RECORDS)) {
      const known = new Set(existingRecords(existingProfile, field, definition).map(entry => identity(definition, entry)));
      for (const [index, entry] of (incoming[field] || []).entries()) {
        if (!entry || (typeof entry !== "string" && typeof entry !== "object")) continue;
        const key = identity(definition, entry);
        if (!key.replace(/\|/g, "") || known.has(key)) continue;
        known.add(key);
        const legacyText = (field === "experienceList" || field === "projectsList")
          && definition.aliases.some(alias => typeof existingProfile[alias] === "string" && existingProfile[alias].trim())
          && !existingRecords(existingProfile, field, definition).length;
        recordProposals.push({
          id: field + ":" + index,
          field,
          label: definition.label,
          entry,
          title: typeof entry === "string" ? entry : definition.key(entry).filter(Boolean).join(" · "),
          selected: !entry.ambiguous && !legacyText
        });
      }
    }
    return { fieldProposals, recordProposals, incomingDraft: incoming };
  }

  function applyConfirmedMerge(existingProfile = {}, mergePlan, selectedFields = null, selectedRecords = null) {
    const merged = { ...existingProfile };
    for (const p of mergePlan.fieldProposals || []) {
      const use = selectedFields ? selectedFields.has(p.field) : p.selected;
      if (use && p.proposedValue) merged[p.field] = p.proposedValue;
    }

    for (const [field, definition] of Object.entries(RECORDS)) {
      const original = existingRecords(existingProfile, field, definition);
      const known = new Set(original.map(entry => identity(definition, entry)));
      const additions = [];
      for (const proposal of mergePlan.recordProposals || []) {
        if (proposal.field !== field || !(selectedRecords ? selectedRecords.has(proposal.id) : proposal.selected)) continue;
        const key = identity(definition, proposal.entry);
        if (known.has(key)) continue;
        known.add(key);
        additions.push(proposal.entry);
      }
      if (!additions.length) continue;
      const records = [...original, ...additions];
      merged[field] = records;
      if (field === "skillsList") {
        merged.skills = records.join(", ");
        if (Array.isArray(existingProfile.skillGroups) && existingProfile.skillGroups.length) {
          const groups = existingProfile.skillGroups.map(group => ({ ...group, items: Array.isArray(group.items) ? [...group.items] : [] }));
          for (const skill of additions) {
            const category = mergePlan.incomingDraft.skillGroups.find(group => Array.isArray(group?.items) && group.items.includes(skill))?.category || "Skills";
            const group = groups.find(item => item.category === category);
            if (group) group.items.push(skill);
            else groups.push({ category, items: [skill] });
          }
          merged.skillGroups = groups;
        }
      } else if (existingProfile.careerRecordsVersion === 1 && ["experienceList", "projectsList"].includes(field)) {
        // Keep original legacy notes. The user selected which parsed records to add.
        const used = new Set();
        merged[field] = records.map((record, index) => {
          const base = /^[A-Za-z0-9_-]{1,80}$/.test(record.id || "") ? record.id : `import_${field}_${index + 1}`;
          let id = base;
          for (let suffix = 2; used.has(id); suffix++) id = `${base}_${suffix}`;
          used.add(id);
          return { ...record, id };
        });
      } else if (field === "experienceList") {
        const existingText = typeof existingProfile.experience === "string" && !/\[object Object\]/i.test(existingProfile.experience) ? existingProfile.experience.trim() : "";
        merged.experience = existingText ? [existingText, formatExperience(additions)].join("\n\n") : formatExperience(records);
        if (!original.length && existingText) delete merged.experienceList;
      } else if (field === "projectsList" && !original.length && typeof existingProfile.projects === "string" && existingProfile.projects.trim()) {
        merged.projects = [existingProfile.projects.trim(), ...additions.map(entry => [entry.name || entry.title, ...(entry.bullets || [])].filter(Boolean).join("\n"))].join("\n\n");
        delete merged.projectsList;
      } else if (field === "certificationsList") {
        merged.certifications = records;
      } else if (field === "educationEntries" && Array.isArray(existingProfile.education) && existingProfile.education.length) {
        merged.education = records;
      }
    }
    return merged;
  }

  return {
    MAPPING_REGISTRY,
    mapParsedResumeToProfileDraft,
    computeProfileMergePlan,
    applyConfirmedMerge,
    formatExperience
  };
});
