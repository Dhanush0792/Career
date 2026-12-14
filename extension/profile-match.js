const weights = { skills: 30, experience: 25, education: 15, location: 15, conditions: 10, preferred: 5 };
const names = {
  skills: "Required skills", experience: "Relevant experience", education: "Education",
  location: "Location and eligibility", conditions: "Other conditions", preferred: "Preferred qualifications"
};
const points = { meets: 1, partial: 0.5, conflict: 0 };
const text = value => typeof value === "string" ? value.trim() : "";
const key = value => text(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const list = value => Array.isArray(value) ? value : [];
const yes = value => value === true || /^(?:yes|true)$/i.test(text(value));
const no = value => value === false || /^(?:no|false)$/i.test(text(value));
const claims = value => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value).split(/[,;\n]/).map(text).filter(Boolean);
const bullets = row => [...list(row.bullets), ...claims(row.description || row.responsibilities || row.details)].map(text).filter(Boolean);

function profileEvidence(profile, now) {
  const structuredEducation = list(profile.education).filter(item => text(item?.degree));
  const education = structuredEducation.length ? structuredEducation : ["eduGrad", "eduPG", "eduMasters", "eduPhD"]
    .filter(prefix => text(profile[prefix + "_degree"]))
    .map(prefix => ({
      degree: profile[prefix + "_degree"], stream: profile[prefix + "_stream"],
      pursuing: profile[prefix + "_pursuing"], passingYear: profile[prefix + "_year"]
    }));
  return {
    skills: claims(profile.skills),
    certifications: [...list(profile.certificationsList), ...list(profile.certifications)],
    experience: (list(profile.experienceList).length ? profile.experienceList : list(profile.experience))
      .filter(row => row && text(row.role || row.title || row.jobTitle))
      .map(row => ({
        role: text(row.role || row.title || row.jobTitle), employmentType: text(row.employmentType || row.type),
        startDate: text(row.startDate), endDate: text(row.endDate), bullets: bullets(row),
        isCurrent: yes(row.isCurrent) || yes(row.current) || /^present$/i.test(text(row.endDate))
      })),
    education: education.map(row => ({
      degree: row.degree, stream: text(row.stream || row.specialization),
      pursuing: yes(row.pursuing) || Number(row.passingYear || row.graduationYear) > now.getUTCFullYear()
    })),
    projects: (list(profile.projectsList).length ? profile.projectsList : list(profile.projects))
      .filter(row => row && typeof row === "object").map(row => ({ bullets: bullets(row) }))
  };
}

function row(category, label, status, evidence = "", mandatory = false, source = "") {
  return { category, label, status, evidence, mandatory, source };
}

function binary(value, expected) {
  if (!yes(value) && !no(value)) return "unknown";
  return yes(value) === expected ? "meets" : "conflict";
}

function workConditions(profile, jd) {
  const rows = [];
  const countryKey = value => {
    const country = key(value);
    return ({ usa: "united states", us: "united states", "u s": "united states", uk: "united kingdom" })[country] || country;
  };
  const address = list(profile.addresses)[0] || {};
  const city = text(address.city || profile.city);
  const country = text(address.country || profile.country);
  const profileLocations = [city, country].filter(Boolean).join(", ");
  const locations = jd.locations.filter(value => !/^(?:remote|hybrid|on.?site|worldwide|anywhere)$/i.test(text(value)));
  const locationCountries = locations.filter(location => location.includes(","))
    .map(location => countryKey(location.split(",").at(-1))).filter(Boolean);
  if (locations.length) {
    const placeMatches = locations.some(location => {
      const [first, ...rest] = location.split(",");
      return (key(first) && key(first) === key(city) &&
        (!rest.length || country && countryKey(rest.at(-1)) === countryKey(country))) ||
        (!rest.length && country && countryKey(first) === countryKey(country));
    });
    rows.push(row("location", `Job location: ${locations.join(" or ")}`, placeMatches ? "meets" : "unknown",
      profileLocations ? `Current location: ${profileLocations}` : ""));
  }

  for (const clause of jd.qualificationClauses) {
    if (["benefits", "about_company", "responsibilities"].includes(clause.section)) continue;
    const label = clause.text;
    const preferred = clause.strength === "preferred";
    const required = ["required", "eligibility", "negated"].includes(clause.strength);
    if (!preferred && !required) continue;
    const add = (category, status, evidence = "") => rows.push(row(preferred ? "preferred" : category, label, status, evidence, !preferred));
    const days = /\b(?:within|maximum(?: of)?|at most|no more than|up to)\s+(\d+)\s+days\b/i.exec(label);
    const residency = /\b(?:must (?:currently )?(?:reside|live|be based)|(?:remote|applicants?|candidates?)\s+(?:only|must be based))\s+in\s+(?:the\s+)?([^.;]+)[.;]?$/i.exec(label);
    if (residency) {
      const region = residency[1].trim();
      const choices = region.split(/\s+or\s+/i).map(countryKey);
      const matches = choices.includes(countryKey(country)) || choices.includes(key(city));
      const countryNamed = choices.every(choice => locationCountries.includes(choice) ||
        /^(?:india|united states|united kingdom|canada|australia|germany|france|singapore|netherlands|ireland)$/.test(choice));
      const state = matches ? "meets" : country && countryNamed ? "conflict" : "unknown";
      add("location", state, profileLocations ? `Current location: ${profileLocations}` : "");
    } else if (/\b(?:notice period|(?:start|join) within)\b/i.test(label) && days) {
      const raw = profile.noticePeriodDays ?? profile.noticePeriod;
      const value = typeof raw === "number" ? raw : /^(?:immediate|immediately)$/i.test(text(raw)) ? 0 :
        Number(/^(\d+)(?:\s*days?)?$/i.exec(text(raw))?.[1]);
      const known = Number.isInteger(value) && value >= 0;
      add("conditions", known ? value <= Number(days[1]) ? "meets" : "conflict" : "unknown", known ? `Notice period: ${value} days` : "");
    } else if (/\b(?:travel|relocate|relocation)\b/i.test(label) && /\b(?:must|required|willing|ability)\b/i.test(label)) {
      const relocation = /\brelocat/i.test(label);
      const value = relocation ? profile.willingToRelocate : profile.willingToTravel;
      const state = /\b(?:no|not|without)\b|\d+\s*%/i.test(label) ? "unknown" : binary(value, true);
      add(relocation ? "location" : "conditions", state, state === "unknown" ? "" : state === "meets" ? "Willingness confirmed" : "Willingness declined");
    } else if (/\b(?:authori[sz](?:ed|ation)|right to work|work permit|sponsorship)\b/i.test(label)) {
      const authorization = list(profile.workAuthorization).find(item => {
        const scope = countryKey(item?.country);
        const explicit = /\b(?:to work in|employment in|work authori[sz]ation in)\s+(.+)$/i.exec(label);
        const target = explicit ? countryKey(explicit[1].split(/[.;,]/)[0]) :
          new Set(locationCountries).size === 1 ? locationCountries[0] : "";
        return scope && scope === target;
      });
      const noSponsorship = /\b(?:no (?:visa )?sponsorship|without (?:visa )?sponsorship|sponsorship (?:is )?(?:not available|not provided))\b/i.test(label);
      const sponsorship = /\bsponsorship\b/i.test(label);
      const authStatus = key(authorization?.status);
      const status = sponsorship ? noSponsorship ? binary(authorization?.requireSponsorship, false) : "unknown" :
        /^(?:authorized|yes|citizen|permanent resident)$/.test(authStatus) ? "meets" :
          /^(?:not authorized|no)$/.test(authStatus) ? "conflict" : "unknown";
      add("location", status, status === "unknown" ? "" : `Confirmed authorization record for ${authorization.country}`);
    } else if (/\b(?:licen[cs]e|certification|certified|clearance|shift|fluency|language|availability|start date|salary|compensation)\b/i.test(label)) {
      const certification = /\b(?:certification|certified)\b/i.test(label) &&
        [...list(profile.certificationsList), ...list(profile.certifications)].map(item => text(typeof item === "string" ? item : item?.name || item?.title))
          .find(title => key(title).length >= 5 && ` ${key(label)} `.includes(` ${key(title)} `));
      add("conditions", certification ? "meets" : "unknown", certification || "");
    }
  }
  return rows;
}

export function assessProfileMatch(job, profile, now = new Date()) {
  const jd = globalThis.JXA_JdParser.parseJobDescription(job.description, { location: job.location });
  const candidate = profileEvidence(profile, now);
  const assessment = globalThis.JXA_AtsAssessment.assessQualifications(candidate, jd, job.title, now);
  const sharedStatus = value => ({ exact: "meets", equivalent: "meets", partial: "partial", unconfirmed: "unknown", missing: "unknown" })[value];
  const rows = [
    ...assessment.skills.filter(item => item.strength !== "unspecified").map(item => row(
      item.strength === "preferred" ? "preferred" : "skills", item.label, sharedStatus(item.status), item.evidence?.excerpt, false, item.source)),
    ...assessment.experience.map(item => row(item.strength === "preferred" ? "preferred" : "experience", item.label,
      /\byears?\s+(?:(?:of\s+)?experience\s+)?(?:in|with|using)\b/i.test(item.label) &&
        globalThis.JXA_SkillTaxonomy?.extractSkillsFromText(item.label).length ? "unknown" :
        item.status === "partial" ? "conflict" : sharedStatus(item.status),
      item.records.length ? `${item.months} months of dated role experience found` : "", item.strength !== "preferred")),
    ...assessment.education.map(item => row(item.strength === "preferred" ? "preferred" : "education", item.label, sharedStatus(item.status), item.evidence?.excerpt, item.strength !== "preferred")),
    ...workConditions(profile, jd)
  ];
  const unique = [...new Map(rows.map(item => [`${item.category}:${key(item.label)}`, item])).values()];
  const groups = Object.entries(weights).map(([id, weight]) => {
    const items = unique.filter(item => item.category === id);
    const known = items.filter(item => Object.hasOwn(points, item.status));
    const coverage = items.length ? weight * known.length / items.length : 0;
    return { label: names[id], rows: items, weight, coverage,
      earned: items.length ? weight * known.reduce((sum, item) => sum + points[item.status], 0) / items.length : 0 };
  }).filter(group => group.rows.length);
  const weight = groups.reduce((sum, group) => sum + group.weight, 0);
  const assessed = groups.reduce((sum, group) => sum + group.coverage, 0);
  const coverage = weight ? Math.round(100 * assessed / weight) : 0;
  const conflicts = unique.filter(item => item.mandatory && item.status === "conflict");
  const unknown = unique.filter(item => item.mandatory && item.status === "unknown");
  const estimate = assessed ? Math.round(100 * groups.reduce((sum, group) => sum + group.earned, 0) / assessed) : null;
  return {
    groups, coverage, conflicts, unknown,
    score: assessed && assessed / weight >= 0.6 && !unknown.length && (estimate !== 100 || assessed === weight) ?
      estimate : null
  };
}
