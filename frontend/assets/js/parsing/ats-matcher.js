(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./skill-taxonomy"));
  } else {
    root.JXA_AtsMatcher = factory(root.JXA_SkillTaxonomy);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Taxonomy) {
  "use strict";

  function collectCandidateConfirmedSkills(resumeOrProfile) {
    const confirmed = new Set();
    if (!resumeOrProfile || typeof resumeOrProfile !== "object") return confirmed;

    const addFromText = (txt, isSkills = false) => {
      if (!txt || typeof txt !== "string") return;
      for (const hit of Taxonomy.extractSkillsFromText(txt, { isSkillsSection: isSkills })) {
        confirmed.add(hit.canonical);
      }
    };

    if (Array.isArray(resumeOrProfile.skills)) {
      for (const s of resumeOrProfile.skills) {
        if (typeof s === "string") {
          const hits = Taxonomy.extractSkillsFromText(s, { isSkillsSection: true });
          if (hits.length) hits.forEach(h => confirmed.add(h.canonical));
          else if (s.trim()) confirmed.add(s.trim());
        }
      }
    } else if (typeof resumeOrProfile.skills === "string") {
      const parsed = Taxonomy.parseExplicitSkillList(resumeOrProfile.skills);
      parsed.recognized.forEach(r => confirmed.add(r.canonical));
      parsed.userDefined.forEach(u => confirmed.add(u));
    }

    if (Array.isArray(resumeOrProfile.skillsList)) {
      for (const s of resumeOrProfile.skillsList) {
        if (typeof s === "string") addFromText(s, true);
      }
    }

    if (Array.isArray(resumeOrProfile.skillGroups)) {
      for (const g of resumeOrProfile.skillGroups) {
        for (const it of (g.items || [])) {
          const hits = Taxonomy.extractSkillsFromText(it, { isSkillsSection: true });
          if (hits.length) hits.forEach(h => confirmed.add(h.canonical));
          else if (it) confirmed.add(it);
        }
      }
    }

    // Collect skills from experience & projects (NEVER from certification titles alone)
    const exps = resumeOrProfile.experienceList || (Array.isArray(resumeOrProfile.experience) ? resumeOrProfile.experience : []);
    for (const e of exps) {
      if (e && typeof e === "object") {
        (e.technologies || []).forEach(t => confirmed.add(t));
        (e.bullets || []).forEach(b => addFromText(b, false));
        addFromText(e.summary || e.description || "", false);
      }
    }
    if (typeof resumeOrProfile.experience === "string") addFromText(resumeOrProfile.experience, false);

    const projs = resumeOrProfile.projects || resumeOrProfile.projectsList || [];
    if (Array.isArray(projs)) {
      for (const p of projs) {
        if (p && typeof p === "object") {
          (p.technologies || []).forEach(t => confirmed.add(t));
          (p.bullets || []).forEach(b => addFromText(b, false));
          addFromText(p.description || "", false);
        }
      }
    }

    addFromText(resumeOrProfile.summary || "", false);
    return confirmed;
  }

  /**
   * Deterministic ATS comparison between normalized Resume/Profile and normalized JD.
   * Respects required vs preferred skills, alternative groups (OR), and excludes negated requirements.
   */
  function matchResumeToJd(resumeOrProfile, parsedJd) {
    const candidateSkills = collectCandidateConfirmedSkills(resumeOrProfile);
    const candidateLower = new Set(Array.from(candidateSkills).map(s => s.toLowerCase()));
    const hasSkill = (sk) => candidateLower.has(String(sk || "").toLowerCase());

    const required = Array.isArray(parsedJd?.requiredSkills) ? parsedJd.requiredSkills : [];
    const preferred = Array.isArray(parsedJd?.preferredSkills) ? parsedJd.preferredSkills : [];
    const unspecified = Array.isArray(parsedJd?.unspecifiedSkills) ? parsedJd.unspecifiedSkills : [];
    const altGroups = Array.isArray(parsedJd?.alternativeGroups) ? parsedJd.alternativeGroups : [];

    // Skills covered by an alternative group are evaluated at the group level so candidates aren't penalized for missing alternatives
    const altCoveredSkills = new Set();
    const matchedAltGroups = [];
    const missingAltGroups = [];
    for (const grp of altGroups) {
      const opts = grp.options || [];
      opts.forEach(o => altCoveredSkills.add(o.toLowerCase()));
      const satisfiedBy = opts.find(o => hasSkill(o));
      if (satisfiedBy) matchedAltGroups.push({ ...grp, satisfiedBy });
      else missingAltGroups.push(grp);
    }

    const standaloneRequired = required.filter(s => !altCoveredSkills.has(s.toLowerCase()));
    const matchedRequired = standaloneRequired.filter(hasSkill);
    const missingRequired = standaloneRequired.filter(s => !hasSkill(s));

    const matchedPreferred = preferred.filter(hasSkill);
    const missingPreferred = preferred.filter(s => !hasSkill(s));

    const matchedUnspecified = unspecified.filter(hasSkill);
    const missingUnspecified = unspecified.filter(s => !hasSkill(s));

    // Weighted scoring: Required (standalone + altGroups) 70%, Preferred 20%, Section Completeness 10%
    const reqTotal = standaloneRequired.length + altGroups.length;
    const reqMatched = matchedRequired.length + matchedAltGroups.length;
    const reqScore = reqTotal > 0 ? (reqMatched / reqTotal) * 100 : (unspecified.length > 0 ? (matchedUnspecified.length / unspecified.length) * 100 : 100);
    const prefScore = preferred.length > 0 ? (matchedPreferred.length / preferred.length) * 100 : 100;

    let compPts = 0;
    const contact = resumeOrProfile?.contact || resumeOrProfile || {};
    if (contact.fullName || contact.name) compPts += 25;
    if (contact.email) compPts += 25;
    if (resumeOrProfile?.summary) compPts += 20;
    if (candidateSkills.size > 0) compPts += 15;
    if ((resumeOrProfile?.education || []).length > 0 || resumeOrProfile?.eduGrad_college) compPts += 15;

    const overallScore = Math.round(reqScore * 0.70 + prefScore * 0.20 + compPts * 0.10);

    return {
      overallScore: Math.max(0, Math.min(100, overallScore)),
      candidateSkills: Array.from(candidateSkills),
      matchedRequired: [...matchedRequired, ...matchedAltGroups.map(g => `${g.satisfiedBy} (satisfies ${g.options.join(" or ")})`)],
      missingRequired: [...missingRequired, ...missingAltGroups.map(g => `One of: ${g.options.join(" / ")}`)],
      matchedPreferred,
      missingPreferred,
      matchedUnspecified,
      missingUnspecified,
      negatedRequirements: parsedJd?.negatedRequirements || [],
      breakdown: {
        requiredMatchPct: Math.round(reqScore),
        preferredMatchPct: Math.round(prefScore),
        completenessPct: compPts
      }
    };
  }

  return {
    collectCandidateConfirmedSkills,
    matchResumeToJd
  };
});
