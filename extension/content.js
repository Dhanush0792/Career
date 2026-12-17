// Strict exact-origin policy for JobXApply web app communication (F-01 / F-11)
function isAuthorizedAppOrigin() {
  try {
    if (typeof window === 'undefined' || !window.location?.href) return false;
    const parsed = new URL(window.location.href);
    if (parsed.origin === 'https://jobxapply.netlify.app') return true;
    const isDev = Boolean(
      typeof chrome !== 'undefined' &&
      chrome?.runtime?.getManifest &&
      String(chrome.runtime.getManifest()?.name || '').includes('(Dev)')
    );
    if (isDev && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(parsed.origin)) {
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

// Immediately stamp active marker ONLY on authorized JobXApply web origin
try {
  if (typeof document !== 'undefined' && document.documentElement && isAuthorizedAppOrigin()) {
    const extId = (typeof chrome !== 'undefined' && chrome?.runtime?.id) ? chrome.runtime.id : '';
    document.documentElement.setAttribute('data-jobxapply-extension', 'active');
    window.__JOBXAPPLY_EXTENSION_ACTIVE__ = true;
    window.dispatchEvent(new CustomEvent('jobxapply:pongExtension', { detail: { version: '1.0.0', active: true, extensionId: extId } }));
    window.postMessage({ type: 'JOBXAPPLY_EXTENSION_PONG', active: true, extensionId: extId }, window.location.origin);
  }
} catch (e) {}

// Enhanced content script: heuristic field matching and floating autofill button

const FIELD_ALIASES = {
  fullname: ["fullname", "full name", "applicant name", "candidate name", "candidate's name", "your name", "full_name", "applicant_name", "cand_name", "complete name", "legal name", "legal full name", "first and last name", "first & last name", "name"],
  firstname: ["first", "firstname", "given name", "first name", "fname", "first_name", "forename", "legal first name", "preferred first name"],
  middlename: ["middle", "middlename", "middle name", "mname", "middle_name", "legal middle name"],
  lastname: ["last", "lastname", "surname", "family name", "last name", "lname", "last_name", "legal last name"],
  age: ["age", "current age", "age in years", "applicant age"],
  dob: ["dob", "date of birth", "birthdate", "birthday", "birth date", "d.o.b", "d.o.b.", "date_of_birth"],
  dob_day: ["birth day", "dob day", "day of birth", "day (dob)", "birthdate day", "dd", "dob_dd", "dob_day"],
  dob_month: ["birth month", "dob month", "month of birth", "month (dob)", "birthdate month", "mm", "dob_mm", "dob_month"],
  dob_year: ["birth year", "dob year", "year of birth", "year (dob)", "birthdate year", "yyyy", "dob_yyyy", "dob_year"],
  gender: ["gender", "sex", "gender identity"],
  fathername: ["father's name", "father name", "guardian name", "father", "parent name", "fathers name", "father_name"],
  mothername: ["mother's name", "mother name", "mother", "mothers name", "mother_name"],
  email: ["email", "email address", "e-mail", "e-mail address", "user email", "primary email", "email_address", "cand_email", "applicant email", "electronic mail"],
  phone: ["phone", "phone number", "mobile", "mobile number", "telephone", "cell", "cell phone", "contact number", "primary phone", "cand_phone", "applicant phone", "contact no", "mobile no", "phone no", "cell number"],
  phonecode: ["phone code", "country code", "country/region code", "dial code", "calling code", "phone prefix", "isd code", "dialling code", "std code"],
  address: ["address", "street", "address1", "address line 1", "residential address", "permanent address", "current address", "street address", "line 1", "house no"],
  city: ["city", "town", "district", "current city", "current location", "location", "present location", "present city", "residing city", "residing in", "currently located", "where are you currently located", "where are you located", "city, state", "base location"],
  preferredlocations: ["preferred location", "preferred locations", "preferred work location", "preferred work locations", "preferred job location", "preferred job locations", "desired location", "desired locations", "work location preference", "location preference", "preferred city", "preferred cities"],
  preferredworkmode: ["work mode", "preferred work mode", "workplace type", "work arrangement", "remote or onsite", "remote hybrid onsite", "preferred work type"],
  state: ["state", "province", "region", "state/province", "state / province"],
  country: ["country", "nation", "citizenship country", "country/region", "nationality"],
  zip: ["zip", "postal", "postal code", "zipcode", "zip code", "pin", "pincode", "pin code", "area code"],
  headline: ["headline", "professional headline", "title", "job title", "profile title"],
  summary: ["summary", "about", "about me", "bio", "description", "profile summary", "personal summary", "executive summary", "career objective", "objective"],
  education: ["education", "qualifications", "degree", "highest qualification", "academic background"],
  college: ["college", "university", "institution", "institute name", "school/university", "college/university"],
  experience: ["experience", "work experience", "employment", "professional experience", "past experience"],
  skills: ["skills", "skillset", "key skills", "technical skills", "core skills", "competencies"],
  linkedin: ["linkedin", "linked in", "linkedin profile", "linkedin url", "linkedin link", "urls[linkedin]"],
  github: ["github", "git hub", "github url", "github profile", "github link", "urls[github]"],
  portfolio: ["portfolio", "website", "site", "personal website", "portfolio url", "portfolio link", "web site", "urls[portfolio]", "urls[other]"],
  resume: ["resume", "cv", "curriculum vitae", "upload resume", "attach resume", "upload cv"],
  targetrole: ["role", "target role", "position", "designation", "desired role", "applied position", "job profile", "applying for"],
  alternativeemail: ["alternative email", "alt email", "alternate email", "secondary email", "alt_email"],
  pincode: ["pincode", "pin code", "postal code", "zip", "zip code", "area pincode"],
  maritalstatus: ["marital status", "marital", "marriage status", "single/married", "marital_status"],
  employmentstatus: ["employment status", "employment", "job status", "current status", "current employment status", "work status"],
  expectedsalary: ["expected salary", "expected package", "salary expectation", "salary expectations", "expected ctc", "expected annual ctc", "expected ctc in lpa", "expected salary in lpa", "expected salary (lpa)", "expected package (lpa)", "ectc", "desired salary", "desired ctc", "expected remuneration", "expected compensation", "desired compensation", "asking salary", "target ctc", "expected fixed salary"],
  currentsalary: ["current salary", "current package", "current ctc", "current annual ctc", "current ctc in lpa", "current salary in lpa", "current salary (lpa)", "cctc", "present salary", "present ctc", "present annual ctc", "current compensation", "last drawn salary", "last drawn ctc", "existing ctc", "current fixed salary"],
  servingnoticeperiod: ["serving notice", "serving notice period", "currently serving notice", "on notice period", "are you serving notice period"],
  lastworkingday: ["last working day", "lwd", "last working date", "end of notice period"],
  shiftpreference: ["shift preference", "preferred shift", "comfortable with night shift", "work shift"],
  handicapped: ["handicapped", "physically handicapped", "disability", "disabled", "special ability", "pwd", "person with disability"],
  healthissues: ["health issues", "medical history", "health status", "medical conditions", "major illness"],
  targetroles: ["target roles", "preferred roles", "desired roles"],
  coverletterdraft: ["cover letter", "letter", "letter of intent", "cover_letter"],
  otherdocuments: ["other documents", "supporting documents", "additional documents", "certificates"],
  noticeperiod: ["notice period", "notice", "days to join", "joining time", "availability to join", "notice days", "notice period in days", "availability"],
  totalexperience: ["total experience", "years of experience", "work experience", "experience in years", "experience (years)", "total work experience", "relevant experience", "total years of experience"],
  currentcompany: ["current company", "current employer", "organization", "company", "present employer", "employer name", "firm", "org", "current organization"],
  
  // Behavioral & Application Q&A Vault
  q_why_hire: ["why should we hire you", "why hire", "why are you a good fit", "why fit for this role", "what makes you a good fit", "why you are the best candidate", "why should you be considered", "why do you think you are suitable"],
  q_why_company: ["why do you want to work here", "why our company", "why join us", "why this company", "what interests you about this role", "why do you want to join", "why work at", "motivation to join"],
  q_achievement: ["greatest achievement", "proudest project", "key accomplishment", "significant project", "major achievement", "most proud of", "key project"],
  q_challenge: ["challenge you overcame", "difficult technical challenge", "conflict you resolved", "handled a setback", "problem you solved", "overcame an obstacle", "complex situation"],
  q_strengths_weaknesses: ["strengths and weaknesses", "greatest strength", "area of improvement", "core strengths", "areas for improvement"],
  q_leadership: ["leadership experience", "demonstrated initiative", "led a project", "mentored someone", "leadership", "taking initiative"],
  
  edu10_school: ["10th school", "10th board school", "ssc school", "matriculation school", "school name (10", "class x school", "class 10 school", "secondary school name", "high school name", "10th standard school", "standard 10 school"],
  edu10_board: ["10th board", "ssc board", "matriculation board", "class x board", "class 10 board", "secondary board", "secondary school board", "10th standard board"],
  edu10_year: ["10th passing year", "10th year", "ssc passing year", "matric_year", "matric year", "matriculation passing year", "class x passing year", "class 10 passing year", "year of passing (10", "year of completion (10", "secondary passing year", "year of passing 10th"],
  edu10_cgpa: ["10th cgpa", "10th percentage", "10th marks", "ssc cgpa", "ssc percentage", "ssc marks", "matriculation marks", "class x marks", "class x cgpa", "class 10 cgpa", "class 10 percentage", "10th grade"],
  
  edu12_school: ["12th school", "12th board school", "hsc school", "intermediate school", "school name (12", "class xii school", "class 12 school", "higher secondary school name", "senior secondary school name", "intermediate college", "junior college", "puc college", "diploma college", "diploma institute", "pre-university college"],
  edu12_board: ["12th board", "hsc board", "intermediate board", "class xii board", "class 12 board", "higher secondary board", "senior secondary board", "intermediate board name", "puc board", "state board intermediate"],
  edu12_year: ["12th passing year", "12th year", "hsc passing year", "intermediate passing year", "class xii passing year", "class 12 passing year", "year of passing (12", "year of completion (12", "higher secondary passing year", "diploma completion year"],
  edu12_cgpa: ["12th cgpa", "12th percentage", "12th marks", "hsc cgpa", "hsc percentage", "hsc marks", "intermediate marks", "intermediate cgpa", "class xii marks", "class xii cgpa", "class 12 cgpa", "class 12 percentage", "diploma percentage", "diploma marks"],
  
  edugrad_college: ["graduation college", "graduation university", "undergraduate college", "undergraduate university", "degree college", "bachelor college", "bachelor university", "college name", "university name", "institute of graduation", "ug college", "ug university"],
  edugrad_degree: ["graduation degree", "undergraduate degree", "bachelor degree", "degree name", "bachelors degree", "ug degree", "first degree", "b.tech", "b.e", "b.sc", "bca"],
  edugrad_stream: ["graduation stream", "graduation branch", "graduation discipline", "graduation major", "undergraduate major", "undergraduate stream", "undergraduate branch", "degree major", "degree stream", "degree branch", "branch/discipline", "specialization", "field of study"],
  edugrad_year: ["graduation passing year", "graduation year", "undergraduate passing year", "undergraduate year", "degree passing year", "degree year", "year of passing", "passing year", "completion year", "graduation date", "ug passing year"],
  edugrad_cgpa: ["graduation cgpa", "graduation percentage", "graduation marks", "undergraduate cgpa", "undergraduate percentage", "degree cgpa", "degree percentage", "gpa", "cgpa", "aggregate marks", "percentage of marks", "undergraduate gpa", "ug percentage"],
  edugrad_pursuing: ["graduation pursuing", "currently studying", "current student"],
  
  edupg_college: ["pg college", "pg university", "post graduate college", "post graduate university", "post-graduate college", "postgraduate university", "master college", "masters university"],
  edupg_degree: ["pg degree", "post graduate degree", "post-graduate degree", "postgraduate degree", "master degree", "master's degree", "m.tech", "m.s", "mba"],
  edupg_stream: ["pg stream", "pg branch", "pg discipline", "pg major", "post graduate major", "post graduate stream", "post graduate branch", "masters specialization"],
  edupg_year: ["pg passing year", "pg year", "post graduate passing year", "post graduate year", "masters passing year"],
  edupg_cgpa: ["pg cgpa", "pg percentage", "pg marks", "post graduate cgpa", "post graduate percentage", "masters cgpa"],
  edupg_pursuing: ["pg pursuing"],
  
  edumasters_college: ["masters college", "masters university", "master college", "master university"],
  edumasters_degree: ["masters degree", "master degree", "master of"],
  edumasters_stream: ["masters stream", "masters branch", "masters discipline", "masters major"],
  edumasters_year: ["masters passing year", "masters year", "master passing year"],
  edumasters_cgpa: ["masters cgpa", "masters percentage", "masters marks", "master cgpa"],
  edumasters_pursuing: ["masters pursuing"],
  
  eduphd_college: ["phd college", "phd university", "doctorate college", "doctorate university"],
  eduphd_degree: ["phd degree", "doctorate degree"],
  eduphd_stream: ["phd stream", "phd branch", "phd discipline", "phd major", "doctorate major"],
  eduphd_year: ["phd passing year", "phd year", "doctorate passing year"],
  eduphd_cgpa: ["phd cgpa", "phd percentage", "phd marks", "doctorate cgpa"],
  eduphd_pursuing: ["phd pursuing"],

  // Master Screening & Compliance Vault Aliases
  workauthstatus: ["work authorization", "authorized to work", "legally authorized to work", "work eligibility", "are you legally authorized", "right to work"],
  requiresponsorship: ["require sponsorship", "visa sponsorship", "future sponsorship", "require visa sponsorship", "sponsorship now or in the future", "will you require sponsorship", "immigration sponsorship"],
  visatype: ["visa type", "current visa", "citizenship status", "visa status", "immigration status", "work permit"],
  noticeperioddays: ["notice period in days", "days of notice", "notice period", "joining time", "availability to join", "how many days notice"],
  willingtorelocate: ["willing to relocate", "relocation", "open to relocation", "relocate", "are you willing to relocate"],
  willingtotravel: ["willing to travel", "travel percentage", "travel willingness", "open to travel", "ability to travel"],
  earlieststartdate: ["earliest start date", "available start date", "start date", "availability date", "when can you start"],
  currentfixedsalary: ["current fixed salary", "current base salary", "current fixed", "current fixed ctc", "base salary"],
  currentsalarycurrency: ["current salary currency", "currency"],
  expectedfixedsalary: ["expected fixed salary", "expected base salary", "expected fixed", "expected fixed ctc"],
  expectedsalarycurrency: ["expected salary currency", "target currency"],
  salarynegotiable: ["salary negotiable", "compensation flexible", "negotiable", "salary expectation flexible"],
  genderidentity: ["gender identity", "gender", "self-identify gender", "what is your gender"],
  veteranstatus: ["veteran status", "veteran", "military status", "protected veteran status", "are you a veteran"],
  disabilitystatus: ["disability status", "disability", "voluntary self-identification of disability", "do you have a disability"],
  raceethnicity: ["race", "ethnicity", "race/ethnicity", "hispanic or latino", "ethnic background"],
  legallyauthorized: ["legally authorized", "authorized to work in", "eligible to work in"],
  previouslyemployedhere: ["previously employed", "worked here before", "former employee", "ever worked for", "previous employment at"],
  hasrelativeshere: ["relatives employed", "relatives working", "family member at company", "any relatives working here"],
  securityclearance: ["security clearance", "clearance level", "active clearance", "government clearance"]
};

// Built-in ATS portal mapping definitions for content script execution
const ATS_PORTAL_RULES = [
  { match: /linkedin\.com/i, portal: "LinkedIn" },
  { match: /naukri\.com/i, portal: "Naukri" },
  { match: /wellfound\.com|angel\.co/i, portal: "Wellfound" },
  { match: /indeed\.com/i, portal: "Indeed" },
  { match: /boards\.greenhouse\.io|job-boards\.greenhouse\.io/i, portal: "Greenhouse" },
  { match: /lever\.co|jobs\.lever\.co/i, portal: "Lever" },
  { match: /myworkdayjobs\.com|workday\.com/i, portal: "Workday" },
  { match: /ashbyhq\.com/i, portal: "Ashby" }
];

const ATS_PORTAL_MAPS = {
  LinkedIn: {
    fullName: "input[aria-label*='Full name' i], input[placeholder*='Full name' i], input[name*='fullName' i]",
    firstName: "input[aria-label*='First name' i], input[placeholder*='First name' i], input[name*='firstName' i]",
    lastName: "input[aria-label*='Last name' i], input[placeholder*='Last name' i], input[name*='lastName' i]",
    email: "input[aria-label*='Email' i], input[placeholder*='Email' i], input[type='email']",
    phone: "input[aria-label*='Phone' i], input[placeholder*='Phone' i], input[name*='phone' i]",
    linkedin: "input[aria-label*='LinkedIn' i], input[placeholder*='LinkedIn' i]",
    resume: "input[type='file'], input[accept*='pdf'], input[accept*='doc']"
  },
  Naukri: {
    fullName: "input[placeholder*='Name' i], input[name*='name' i], input[aria-label*='Name' i]",
    email: "input[placeholder*='Email' i], input[name*='email' i], input[type='email']",
    phone: "input[placeholder*='Mobile' i], input[name*='mobile' i], input[name*='phone' i]",
    resume: "input[type='file'][name*='resume' i], input[type='file']",
    college: "input[placeholder*='College' i], input[name*='college' i]"
  },
  Wellfound: {
    fullName: "input[name*='name' i], input[placeholder*='name' i], input[aria-label*='name' i]",
    email: "input[name*='email' i], input[type='email']",
    phone: "input[name*='phone' i], input[name*='mobile' i]",
    resume: "input[type='file']",
    linkedin: "input[name*='linkedin' i], input[placeholder*='linkedin' i]",
    portfolio: "input[name*='portfolio' i], input[placeholder*='portfolio' i]"
  },
  Indeed: {
    fullName: "input[id*='name' i], input[name*='name' i], input[placeholder*='name' i]",
    email: "input[type='email'], input[id*='email' i], input[name*='email' i]",
    phone: "input[type='tel'], input[id*='phone' i], input[name*='phone' i]",
    resume: "input[type='file']",
    city: "input[id*='city' i], input[name*='city' i]",
    country: "input[id*='country' i], input[name*='country' i]"
  },
  Greenhouse: {
    fullName: "#name, #full_name",
    firstName: "#first_name",
    lastName: "#last_name",
    email: "#email, input[name*='email' i], input[type='email']",
    phone: "#phone, input[name*='phone' i], input[type='tel']",
    resume: "#resume_file, input[type='file']",
    linkedin: "input[placeholder*='LinkedIn' i], input[name*='linkedin' i]"
  },
  Lever: {
    fullName: "input[name='name'], input[name*='name' i]",
    fullname: "input[name='name'], input[name*='name' i]",
    name: "input[name='name'], input[name*='name' i]",
    email: "input[name='email'], input[type='email']",
    phone: "input[name='phone'], input[type='tel']",
    currentCompany: "input[name='org'], input[name*='org' i]",
    currentcompany: "input[name='org'], input[name*='org' i]",
    company: "input[name='org'], input[name*='org' i]",
    city: "input[name='location'], input[placeholder*='location' i]",
    location: "input[name='location'], input[placeholder*='location' i]",
    linkedin: "input[name*='urls[LinkedIn]' i], input[name*='linkedin' i], input[placeholder*='linkedin' i]",
    github: "input[name*='urls[GitHub]' i], input[name*='github' i], input[placeholder*='github' i]",
    portfolio: "input[name*='urls[Portfolio]' i], input[name*='urls[Other]' i], input[placeholder*='portfolio' i], input[placeholder*='website' i]",
    resume: "input[type='file']"
  },
  Workday: {
    fullName: "input[data-automation-id*='legalName' i], input[data-automation-id*='name' i]",
    firstName: "input[data-automation-id*='firstName' i]",
    lastName: "input[data-automation-id*='lastName' i]",
    email: "input[data-automation-id*='email' i], input[type='email']",
    phone: "input[data-automation-id*='phone' i]",
    city: "input[data-automation-id*='city' i]",
    resume: "input[type='file']"
  },
  Ashby: {
    fullName: "input[name*='name' i], input[id*='name' i]",
    email: "input[type='email'], input[name*='email' i]",
    phone: "input[type='tel'], input[name*='phone' i]",
    linkedin: "input[placeholder*='LinkedIn' i], input[name*='linkedin' i]",
    github: "input[placeholder*='GitHub' i], input[name*='github' i]",
    portfolio: "input[placeholder*='website' i], input[placeholder*='portfolio' i]",
    resume: "input[type='file']"
  }
};

function getActivePortalMap() {
  const currentUrl = window.location.href || "";
  const rule = ATS_PORTAL_RULES.find(r => r.match.test(currentUrl));
  if (rule && ATS_PORTAL_MAPS[rule.portal]) {
    return { ...ATS_PORTAL_MAPS[rule.portal] };
  }
  const portal = globalThis.JXAPortalSupport?.detect(currentUrl);
  return portal ? globalThis.JXAPortalSupport.fields(portal.name) : {};
}

let extensionEnabled = true;
function readContentSettings() {
  return chrome.runtime.sendMessage({ type: "jobxapply:contentSettings" }).catch(() => null);
}
readContentSettings().then(settings => {
  if (settings?.enabled !== undefined) extensionEnabled = settings.enabled;
});

const KNOWN_PORTALS = [
  "naukri", "linkedin", "wellfound", "angel.co", "indeed",
  "myworkdayjobs", "greenhouse", "lever", "icims", "smartrecruiters",
  "internshala", "ashbyhq", "workday", "taleo", "freshteam", "glassdoor",
  "monster", "rippling", "bamboohr"
];

function isJobPage() {
  const host = location.hostname.toLowerCase();
  
  const BLACKLISTED = [
    "google.", "bing.com", "yahoo.com", "duckduckgo.com", "baidu.com", "yandex.com",
    "chatgpt.com", "openai.com", "claude.ai", "github.com", "gitlab.com",
    "microsoft.com", "stripe.com", "paypal.com", "facebook.com", "instagram.com",
    "twitter.com", "x.com", "youtube.com", "wikipedia.org", "netflix.com",
    "amazon.", "flipkart.com", "reddit.com", "quora.com", "twitch.tv",
    "gmail.com", "outlook.com", "mail.google.com", "web.whatsapp.com",
    "onrender.com"
  ];
  
  if (BLACKLISTED.some(d => host === d || host.endsWith(d) || host.includes(d))) {
    return false;
  }
  
  // Whitelisted Tier 1 & 2 portals
  if (globalThis.JXAPortalSupport?.detect(location.href) || KNOWN_PORTALS.some(p => host.includes(p))) {
    return true;
  }

  // Universal Heuristic: Detect actual job application forms on ANY career site
  // Require explicit career/job context in URL or document title
  const pathname = location.pathname.toLowerCase();
  const title = (document.title || "").toLowerCase();
  const urlKeywords = [
    "/job", "/jobs", "/career", "/careers", "/apply", "/application", 
    "/opening", "/openings", "/vacancy", "/vacancies", "/position", "/positions",
    "/recruit", "/candidate", "/internship", "/employment", "/hire"
  ];
  const isJobContext = urlKeywords.some(kw => pathname.includes(kw)) || 
                       ["job application", "career opportunities", "apply for", "job opening"].some(kw => title.includes(kw));

  // Count candidate input fields (excluding hidden, submit, button, search inputs)
  const inputs = Array.from(document.querySelectorAll("input:not([type='hidden']):not([type='submit']):not([type='button']):not([type='search']), textarea, select"));
  const visibleInputs = inputs.filter(el => {
    const style = window.getComputedStyle(el);
    const isSearchInput = (el.name && /search|query|q\b/i.test(el.name)) || (el.id && /search|query|q\b/i.test(el.id)) || (el.getAttribute("role") === "searchbox");
    return style.display !== "none" && style.visibility !== "hidden" && el.type !== "hidden" && !isSearchInput;
  });

  // Verify presence of at least one dedicated job application signature field
  const hasJobFormSignature = inputs.some(el => {
    const attrs = [el.name, el.id, el.placeholder, el.getAttribute("aria-label"), el.className].filter(Boolean).join(" ").toLowerCase();
    const isFileInput = el.type === "file" && /resume|cv|curriculum/i.test(attrs);
    const isJobSpecificField = /resume|curriculum|portfolio|linkedin|github|experience|education|degree|qualification|notice[_\s]?period|work[_\s]?authorization|sponsorship|salary[_\s]?expectation/i.test(attrs);
    return isFileInput || isJobSpecificField;
  });

  // Must have career context AND at least 3 visible inputs AND at least 1 job signature field
  if (isJobContext && visibleInputs.length >= 2 && hasJobFormSignature) {
    return true;
  }

  // Or an application form with clear resume upload input and standard contact fields
  const hasResumeUpload = Array.from(document.querySelectorAll("input[type='file']")).some(el => {
    const attrs = [el.name, el.id, el.getAttribute("aria-label"), el.className].join(" ").toLowerCase();
    return /resume|cv|curriculum/i.test(attrs);
  });

  if (hasResumeUpload && visibleInputs.length >= 3) {
    return true;
  }

  return false;
}

function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[*::]/g, "") // Strip colons and asterisks
    .replace(/\s+/g, " ")   // Collapse extra whitespaces
    .trim();
}

function getElementLabelText(el) {
  if (!el) return "";
  const attrs = [
    el.getAttribute("aria-label"),
    el.getAttribute("placeholder"),
    el.getAttribute("name"),
    el.getAttribute("id")
  ].filter(Boolean).join(" ");
  
  let labelText = attrs;
  try {
    const id = el.getAttribute("id");
    if (id) {
      const label = document.querySelector(`label[for='${id}']`);
      if (label) labelText += " " + label.textContent;
    }
  } catch (e) {}
  
  const closestLabel = el.closest("label");
  if (closestLabel) {
    labelText += " " + closestLabel.textContent;
  } else if (el.parentElement) {
    labelText += " " + el.parentElement.textContent;
  }
  return labelText;
}

function scoreElementForKey(el, key) {
  if (!el) return 0;
  const normKey = String(key || "").toLowerCase();
  const checks = [];
  const attrs = [el.getAttribute("aria-label"), el.getAttribute("name"), el.getAttribute("id"), el.getAttribute("placeholder"), el.getAttribute("type")];
  for (const a of attrs) {
    checks.push(normalize(a));
  }
  // associated label text
  try {
    const id = el.getAttribute("id");
    if (id) {
      const label = document.querySelector(`label[for='${id}']`);
      if (label) checks.push(normalize(label.textContent));
    }
  } catch (e) {}
  let surrounding = "";
  const closestLabel = el.closest("label");
  if (closestLabel) {
    surrounding = normalize(closestLabel.textContent);
  } else {
    // Traverse up to 3 parent elements to find label text
    let curr = el.parentElement;
    let depth = 0;
    while (curr && depth < 3) {
      const text = normalize(curr.textContent || "");
      if (text && text.length > 2 && text.length < 250) {
        surrounding += " " + text;
      }
      curr = curr.parentElement;
      depth++;
    }
  }
  checks.push(surrounding);

  // Sibling lookup (especially for table cells or adjacent div labels)
  try {
    let sib = el.previousElementSibling;
    if (sib) checks.push(normalize(sib.textContent));
    let nextSib = el.nextElementSibling;
    if (nextSib) checks.push(normalize(nextSib.textContent));
    let parentSib = el.parentElement ? el.parentElement.previousElementSibling : null;
    if (parentSib) checks.push(normalize(parentSib.textContent));
    let parentNextSib = el.parentElement ? el.parentElement.nextElementSibling : null;
    if (parentNextSib) checks.push(normalize(parentNextSib.textContent));
  } catch (e) {}

  const combinedContext = checks.join(" ");

  // ── SEMANTIC DISQUALIFICATION GUARDS ──────────────────────────────────────
  const elAttrText = [
    el.getAttribute('aria-label'),
    el.getAttribute('name'),
    el.getAttribute('id'),
    el.getAttribute('placeholder')
  ].filter(Boolean).map(a => normalize(a)).join(' ');

  let directLabelText = elAttrText;
  try {
    const id = el.getAttribute('id');
    if (id) {
      const label = document.querySelector(`label[for='${id}']`);
      if (label) directLabelText += ' ' + normalize(label.textContent);
    }
  } catch (e) {}
  const closestLabelEl = el.closest('label');
  if (closestLabelEl) {
    directLabelText += ' ' + normalize(closestLabelEl.textContent);
  }

  // 1. Education fields MUST have explicit educational context in label/attributes
  const isEduKey = normKey.includes('edu') || normKey.includes('school') || normKey.includes('college') || normKey.includes('degree') || normKey.includes('cgpa') || normKey.includes('board');
  if (isEduKey) {
    // An education institution field must NEVER claim a generic candidate name input
    const isGenericPersonalNameOnly = /^(full name|name|applicant name|candidate name|legal name|your name)$/i.test(normalize(el.getAttribute('name') || '')) ||
                                      /^(full name|name|applicant name|candidate name|legal name|your name)$/i.test(normalize(el.getAttribute('id') || '')) ||
                                      /^(full name|name|applicant name|candidate name|legal name|your name)$/i.test(normalize(el.getAttribute('aria-label') || '')) ||
                                      /^(full name|name|applicant name|candidate name|legal name|your name)$/i.test(normalize(closestLabelEl ? closestLabelEl.textContent : '')) ||
                                      /full name|applicant name|candidate name|legal name/i.test(directLabelText);
    if (isGenericPersonalNameOnly && !/(school|college|university|institute)/i.test(elAttrText)) {
      return 0;
    }
    const hasEduContext = /(school|college|university|institute|degree|cgpa|gpa|percentage|marks|board|matric|hsc|ssc|graduation|bachelor|master|phd|education|academic)/i.test(directLabelText) ||
                          /(school|college|university|institute|degree|cgpa|gpa|percentage|marks|board|matric|hsc|ssc|graduation|bachelor|master|phd|education|academic)/i.test(combinedContext);
    if (!hasEduContext) return 0;
  }

  // 2. Personal candidate name fields MUST NOT match company, school, or file inputs
  const isPersonalName = normKey === 'fullname' || normKey === 'firstname' || normKey === 'lastname' || normKey === 'middlename';
  if (isPersonalName) {
    const isNonPerson = /(company|organization|org|school|college|university|employer|firm|institute|file|resume|attachment)/i.test(directLabelText);
    if (isNonPerson) return 0;
  }

  // 3. Email fields MUST have email in input type or context
  if (normKey === 'email' || normKey === 'alternativeemail') {
    const isEmail = el.type === 'email' || /email|e-mail/i.test(directLabelText) || /email|e-mail/i.test(combinedContext);
    if (!isEmail) return 0;
  }

  // 4. Phone fields MUST have phone/mobile/tel in input type or context
  if (normKey === 'phone' || normKey === 'phonecode') {
    const isPhone = el.type === 'tel' || /phone|mobile|telephone|contact no|cell/i.test(directLabelText) || /phone|mobile|telephone|contact no|cell/i.test(combinedContext);
    if (!isPhone) return 0;
  }

  // 5. Company / Employer fields MUST have company / organization context
  if (normKey === 'currentcompany' || normKey === 'company') {
    const isCompany = /company|organization|employer|org|firm|current employer/i.test(directLabelText) || /company|organization|employer|org|firm|current employer/i.test(combinedContext);
    if (!isCompany) return 0;
  }

  // ── HEURISTIC SCORING ─────────────────────────────────────────────────────
  let maxScore = 0;
  const aliases = FIELD_ALIASES[normKey] || [];
  const GENERIC_SUBSTRINGS = new Set(["name", "id", "text", "input", "field", "txt", "data", "val", "no", "code", "num", "url", "org"]);

  for (const a of aliases) {
    const needle = normalize(a);
    for (const c of checks) {
      if (!c) continue;
      let score = 0;
      if (c === needle) {
        score = 10;
      } else if (c.includes(needle)) {
        // Disqualify if c simply matches a generic token inside another token
        if (needle.length < 5 && GENERIC_SUBSTRINGS.has(needle)) {
          // e.g. "name" inside "school name" shouldn't grant full 8 points to a personal name
          score = 0;
        } else {
          score = 8;
        }
      } else if (needle.includes(c)) {
        // Only count if c is NOT a generic short word
        if (c.length >= 5 && !GENERIC_SUBSTRINGS.has(c)) {
          score = 6;
        }
      }
      if (score > maxScore) {
        maxScore = score;
      }
    }
  }
  return maxScore;
}

function findBestElementForKey(key, claimedElements = new Set()) {
  const candidates = Array.from(document.querySelectorAll("input, textarea, select, [contenteditable='true']"));
  let best = null;
  let bestScore = 0;
  for (const el of candidates) {
    if (claimedElements.has(el)) continue; // Never overwrite already claimed elements!
    const score = scoreElementForKey(el, key);
    if (score > bestScore) {
      best = el;
      bestScore = score;
    }
  }
  const confidenceThreshold = 7; // Strict 70% minimum score threshold
  return bestScore >= confidenceThreshold ? best : null;
}

function fillConfirmationFields(originalEl, value) {
  const originalLabel = normalize(getElementLabelText(originalEl));
  if (!originalLabel) return;
  const inputs = Array.from(document.querySelectorAll("input, textarea"));
  for (const el of inputs) {
    if (el === originalEl) continue;
    const label = normalize(getElementLabelText(el));
    if (label.includes("confirm") || label.includes("retype") || label.includes("repeat") || label.includes("verify") || label.includes("re-type")) {
      if (originalLabel.includes("email") && label.includes("email")) {
        setValueRaw(el, value);
      }
      if (originalLabel.includes("password") && label.includes("password")) {
        setValueRaw(el, value);
      }
    }
  }
}

const CITY_SYNONYMS = {
  gurgaon: ["gurgaon", "gurugram"],
  gurugram: ["gurugram", "gurgaon"],
  bangalore: ["bangalore", "bengaluru", "blr"],
  bengaluru: ["bengaluru", "bangalore", "blr"],
  mumbai: ["mumbai", "bombay"],
  chennai: ["chennai", "madras"],
  kolkata: ["kolkata", "calcutta"],
  delhi: ["delhi", "new delhi", "delhi ncr", "ncr"],
  noida: ["noida", "greater noida", "delhi ncr"],
  hyderabad: ["hyderabad", "hyd", "secunderabad"]
};

function expandLocationCandidates(rawVal) {
  const parts = String(rawVal || "").split(",").map(s => normalize(s)).filter(Boolean);
  const candidates = [];
  for (const p of parts) {
    candidates.push(p);
    const base = p.split("/")[0].trim();
    if (base && base !== p) candidates.push(base);
    const syns = CITY_SYNONYMS[base] || CITY_SYNONYMS[p] || [];
    for (const s of syns) {
      if (!candidates.includes(s)) candidates.push(s);
    }
  }
  return candidates;
}

function formatCompensationForField(rawVal, contextText = "") {
  const str = String(rawVal ?? "").trim();
  if (!str) return "";
  const wantsLpa = /\b(lpa|lakhs?|lac)\b/i.test(contextText);
  const lpaMatch = str.match(/^(\d+(?:\.\d+)?)\s*(?:lpa|lakhs?|lacs?)$/i);
  if (lpaMatch) {
    const lpaNum = parseFloat(lpaMatch[1]);
    return wantsLpa ? String(lpaNum) : String(Math.round(lpaNum * 100000));
  }
  const numericOnly = str.replace(/[,\s₹$€£]/g, "");
  if (/^\d+(?:\.\d+)?$/.test(numericOnly)) {
    const num = parseFloat(numericOnly);
    if (wantsLpa && num >= 100000) {
      const lpa = num / 100000;
      return Number.isInteger(lpa) ? String(lpa) : lpa.toFixed(1);
    }
    return numericOnly;
  }
  return str;
}

const SENSITIVE_FIELD_RE = /\b(password|passcode|pin|otp|one[-_ ]?time|cvv|cvc|card[-_ ]?number|credit[-_ ]?card|debit[-_ ]?card|iban|routing[-_ ]?number|ssn|social[-_ ]?security|pan[-_ ]?number|aadhaar|aadhar|bank[-_ ]?account|account[-_ ]?number)\b/i;

function isSensitiveOrBlockedInput(el) {
  if (!el || el.nodeType !== 1) return true;
  if (el.disabled || el.readOnly) return true;
  const tag = (el.tagName || "").toLowerCase();
  const type = normalize(el.getAttribute && el.getAttribute("type"));
  if (type === "password" || type === "hidden" || type === "file") return true;
  const ac = normalize(el.getAttribute && el.getAttribute("autocomplete"));
  if (ac && (ac.includes("password") || ac.includes("one-time-code") || ac.startsWith("cc-"))) {
    return true;
  }
  const meta = [
    el.name,
    el.id,
    el.getAttribute && el.getAttribute("aria-label"),
    el.getAttribute && el.getAttribute("placeholder"),
    typeof getFieldLabelText === "function" ? getFieldLabelText(el) : ""
  ].filter(Boolean).join(" ");
  if (SENSITIVE_FIELD_RE.test(meta)) return true;
  if (tag !== "input" && tag !== "textarea" && tag !== "select" && !el.isContentEditable) return true;
  return false;
}

function setValueRaw(el, value) {
  if (!el || isSensitiveOrBlockedInput(el)) return false;
  if (el.isContentEditable) {
    el.focus();
    document.execCommand("selectAll", false, null);
    document.execCommand("insertText", false, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.blur();
    return true;
  }
  const tag = el.tagName?.toLowerCase();
  const type = normalize(el.getAttribute("type"));
  if (tag === "select") {
    const normVal = normalize(value);
    const options = Array.from(el.options || []);
    
    // 1. Try exact match first
    for (const opt of options) {
      const optText = normalize(opt.text);
      const optVal = normalize(opt.value);
      if (optText === normVal || optVal === normVal) {
        el.focus();
        el.value = opt.value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.blur();
        return true;
      }
    }
    
    // 2. Try exact match cleaned of non-alphanumeric chars
    const cleanVal = normVal.replace(/[^a-z0-9]/g, "");
    for (const opt of options) {
      const cleanText = normalize(opt.text).replace(/[^a-z0-9]/g, "");
      const cleanOptVal = normalize(opt.value).replace(/[^a-z0-9]/g, "");
      if (cleanText === cleanVal || cleanOptVal === cleanVal) {
        el.focus();
        el.value = opt.value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.blur();
        return true;
      }
    }

    // 3. Fallback to partial & city-synonym match (supports comma-separated preferred locations)
    const candidates = expandLocationCandidates(value);
    for (const cand of candidates) {
      for (const opt of options) {
        const optText = normalize(opt.text);
        const optVal = normalize(opt.value);
        if (optText === cand || optVal === cand || optText.startsWith(cand) || optText.includes(cand) || optVal.includes(cand)) {
          el.focus();
          el.value = opt.value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          el.blur();
          return true;
        }
      }
    }
    return false;
  }
  if (type === "radio") {
    const normVal = normalize(String(value));
    const isAffirmative = normVal === "yes" || normVal === "true" || normVal === "authorized" || normVal === "1";
    const isNegative = normVal === "no" || normVal === "false" || normVal === "not authorized" || normVal === "0";
    
    // Find all radios in the same group or fieldset
    let radios = [];
    if (el.name) {
      try {
        radios = Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`));
      } catch (e) {}
    }
    if (!radios.length) {
      const fieldset = el.closest("fieldset, [role='radiogroup'], .form-group, .field, div");
      if (fieldset) {
        radios = Array.from(fieldset.querySelectorAll('input[type="radio"]'));
      }
    }
    if (!radios.length) radios = [el];

    let chosenRadio = null;
    for (const r of radios) {
      const rVal = normalize(r.value || "");
      let lText = "";
      try {
        const rId = r.id ? CSS.escape(r.id) : null;
        const label = (rId ? document.querySelector(`label[for="${rId}"]`) : null) || r.closest("label") || r.parentElement;
        lText = normalize(label?.textContent || "");
      } catch (e) {}

      if (rVal === normVal || lText === normVal || (normVal.length > 2 && (lText.includes(normVal) || rVal.includes(normVal)))) {
        chosenRadio = r;
        break;
      }
      if (isAffirmative && (rVal === "yes" || lText === "yes" || lText.startsWith("yes") || rVal === "1" || lText.includes("authorized") || lText.includes("agree"))) {
        chosenRadio = r;
        break;
      }
      if (isNegative && (rVal === "no" || lText === "no" || lText.startsWith("no") || rVal === "0" || lText.includes("decline") || lText.includes("do not") || lText.includes("not authorized"))) {
        chosenRadio = r;
        break;
      }
    }

    const targetRadio = chosenRadio || el;
    targetRadio.focus();
    targetRadio.checked = true;
    targetRadio.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    targetRadio.dispatchEvent(new Event("mousedown", { bubbles: true, composed: true }));
    targetRadio.dispatchEvent(new Event("click", { bubbles: true, composed: true }));
    targetRadio.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    targetRadio.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    targetRadio.blur();
    return true;
  }

  if (type === "checkbox") {
    const boolVal = Boolean(value) && String(value).toLowerCase() !== "false" && String(value).toLowerCase() !== "no";
    el.focus();
    if (el.checked !== boolVal) {
      el.click();
    }
    el.checked = boolVal;
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    el.blur();
    return true;
  }

  // Standard text, textarea, and numeric inputs
  el.focus();
  el.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("mousedown", { bubbles: true, composed: true }));
  try {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
  } catch (e) {
    try { el.value = value; } catch (err) {}
  }
  // Dispatch complete synthetic event cascade to satisfy React, Angular, Vue, and vanilla DOM listeners
  el.dispatchEvent(new Event("keydown", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("keypress", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("keyup", { bubbles: true, composed: true }));
  el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  el.blur();
  return true;
}

function setValue(el, value) {
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  const role = el.getAttribute("role");
  const cls = String(el.className || "");
  
  if (tag !== "select" && (role === "combobox" || role === "listbox" || cls.includes("select") || cls.includes("dropdown") || cls.includes("control"))) {
    el.focus();
    el.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("mousedown", { bubbles: true, composed: true }));
    el.click();
    setTimeout(() => {
      const optionItems = Array.from(document.querySelectorAll("li, [role='option'], .sapMSelectItem, .dropdown-item, [class*='option'], div[id*='react-select']"));
      const normVal = normalize(value);
      let matchedOpt = null;
      for (const opt of optionItems) {
        const text = normalize(opt.textContent);
        if (text === normVal || text.startsWith(normVal) || (normVal.length > 2 && text.includes(normVal))) {
          matchedOpt = opt;
          break;
        }
      }
      if (matchedOpt) {
        matchedOpt.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
        matchedOpt.dispatchEvent(new Event("mousedown", { bubbles: true, composed: true }));
        matchedOpt.click();
      } else {
        el.click();
      }
    }, 150);
    return true;
  }
  
  const filled = setValueRaw(el, value);
  if (filled) {
    fillConfirmationFields(el, value);
  }
  return filled;
}

function getPhoneCode(profile) {
  const phone = String(profile.phone || "");
  if (phone.startsWith("+")) {
    const match = phone.match(/^\+(\d+)/);
    if (match) return match[1];
  }
  const country = String(profile.country || "").toLowerCase();
  const address = String(profile.address || "").toLowerCase();
  if (country.includes("india") || address.includes("india")) return "91";
  if (country.includes("united states") || country.includes("usa") || country.includes("us")) return "1";
  if (country.includes("united kingdom") || country.includes("uk")) return "44";
  return "";
}

function getParsedLocationField(profile, fieldKey) {
  const profileLower = {};
  for (const [k, v] of Object.entries(profile || {})) {
    profileLower[k.toLowerCase()] = v;
  }
  const rawVal = profileLower[fieldKey.toLowerCase()];
  if (rawVal && String(rawVal).trim()) return String(rawVal).trim();
  
  const locStr = String(profileLower["address"] || profileLower["location"] || "");
  if (!locStr) return "";
  
  const parts = locStr.split(",").map(s => s.trim());
  if (parts.length === 1) {
    if (fieldKey.toLowerCase() === "country") return parts[0];
    if (fieldKey.toLowerCase() === "city") return parts[0];
  } else if (parts.length === 2) {
    if (fieldKey.toLowerCase() === "city") return parts[0];
    if (fieldKey.toLowerCase() === "country") return parts[1];
  } else if (parts.length >= 3) {
    if (fieldKey.toLowerCase() === "city") return parts[0];
    if (fieldKey.toLowerCase() === "state") return parts[1];
    if (fieldKey.toLowerCase() === "country") return parts[parts.length - 1];
  }
  return "";
}

// F-07: Password synthesis and autofill intentionally removed; sensitive inputs are blocked.

// Only an explicitly current, unambiguous employment record can supply an employer.
function currentEmployerFromRecords(profile) {
  if (!Array.isArray(profile?.experienceList)) return "";
  const active = profile.experienceList.filter(row => row &&
    (row.current === true || /^(?:present|current)$/i.test(row.endDate || "")) &&
    !/academic|project|volunteer|coursework/i.test(row.employmentType || ""));
  if (active.length !== 1) return "";
  return typeof active[0].organization === "string" ? active[0].organization.trim() : "";
}

function buildAutofillPayload(profile, requestedFields) {
  const fields = requestedFields && requestedFields.length ? requestedFields : Object.keys(profile || {});
  const payload = {};
  const profileLower = {};
  for (const [k, v] of Object.entries(profile || {})) {
    profileLower[k.toLowerCase()] = v;
  }
  
  // Make sure city, state, country, phonecode keys are included in the fields list
  const activeFields = new Set(fields.map(f => normalize(f).replace(/\s+/g, "")));
  activeFields.add("city");
  activeFields.add("state");
  activeFields.add("country");
  activeFields.add("phonecode");
  activeFields.add("alternativeemail");
  activeFields.add("pincode");
  activeFields.add("maritalstatus");
  activeFields.add("employmentstatus");
  activeFields.add("expectedsalary");
  activeFields.add("currentsalary");
  activeFields.add("currentfixedsalary");
  activeFields.add("expectedfixedsalary");
  activeFields.add("preferredlocations");
  activeFields.add("preferredworkmode");
  activeFields.add("currentcompany");
  activeFields.add("servingnoticeperiod");
  activeFields.add("lastworkingday");
  activeFields.add("shiftpreference");
  activeFields.add("handicapped");
  activeFields.add("healthissues");
  // Multi-part split fields: dob -> dob_day, dob_month, dob_year
  activeFields.add("dob_day");
  activeFields.add("dob_month");
  activeFields.add("dob_year");
  activeFields.add("firstname");
  activeFields.add("lastname");

  // Parse DOB into components if present
  let dobDay = "", dobMonth = "", dobYear = "";
  const rawDob = String(profileLower["dob"] || profile["dob"] || "").trim();
  if (rawDob) {
    const dobMatch = rawDob.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/) || rawDob.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dobMatch) {
      if (dobMatch[1].length === 4) {
        dobYear = dobMatch[1];
        dobMonth = String(parseInt(dobMatch[2], 10));
        dobDay = String(parseInt(dobMatch[3], 10));
      } else {
        dobDay = String(parseInt(dobMatch[1], 10));
        dobMonth = String(parseInt(dobMatch[2], 10));
        dobYear = dobMatch[3];
      }
    }
  }

  // Parse Full Name into First / Last name fallbacks if not explicitly provided
  let splitFirstName = profileLower["firstname"] || profile["firstName"] || "";
  let splitLastName = profileLower["lastname"] || profile["lastName"] || "";
  const rawFullName = String(profileLower["fullname"] || profile["fullName"] || profileLower["name"] || "").trim();
  if (!splitFirstName && !splitLastName && rawFullName.split(/\s+/).length === 2) {
    const nameParts = rawFullName.split(/\s+/);
    if (!splitFirstName && nameParts.length > 0) splitFirstName = nameParts[0];
    if (!splitLastName && nameParts.length > 1) splitLastName = nameParts.slice(1).join(" ");
  }

  for (const key of activeFields) {
    if (key === "resume") {
      payload[key] = profileLower["resumedraft"] || profileLower["resume"] || "";
    } else if (key === "phonecode") {
      payload[key] = getPhoneCode(profile);
    } else if (key === "city" || key === "state" || key === "country") {
      payload[key] = getParsedLocationField(profile, key);
    } else if (key === "dob_day") {
      payload[key] = dobDay;
    } else if (key === "dob_month") {
      payload[key] = dobMonth;
    } else if (key === "dob_year") {
      payload[key] = dobYear;
    } else if (key === "firstname" && splitFirstName) {
      payload[key] = splitFirstName;
    } else if (key === "lastname" && splitLastName) {
      payload[key] = splitLastName;
    } else if (profileLower[key] !== undefined) {
      payload[key] = profileLower[key];
    } else {
      payload[key] = profile[key] || "";
    }
  }
  return { createdAt: new Date().toISOString(), source: "jobxapply-profile", fields: Array.from(activeFields), payload };
}

function cleanupOrphanedScript() {
  try {
    document.removeEventListener("submit", handleSubmit, true);
    window.removeEventListener("jobxapply:shareAuth", handleShareAuth);
  } catch (e) {}

  document.querySelectorAll(".jxa-knockout-tip, .jxa-mapper-hover, #jxa-mapper-banner, .jxa-mapper-mapped, #jxa-floating-fill-pill").forEach(el => {
    try { el.remove(); } catch(err) {}
  });
}

function checkContext() {
  try {
    if (chrome.runtime && chrome.runtime.id) {
      return true;
    }
  } catch (e) {
    // Context is invalidated
  }
  cleanupOrphanedScript();
  return false;
}

function extractJobMetadata() {
  let title = "";
  let company = "";
  const host = window.location.hostname.toLowerCase();
  const url = window.location.href;

  if (host.includes("greenhouse.io") || host.includes("boards.greenhouse.io")) {
    title = document.querySelector(".app-title, .job-title, h1")?.textContent?.trim() || "";
    company = document.querySelector(".company-name, .logo-wrapper img")?.alt ||
              document.querySelector(".company-name")?.textContent?.trim() || "";
    if (!company) {
      const match = window.location.pathname.match(/\/([^/]+)\/jobs/);
      if (match) company = match[1].charAt(0).toUpperCase() + match[1].slice(1);
    }
  } else if (host.includes("lever.co")) {
    title = document.querySelector(".posting-headline h2, .posting-headline h1")?.textContent?.trim() || "";
    company = document.querySelector(".main-header-logo img")?.alt || "";
    if (!company) {
      const match = window.location.pathname.match(/\/([^/]+)\/[a-f0-9-]+/);
      if (match) company = match[1].charAt(0).toUpperCase() + match[1].slice(1);
    }
  } else if (host.includes("linkedin.com")) {
    title = document.querySelector(".job-details-jobs-unified-top-card__job-title, .top-card-layout__title, h1")?.textContent?.trim() || "";
    company = document.querySelector(".job-details-jobs-unified-top-card__company-name, .topcard__org-name-link, .top-card-layout__first-subline a")?.textContent?.trim() || "";
  } else if (host.includes("myworkdayjobs.com") || host.includes("workday.com")) {
    title = document.querySelector("h2[data-automation-id='jobPostingHeader'], h1")?.textContent?.trim() || "";
    company = document.querySelector("img[data-automation-id='clientLogo']")?.alt || host.split(".")[0];
  } else if (host.includes("indeed.com")) {
    title = document.querySelector(".jobsearch-JobInfoHeader-title, h1")?.textContent?.trim() || "";
    company = document.querySelector("[data-company-name='true'], .jobsearch-InlineCompanyRating-companyHeader")?.textContent?.trim() || "";
  } else if (host.includes("naukri.com")) {
    title = document.querySelector(".jd-header-title, .title, h1")?.textContent?.trim() || "";
    company = document.querySelector(".jd-header-comp-name, .company-name")?.textContent?.trim() || "";
  } else if (host.includes("wellfound.com") || host.includes("angel.co")) {
    title = document.querySelector("h1, .job-title")?.textContent?.trim() || "";
    company = document.querySelector("h2, .company-name")?.textContent?.trim() || "";
  } else if (host.includes("internshala.com")) {
    title = document.querySelector(".heading_4_5.profile, h1")?.textContent?.trim() || "";
    company = document.querySelector(".heading_6.company_name, .company-name")?.textContent?.trim() || "";
  } else if (host.includes("glassdoor.com")) {
    title = document.querySelector("[data-test='jobTitle'], h1")?.textContent?.trim() || "";
    company = document.querySelector("[data-test='employerName']")?.textContent?.trim() || "";
  }

  if (!title) {
    title = document.querySelector("meta[property='og:title']")?.content ||
            document.querySelector("h1")?.textContent?.trim() ||
            document.title.split(/[-|–—:]/)[0].trim();
  }
  if (!company) {
    company = document.querySelector("meta[property='og:site_name']")?.content || "";
    if (!company) {
      const parts = host.replace("www.", "").split(".");
      if (parts.length >= 2) company = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    }
  }

  title = title.replace(/\s+/g, " ").trim();
  company = company.replace(/\s+/g, " ").trim();

  return { title: title || "Job Application", company: company || "Company", url, host };
}

const QUESTION_BANK = {
  knockout: [
    "authorized to work", "legally authorized", "visa sponsorship", "require sponsorship", "willing to relocate", "relocate to", "working on-site", "on-site", "willing to work", "shift/weekend", "background check"
  ],
  compensation: [
    "expected salary", "current salary", "salary expectations", "expected ctc", "current ctc", "salary range"
  ],
  logistics: [
    "notice period", "available to start", "earliest start date", "willing to travel", "travel"
  ],
  eeo: [
    "gender", "disability", "disabled", "veteran status", "veteran", "race", "ethnicity", "demographic"
  ],
  essay: [
    "why do you want to work", "why should we hire you", "tell us about yourself", "describe your relevant experience", "looking for in your next role", "walk us through your background"
  ]
};

function identifyQuestionCategory(label) {
  const norm = normalize(label);
  for (const [category, keywords] of Object.entries(QUESTION_BANK)) {
    if (keywords.some(kw => norm.includes(kw))) {
      return category;
    }
  }
  return null;
}

function showKnockoutSuggestion(el, value) {
  const rect = el.getBoundingClientRect();
  const tip = document.createElement("div");
  tip.className = "jxa-knockout-tip";
  tip.style.position = "absolute";
  tip.style.zIndex = "2147483647";
  tip.style.top = `${window.scrollY + rect.top - 32}px`;
  tip.style.left = `${window.scrollX + rect.left}px`;
  tip.style.background = "#fff";
  tip.style.color = "#000";
  tip.style.border = "1px solid #ff9800";
  tip.style.padding = "4px 8px";
  tip.style.borderRadius = "4px";
  tip.style.fontSize = "11px";
  tip.style.boxShadow = "0 2px 8px rgba(0,0,0,0.2)";
  tip.textContent = "";
  tip.appendChild(document.createTextNode("Suggested: "));
  const strongVal = document.createElement("strong");
  strongVal.textContent = String(value ?? "");
  const fillBtn = document.createElement("button");
  fillBtn.type = "button";
  fillBtn.textContent = "Fill";
  fillBtn.style.cssText = "background:#5b4fe8;color:#fff;border:none;padding:2px 6px;margin-left:6px;cursor:pointer;border-radius:2px;";
  tip.append(strongVal, document.createTextNode(" "), fillBtn);
  
  tip.querySelector("button").addEventListener("click", () => {
    setValue(el, value);
    tip.remove();
  });
  document.body.appendChild(tip);
  setTimeout(() => tip.remove(), 8000);
}

// Block auto submits if essay or knockout tips exist
function handleSubmit(e) {
  if (!checkContext()) return;
  if (document.querySelector(".jxa-knockout-tip")) {
    e.preventDefault();
    alert("Please review the knockout question confirmations before submitting.");
  }
}
document.addEventListener("submit", handleSubmit, true);

const cancelledApplicationRuns = new Set();
function reportApplicationProgress(message, update) {
  if (!message.workflowId) return;
  chrome.runtime.sendMessage({ type: "jobxapply:applicationProgress", workflowId: message.workflowId, update }).catch(() => {});
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "jobxapply:cancelApplication") {
    if (message.workflowId) cancelledApplicationRuns.add(message.workflowId);
    return false;
  }
  if (message?.type === "jobxapply:focusReviewField") {
    const run = correctionRun;
    const control = message.expectedUrl === location.href && run?.url === location.href
      && run.results[message.index]?.field === message.field ? run.controls.get(message.index) : null;
    const visible = Boolean(control?.isConnected && control.getClientRects().length);
    if (visible) {
      control.scrollIntoView({ block: "center" });
      control.focus({ preventScroll: true });
    }
    sendResponse({ ok: visible });
    return false;
  }
  if (message?.type === "jobxapply:getCorrections") {
    const run = message.expectedUrl === location.href && correctionRun?.url === location.href ? correctionRun : null;
    const updated = run?.results?.map((item, index) => {
      const control = run.controls.get(index);
      if (!control?.isConnected || ["filled", "already-completed"].includes(item.status)) return item;
      const scope = control.form || control.closest('[role="form"]');
      const answered = control.type === "radio" && control.name
        ? Array.from(scope?.querySelectorAll("input[type=radio]") || []).some(radio => radio.name === control.name && radio.checked)
        : control.type === "file" ? Boolean(control.files?.length)
        : control.type === "checkbox" ? control.checked
        : Boolean(applicationControlValue(control).trim()) && control.validity?.valid !== false;
      return answered ? { ...item, status: "answered-manually" } : item;
    });
    sendResponse({ answers: run ? [...run.answers.values()] : [], results: updated });
    return false;
  }
  if (message?.type === "jobxapply:getFieldStats") {
    try {
      const controls = candidateApplicationControls();
      sendResponse({ ok: true, count: controls.length, applicationLikely: controls.length > 0 });
    } catch (err) {
      sendResponse({ ok: true, count: 0 });
    }
    return true;
  }
  if (message?.type === "jobxapply:autofill") {
    try {
      if (message.expectedUrl && message.expectedUrl !== location.href) {
        sendResponse({ ok: false, error: "The active page changed. Refresh and try again." });
        return true;
      }
      const rawProfile = message.payload?.payload ? message.payload.payload : (message.payload || {});
      const host = window.location.hostname.toLowerCase();
      const baseDomain = getBaseDomain(host);
      
      readContentSettings().then(store => {
        const portalMaps = store?.portalMaps || {};
        performAutofill(rawProfile, portalMaps[baseDomain] || {}, message.fields, false, {
          expectedUrl: message.expectedUrl, workflowId: message.workflowId, onProgress: update => reportApplicationProgress(message, update)
        }).then(sendResponse, () => sendResponse({ ok: false, error: "Autofill could not complete." }));
      });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:insertText") {
    try {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || activeEl.contentEditable === "true")) {
        if (activeEl.contentEditable === "true") {
          activeEl.textContent = message.text;
        } else {
          activeEl.value = message.text;
        }
        activeEl.dispatchEvent(new Event("input", { bubbles: true }));
        activeEl.dispatchEvent(new Event("change", { bubbles: true }));
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, error: "No focused field" });
      }
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:getPageText") {
    try {
      const clone = document.body.cloneNode(true);
      const removals = clone.querySelectorAll("script, style, head, iframe, noscript, svg, nav, footer, header");
      removals.forEach(el => el.remove());
      const cleanText = clone.innerText || clone.textContent || "";
      sendResponse({ ok: true, text: cleanText });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:toggleMappingMode") {
    toggleMappingMode();
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === "jobxapply:getJobMetadata") {
    try {
      const meta = extractJobMetadata();
      sendResponse({ ok: true, metadata: meta });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:extractJobText") {
    try {
      const clone = document.body.cloneNode(true);
      const removals = clone.querySelectorAll("script, style, head, iframe, noscript, svg, nav, footer, header");
      removals.forEach(el => el.remove());
      const bodyText = (clone.innerText || clone.textContent || "").slice(0, 8000);
      sendResponse({ ok: true, text: bodyText });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:extractJD") {
    try {
      // 1. Prefer structured JobPosting JSON-LD when present on the page
      let ldTitle = "", ldCompany = "", ldLocation = "", ldDesc = "";
      document.querySelectorAll('script[type="application/ld+json"]').forEach(sc => {
        try {
          const parsed = JSON.parse(sc.textContent || "{}");
          const items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed["@graph"]) ? parsed["@graph"] : [parsed]);
          for (const it of items) {
            if (it && (it["@type"] === "JobPosting" || (Array.isArray(it["@type"]) && it["@type"].includes("JobPosting")))) {
              if (it.title && !ldTitle) ldTitle = String(it.title).trim();
              if (it.hiringOrganization?.name && !ldCompany) ldCompany = String(it.hiringOrganization.name).trim();
              if (it.jobLocation && !ldLocation) {
                const loc = Array.isArray(it.jobLocation) ? it.jobLocation[0] : it.jobLocation;
                const addr = loc?.address;
                if (typeof addr === "string") ldLocation = addr;
                else if (addr) ldLocation = [addr.addressLocality, addr.addressRegion, addr.addressCountry].filter(Boolean).join(", ");
              }
              if (it.description && !ldDesc) {
                const stripHtmlToText = (htmlStr) => {
                  let text = String(htmlStr || "")
                    .replace(/<(?:script|style|iframe|object|embed|svg|img|video|audio|source|link)[\s\S]*?(?:<\/(?:script|style|iframe|object|embed|svg|img|video|audio|source|link)>|$)/gi, " ")
                    .replace(/<(?:br\s*\/?|\/(?:p|div|li|h[1-6]|tr))\b[^>]*>/gi, "\n");
                  let prev;
                  do {
                    prev = text;
                    text = text.replace(/<[^>]*>/g, " ");
                  } while (text !== prev);
                  const entityMap = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", ndash: "-", mdash: "-", bull: "*", copy: "(c)" };
                  text = text
                    .replace(/&#(\d+);/g, (_, d) => { const n = Number(d); return n >= 32 && n < 0x10ffff ? String.fromCodePoint(n) : ""; })
                    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { const n = parseInt(h, 16); return n >= 32 && n < 0x10ffff ? String.fromCodePoint(n) : ""; })
                    .replace(/&([a-z]+);/gi, (m, k) => entityMap[k.toLowerCase()] || m);
                  if (/<[a-z/!][^>]*>/i.test(text)) {
                    text = text.replace(/<(?:br\s*\/?|\/(?:p|div|li|h[1-6]|tr))\b[^>]*>/gi, "\n");
                    do {
                      prev = text;
                      text = text.replace(/<[^>]*>/g, " ");
                    } while (text !== prev);
                  }
                  return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
                };
                ldDesc = stripHtmlToText(it.description);
              }
            }
          }
        } catch (_) {}
      });

      const meta = extractJobMetadata();
      const jdContainer = document.querySelector('[class*="job-description" i], [id*="job-description" i], [class*="description__text" i], [data-test*="description" i], main, article');
      const sourceRoot = (jdContainer || document.body).cloneNode(true);
      sourceRoot.querySelectorAll("script, style, head, iframe, noscript, svg, nav, footer, header, aside, [role='banner'], [role='navigation'], [role='complementary']").forEach(el => el.remove());
      const bodyText = (ldDesc || sourceRoot.innerText || sourceRoot.textContent || "").trim().slice(0, 16000);
      sendResponse({
        ok: true,
        title: ldTitle || meta.title || "",
        company: ldCompany || meta.company || "",
        location: ldLocation || meta.location || "",
        description: bodyText,
        url: window.location.href,
        hasStructuredJsonLd: Boolean(ldTitle || ldCompany || ldDesc)
      });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:insertCoverLetter") {
    const text = typeof message.text === "string" ? message.text.trim() : "";
    const fields = Array.from(document.querySelectorAll("textarea")).filter(input =>
      visibleApplicationControl(input) && !input.disabled && !input.readOnly &&
      applicationLabel(input).some(label => /cover[\s_-]*letter/i.test(label)));
    const field = fields.length === 1 ? fields[0] : null;
    if (message.expectedUrl !== location.href || !text || text.length > 16000 || !field || field.value.trim() ||
        (field.maxLength >= 0 && text.length > field.maxLength)) {
      sendResponse({ ok: false, error: "A single empty cover letter field could not accept this draft. Copy the letter for manual entry." });
      return false;
    }
    nativeApplicationInput(field, text);
    field.dispatchEvent(new Event("change", { bubbles: true }));
    applicationFrame().then(() => sendResponse(field.isConnected && field.value === text
      ? { ok: true }
      : { ok: false, error: "The portal did not retain the cover letter text." }));
    return true;
  }
  if (message?.type === "jobxapply:injectResumeFile") {
    try {
      const { fileData, fileName, expectedUrl } = message;
      const cover = message.documentKind === "cover-letter";
      const documentLabel = cover ? "cover letter" : "resume";
      if (expectedUrl !== location.href) {
        sendResponse({ ok: false, error: "The active job page changed. Reopen the job before attaching." });
        return true;
      }
      if (typeof fileData !== "string" || fileData.length > Math.ceil(10 * 1024 * 1024 * 4 / 3) + 4) {
        sendResponse({ ok: false, error: `The ${documentLabel} file is missing or too large.` });
        return true;
      }
      const binaryStr = atob(fileData);
      if (!binaryStr.startsWith("%PDF-") || binaryStr.length > 10 * 1024 * 1024) {
        sendResponse({ ok: false, error: "The generated file is not a supported PDF." });
        return true;
      }
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      const sanitizePdfFileName = (rawName, fallback) => {
        const stripped = String(rawName || "")
          .replace(/[\x00-\x1f\x7f]/g, "")
          .split(/[\\/]+/)
          .pop() || "";
        let base = stripped
          .replace(/\.\.+/g, ".")
          .replace(/[^A-Za-z0-9._ -]/g, "_")
          .trim()
          .replace(/^\.+/, "");
        if (!base || base === ".pdf") return fallback;
        if (!/\.pdf$/i.test(base)) {
          base = base.replace(/\.+$/, "") + ".pdf";
        }
        if (base.length > 120) {
          const stem = base.slice(0, -4).slice(0, 116).replace(/[. ]+$/, "");
          base = (stem || "Resume") + ".pdf";
        }
        return base;
      };
      const safeName = sanitizePdfFileName(fileName, cover ? "Cover_Letter.pdf" : "Resume.pdf");
      const file = new File([bytes], safeName, {
        type: "application/pdf",
        lastModified: Date.now()
      });

      const fileInputs = Array.from(document.querySelectorAll('input[type="file"]:not([disabled])'));
      if (fileInputs.length === 0) {
        sendResponse({ ok: false, error: "No file upload input elements found on this page" });
        return true;
      }

      const candidates = fileInputs.filter(input => {
        const labelledBy = (input.getAttribute("aria-labelledby") || "").split(/\s+/)
          .map(id => document.getElementById(id)?.textContent || "").join(" ");
        const labels = Array.from(input.labels || [], label => label.textContent).join(" ");
        const group = input.closest('fieldset, [role="group"], [data-ui="form-field"], [data-testid="form-field"]');
        const groupLabel = group?.querySelector("legend")?.textContent || group?.getAttribute("aria-label") || "";
        const context = [input.id, input.name, input.getAttribute("aria-label"), labelledBy, labels, groupLabel].join(" ");
        const resumeField = /resume|curriculum\s*vitae|\bcv\b/i.test(context);
        const coverField = /cover[\s_-]*letter/i.test(context);
        return (cover ? coverField && !resumeField : resumeField && !coverField) &&
          !/portfolio|photo|headshot/i.test(context) &&
          (!input.accept || input.accept.split(",").some(type => /^(?:application\/pdf|\.pdf|\*\/\*)$/i.test(type.trim())));
      });
      const targetInput = candidates.length === 1 ? candidates[0] : null;
      if (!targetInput || targetInput.files?.length) {
        sendResponse({ ok: false, error: targetInput ? "A file is already selected. Download the PDF for manual replacement." : `A unique PDF ${documentLabel} field could not be verified. Download and attach it manually.` });
        return true;
      }

      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(file);
      targetInput.files = dataTransfer.files;

      targetInput.dispatchEvent(new Event("input", { bubbles: true }));
      targetInput.dispatchEvent(new Event("change", { bubbles: true }));

      try {
        const highlightTarget = targetInput.closest("label, div.dropzone, div.upload-container") || targetInput;
        const origOutline = highlightTarget.style.outline;
        const origShadow = highlightTarget.style.boxShadow;
        highlightTarget.style.outline = "2px solid #2FDDC4";
        highlightTarget.style.boxShadow = "0 0 14px rgba(47, 221, 196, 0.5)";
        setTimeout(() => {
          highlightTarget.style.outline = origOutline;
          highlightTarget.style.boxShadow = origShadow;
        }, 3000);
      } catch (err) {}

      const selected = targetInput.files?.[0];
      if (selected?.name !== safeName || selected.size !== file.size) {
        sendResponse({ ok: false, error: "The portal did not retain the file selection. Attach it manually." });
        return true;
      }
      showToastNotification("File selected. Check the portal upload status.");
      sendResponse({ ok: true, status: "file_selected", fileName: safeName, inputId: targetInput.id || targetInput.name || "" });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
  if (message?.type === "jobxapply:applyAutofill") {
    try {
      if (message.expectedUrl && message.expectedUrl !== location.href) {
        sendResponse({ ok: false, error: "The active page changed. Refresh and try again." });
        return true;
      }
      const profile = message.profile || {};
      const rawProfile = profile.payload ? profile.payload : profile;
      const host = window.location.hostname.toLowerCase();
      const baseDomain = getBaseDomain(host);
      
      readContentSettings().then(store => {
        const portalMaps = store?.portalMaps || {};
        const customMap = { ...(portalMaps[baseDomain] || {}), ...(message.portalMap || {}) };
        performAutofill(rawProfile, customMap, message.fields, false, {
          expectedUrl: message.expectedUrl, workflowId: message.workflowId, onProgress: update => reportApplicationProgress(message, update)
        }).then(sendResponse, () => sendResponse({ ok: false, error: "Autofill could not complete." }));
      });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }
});

function getBaseDomain(hostname) {
  const parts = hostname.replace("www.", "").split(".");
  if (parts.length > 2) {
    const pen = parts[parts.length - 2];
    if (["co", "com", "net", "org", "gov", "edu"].includes(pen) && parts.length > 2) {
      return parts.slice(-3).join(".");
    }
    return parts.slice(-2).join(".");
  }
  return parts.join(".");
}

let mapperStyles = null;
function injectMapperStyles() {
  if (mapperStyles) return;
  mapperStyles = document.createElement("style");
  mapperStyles.textContent = `
    .jxa-mapper-hover {
      outline: 2px solid #5b4fe8 !important;
      outline-offset: 2px !important;
      cursor: crosshair !important;
      box-shadow: 0 0 12px rgba(91, 79, 232, 0.4) !important;
    }
    .jxa-mapper-mapped {
      outline: 2px solid #2fddc4 !important;
      outline-offset: 2px !important;
      background-color: rgba(47, 221, 196, 0.04) !important;
      box-shadow: 0 0 8px rgba(47, 221, 196, 0.2) !important;
    }
  `;
  document.head.appendChild(mapperStyles);
}

function removeMapperStyles() {
  if (mapperStyles) {
    mapperStyles.remove();
    mapperStyles = null;
  }
}

function getUniqueSelector(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  if (el.name) return `${el.tagName.toLowerCase()}[name="${CSS.escape(el.name)}"]`;
  
  const path = [];
  let current = el;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let selector = current.tagName.toLowerCase();
    if (current.id) {
      selector += `#${CSS.escape(current.id)}`;
      path.unshift(selector);
      break;
    } else {
      let sibIndex = 0;
      let sib = current.previousElementSibling;
      while (sib) {
        if (sib.tagName === current.tagName) sibIndex++;
        sib = sib.previousElementSibling;
      }
      selector += `:nth-of-type(${sibIndex + 1})`;
    }
    path.unshift(selector);
    current = current.parentElement;
  }
  return path.join(" > ");
}

let mapperBanner = null;
let mapperModal = null;
let isMappingActive = false;

function showMapperBanner() {
  if (mapperBanner) return;
  mapperBanner = document.createElement("div");
  mapperBanner.style.cssText = `
    position: fixed; top: 0; left: 0; right: 0; height: 48px;
    background: #0b1020; border-bottom: 2px solid #5b4fe8;
    color: #fff; display: flex; align-items: center; justify-content: space-between;
    padding: 0 24px; z-index: 2147483647; font-family: system-ui, -apple-system, sans-serif;
    font-size: 13px; box-shadow: 0 4px 20px rgba(0,0,0,0.5);
  `;
  
  const labelDiv = document.createElement("div");
  labelDiv.innerHTML = `<span style="font-weight:700; color:#5b4fe8; margin-right:8px;">JobXApply</span> <span style="color: rgba(255,255,255,0.7)">// Visual Selector Mapper (Click fields to map them)</span>`;
  
  const exitBtn = document.createElement("button");
  exitBtn.textContent = "Exit Mapper";
  exitBtn.style.cssText = `
    background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15);
    border-radius: 8px; color: #fff; padding: 6px 12px; cursor: pointer; font-size: 11px;
    font-weight: 600; font-family: inherit; transition: background 0.2s;
  `;
  exitBtn.addEventListener("mouseover", () => exitBtn.style.background = "rgba(255,255,255,0.15)");
  exitBtn.addEventListener("mouseout", () => exitBtn.style.background = "rgba(255,255,255,0.08)");
  exitBtn.addEventListener("click", () => toggleMappingMode(false));
  
  mapperBanner.appendChild(labelDiv);
  mapperBanner.appendChild(exitBtn);
  document.body.appendChild(mapperBanner);
  document.body.style.paddingTop = "48px";
}

function hideMapperBanner() {
  if (mapperBanner) {
    mapperBanner.remove();
    mapperBanner = null;
    document.body.style.paddingTop = "";
  }
}

const MAPPER_FIELDS = [
  "fullName", "firstName", "lastName", "age", "dob", "email", "phone",
  "address", "city", "state", "country", "zip", "headline", "summary",
  "education", "college", "experience", "skills", "linkedin", "github", "portfolio", "resume", "targetRole"
];

function showMappingModal(el, selector) {
  if (mapperModal) mapperModal.remove();
  
  mapperModal = document.createElement("div");
  mapperModal.style.cssText = `
    position: fixed; inset: 0; background: rgba(5,8,22,0.8);
    display: flex; align-items: center; justify-content: center;
    z-index: 2147483647; font-family: system-ui, -apple-system, sans-serif;
    backdrop-filter: blur(8px);
  `;
  
  const container = document.createElement("div");
  container.style.cssText = `
    background: #0b1020; border: 1px solid rgba(255,255,255,0.12);
    border-radius: 16px; padding: 24px; width: 340px; box-shadow: 0 20px 40px rgba(0,0,0,0.5);
    max-height: 80vh; display: flex; flex-direction: column;
  `;
  
  const title = document.createElement("div");
  title.textContent = "Map Input Field";
  title.style.cssText = "font-size: 14px; font-weight:700; color:#fff; margin-bottom: 4px; text-transform:uppercase;";
  
  const preview = document.createElement("div");
  preview.textContent = selector;
  preview.style.cssText = "font-size: 11px; color:rgba(255,255,255,0.5); font-family: monospace; word-break:break-all; margin-bottom: 16px;";
  
  const list = document.createElement("div");
  list.style.cssText = "overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:6px; padding-right:4px;";
  
  MAPPER_FIELDS.forEach(f => {
    const btn = document.createElement("button");
    btn.textContent = f;
    btn.style.cssText = `
      text-align: left; padding: 8px 12px; background: rgba(255,255,255,0.04);
      border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; color: rgba(255,255,255,0.8);
      cursor: pointer; font-size: 12px; transition: background 0.15s, border-color 0.15s;
    `;
    btn.addEventListener("mouseover", () => {
      btn.style.background = "rgba(91,79,232,0.12)";
      btn.style.borderColor = "rgba(91,79,232,0.3)";
    });
    btn.addEventListener("mouseout", () => {
      btn.style.background = "rgba(255,255,255,0.04)";
      btn.style.borderColor = "rgba(255,255,255,0.08)";
    });
    btn.addEventListener("click", () => {
      const domain = getBaseDomain(window.location.hostname);
      chrome.runtime.sendMessage({
        type: "jobxapply:saveCustomMap",
        domain,
        field: f,
        selector
      }, () => {
        el.classList.add("jxa-mapper-mapped");
        showToastNotification(`Mapped field: ${f}`);
        mapperModal.remove();
        mapperModal = null;
      });
    });
    list.appendChild(btn);
  });
  
  const cancelBtn = document.createElement("button");
  cancelBtn.textContent = "Cancel";
  cancelBtn.style.cssText = `
    margin-top: 12px; background: transparent; border: 1px solid rgba(255,255,255,0.15);
    border-radius: 8px; color: #fff; padding: 8px; cursor: pointer; font-size: 12px;
  `;
  cancelBtn.addEventListener("click", () => {
    mapperModal.remove();
    mapperModal = null;
  });
  
  container.appendChild(title);
  container.appendChild(preview);
  container.appendChild(list);
  container.appendChild(cancelBtn);
  mapperModal.appendChild(container);
  document.body.appendChild(mapperModal);
}

function showToastNotification(text) {
  const toast = document.createElement("div");
  toast.textContent = text;
  toast.style.cssText = `
    position: fixed; bottom: 24px; right: 24px; background: #070a18;
    border: 1px solid #2fddc4; border-radius: 12px; padding: 12px 20px;
    color: #fff; font-family: sans-serif; font-size: 13px; z-index: 2147483647;
    box-shadow: 0 8px 24px rgba(47, 221, 196, 0.2); transition: opacity 0.3s;
  `;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}

function toggleMappingMode(forceState) {
  isMappingActive = typeof forceState === "boolean" ? forceState : !isMappingActive;
  
  if (isMappingActive) {
    injectMapperStyles();
    showMapperBanner();
    highlightExistingMappedFields();
    
    document.addEventListener("mouseover", handleMouseOver, true);
    document.addEventListener("mouseout", handleMouseOut, true);
    document.addEventListener("click", handleFieldClick, true);
    showToastNotification("Visual Mapper Active. Click any field to map.");
  } else {
    hideMapperBanner();
    removeMapperStyles();
    if (mapperModal) {
      mapperModal.remove();
      mapperModal = null;
    }
    
    document.removeEventListener("mouseover", handleMouseOver, true);
    document.removeEventListener("mouseout", handleMouseOut, true);
    document.removeEventListener("click", handleFieldClick, true);
    
    document.querySelectorAll(".jxa-mapper-hover, .jxa-mapper-mapped").forEach(el => {
      el.classList.remove("jxa-mapper-hover", "jxa-mapper-mapped");
    });
  }
}

function handleMouseOver(e) {
  const t = e.target;
  if (t && t.matches && t.matches("input, select, textarea")) {
    e.preventDefault();
    e.stopPropagation();
    t.classList.add("jxa-mapper-hover");
  }
}

function handleMouseOut(e) {
  const t = e.target;
  if (t && t.matches && t.matches("input, select, textarea")) {
    t.classList.remove("jxa-mapper-hover");
  }
}

function handleFieldClick(e) {
  const t = e.target;
  if (t && t.matches && t.matches("input, select, textarea")) {
    e.preventDefault();
    e.stopPropagation();
    t.classList.remove("jxa-mapper-hover");
    
    const selector = getUniqueSelector(t);
    showMappingModal(t, selector);
  }
}


// Web-to-extension auth & profile pairing is handled exclusively via
// chrome.runtime.onMessageExternal (externally_connectable exact-origin channel),
// never via window CustomEvents or postMessage (F-01 / F-11).
const isAuthorizedWebOrigin = isAuthorizedAppOrigin;

// Listen for ping check from extension setup page & dashboard
window.addEventListener("jobxapply:pingExtension", () => {
  if (!isAuthorizedAppOrigin()) return;
  window.dispatchEvent(new CustomEvent("jobxapply:pongExtension", {
    detail: { version: "1.0.0", active: true }
  }));
  try {
    if (window.location.origin && window.location.origin !== "null") {
      window.postMessage({ type: 'JOBXAPPLY_EXTENSION_PONG', active: true, version: '1.0.0' }, window.location.origin);
    }
  } catch(e) {}
});

window.addEventListener("message", (e) => {
  if (e.data && e.data.type === 'JOBXAPPLY_EXTENSION_PING') {
    if (!isAuthorizedAppOrigin()) return;
    if (e.source !== window || e.origin !== window.location.origin) return;
    try {
      if (window.location.origin && window.location.origin !== "null") {
        window.postMessage({ type: 'JOBXAPPLY_EXTENSION_PONG', active: true, version: '1.0.0' }, window.location.origin);
      }
    } catch(err) {}
    window.dispatchEvent(new CustomEvent("jobxapply:pongExtension", {
      detail: { version: "1.0.0", active: true }
    }));
  }
});

// Listen for pairing event from the JobXApply website
// Privileged window listeners (shareAuth, refreshEntitlement, requestExtensionProfile, saveWebProfileToExtension)
// removed per F-01/F-11; use externally_connectable background.js handler instead.

// Floating Quick-Fill Action Pill
function applicationLabel(el) {
  const referenced = (el.getAttribute("aria-labelledby") || "").split(/\s+/).map(id => document.getElementById(id)?.textContent);
  return [el.getAttribute("aria-label"), ...referenced, ...Array.from(el.labels || [], node => {
    const label = node.cloneNode(true);
    label.querySelectorAll("input, select, textarea, button, [aria-hidden=true]").forEach(control => control.remove());
    return label.textContent;
  }),
    el.placeholder, el.name, el.id].filter(Boolean);
}

function applicationKey(value) {
  return normalize(value).normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function applicationField(el, entries, portalMap) {
  const signals = applicationLabel(el).map(label => applicationKey(label).replace(/ (?:required|optional)$/, ""));
  const personal = {
    "given-name": "firstname", "family-name": "lastname", "additional-name": "middlename",
    name: "fullname", email: "email", tel: "phone", "address-level2": "city", "address-level1": "state",
    "country-name": "country", "postal-code": "pincode"
  };
  const semantic = personal[el.autocomplete?.split(/\s+/).at(-1)];
  if (semantic) return semantic;
  if (signals.includes("vorname")) return "firstname";
  if (signals.includes("nachname")) return "lastname";
  if (signals.includes("telefonnummer")) return "phone";
  if (signals.includes("wohnort")) return "city";
  const hinted = signals.join(" ");
  if (/\b(?:first|given|legal first|preferred first) name\b|\bfirstname\b/.test(hinted)) return "firstname";
  if (/\b(?:last|family) name\b|\b(?:lastname|surname)\b/.test(hinted)) return "lastname";
  if (/\bmiddle name\b|\bmiddlename\b/.test(hinted)) return "middlename";
  const employmentGroup = el.closest("[data-employment-entry], fieldset, [role=group]");
  if (employmentGroup && (employmentGroup.matches("[data-employment-entry]") || /^(?:experience|work experience|employment)(?: |$)/i.test(
    employmentGroup.getAttribute("aria-label") || employmentGroup.querySelector("legend")?.textContent?.trim() || ""
  ))) {
    if (signals.some(signal => /^(?:employer|company(?: name)?|organization|organisation)$/.test(signal))) return "employmentcompany";
    if (signals.some(signal => /^(?:role|position|job title|title)$/.test(signal))) return "employmentrole";
    if (signals.some(signal => /^start date$/.test(signal))) return "employmentstartdate";
    if (signals.some(signal => /^end date$/.test(signal))) return "employmentenddate";
  }
  const common = [
    ["noticeperiod", /^(?:(?:please (?:enter|provide|fill out)|what is) )?(?:your )?(?:current )?(?:notice period(?: in)?(?: days)?|days of notice)(?: required)?$/],
    ["address", /^(?:(?:please (?:enter|provide|fill out)|what is) )?(?:your )?(?:current )?(?:residence|residential|home|mailing) address(?: required)?$/],
    ["preferredlocations", /\b(?:preferred|desired) (?:job |work )?(?:city|location)s?\b/],
    ["city", /^(?:city|current city|current location|location|location city|city location|town)$/],
    ["school", /^(?:school|college|university|institution|school name|institution name|college university|school university)$/],
    ["specialization", /^(?:specialization|specialisation|major|discipline|field of study)$/],
    ["degree", /^(?:degree|degree level|qualification|highest qualification)$/],
    ["graduationyear", /^(?:graduation year|expected graduation year|year of graduation)$/],
    ["educationstartdate", /^(?:start date)$/],
    ["educationenddate", /^(?:end date)$/],
    ["educationstartmonth", /^(?:start date month|start month)$/],
    ["educationstartyear", /^(?:start date year|start year)$/],
    ["educationendmonth", /^(?:end date month|end month|graduation month)$/],
    ["educationendyear", /^(?:end date year|end year)$/],
    ["currentcompany", /^(?:current employer|current company|current organization|org)$/],
    ["previouscompany", /^(?:previous employer|previous company)$/],
    ["expectedsalary", /\b(?:(?:expected|desired|target) (?:salary|compensation|ctc)|(?:salary|compensation|ctc) expectations?)\b/],
    ["currentsalary", /\b(?:current|existing|last drawn) (?:salary|compensation|ctc)\b/]
  ];
  const matched = common.find(([, pattern]) => signals.some(signal => pattern.test(signal)));
  if (matched) return matched[0];
  if (el.type === "email" && !signals.some(signal => /(?:alternate|alternative|secondary|confirm|repeat|referee|reference)/.test(signal))) return "email";
  const exact = entries.filter(key => (FIELD_ALIASES[key] || []).some(alias => signals.includes(applicationKey(alias))));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return "";
  const configured = Object.entries(portalMap).flatMap(([key, selector]) => {
    if (typeof selector !== "string") return [];
    try { return el.matches(selector) ? [key.toLowerCase()] : []; } catch (_) { return []; }
  }).filter(key => !["fullname","resume","city","currentcompany","company"].includes(key) || signals.some(signal =>
    (FIELD_ALIASES[key] || []).map(applicationKey).includes(signal)));
  const choices = [...new Set(configured)];
  return choices.length === 1 ? choices[0] : "";
}

function visibleApplicationControl(el) {
  return el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden" &&
    !el.matches(":disabled, [readonly], [aria-disabled='true'], [type=hidden], [type=submit], [type=button], [type=reset], [type=image]");
}

function candidateApplicationControls() {
  const candidates = Array.from(document.querySelectorAll("input, textarea, select"))
    .filter(el => visibleApplicationControl(el) && (el.type === "file" || !isSensitiveOrBlockedInput(el)));
  const scopes = new Map();
  for (const el of candidates) {
    const scope = el.form || el.closest('[role="form"]');
    if (!scope) continue;
    if (!scopes.has(scope)) scopes.set(scope, []);
    scopes.get(scope).push(el);
  }
  const jobContext = /\/(?:jobs?|careers?|apply|application|vacanc(?:y|ies)|positions?)(?:[/-]|$)/i.test(location.pathname) ||
    Boolean(globalThis.JXAPortalSupport?.detect(location.href));
  const qualified = [];
  for (const [scope, controls] of scopes) {
    const keys = new Set(controls.filter(el => el.type !== "file")
      .map(el => applicationField(el, Object.keys(FIELD_ALIASES), {})));
    const scopeLabel = applicationKey([scope.id, scope.getAttribute("aria-label"), scope.getAttribute("name")].join(" "));
    if (/\b(?:newsletter|subscribe|mailing list|contact us|sign in|log in|login|job alert|search)\b/.test(scopeLabel)) continue;
    const applicationScope = /\b(?:job application|employment application|candidate|applicant|application form|application|apply)\b/.test(scopeLabel);
    const resume = controls.some(el => el.type === "file" &&
      applicationLabel(el).some(label => /\b(?:resume|résumé|cv|curriculum vitae)\b/i.test(applicationKey(label))));
    const name = keys.has("fullname") || (keys.has("firstname") && keys.has("lastname"));
    if ((resume && (name || keys.has("email"))) ||
        ((jobContext || applicationScope) && ((name && keys.has("email")) || (applicationScope && name && keys.has("phone"))))) {
      qualified.push(controls);
    }
  }
  // Multiple candidate forms are ambiguous, such as an application plus a talent-pool signup.
  return qualified.length === 1 ? qualified[0] : [];
}

function educationDatePart(value, part) {
  const text = String(value || "").trim();
  const year = text.match(/\b(?:19|20)\d{2}\b/)?.[0];
  if (part === "year") return year || "";
  const monthNumber = /^\d{4}[-/](0?[1-9]|1[0-2])(?:[-/]\d{1,2})?$/.exec(text)?.[1] ||
    /^(0?[1-9]|1[0-2])[-/]\d{4}$/.exec(text)?.[1];
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  if (monthNumber) return months[Number(monthNumber) - 1];
  return months.find(month => new RegExp(`^(${month}|${month.slice(0, 3)})\\s+(?:19|20)\\d{2}$`, "i").test(text)) || "";
}

function formatEducationMonth(value, control) {
  const text = String(value || "").trim();
  const iso = /^(\d{4})-(0[1-9]|1[0-2])(?:-\d{2})?$/.exec(text);
  const local = /^(0?[1-9]|1[0-2])\/(\d{4})$/.exec(text);
  const year = iso?.[1] || local?.[2];
  const month = iso?.[2] || local?.[1]?.padStart(2, "0");
  if (!month || !year) return "";
  if (control.type === "month") return `${year}-${month}`;
  if (/mm\s*\/\s*yyyy/i.test(control.placeholder || control.getAttribute("aria-placeholder") || "")) return `${month}/${year}`;
  return "";
}

function matchingApplicationOption(options, value) {
  const exact = applicationKey(value);
  if (!exact) return null;
  const equivalents = [
    ["bengaluru","bangalore"], ["mumbai","bombay"], ["kolkata","calcutta"], ["chennai","madras"],
    ["united states","united states of america","usa","us"], ["united kingdom","uk"],
    ["b tech","btech","bachelor of technology"], ["b e","be","bachelor of engineering"],
    ["computer science and engineering","cse"]
  ];
  const months = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const month = months.find(name => applicationKey(name) === exact);
  if (month) equivalents.push([applicationKey(month), applicationKey(month.slice(0, 3))]);
  const group = equivalents.find(items => items.includes(exact)) || [exact];
  const normalized = options.filter(option => option && !option.disabled && option.getAttribute("aria-disabled") !== "true" &&
    (!option.matches("option") || Boolean(option.value.trim())));
  const matches = normalized.filter(option => [option.label, option.textContent, option.value].some(item => group.includes(applicationKey(item))));
  return matches.length === 1 ? matches[0] : null;
}

const applicationFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

function nativeApplicationInput(el, value) {
  const parent = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(parent, "value").set.call(el, value);
  el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText" }));
}

async function typeApplicationValue(el, value, stillCurrent, progressive = true) {
  const animate = progressive && !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    /^(?:text|search|email|tel|url|textarea)$/.test(el.type || "");
  if (!stillCurrent()) return false;
  const bounds = el.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > innerHeight) el.scrollIntoView({ block: "nearest" });
  el.focus({ preventScroll: true });
  if (animate && value.length > 3) {
    const chars = [...value];
    const stride = Math.max(1, Math.ceil(chars.length / 9));
    for (let length = stride; length < chars.length; length += stride) {
      if (!stillCurrent() || !el.isConnected || document.activeElement !== el) return false;
      nativeApplicationInput(el, chars.slice(0, length).join(""));
      await applicationFrame();
    }
  }
  if (!stillCurrent() || !el.isConnected) return false;
  nativeApplicationInput(el, value);
  return el.value === value;
}

function isOtherSchoolLabel(label) {
  return /^(?:other (?:school|university|institution|college)(?: name)?|specify (?:your )?(?:school|university|institution|college))$/.test(label);
}

function applicationSelectedDisplay(el) {
  return el.closest('[class*="select" i]')?.parentElement?.querySelector('[class*="single-value" i], [class*="singleValue"]');
}

function applicationControlValue(el) {
  if (el.matches("input[role=combobox], input[aria-autocomplete][aria-controls], input[aria-autocomplete][aria-owns]")) {
    return applicationSelectedDisplay(el)?.textContent?.trim() || el.value;
  }
  return el.value;
}

async function selectApplicationCombobox(el, value, field, report, stillCurrent, profile) {
  const list = () => [el.getAttribute("aria-controls"), el.getAttribute("aria-owns")]
    .filter(Boolean).flatMap(ids => ids.split(/\s+/)).map(id => document.getElementById(id))
    .find(box => box?.getAttribute("role") === "listbox" && box.getClientRects().length);
  const search = async query => {
    el.focus({ preventScroll: true });
    if (el.getAttribute("aria-expanded") !== "true") el.click();
    await typeApplicationValue(el, query, stillCurrent, false);
    const until = performance.now() + 1100;
    while (stillCurrent() && performance.now() < until) {
      const options = Array.from(list()?.querySelectorAll("[role=option]") || []).filter(option => option.getClientRects().length);
      const match = matchingApplicationOption(options, query);
      if (match) return match;
      if (field === "city") {
        const cityMatches = options.filter(option => {
          const text = (option.textContent || "").trim();
          return text.includes(",") && Boolean(matchingApplicationOption([{
            label: text.split(",")[0], matches: () => false, getAttribute: () => null
          }], query));
        });
        const context = [profile.state, profile.country].map(applicationKey).filter(Boolean);
        const contextual = cityMatches.filter(option => {
          const parts = option.textContent.split(",").slice(1).map(applicationKey);
          return context.length && context.every(part => parts.includes(part));
        });
        if (contextual.length === 1) return contextual[0];
        if (!context.length && cityMatches.length === 1) return cityMatches[0];
      }
      await new Promise(resolve => setTimeout(resolve, 45));
    }
    return null;
  };
  const original = el.value;
  report("searching");
  let match = await search(value);
  let other = false;
  if (!match && field === "school" && stillCurrent()) {
    match = await search("Other");
    other = Boolean(match);
  }
  if (!match || !stillCurrent()) {
    if (stillCurrent() && el.isConnected) {
      nativeApplicationInput(el, original);
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      el.blur();
    }
    return "no-matching-option";
  }
  report("selecting");
  const selectedLabel = applicationKey(match.textContent);
  match.click();
  await applicationFrame();
  if (!stillCurrent()) return "stopped";
  const selectedDisplay = applicationSelectedDisplay(el);
  const retained = (Boolean(selectedLabel) && (applicationKey(el.value) === selectedLabel ||
      applicationKey(selectedDisplay?.textContent) === selectedLabel)) ||
    match.getAttribute("aria-selected") === "true" ||
    Array.from(list()?.querySelectorAll("[role=option][aria-selected=true]") || []).some(option => applicationKey(option.textContent) === applicationKey(match.textContent));
  if (other && retained) {
    // A dedicated custom-entry control is mandatory. Never fill a generic “Other” field.
    const scope = el.form || el.closest("fieldset");
    const custom = Array.from(scope?.querySelectorAll("input, textarea") || []).filter(input => input !== el && visibleApplicationControl(input) &&
      !isSensitiveOrBlockedInput(input) && applicationLabel(input).map(applicationKey).some(isOtherSchoolLabel));
    if (custom.length !== 1 || custom[0].value) return "manual-review";
    report("typing");
    const typed = await typeApplicationValue(custom[0], value, stillCurrent);
    if (typed) custom[0].dispatchEvent(new Event("change", { bubbles: true }));
    return typed ? "filled" : "validation-failed";
  }
  return retained ? "filled" : "manual-review";
}

let applicationFillRunning = false;
let correctionRun;
document.addEventListener("change", event => {
  if (!event.isTrusted || location.href !== correctionRun?.url) return;
  const field = correctionRun.fields.get(event.target);
  if (!field || !event.target.isConnected || event.target.validity?.valid === false) return;
  const value = String(event.target.selectedOptions?.[0]?.label || applicationControlValue(event.target)).trim();
  if (value && value.length <= 120) correctionRun.answers.set(field.label, { ...field, value });
  else correctionRun.answers.delete(field.label);
}, true);

async function performAutofill(rawProfile, customPortalMap, requestedFields, _fillDocuments = false, options = {}) {
  if (applicationFillRunning) return { ok: false, filledCount: 0, error: "Autofill is already running on this page." };
  const expectedUrl = options.expectedUrl || location.href;
  const stillCurrent = () => location.href === expectedUrl && !cancelledApplicationRuns.has(options.workflowId);
  const results = [];
  const progress = (field, status) => {
    if (options.onProgress) options.onProgress({ field, status, completed: results.length });
  };
  applicationFillRunning = true;
  const correctable = new Map();
  const reviewControls = new Map();
  correctionRun = { url: expectedUrl, fields: correctable, answers: new Map(), results, controls: reviewControls };
  try {
    const { payload } = buildAutofillPayload(rawProfile, requestedFields);
    const previousJobs = (rawProfile.experienceList || []).filter(row => row?.endDate && !row.current && !/present|current/i.test(row.endDate));
    payload.currentcompany ||= currentEmployerFromRecords(rawProfile);
    payload.noticeperiod = rawProfile.noticePeriodDays ?? rawProfile.noticePeriod ?? "";
    const jobs = (Array.isArray(rawProfile.experienceList) ? rawProfile.experienceList :
      Array.isArray(rawProfile.experience) ? rawProfile.experience : [])
      .filter(item => (item?.role || item?.title) && (item?.organization || item?.company));
    const job = jobs.length === 1 ? jobs[0] : null;
    payload.employmentcompany = job?.organization || job?.company;
    payload.employmentrole = job?.role || job?.title;
    if (previousJobs.length === 1) payload.previouscompany = previousJobs[0].organization;
    const education = rawProfile.educationEntries?.length ? rawProfile.educationEntries : rawProfile.education;
    const entries = [...new Set([...Object.keys(payload), ...Object.keys(FIELD_ALIASES)])];
    const maps = { ...getActivePortalMap(), ...customPortalMap };
    const controls = candidateApplicationControls;
    const written = [];
    const radioGroups = new Set();
    const fieldGroup = el => {
      const explicit = el.closest("[data-education-entry], fieldset");
      if (explicit || location.hostname !== "apply.workable.com") return explicit;
      for (let parent = el.parentElement; parent && parent !== el.form; parent = parent.parentElement) {
        const inputs = Array.from(parent.querySelectorAll("input, select, textarea")).filter(visibleApplicationControl);
        if (inputs.length < 3) continue;
        if (inputs.length > 8) break;
        const fields = inputs.map(input => applicationField(input, entries, maps));
        if (fields.filter(field => field === "school").length === 1 &&
            fields.some(field => field === "educationstartdate" || field === "educationenddate")) return parent;
      }
      return null;
    };
    const educationFields = ["school", "degree", "specialization", "graduationyear",
      "educationstartdate", "educationenddate", "educationstartmonth", "educationstartyear", "educationendmonth", "educationendyear"];
    const academic = Array.isArray(education) ? education.filter(row => row?.institution || row?.college || row?.school) : [];
    const graduateInstitution = applicationKey(rawProfile.eduGrad_college);
    const graduateRecords = graduateInstitution ? academic.filter(row =>
      applicationKey(row.institution || row.college || row.school) === graduateInstitution) : [];
    const initial = controls();
    const scope = initial[0]?.form || initial[0]?.closest('[role="form"]');
    if (scope) {
      const visibleAddButton = button => button.getClientRects().length > 0 &&
        getComputedStyle(button).visibility !== "hidden" &&
        !button.matches(":disabled,[aria-disabled=true]") && !button.closest("[inert],[aria-hidden=true]");
      for (const [label, records] of [["education", academic], ["experience", jobs]]) {
        if (records.length !== 1) continue;
        const add = Array.from(scope.querySelectorAll('button[type="button"][aria-controls]')).filter(button => {
          const target = document.getElementById(button.getAttribute("aria-controls"));
          return target && scope.contains(target) && visibleAddButton(button) &&
            new RegExp(`^add (?:an? )?(?:another )?${label}$`).test(applicationKey(button.getAttribute("aria-label") || button.textContent)) &&
            !target.querySelector("input, select, textarea");
        });
        if (!add.length && location.hostname === "apply.workable.com") {
          const headingPattern = new RegExp(`^${label}(?: optional|required)?$`);
          const headings = Array.from(scope.querySelectorAll("h2,h3,h4,legend,label,span"))
            .filter(node => headingPattern.test(applicationKey(node.textContent)));
          const scopedAdds = new Set();
          for (const heading of headings) {
            for (let owner = heading.parentElement; owner && owner !== scope; owner = owner.parentElement) {
              const buttons = Array.from(owner.querySelectorAll("button"));
              if (owner.querySelector("input,textarea,select") || buttons.length > 1) break;
              const button = buttons[0];
              if (!button) continue;
              if (button.type === "button" && visibleAddButton(button) &&
                /^(?:add|add another)$/.test(applicationKey(button.getAttribute("aria-label") || button.textContent))) scopedAdds.add(button);
              break;
            }
          }
          add.push(...scopedAdds);
        }
        if (add.length === 1 && stillCurrent()) {
          add[0].click();
          await applicationFrame();
        }
      }
    }
    const current = controls();
    const educationGroups = [...new Set(current.filter(el => ["school","degree","specialization","graduationyear"].includes(applicationField(el, entries, maps))).map(fieldGroup).filter(Boolean))];
    for (const el of current) {
      if (!stillCurrent()) break;
      if (!visibleApplicationControl(el)) continue;
      const field = applicationField(el, entries, maps);
      let label = applicationLabel(el)[0]?.trim().slice(0, 150) || "Application field";
      if (el.type === "radio" && /^(yes|no|true|false)$/i.test(label)) {
        const group = el.closest('fieldset, [role="radiogroup"], [role="group"]');
        label = group?.querySelector("legend")?.textContent?.trim().slice(0, 150) ||
          group?.getAttribute("aria-label") || (el.name ? `Screening question (${el.name.slice(0, 60)})` : "Screening question");
      }
      reviewControls.set(results.length, el);
      if (el.type === "radio" && el.name) {
        if (radioGroups.has(el.name)) continue;
        radioGroups.add(el.name);
      }
      let status;
      let value = payload[field];
      if (field === "city" && typeof value === "string" && value.includes(",")) {
        const [city, ...suffix] = value.split(",").map(part => part.trim());
        const known = [rawProfile.state, rawProfile.country].map(applicationKey).filter(Boolean);
        if (city && suffix.every(part => known.includes(applicationKey(part)))) value = city;
      }
      if (field === "address" && location.hostname === "apply.workable.com" && /^address(?: optional|required)?$/.test(applicationKey(label))) {
        const [city, state, country] = [rawProfile.city, rawProfile.state, rawProfile.country].map(part => String(part || "").trim());
        const regionKeys = [state, country].map(applicationKey).filter(Boolean);
        const components = [...city.split(",").map(part => part.trim()).filter(part =>
          part && !regionKeys.includes(applicationKey(part))), state, country].filter(Boolean);
        value = [...new Map(components.map(part => [applicationKey(part), part])).values()].join(", ");
      }
      if (field === "employmentstartdate" || field === "employmentenddate") {
        value = formatEducationMonth(field === "employmentstartdate" ? job?.startDate : job?.endDate, el);
      }
      let needsSalaryReview = false;
      if (field === "expectedsalary" || field === "currentsalary") {
        const expected = field === "expectedsalary";
        const raw = String(expected ? rawProfile.expectedFixedSalary || rawProfile.expectedSalary || "" :
          rawProfile.currentFixedSalary || rawProfile.currentSalary || "").trim();
        const currency = String(expected ? rawProfile.expectedSalaryCurrency || "" : rawProfile.currentSalaryCurrency || "").toUpperCase();
        const explicitINR = /\b(?:inr|rupees?|lpa|lakhs?)\b|₹/i.test(label);
        const ambiguousSmallINR = /^\d{1,3}(?:\.\d+)?$/.test(raw) && Number(raw) > 0 && (explicitINR || currency === "INR" || /\bctc\b/i.test(label));
        const explicitOtherCurrency = label.match(/\b(?:USD|GBP|EUR|CAD|AUD)\b/i)?.[0]?.toUpperCase();
        const amount = formatCompensationForField(raw, label);
        value = !ambiguousSmallINR && (!explicitOtherCurrency || explicitOtherCurrency === currency) && (!explicitINR || currency === "INR" || /\b(?:lpa|lakhs?|inr)\b|₹/i.test(raw)) &&
          /^\d+(?:\.\d+)?$/.test(amount) ? amount : "";
        needsSalaryReview = Boolean(raw && !value);
      }
      if (field === "noticeperiod" && el.type === "number") {
        value = /^([0-9]+)(?:\s*days?)?$/i.exec(String(value).trim())?.[1] ||
          (/^(?:immediate|immediately)$/i.test(String(value).trim()) ? "0" : "");
      }
      if (educationFields.includes(field)) {
        const isDatePart = field.startsWith("education");
        const group = fieldGroup(el);
        const explicitEducation = group && educationGroups.includes(group);
        const greenhouseEducation = /(?:^|\.)greenhouse\.io$/.test(location.hostname) &&
          applicationLabel(el).some(label => /education/i.test(label));
        if (isDatePart && !explicitEducation && !greenhouseEducation) {
          results.push({ field: label, status: "manual-review" });
          progress(label, "manual-review");
          continue;
        }
        const index = educationGroups.length > 1 ? educationGroups.indexOf(fieldGroup(el)) : 0;
        const record = index < 0 ? null : educationGroups.length > 1 ? academic[index] :
          academic.length === 1 ? academic[0] : graduateRecords.length === 1 ? graduateRecords[0] : null;
        const legacy = !Array.isArray(education) || education.length === 0;
        value = ({
          school: record?.institution || record?.college || record?.school || (legacy ? rawProfile.eduGrad_college : ""),
          degree: record?.degree || record?.qualification || (legacy ? rawProfile.eduGrad_degree : ""),
          specialization: record?.stream || record?.specialization || (legacy ? rawProfile.eduGrad_stream : ""),
          graduationyear: educationDatePart(record?.graduationYear || record?.endDate || (legacy ? rawProfile.eduGrad_year : ""), "year"),
          educationstartdate: formatEducationMonth(record?.startDate, el),
          educationenddate: formatEducationMonth(record?.endDate, el),
          educationstartmonth: educationDatePart(record?.startDate, "month"),
          educationstartyear: educationDatePart(record?.startDate, "year"),
          educationendmonth: educationDatePart(record?.endDate, "month"),
          educationendyear: educationDatePart(record?.endDate || record?.graduationYear || (legacy ? rawProfile.eduGrad_year : ""), "year")
        })[field];
      }
      const category = identifyQuestionCategory(label);
      const blocked = ["knockout", "eeo", "essay"].includes(category) || /citizenship|sponsor|work authori[sz]ation|eligible to work|consent|certif(?:y|ication) that|equal opportunity|self.identif|disability|gender|sex|veteran|hispanic|latino|previously (?:applied|interviewed)|over (?:the age of )?18/i.test(label);
      if (el.type === "file") {
        if (!el.required && el.getAttribute("aria-required") !== "true" &&
          !/\bresume\b|^cv$/i.test(applicationKey(label))) continue;
        status = el.files?.length ? "already-completed" : "document-required";
      }
      else if (el.matches("textarea") && /cover[\s_-]*letter/i.test(label)) status = el.value.trim() ? "already-completed" : "document-required";
      else if (el.value.trim() && isOtherSchoolLabel(applicationKey(label))) status = "already-completed";
      else if (blocked) status = "manual-review";
      else if (!field) {
        if (!el.required && el.getAttribute("aria-required") !== "true" &&
            (!el.labels?.length || /^(?:postcode|postal code|zip|zip code)$/i.test(label))) continue;
        status = "ambiguous-mapping";
      }
      else if (!el.matches("select,[type=radio],[type=checkbox]") && el.value.trim()) status = "already-completed";
      else if (needsSalaryReview) status = "salary-review";
      else if (!["string","number","boolean"].includes(typeof value) || String(value).trim() === "") status = "missing-profile-information";
      else if (el.matches("input[role=combobox], input[aria-autocomplete][aria-controls], input[aria-autocomplete][aria-owns]")) status = await selectApplicationCombobox(el, String(value), field, state => progress(label, state), stillCurrent, rawProfile);
      else if (el.matches("select")) {
        const match = matchingApplicationOption(Array.from(el.options), value);
        const prior = Array.from(el.selectedOptions).some(option => option.value && !option.disabled && (option.defaultSelected || option.index > 0) && !/^(?:choose|select|please select)/i.test(option.label));
        if (!match) status = "no-matching-option";
        else if (el.value === match.value) status = "already-completed";
        else if (el.multiple || prior) status = "manual-review";
        else {
          progress(label,"selecting");
          el.value = match.value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          await applicationFrame();
          status = el.value === match.value && el.isConnected ? "filled" : "validation-failed";
        }
      } else if (el.type === "radio") {
        const radios = Array.from((el.form || el.closest('[role="form"]')).querySelectorAll("input[type=radio]")).filter(item => item.name === el.name && visibleApplicationControl(item));
        const option = matchingApplicationOption(radios.map(input => ({ input, value: input.value, label: Array.from(input.labels || [], l=>l.textContent).join(" "), getAttribute: () => null, matches: () => false })), value);
        if (radios.some(input => input.checked)) status = "already-completed";
        else if (!option) status = "no-matching-option";
        else { progress(label,"selecting"); option.input.click(); status = option.input.checked ? "filled" : "validation-failed"; if (status === "filled") written.push({ control: option.input, expected: option.input.value, resultIndex: results.length }); }
      } else if (el.type === "checkbox" || el.matches("[role=searchbox], [aria-autocomplete]:not([aria-autocomplete=none])")) status = "manual-review";
      else {
        progress(label,"typing");
        const typed = await typeApplicationValue(el, String(value), stillCurrent, !["address", "city", "state", "country", "preferredlocations", "educationstartdate", "educationenddate", "employmentstartdate", "employmentenddate"].includes(field));
        if (typed) {
          el.dispatchEvent(new Event("change", { bubbles: true }));
          el.blur();
          await applicationFrame();
        }
        status = typed && el.isConnected && el.value === String(value) && el.validity?.valid !== false ? "filled" : "validation-failed";
      }
      if (status === "filled") {
        if (el.type !== "radio") written.push({ control: el, expected: applicationControlValue(el), resultIndex: results.length, field });
        const outline = el.style.outline;
        el.style.outline = "2px solid #2FDDC4";
        setTimeout(() => { if (el.style.outline === "rgb(47, 221, 196) solid 2px" || el.style.outline === "2px solid rgb(47, 221, 196)") el.style.outline = outline; }, 650);
      }
      if (["missing-profile-information", "no-matching-option", "validation-failed", "ambiguous-mapping", "manual-review"].includes(status)) {
        const reusable = /^(?:how did you hear about (?:us|this (?:job|role|position))|when are you available for an interview|which (?:working )?hours or shifts can you work|are you willing to travel for work)\??$/i.test(label);
        const key = { city: "city", noticeperiod: "noticePeriodDays" }[field] || (reusable ? "savedAnswer" : "");
        if (key && (!blocked || reusable)) correctable.set(el, { key, label });
      }
      results.push({ field: label, status, required: el.required || el.getAttribute("aria-required") === "true" });
      progress(label, status);
    }
    if (stillCurrent() && written.length) {
      await new Promise(resolve => setTimeout(resolve, 180));
      for (const { control, expected, resultIndex, field } of written) {
        if (!control.isConnected || applicationControlValue(control) !== expected || control.validity?.valid === false ||
            (control.type === "radio" && !control.checked)) {
          results[resultIndex].status = "portal-reset";
          const key = { city: "city", noticeperiod: "noticePeriodDays" }[field];
          if (key && control.isConnected) correctable.set(control, { key, label: results[resultIndex].field });
        }
      }
    }
    const filledCount = results.filter(item => item.status === "filled").length;
    return { ok: stillCurrent(), filled: filledCount, filledCount, verifiedWrites: written.length, results };
  } finally {
    applicationFillRunning = false;
    cancelledApplicationRuns.delete(options.workflowId);
  }
}

function injectFloatingQuickFill() {
  if (!checkContext()) return;
  if (!extensionEnabled) return;
  if (document.getElementById("jxa-floating-fill-pill")) return;
  
  // Honor per-session user dismissal on this origin
  try {
    if (sessionStorage.getItem("jxa_dismiss_pill") === "true") return;
  } catch (e) {}

  if (!isJobPage()) return;

  const candidateInputs = Array.from(document.querySelectorAll("input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, select"));
  const visibleCandidateCount = candidateInputs.filter(el => {
    const style = window.getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && el.type !== "hidden";
  }).length;

  if (visibleCandidateCount < 2) return;

  const pill = document.createElement("div");
  pill.id = "jxa-floating-fill-pill";
  pill.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 2147483640;
    display: inline-flex;
    align-items: center;
    gap: 10px;
    background: rgba(7, 10, 24, 0.94);
    color: #ffffff;
    border: 1px solid rgba(91, 79, 232, 0.45);
    border-radius: 9999px;
    padding: 8px 14px 8px 16px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12px;
    font-weight: 600;
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.65), 0 0 20px rgba(91, 79, 232, 0.25);
    backdrop-filter: blur(16px);
    cursor: pointer;
    user-select: none;
    transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
  `;

  pill.innerHTML = `
    <button type="button" id="jxa-pill-drag" aria-label="Move autofill bar with arrow keys or drag" title="Drag to move" style="background:transparent;border:0;color:inherit;cursor:grab;touch-action:none;font-size:16px;padding:0 3px;">⠿</button>
    <span style="display:flex;align-items:center;gap:7px;">
      <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#2fddc4;box-shadow:0 0 8px #2fddc4;"></span>
      <strong style="font-weight:800;letter-spacing:-0.01em;">Job<span style="color:#2fddc4;">X</span>Apply</strong>
    </span>
    <span style="width:1px;height:12px;background:rgba(255,255,255,0.15);"></span>
    <span id="jxa-pill-text" style="color:rgba(244,247,255,0.75);font-size:11.5px;">${visibleCandidateCount} fields ready</span>
    <button id="jxa-pill-btn" style="background:linear-gradient(135deg,#5b4fe8,#2fddc4);border:none;border-radius:9999px;color:#fff;font-weight:700;font-size:11px;padding:4px 10px;cursor:pointer;margin-left:2px;box-shadow:0 2px 8px rgba(91,79,232,0.4);">Fill</button>
    <button id="jxa-pill-close" style="background:none;border:none;color:rgba(255,255,255,0.45);font-size:16px;cursor:pointer;padding:0 2px;line-height:1;display:flex;align-items:center;" title="Dismiss">&times;</button>
  `;

  pill.addEventListener("mouseenter", () => {
    pill.style.transform = "translateY(-2px)";
    pill.style.borderColor = "#2fddc4";
    pill.style.boxShadow = "0 16px 40px rgba(0, 0, 0, 0.75), 0 0 24px rgba(47, 221, 196, 0.35)";
  });

  pill.addEventListener("mouseleave", () => {
    pill.style.transform = "translateY(0)";
    pill.style.borderColor = "rgba(91, 79, 232, 0.45)";
    pill.style.boxShadow = "0 12px 36px rgba(0, 0, 0, 0.65), 0 0 20px rgba(91, 79, 232, 0.25)";
  });

  const drag = pill.querySelector("#jxa-pill-drag");
  let grab;
  const move = (x, y) => {
    pill.style.transitionProperty = "background, border-color, box-shadow";
    pill.style.left = `${Math.max(0, Math.min(x, innerWidth - pill.offsetWidth))}px`;
    pill.style.top = `${Math.max(0, Math.min(y, innerHeight - pill.offsetHeight))}px`;
    pill.style.right = "auto";
    pill.style.bottom = "auto";
  };
  drag.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const bounds = pill.getBoundingClientRect();
    grab = { id: event.pointerId, x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    drag.setPointerCapture(event.pointerId);
  });
  drag.addEventListener("pointermove", event => {
    if (grab?.id === event.pointerId) move(event.clientX - grab.x, event.clientY - grab.y);
  });
  drag.addEventListener("lostpointercapture", () => { grab = null; });
  drag.addEventListener("click", event => event.stopPropagation());
  drag.addEventListener("keydown", event => {
    const direction = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[event.key];
    if (!direction) return;
    event.preventDefault();
    const bounds = pill.getBoundingClientRect();
    move(bounds.left + direction[0], bounds.top + direction[1]);
  });
  const closeBtn = pill.querySelector("#jxa-pill-close");
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    try {
      sessionStorage.setItem("jxa_dismiss_pill", "true");
    } catch (err) {}
    pill.remove();
  });

  pill.addEventListener("click", async () => {
    const status = pill.querySelector("#jxa-pill-text");
    pill.style.pointerEvents = "none";
    if (status) status.textContent = "Preparing application…";
    try {
      const reply = await chrome.runtime.sendMessage({ type: "jobxapply:prepareApplication", expectedUrl: location.href, openPanel: true });
      if (status) status.textContent = reply?.ok ? `${reply.filledCount} filled · review the form` : reply?.error || "Autofill unavailable";
    } catch (_) {
      if (status) status.textContent = "Autofill unavailable";
    } finally {
      pill.style.pointerEvents = "auto";
    }
  });

  document.body.appendChild(pill);
}

// Initialize floating button when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(injectFloatingQuickFill, 1200);
  });
} else {
  setTimeout(injectFloatingQuickFill, 1200);
}



