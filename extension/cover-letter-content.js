(function (root, factory) {
  const engine = factory();
  if (typeof module === "object" && module.exports) module.exports = engine;
  root.JXA_CoverLetterContent = engine;
})(globalThis, function () {
  "use strict";

  const clean = value => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  const key = value => clean(value).toLowerCase().normalize("NFKC");
  const unique = values => [...new Map(values.filter(Boolean).map(value => [key(value), value])).values()];
  const list = values => values.length < 2 ? values.join("") : values.slice(0, -1).join(", ") + " and " + values.at(-1);
  const finish = value => value && clean(value).replace(/[.!?]+$/, "") + ".";
  const stop = new Set("a an and as at be by can for from in is it of on or the to with you your junior senior lead intern entry level role position".split(" "));
  const tokens = value => new Set((key(value).match(/[\p{L}\p{N}+#]+/gu) || []).filter(word => word.length > 1 && !stop.has(word)));
  const items = value => Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,;\n]/) : [];
  const records = (primary, other) => Array.isArray(primary) && primary.length ? primary : Array.isArray(other) ? other : [];
  const actionable = /^(?:I\s+)?(?:analyzed|assisted|audited|built|coached|conducted|coordinated|created|delivered|designed|developed|documented|evaluated|implemented|led|maintained|managed|monitored|organized|prepared|processed|produced|reconciled|reported|resolved|reviewed|supported|taught|tested|tracked|trained|updated|validated|wrote)\b/i;

  function professionalUrl(input, kind = "portfolio") {
    const text = clean(input);
    if (!text || /\s/.test(text)) return "";
    let url;
    try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : "https://" + text); }
    catch { return ""; }
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    const path = url.pathname.split("/").filter(Boolean);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port ||
        !/^[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(host) || !/[a-z]{2,}$/i.test(host) ||
        /(?:^|\.)(?:example\.(?:com|org|net)|localhost|gmail\.com|outlook\.com|yahoo\.com|hotmail\.com|google\.com|bing\.com)$/i.test(host) ||
        /(?:^|\.)(?:test|invalid|local)$/.test(host)) return "";
    const profileHandle = /^[a-z\d][a-z\d_-]*$/i;
    const placeholder = /^(?:username|yourname|your-name|placeholder|example|sample)$/i;
    if (kind === "linkedin" && !/(?:^|\.)linkedin\.com$/.test(host)) return "";
    if (/(?:^|\.)linkedin\.com$/.test(host) &&
        !(path[0] === "in" && path.length === 2 && profileHandle.test(path[1]) && !placeholder.test(path[1]))) return "";
    if (host === "github.com" && !(path.length >= 1 && profileHandle.test(path[0]) &&
        !/^(?:topics|explore|login|search|features|sponsors|about|orgs|settings|marketplace|collections)$/i.test(path[0]) &&
        !placeholder.test(path[0]))) return "";
    if (/^(?:behance\.net|dribbble\.com|medium\.com|figma\.com)$/.test(host) && !path.length) return "";
    url.search = "";
    url.hash = "";
    return url.href.replace(/\/$/, "");
  }

  function contact(profile) {
    const email = clean(profile.email);
    const phone = clean(profile.phone);
    return {
      fullName: clean(profile.fullName) || listName(profile),
      email: /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ? email : "",
      phone: /^\+?[\d ().-]+$/.test(phone) && /^\d{7,15}$/.test(phone.replace(/\D/g, "")) ? phone : "",
      linkedinUrl: professionalUrl(profile.linkedin || profile.linkedinUrl, "linkedin"),
      portfolioUrl: professionalUrl(profile.portfolio || profile.portfolioUrl) || professionalUrl(profile.github || profile.githubUrl)
    };
  }

  function listName(profile) {
    return [profile.firstName, profile.lastName].map(clean).filter(Boolean).join(" ");
  }

  function evidenceFor(profile) {
    const evidence = [];
    function collect(rows, kind) {
      for (const row of Array.isArray(rows) ? rows : []) {
        if (!row) continue;
        const title = clean(typeof row === "string" ? row : row.role || row.title || row.jobTitle || row.name || row.degree);
        if (!title) continue;
        const organization = clean(row.organization || row.company || row.employer || row.institution);
        const detail = unique([
          ...items(row.bullets), ...items(row.achievements),
          row.description || row.responsibilities || row.details
        ].flatMap(value => typeof value === "string" ? value.split(/\r?\n|(?<=[.!?])\s+(?=[A-Z])/) : [])
          .map(value => clean(value).replace(/^[-•*]\s*/, ""))
          .filter(value => actionable.test(value) && value.length <= 240));
        const skills = unique([...items(row.skills), ...items(row.technologies)].map(clean));
        evidence.push({ title, organization, kind, detail, skills, current: row.pursuing === true });
      }
    }
    const employment = profile.careerRecordsVersion === 1 && Array.isArray(profile.experienceList)
      ? profile.experienceList : records(profile.experienceList, profile.experience);
    collect(employment.filter(row => !/\bintern(?:ship)?\b/i.test([row?.employmentType, row?.role, row?.title, row?.jobTitle].join(" "))), "work");
    collect([...employment.filter(row => /\bintern(?:ship)?\b/i.test([row?.employmentType, row?.role, row?.title, row?.jobTitle].join(" "))),
      ...records(profile.internshipsList, profile.internships)], "internship");
    collect(profile.careerRecordsVersion === 1 && Array.isArray(profile.projectsList)
      ? profile.projectsList : records(profile.projectsList, profile.projects), "project");
    collect(records(profile.achievementsList, profile.achievements), "achievement");
    collect(records(profile.certificationsList, profile.certifications), "certification");
    collect(records(profile.educationEntries, profile.education), "education");
    return [...new Map(evidence.map(item => [item.kind + ":" + key(item.title) + ":" + key(item.organization), item])).values()];
  }

  function create(profile = {}, options = {}) {
    const role = clean(options.role || options.jobTitle || options.position || profile.targetRole);
    const company = clean(options.companyName || options.company);
    const explicitRecipient = clean(options.recipientName || options.hiringManager);
    const genericRecipient = /^(?:hiring manager|hiring team|recruiter)$/i;
    const rawTitle = clean(options.recipientTitle);
    const recipientTitle = !explicitRecipient && /^(?:hiring manager|hiring team|recruiter)$/i.test(rawTitle) ||
      key(explicitRecipient) === key(rawTitle) ||
      /^(?:hiring manager|hiring team|recruiter)$/i.test(explicitRecipient) && /^(?:hiring manager|hiring team|recruiter)$/i.test(rawTitle)
      ? "" : rawTitle;
    const openingParagraph = role ? "I am applying for the " + role + " position" + (company ? " at " + company : "") + "." :
      company ? "I would like to be considered for a position at " + company + "." : "I would like to be considered for your open position.";
    const focus = tokens(role);
    // Additional keywords are supplied only by the extension after its existing JD match.
    for (const skill of options.matchedSkills || []) for (const token of tokens(skill)) focus.add(token);
    const overlap = value => [...tokens(value)].filter(token => focus.has(token)).length;
    const stage = key(options.experienceLevel || profile.employmentStatus || profile.careerLevel);
    const early = /student|fresher|graduate|entry|intern/.test(stage);
    const tone = key(options.tone || options.pitchType);
    const priorities = early ? { internship: 4, project: 3, work: 2, achievement: 2, certification: 1, education: 1 } :
      { work: 4, internship: 2, project: 3, achievement: 2, certification: 1, education: 1 };
    const actionFor = item => [...item.detail].sort((a,b) => overlap(b) - overlap(a))[0] || "";
    const score = item => overlap(item.title) * 3 + overlap([actionFor(item), ...item.skills].join(" ")) * 4;
    const ranked = evidenceFor(profile).sort((a,b) => score(b) - score(a) ||
      (tone === "narrative" ? Number(Boolean(actionFor(b))) - Number(Boolean(actionFor(a))) : 0) ||
      priorities[b.kind] - priorities[a.kind]);
    const main = ranked[0];
    const supporting = ranked.find(item => item !== main && item.kind !== main?.kind && score(item) > 0 &&
      key(item.title) !== key(main?.title) && (!actionFor(item) || key(actionFor(item)) !== key(actionFor(main))));
    const stated = unique([...items(profile.skillsList), ...items(profile.skills)].map(item => clean(typeof item === "string" ? item : item?.name || item?.label)))
      .filter(skill => skill.length < 90);
    function describe(item) {
      if (!item) return "";
      const action = actionFor(item);
      const org = item.organization ? " at " + item.organization : "";
      const lead = {
        work: "I worked as " + item.title + org,
        internship: "My internship experience includes " + item.title + org,
        project: "My project work includes " + item.title,
        achievement: "One achievement I can point to is " + item.title,
        certification: "My credentials include " + item.title,
        education: (item.current ? "I am pursuing " : "My education includes ") + item.title + org
      }[item.kind];
      if (!action) return finish(lead);
      const firstPerson = /^I\s+/.test(action) ? action : "I " + action[0].toLowerCase() + action.slice(1);
      if (item.kind === "project") {
        const context = tone === "narrative" ? "For " + item.title + ", " : "On the " + item.title + " project, ";
        return finish(context + firstPerson);
      }
      return finish(lead) + " " + finish(firstPerson);
    }

    const mainText = describe(main);
    const mentioned = key(mainText + " " + describe(supporting));
    const relevant = stated.filter(skill => overlap(skill) > 0 && !mentioned.includes(key(skill))).slice(0, tone === "technical" ? 2 : 1);
    const connection = relevant.length && role
      ? (mainText ? "I would bring " : "My background includes ") + list(relevant) + (mainText ? " to the " + role + " role." : ".")
      : "";
    const leadAction = main ? key(actionFor(main)) : "";
    const proven = stated.find(skill => leadAction.includes(key(skill)) && (overlap(skill) || overlap(main?.title)));
    const roleConnection = !connection && proven && role
      ? "I would draw on that practical use of " + proven + " in the " + role + " position." : "";
    const bodyParagraph2 = [describe(supporting), connection || roleConnection].filter(Boolean).join(" ");
    const close = tone === "pivot" ? "I would welcome a conversation about how this background could transfer to the role." :
      tone === "executive" ? "I would welcome a discussion about the responsibilities of the role and where I could contribute." :
      tone === "technical" ? "I would be glad to discuss my approach to the work in an interview." :
      "Thank you for considering my application. I would welcome an interview to discuss how my experience could contribute to your team.";
    return {
      ...contact(profile), companyName: company, recipientName: genericRecipient.test(explicitRecipient) ? "" : explicitRecipient, recipientTitle,
      companyAddress: clean(options.recipientAddress), salutation: "Dear " + (explicitRecipient || "Hiring Team") + ",",
      subjectLine: options.subjectLine === undefined ? "Application for " + (role || "the open position") : clean(options.subjectLine),
      openingParagraph, bodyParagraph1: mainText, bodyParagraph2, closingParagraph: close, signOff: "Sincerely,"
    };
  }

  return { create, professionalUrl };
});
