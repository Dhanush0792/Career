/* Shared portal catalog. Keep frontend/portal-support.js in sync for the static site. */
(() => {
  const portals = [
    { name: "Ashby", hosts: ["jobs.ashbyhq.com"], note: "Open the application tab to use Ashby’s field map." },
    { name: "Workable", hosts: ["apply.workable.com"], note: "Uses labeled fields on hosted application pages." },
    { name: "Recruitee", suffixes: ["recruitee.com"], path: /^\/o\//i, note: "Uses visible fields on the posting’s application form." },
    { name: "Teamtailor", suffixes: ["teamtailor.com"], path: /^\/jobs\//i, note: "Uses visible fields on a job’s application form." },
    { name: "Personio", suffixes: ["jobs.personio.de", "jobs.personio.com"], path: /^\/job\//i, note: "Supports labeled fields, including common German contact labels." },
    { name: "Breezy HR", suffixes: ["breezy.hr"], path: /^\/p\//i, note: "Open the position’s application step to fill visible fields." },
    { name: "Jobvite", hosts: ["jobs.jobvite.com"], note: "Fill the visible candidate step and review subsequent steps manually." },
    { name: "Oracle Recruiting", suffixes: ["oraclecloud.com"], path: /\/CandidateExperience\//i, note: "Open the visible candidate form after any account or verification steps." },
    { name: "SAP SuccessFactors", suffixes: ["successfactors.com", "successfactors.eu", "sapsf.com"], path: /^\/(?:career|careers|candidate|sfcareer)\b/i, note: "Uses the current application step after any sign-in requirements." },
    { name: "iCIMS", suffixes: ["icims.com"], note: "Uses labeled fields in the current page’s application form." },
    { name: "SmartRecruiters", hosts: ["jobs.smartrecruiters.com", "careers.smartrecruiters.com", "smrtr.io"], note: "Open the application before filling. Employer questions remain for review." },
    { name: "BambooHR", suffixes: ["bamboohr.com"], path: /^\/careers\b/i, note: "Uses labeled fields on the hosted careers form." },
    { name: "Rippling", hosts: ["ats.rippling.com"], note: "Uses labeled fields once the application step is open." },
    { name: "Taleo", suffixes: ["taleo.net"], path: /\/careersection\//i, note: "Uses the visible candidate step after any sign-in requirements." }
  ];

  function detect(url) {
    let page;
    try { page = new URL(url); } catch { return null; }
    if (!["https:", "http:"].includes(page.protocol)) return null;
    const host = page.hostname.toLowerCase().replace(/\.$/, "");
    return portals.find(portal =>
      (portal.hosts?.includes(host) || portal.suffixes?.some(domain => host.endsWith("." + domain))) &&
      (!portal.path || portal.path.test(page.pathname))
    ) || null;
  }

  // Exact attributes shared by semantic forms. Personio also has German field names.
  const contactFields = {
    firstName: "input[autocomplete='given-name'], input[name='first_name' i], input[name='firstName' i]",
    lastName: "input[autocomplete='family-name'], input[name='last_name' i], input[name='lastName' i]",
    email: "input[type='email'], input[autocomplete='email']",
    phone: "input[type='tel'], input[autocomplete='tel']"
  };
  function fields(name) {
    if (name === "Personio") return {
      ...contactFields,
      firstName: contactFields.firstName + ", input[name='vorname' i]",
      lastName: contactFields.lastName + ", input[name='nachname' i]"
    };
    return { ...contactFields };
  }

  globalThis.JXAPortalSupport = { portals, detect, fields };
})();
