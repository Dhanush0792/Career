const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const dns = require("dns");
const crypto = require("crypto");
const { monitorEventLoopDelay, performance } = require("node:perf_hooks");
const jwt = require("jsonwebtoken");

if (!process.env.NODE_ENV || process.env.NODE_ENV === "development") {
  require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
  require("dotenv").config({ quiet: true });
}

const { validateProductionConfig, splitList, extensionIdPattern } = require("./production-config");
const isProduction = process.env.NODE_ENV === "production";
if (process.env.NODE_ENV && !["production", "test", "development"].includes(process.env.NODE_ENV)) {
  console.error(JSON.stringify({ event: "startup_configuration_rejected", errors: ["NODE_ENV must be production, test or development"] }));
  process.exit(1);
}
if (isProduction) {
  const errors = validateProductionConfig(process.env);
  if (errors.length) {
    console.error(JSON.stringify({ event: "startup_configuration_rejected", errors }));
    process.exit(1);
  }
} else if (require("./plan-catalog").getPaymentEnvironment() === "live") {
  console.error(JSON.stringify({ event: "startup_configuration_rejected", errors: ["Live Razorpay requires NODE_ENV=production"] }));
  process.exit(1);
}

const Razorpay = require("razorpay");
const planCatalog = require("./plan-catalog");
const { validatePaymentEnv } = planCatalog;
const paymentService = require("./payment-service");
const entitlementService = require("./entitlement-service");
const legalConfig = require("./legal-config");
const acquisition = require("./acquisition");
const resumeEngine = require("./resume-engine");
const resumePdf = require("./resume-pdf");
const emailService = require("./email-service");
const marketing = require("./marketing-dry-run");
const marketingDelivery = require("./marketing-delivery");
const JdParser = require("../frontend/assets/js/parsing/jd-parser");
const { validateJobDescription } = require("../frontend/assets/js/parsing/section-classifier");
const SkillTaxonomy = require("../frontend/assets/js/parsing/skill-taxonomy");
const AtsMatcher = require("../frontend/assets/js/parsing/ats-matcher");
emailService.setAttemptRecorder((rec) => db.recordEmailAttempt(rec));

const paymentEnvCheck = validatePaymentEnv();
if (paymentEnvCheck.warnings.length > 0) {
  console.warn("[PAYMENT_CONFIG]", paymentEnvCheck.warnings.join(" "));
} else {
  console.log(`[PAYMENT_CONFIG] Razorpay configured in '${paymentEnvCheck.environment}' mode.`);
}

async function verifyTurnstileToken(token, clientIp) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || !secret.trim()) {
    return { ok: true, enforced: false };
  }
  if (!token || typeof token !== "string" || !token.trim()) {
    return { ok: false, enforced: true, error: "Bot verification challenge required." };
  }
  try {
    const form = new URLSearchParams();
    form.set("secret", secret.trim());
    form.set("response", token.trim());
    if (clientIp && clientIp !== "unknown-ip") {
      form.set("remoteip", clientIp);
    }
    const resp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(5000),
      redirect: "error",
      body: form.toString()
    });
    const data = await resp.json().catch(() => ({}));
    if (data && data.success === true) {
      return { ok: true, enforced: true };
    }
    return { ok: false, enforced: true, error: "Bot verification failed. Please retry." };
  } catch (err) {
    return { ok: false, enforced: true, error: "Bot verification service unavailable." };
  }
}

if (typeof dns.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder("ipv4first");
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 8787;
const STATE_FILE = process.env.STATE_FILE || path.join(__dirname, "..", "database", "jobxapply-sync-state.json");
const SCHEMA_FILE = path.join(__dirname, "..", "database", "profile-schema.json");
const MAPS_FILE = path.join(__dirname, "..", "database", "portal-maps.json");

const DEFAULT_PROFILE = {
  fullName: "",
  firstName: "",
  lastName: "",
  age: 0,
  dob: "",
  fatherName: "",
  motherName: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  country: "",
  zip: "",
  headline: "",
  summary: "",
  education: "",
  college: "",
  experience: "",
  skills: "",
  linkedin: "",
  github: "",
  portfolio: "",
  resumeDraft: "",
  targetRole: "",
  
  // Custom sync properties
  alternativeEmail: "",
  pincode: "",
  maritalStatus: "",
  employmentStatus: "",
  expectedSalary: "",
  currentSalary: "",
  preferredLocations: "",
  preferredWorkMode: "Hybrid / Flexible",
  currentCompany: "",
  servingNoticePeriod: "No",
  lastWorkingDay: "",
  shiftPreference: "Day / Flexible",
  handicapped: "",
  healthIssues: "",
  targetRoles: "",
  coverLetterDraft: "",
  coverLetter: {},
  coverLetterDrafts: [],
  otherDocuments: "",
  
  leetcode: "",
  phoneCode: "",
  availability: "",
  noticePeriod: 0,
  totalExperience: 0,
  
  edu10_school: "",
  edu10_board: "",
  edu10_year: "",
  edu10_cgpa: "",
  
  edu12_school: "",
  edu12_board: "",
  edu12_year: "",
  edu12_cgpa: "",
  
  eduGrad_college: "",
  eduGrad_degree: "",
  eduGrad_stream: "",
  eduGrad_year: "",
  eduGrad_cgpa: "",
  eduGrad_pursuing: false,
  
  eduPG_college: "",
  eduPG_degree: "",
  eduPG_stream: "",
  eduPG_year: "",
  eduPG_cgpa: "",
  eduPG_pursuing: false,
  
  eduMasters_college: "",
  eduMasters_degree: "",
  eduMasters_stream: "",
  eduMasters_year: "",
  eduMasters_cgpa: "",
  eduMasters_pursuing: false,
  
  eduPhD_college: "",
  eduPhD_degree: "",
  eduPhD_stream: "",
  eduPhD_year: "",
  eduPhD_cgpa: "",
  eduPhD_pursuing: false,
  
  // Master Screening & Compliance Vault
  workAuthStatus: "Authorized",
  requireSponsorship: "No",
  visaType: "Citizen",
  noticePeriodDays: "30 days",
  willingToRelocate: "Yes",
  willingToTravel: "25%",
  earliestStartDate: "Immediately",
  currentFixedSalary: "",
  currentSalaryCurrency: "INR",
  expectedFixedSalary: "",
  expectedSalaryCurrency: "INR",
  salaryNegotiable: "Flexible",
  genderIdentity: "Decline to self-identify",
  veteranStatus: "I am not a protected veteran",
  disabilityStatus: "No, I do not have a disability",
  raceEthnicity: "Decline to specify",
  legallyAuthorized: "Yes",
  previouslyEmployedHere: "No",
  hasRelativesHere: "No",
  securityClearance: "None",
  
  experienceList: [],
  projectsList: [],
  certificationsList: [],
  certifications: [],
  skillsList: [],
  customSnippets: [],
  uploadedDocs: {},
  q_application_source: "",
  q_interview_availability: "",
  q_work_schedule: "",
  q_travel_availability: "",
  q_why_hire: "",
  q_why_company: "",
  q_achievement: "",
  q_challenge: "",
  q_strengths_weaknesses: "",
  q_leadership: ""
};

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch {
    return normalizeState({
      profile: { ...DEFAULT_PROFILE },
      version: 0,
      updatedAt: 0,
      origin: "init"
    });
  }
}

// Write queue for state file — serialises concurrent writes to prevent truncation
let _stateWriteQueue = Promise.resolve();
function saveState(nextState) {
  const json = JSON.stringify(nextState, null, 2);
  _stateWriteQueue = _stateWriteQueue
    .then(() => fs.promises.writeFile(STATE_FILE, json, "utf8"))
    .catch(e => console.error("[State] Failed to write state file:", e));
}

function normalizeProfile(profile = {}) {
  const normalized = {};
  for (const key of Object.keys(DEFAULT_PROFILE)) {
    if (profile[key] !== undefined) {
      const val = profile[key];
      if (typeof DEFAULT_PROFILE[key] === "number") {
        normalized[key] = Number.isFinite(Number(val)) ? Number(val) : DEFAULT_PROFILE[key];
      } else if (typeof DEFAULT_PROFILE[key] === "boolean") {
        normalized[key] = typeof val === "boolean" ? val : Boolean(val);
      } else if (Array.isArray(DEFAULT_PROFILE[key])) {
        normalized[key] = Array.isArray(val) ? val : [];
      } else if (typeof DEFAULT_PROFILE[key] === "object" && DEFAULT_PROFILE[key] !== null) {
        normalized[key] = typeof val === "object" && val !== null ? val : {};
      } else {
        if (typeof val === "string") normalized[key] = val.trim();
        else if (val == null) normalized[key] = "";
        else if (Array.isArray(val) || typeof val === "object") normalized[key] = val;
        else normalized[key] = String(val);
      }
    }
  }

  // Normalize preferredLocations (accept array or comma-separated string)
  if (Array.isArray(profile.preferredLocations)) {
    normalized.preferredLocations = profile.preferredLocations.map(s => String(s || "").trim()).filter(Boolean).join(", ");
  }

  // Bidirectional compatibility fallbacks for salary & notice period
  if (!normalized.expectedSalary && normalized.expectedFixedSalary) {
    normalized.expectedSalary = normalized.expectedFixedSalary;
  } else if (!normalized.expectedFixedSalary && normalized.expectedSalary) {
    normalized.expectedFixedSalary = normalized.expectedSalary;
  }
  if (!normalized.currentSalary && normalized.currentFixedSalary && normalized.currentFixedSalary !== "0") {
    normalized.currentSalary = normalized.currentFixedSalary;
  } else if ((!normalized.currentFixedSalary || normalized.currentFixedSalary === "0") && normalized.currentSalary) {
    normalized.currentFixedSalary = normalized.currentSalary;
  }
  if (!normalized.noticePeriodDays && normalized.noticePeriod !== undefined && normalized.noticePeriod !== "") {
    normalized.noticePeriodDays = Number(normalized.noticePeriod) === 0 ? "Immediate" : `${normalized.noticePeriod} days`;
  }

  // Preserve bounded additional custom properties on profile
  let extraCount = 0;
  for (const extraKey of Object.keys(profile)) {
    if (Object.hasOwn(normalized, extraKey)) continue;
    if (["__proto__", "prototype", "constructor", "encryptedBlob", "id", "profileName"].includes(extraKey)) continue;
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(extraKey)) continue;
    if (extraCount >= 64) break;
    normalized[extraKey] = profile[extraKey];
    extraCount++;
  }
  
  if (typeof profile.id === "string") normalized.id = profile.id;
  if (typeof profile.profileName === "string") normalized.profileName = profile.profileName;

  if (profile.encryptedBlob && typeof profile.encryptedBlob === "object") {
    normalized.encryptedBlob = {
      ciphertext: typeof profile.encryptedBlob.ciphertext === "string" ? profile.encryptedBlob.ciphertext : "",
      iv: typeof profile.encryptedBlob.iv === "string" ? profile.encryptedBlob.iv : "",
      salt: typeof profile.encryptedBlob.salt === "string" ? profile.encryptedBlob.salt : ""
    };
  }
  return normalized;
}

// Load AJV schema validator when available
let ajvValidate = null;
try {
  const Ajv = require("ajv");
  const schemaRaw = fs.readFileSync(SCHEMA_FILE, "utf8");
  const schema = JSON.parse(schemaRaw);
  const ajv = new Ajv({ allErrors: true, strict: false });
  ajvValidate = ajv.compile(schema);
} catch (e) {
  ajvValidate = null;
}

// Load portal maps
let portalMaps = { version: 0, maps: {} };
function loadPortalMaps() {
  try {
    const raw = fs.readFileSync(MAPS_FILE, "utf8");
    portalMaps = JSON.parse(raw || "{}");
  } catch (e) {
    portalMaps = { version: 0, maps: {} };
  }
}
loadPortalMaps();

function normalizeState(candidate = {}) {
  let profiles = Object.create(null);
  let activeProfileId = typeof candidate.activeProfileId === "string" ? candidate.activeProfileId : "default";

  if (candidate.profiles && typeof candidate.profiles === "object") {
    for (const key of Object.keys(candidate.profiles)) {
      if (!/^[A-Za-z0-9_-]{1,120}$/.test(key) || ["__proto__", "constructor", "prototype"].includes(key)) continue;
      const p = candidate.profiles[key] || {};
      profiles[key] = normalizeProfile(p);
      profiles[key].id = key;
      profiles[key].profileName = typeof p.profileName === "string" ? p.profileName : `Profile (${key})`;
    }
  } else {
    // Legacy single-profile migration
    const legacyProfile = normalizeProfile(candidate.profile || candidate);
    legacyProfile.id = "default";
    legacyProfile.profileName = "Default Profile";
    profiles = { "default": legacyProfile };
    activeProfileId = "default";
  }

  if (!profiles[activeProfileId]) {
    const keys = Object.keys(profiles);
    activeProfileId = keys.length ? keys[0] : "default";
  }

  if (Object.keys(profiles).length === 0) {
    profiles["default"] = {
      id: "default",
      profileName: "Default Profile",
      fullName: ""
    };
    activeProfileId = "default";
  }

  return {
    profiles,
    activeProfileId,
    profile: profiles[activeProfileId],
    passcodeHash: typeof candidate.passcodeHash === "string" ? candidate.passcodeHash : "",
    version: Number.isFinite(Number(candidate.version)) ? Number(candidate.version) : 0,
    updatedAt: Number.isFinite(Number(candidate.updatedAt)) ? Number(candidate.updatedAt) : 0,
    origin: typeof candidate.origin === "string" ? candidate.origin : "unknown"
  };
}

const careerRecords = require("../frontend/assets/js/career-records");

function validateProfile(profile) {
  const errors = [];
  if (!profile.fullName || String(profile.fullName).trim().length === 0) {
    errors.push("fullName is required");
  }
  if ((profile.fullName || "").length > 120) errors.push("fullName too long");
  if ((profile.headline || "").length > 160) errors.push("headline too long");
  if ((profile.targetRole || "").length > 160) errors.push("targetRole too long");

  if (!profile.encryptedBlob) {
    errors.push(...careerRecords.validate(profile));
    if (profile.coverLetter && JSON.stringify(profile.coverLetter).length > 180000) errors.push("Cover letter is too large");
    if (profile.coverLetterDrafts && (profile.coverLetterDrafts.length > 25 ||
      profile.coverLetterDrafts.some(draft => !draft || typeof draft !== "object" ||
        typeof draft.id !== "string" || draft.id.length > 80 || JSON.stringify(draft).length > 180000))) {
      errors.push("Cover letter drafts exceed the supported limits");
    }
    if ((profile.summary || "").length > 1200) errors.push("summary too long");
    if ((profile.location || "").length > 120) errors.push("location too long");
    if ((profile.portfolio || "").length > 280) errors.push("portfolio too long");
    if ((profile.resumeDraft || "").length > 20000) errors.push("resumeDraft too long");
    if (profile.email && String(profile.email).length > 280) errors.push("email too long");
    // run AJV validation to get structured errors when available
    if (ajvValidate) {
      const valid = ajvValidate(profile);
      if (!valid && Array.isArray(ajvValidate.errors)) {
        for (const err of ajvValidate.errors) {
          errors.push(`${err.instancePath || err.schemaPath || "profile"} ${err.message}`);
        }
      }
    }
  } else {
    const blob = profile.encryptedBlob;
    if (typeof blob.ciphertext !== "string" || !blob.ciphertext) errors.push("encryptedBlob.ciphertext must be a string");
    if (typeof blob.iv !== "string" || !blob.iv) errors.push("encryptedBlob.iv must be a string");
    if (typeof blob.salt !== "string" || !blob.salt) errors.push("encryptedBlob.salt must be a string");
  }
  return errors;
}

function validateState(nextState) {
  const errors = [];
  if (!nextState.profiles || typeof nextState.profiles !== "object" || Object.keys(nextState.profiles).length === 0) {
    errors.push("profiles must be a non-empty object");
    return errors;
  }
  if (typeof nextState.activeProfileId !== "string" || !nextState.activeProfileId) {
    errors.push("activeProfileId must be a non-empty string");
  } else if (!nextState.profiles[nextState.activeProfileId]) {
    errors.push(`activeProfileId '${nextState.activeProfileId}' not found in profiles`);
  }

  for (const key of Object.keys(nextState.profiles)) {
    const p = nextState.profiles[key];
    const pErrors = validateProfile(p);
    for (const err of pErrors) {
      errors.push(`Profile '${key}': ${err}`);
    }
  }
  return errors;
}

const db = require("./db");
const marketingProvider = marketingDelivery.buildProvider(process.env);
let marketingDrain = null;
let marketingReportDay = "";
function drainMarketing() {
  if (marketingDrain) return marketingDrain;
  marketingDrain = (async () => {
    await db.withMarketingWorkspace(marketing.tick);
    const transact = operation => db.withMarketingTransaction(operation);
    const day = new Date().toISOString().slice(0, 10);
    if (marketingReportDay !== day) {
      await transact(marketingDelivery.report);
      marketingReportDay = day;
    }
    await marketingDelivery.runOne(transact, marketingProvider, process.env);
  })().catch(error => {
    console.warn(JSON.stringify({ event: "marketing_worker_failure" }));
    throw error;
  }).finally(() => { marketingDrain = null; });
  return marketingDrain;
}
const auth = require("./auth-handler");
const JWT_SECRET = auth.JWT_SECRET;
const handleJobsSearch = require("./routes-jobs");

const clients = new Set(); // Set of objects: { userId, res }

const ipRateLimits = new Map();
const userRateLimits = new Map();
const anonAtsScans = new Map(); // clientIp -> lastScanTimestamp
const loginFailures = new Map(); // email -> { count, lockedUntil }
const sseTickets = new Map();   // ticket -> { userId, expiresAt } — one-time 30s SSE auth tickets

// Bounded caps to prevent unbounded memory growth under attack
const MAP_MAX_SIZE = 10000;
function boundedMapSet(map, key, value) {
  if (!map.has(key) && map.size >= MAP_MAX_SIZE) {
    // Evict the oldest entry
    map.delete(map.keys().next().value);
  }
  map.set(key, value);
}

// Periodic garbage collection for rate limiter maps to prevent memory leaks
setInterval(() => {
  const now = Date.now();
  const ONE_HOUR = 60 * 60 * 1000;
  const ONE_DAY = 24 * 60 * 60 * 1000;

  for (const [key, timestamps] of ipRateLimits.entries()) {
    const valid = timestamps.filter(t => now - t < ONE_HOUR);
    if (valid.length === 0) ipRateLimits.delete(key);
    else ipRateLimits.set(key, valid);
  }

  for (const [key, timestamps] of userRateLimits.entries()) {
    const valid = timestamps.filter(t => now - t < ONE_HOUR);
    if (valid.length === 0) userRateLimits.delete(key);
    else userRateLimits.set(key, valid);
  }

  for (const [ip, lastScan] of anonAtsScans.entries()) {
    if (now - lastScan > ONE_DAY) anonAtsScans.delete(ip);
  }

  for (const [email, entry] of loginFailures.entries()) {
    if (entry.lockedUntil && now > entry.lockedUntil) loginFailures.delete(email);
  }

  for (const [ticket, entry] of sseTickets.entries()) {
    if (now > entry.expiresAt) sseTickets.delete(ticket);
  }

  if (global.__jxaFunnelDedupe instanceof Map) {
    for (const [k, ts] of global.__jxaFunnelDedupe.entries()) {
      if (now - ts > 60000) global.__jxaFunnelDedupe.delete(k);
    }
  }
}, 10 * 60 * 1000).unref(); // Sweep every 10 minutes

const adminActivityLog = [];
function maskEmail(str) {
  if (typeof str !== "string") return str;
  return str.replace(/([a-zA-Z0-9_\-\.]+)@([a-zA-Z0-9_\-\.]+)/g, (match, user, domain) => {
    const maskedUser = user.length > 2 ? user[0] + "***" + user[user.length - 1] : user[0] + "***";
    return maskedUser + "@" + domain;
  });
}

function logAdminActivity(msg, status = "SUCCESS") {
  const timeStr = new Date().toLocaleTimeString();
  const safeMsg = maskEmail(String(msg || ""));
  adminActivityLog.unshift({ time: timeStr, msg: safeMsg, status });
  if (adminActivityLog.length > 50) {
    adminActivityLog.pop();
  }
}

// ── Platform Admin State (in-memory, soft metrics) ──────────────────────────
const toolUsageCounters = {
  autofill:      { today: 0, week: 0, total: 0, errors: 0 },
  resumeBuilder: { today: 0, week: 0, total: 0, errors: 0 },
  coverLetter:   { today: 0, week: 0, total: 0, errors: 0 },
  atsChecker:    { today: 0, week: 0, total: 0, errors: 0 },
  profileSync:   { today: 0, week: 0, total: 0, errors: 0 },
  trackerSync:   { today: 0, week: 0, total: 0, errors: 0 }
};

const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isSafeUrlPattern(pattern) {
  if (typeof pattern !== "string" || !pattern || pattern.length > 300) return false;
  if (/\\[1-9]|\\k</.test(pattern)) return false;
  const stack = [];
  let escaped = false;
  let inCharClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (inCharClass) {
      if (ch === "]") inCharClass = false;
      continue;
    }
    if (ch === "[") {
      inCharClass = true;
      continue;
    }
    if (ch === "(") {
      stack.push({ hasQuantifier: false, hasAlternation: false });
      continue;
    }
    if (ch === ")") {
      const grp = stack.pop();
      if (!grp) return false;
      const next = pattern[i + 1];
      const hasOuterQuantifier = next === "*" || next === "+" || next === "?" ||
        (next === "{" && /^\{\d+(?:,\d*)?\}/.test(pattern.slice(i + 1)));
      if (hasOuterQuantifier) {
        if (grp.hasQuantifier || grp.hasAlternation) return false;
        if (stack.length > 0) stack[stack.length - 1].hasQuantifier = true;
      } else if (grp.hasQuantifier && stack.length > 0) {
        stack[stack.length - 1].hasQuantifier = true;
      }
      continue;
    }
    if (ch === "|") {
      if (stack.length > 0) stack[stack.length - 1].hasAlternation = true;
      continue;
    }
    if (ch === "*" || ch === "+" || ch === "?" || (ch === "{" && /^\{\d+(?:,\d*)?\}/.test(pattern.slice(i)))) {
      if (stack.length > 0) stack[stack.length - 1].hasQuantifier = true;
    }
  }
  if (inCharClass || escaped || stack.length > 0) return false;
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

const platformConfig = {
  banner: { active: false, text: "", severity: "info", setAt: null },
  featureFlags: {
    autofill: true,
    resumeBuilder: true,
    coverLetter: true,
    atsChecker: true,
    tracker: true
  },
  rolePresets: Object.assign(Object.create(null), {
    sde: {
      name: "Software Development Engineer",
      keywords: ["software engineering", "data structures", "algorithms", "git", "testing", "system design", "agile", "object-oriented"],
      skills: ["java", "javascript", "python", "c++", "sql", "html", "css"]
    },
    backend: {
      name: "Backend Engineer",
      keywords: ["backend", "api design", "microservices", "databases", "rest", "scalability", "cloud computing", "docker", "security"],
      skills: ["node.js", "express", "sql", "postgresql", "mongodb", "aws", "redis", "python", "go"]
    },
    java: {
      name: "Java Developer",
      keywords: ["java", "jvm", "spring boot", "maven", "gradle", "multithreading", "hibernate", "mvc", "microservices", "unit testing"],
      skills: ["java", "spring", "jpa", "sql", "junit", "git", "hibernate", "docker"]
    },
    marketing: {
      name: "Growth & Marketing Specialist",
      keywords: ["marketing", "analytics", "campaign management", "seo", "sem", "content strategy", "social media", "growth", "conversion"],
      skills: ["google analytics", "seo", "adwords", "hubspot", "crm", "content writing", "email marketing"]
    },
    sales: {
      name: "Sales & Account Executive",
      keywords: ["sales", "business development", "crm", "negotiating", "lead generation", "pipeline management", "customer relationship", "closing"],
      skills: ["salesforce", "crm", "cold calling", "presentation", "negotiation", "hubspot"]
    },
    customer_care: {
      name: "Customer Support Executive",
      keywords: ["customer support", "communication", "ticketing", "troubleshooting", "crm", "query resolution", "escalation", "empathy"],
      skills: ["zendesk", "salesforce", "freshdesk", "live chat", "phone support", "problem solving"]
    },
    default: {
      name: "General Professional",
      keywords: ["professional", "communication", "organization", "problem solving", "management", "leadership", "collaboration"],
      skills: ["office", "excel", "word", "powerpoint", "slack", "zoom"]
    }
  })
};

const accessAuditLog = [];
const apiErrorLog = [];

let platformConfigLoad;
async function ensurePlatformConfigLoaded() {
  if (!platformConfigLoad) {
    platformConfigLoad = Promise.all([
      db.getPlatformConfig("banner"), db.getPlatformConfig("feature_flags"), db.getPlatformConfig("role_presets")
    ]).then(([banner, flags, presets]) => {
      if (banner?.value) platformConfig.banner = { ...platformConfig.banner, ...banner.value };
      if (flags?.value) platformConfig.featureFlags = { ...platformConfig.featureFlags, ...flags.value };
      if (presets?.value && typeof presets.value === "object" && !Array.isArray(presets.value)) {
        const mergedPresets = Object.assign(Object.create(null), platformConfig.rolePresets);
        for (const [k, v] of Object.entries(presets.value)) {
          if (!FORBIDDEN_PROTO_KEYS.has(k) && /^[a-z0-9_]{1,64}$/i.test(k)) {
            mergedPresets[k] = v;
          }
        }
        platformConfig.rolePresets = mergedPresets;
      }
    }).catch(() => { platformConfigLoad = null; });
  }
  return platformConfigLoad;
}

const publicPageKeys = new Set(["home", "features", "pricing"]);
const publicPageFieldLimits = { heading: 100, introduction: 300, title: 90, description: 200 };
const pageWriteQueue = new Map();

function normalizePublicPageDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const fields = Object.entries(publicPageFieldLimits);
  if (!fields.every(([key, max]) => typeof input[key] === "string" && input[key].trim().length <= max)) return null;
  return Object.fromEntries(fields.map(([key]) => [key, input[key].trim()]));
}

function withPublicPageWrite(page, update) {
  const previous = pageWriteQueue.get(page) || Promise.resolve();
  const next = previous.catch(() => {}).then(update);
  pageWriteQueue.set(page, next);
  return next.finally(() => {
    if (pageWriteQueue.get(page) === next) pageWriteQueue.delete(page);
  });
}

const DISCOVERY_FILES = {
  "/api/discovery/llms.txt": "llmsTxt",
  "/api/discovery/llms-full.txt": "llmsFullTxt"
};

async function readDiscoveryConfig() {
  const saved = await db.getPlatformConfig("discovery");
  const readStatic = filename => fs.promises.readFile(path.join(__dirname, "..", "frontend", filename), "utf8")
    .catch(error => { if (error.code === "ENOENT") return ""; throw error; });
  if (saved?.value) return { ...saved.value, revision: saved.updatedAt };
  const [llmsTxt, llmsFullTxt] = await Promise.all([readStatic("llms.txt"), readStatic("llms-full.txt")]);
  return { llmsTxt, llmsFullTxt, revision: null };
}

let cmsCache;
let cmsRead;
let cmsRevision = 0;
function readCmsConfig() {
  if (cmsCache && Date.now() < cmsCache.expiresAt) return Promise.resolve(cmsCache.value);
  if (!cmsRead) {
    const revision = cmsRevision;
    cmsRead = Promise.all([db.getCmsConfig(), db.getPlatformConfig("cms")]).then(([defaults, stored]) => {
      const value = { ...defaults, ...stored?.value };
      if (revision === cmsRevision) cmsCache = { value, expiresAt: Date.now() + 5000 };
      return revision === cmsRevision ? value : cmsCache?.value || value;
    }).finally(() => { cmsRead = null; });
  }
  return cmsRead;
}

function recordToolUsage(tool, isError) {
  if (!toolUsageCounters[tool]) return;
  toolUsageCounters[tool].total++;
  toolUsageCounters[tool].today++;
  toolUsageCounters[tool].week++;
  if (isError) toolUsageCounters[tool].errors++;
}

function logAccessAudit(action, targetUserId, adminId) {
  accessAuditLog.unshift({ action, targetUserId, adminId, timestamp: new Date().toISOString() });
  if (accessAuditLog.length > 200) accessAuditLog.pop();
}

function logApiError(route, status, message) {
  apiErrorLog.unshift({ route, status, message, timestamp: new Date().toISOString() });
  if (apiErrorLog.length > 200) apiErrorLog.pop();
}

// Reset today counter at midnight; week on Sunday
setInterval(() => {
  const now = new Date();
  if (now.getHours() === 0 && now.getMinutes() < 1) {
    Object.values(toolUsageCounters).forEach(c => { c.today = 0; });
    if (now.getDay() === 0) {
      Object.values(toolUsageCounters).forEach(c => { c.week = 0; });
    }
  }
}, 60000).unref();

// ── Constants ──────────────────────────────────────────────────────────────
const MAX_BODY_BYTES = 256 * 1024; // 256 KB — reject bodies larger than this
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes


function redactSensitiveUserData(data) {
  if (!data || typeof data !== "object") return data;
  if (Array.isArray(data)) return data.map(redactSensitiveUserData);
  const copy = { ...data };
  delete copy.passwordHash;
  delete copy.passcodeHash;
  delete copy.password_hash;
  delete copy.passcode_hash;
  delete copy.resetToken;
  delete copy.reset_token;
  delete copy.resetTokenHash;
  delete copy.reset_token_hash;
  delete copy.token;
  delete copy.rawToken;
  for (const key of Object.keys(copy)) {
    if (copy[key] && typeof copy[key] === "object") {
      copy[key] = redactSensitiveUserData(copy[key]);
    }
  }
  return copy;
}

// ── CORS Allowlist ─────────────────────────────────────────────────────────
// Read from env, or fall back to sensible defaults for local dev
const ALLOW_DEV_LOCALHOST = !isProduction;
const allowedExtensionIds = new Set(splitList(process.env.ALLOWED_EXTENSION_IDS ||
  (!isProduction && process.env.ALLOWED_EXTENSION_ID) || "").filter(id => extensionIdPattern.test(id)));
const ALLOWED_ORIGINS = new Set([
  ...(ALLOW_DEV_LOCALHOST ? [
    "http://localhost:3000",
    "http://localhost:8787",
    "http://localhost:5500",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5500"
  ] : []),
  // Production Netlify origin
  "https://jobxapply.netlify.app",
  // Custom overrides from .env
  ...splitList(process.env.ALLOWED_ORIGINS)
]);

function isAllowedOrigin(origin) {
  if (!origin) return true; // Non-browser/server-to-server requests
  if (ALLOWED_ORIGINS.has(origin)) return true;
  // Restrict chrome-extension:// CORS reflection to verified extension IDs
  if (origin.startsWith("chrome-extension://")) {
    return isExactExtensionOrigin(origin) || (!isProduction && !allowedExtensionIds.size &&
      extensionIdPattern.test(origin.slice("chrome-extension://".length)));
  }
  if (!isProduction && origin === "moz-extension://jobxapply_autofill@jobxapply.local") return true;
  // Allow localhost variants only in non-production / explicit dev override (F-31)
  if (ALLOW_DEV_LOCALHOST && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}

function isRateLimited(key, limit, windowMs, trackerMap) {
  const now = Date.now();
  if (!trackerMap.has(key)) {
    boundedMapSet(trackerMap, key, [now]);
    return false;
  }
  const timestamps = trackerMap.get(key).filter(t => now - t < windowMs);
  if (timestamps.length >= limit) {
    boundedMapSet(trackerMap, key, timestamps);
    return true;
  }
  timestamps.push(now);
  boundedMapSet(trackerMap, key, timestamps);
  return false;
}

async function isCriticalRateLimited(bucketKey, limit, windowMs, fallbackMap) {
  if (isRateLimited(bucketKey, limit, windowMs, fallbackMap)) {
    return true;
  }
  if (typeof db.checkDurableRateLimit === "function") {
    const res = await db.checkDurableRateLimit(bucketKey, limit, windowMs);
    if (res && res.limited) return true;
  }
  return false;
}

function getClientIp(req) {
  if (process.env.TRUST_PROXY === "true") {
    const xfwd = req.headers["x-forwarded-for"];
    if (xfwd) {
      const first = xfwd.split(",")[0].trim();
      // Basic IPv4/IPv6 sanity check
      if (/^[\d.:a-fA-F]+$/.test(first)) return first;
    }
  }
  return req.socket?.remoteAddress || "unknown-ip";
}

// ── Account Lockout Helpers ────────────────────────────────────────────────
function recordLoginFailure(email) {
  const key = email.toLowerCase();
  const entry = loginFailures.get(key) || { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    entry.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
  }
  boundedMapSet(loginFailures, key, entry);
}

function isAccountLocked(email) {
  const key = email.toLowerCase();
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (entry.lockedUntil && Date.now() < entry.lockedUntil) return true;
  return false;
}

function clearLoginFailures(email) {
  loginFailures.delete(email.toLowerCase());
}

// ── Body Reader with Size Limit ────────────────────────────────────────────
function readBody(req, maxBytes = MAX_BODY_BYTES) {
  return readRawBody(req, maxBytes).then(bytes => bytes.toString("utf8"));
}

function readRawBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const overflow = () => {
      req.bodyLimitExceeded = true;
      reject(new Error("Request body too large"));
    };
    req.once("error", reject);
    if (Number(req.headers["content-length"]) > maxBytes) return overflow();
    const receive = chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        req.off("data", receive);
        req.pause();
        overflow();
        return;
      }
      chunks.push(chunk);
    };
    req.on("data", receive);
    req.once("end", () => resolve(Buffer.concat(chunks)));
  });
}

function writeCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  } else if (!origin) {
    // Non-browser request — no ACAO header needed
  } else {
    // Blocked origin — do NOT reflect it, never reflect "null"
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Confirm-Delete,X-Audit-Reason");
  res.setHeader("Vary", "Origin");
}

const SUPABASE_VERIFY_URL = `${(process.env.SUPABASE_URL || "https://fbyjrfrejgzcpqtdwudu.supabase.co").replace(/\/+$/, "")}/auth/v1/user`;
const SUPABASE_JWKS_URL = `${(process.env.SUPABASE_URL || "https://fbyjrfrejgzcpqtdwudu.supabase.co").replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`;
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZieWpyZnJlamd6Y3BxdGR3dWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY3ODk0NTIsImV4cCI6MjEwMjM2NTQ1Mn0.L_21DGKOHU4HQ05IY9MqvDwklh2knTkjMObHmDIB0Ic";

const _jwksCache = { keysByKid: new Map(), fetchedAt: 0, lastForceRefreshAt: 0, inFlight: null };

async function getSupabasePublicKeyForKid(kid, expectedAlg) {
  if (!kid || !["RS256", "ES256"].includes(expectedAlg)) return null;
  const now = Date.now();
  const ttlMs = 15 * 60 * 1000;
  let cached = _jwksCache.keysByKid.get(kid);
  const expired = (now - _jwksCache.fetchedAt) > ttlMs;
  const needsRefresh = (!cached && (now - _jwksCache.lastForceRefreshAt) > 60000) || expired;

  if (needsRefresh) {
    if (!cached) _jwksCache.lastForceRefreshAt = now;
    if (!_jwksCache.inFlight) {
      _jwksCache.inFlight = new Promise((resolve) => {
        try {
          const req = https.get(SUPABASE_JWKS_URL, { signal: AbortSignal.timeout(4000) }, (res) => {
            let raw = "";
            res.setEncoding("utf8");
            res.once("error", () => resolve(false));
            res.once("aborted", () => resolve(false));
            res.on("data", (c) => {
              raw += c;
              if (raw.length > 256 * 1024) {
                resolve(false);
                res.destroy();
              }
            });
            res.on("end", () => {
              try {
                if (res.statusCode !== 200) return resolve(false);
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed?.keys)) return resolve(false);
                const nextMap = new Map();
                for (const jwk of parsed.keys.slice(0, 32)) {
                  if (!jwk || !jwk.kid) continue;
                  const jwkAlg = jwk.alg || (jwk.kty === "EC" ? "ES256" : (jwk.kty === "RSA" ? "RS256" : null));
                  if (!["RS256", "ES256"].includes(jwkAlg)) continue;
                  try {
                    const keyObj = crypto.createPublicKey({ key: jwk, format: "jwk" });
                    nextMap.set(String(jwk.kid), { keyObj, alg: jwkAlg });
                  } catch {}
                }
                if (nextMap.size > 0) {
                  _jwksCache.keysByKid = nextMap;
                  _jwksCache.fetchedAt = Date.now();
                }
                resolve(true);
              } catch { resolve(false); }
            });
          });
          req.on("error", () => resolve(false));
        } catch { resolve(false); }
      }).finally(() => { _jwksCache.inFlight = null; });
    }
    await _jwksCache.inFlight;
    cached = _jwksCache.keysByKid.get(kid);
  }
  if (!cached || cached.alg !== expectedAlg) return null;
  return cached;
}

async function verifyJwtLocally(token) {
  const full = jwt.decode(token, { complete: true });
  if (!full || !full.header || !full.payload) return { decoded: null, hardReject: false };
  const alg = String(full.header.alg || "");
  if (!["HS256", "RS256", "ES256"].includes(alg)) {
    return { decoded: null, hardReject: true, reason: "disallowed_alg" };
  }
  if (alg === "HS256") {
    const jwtSecret = process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET || auth.JWT_SECRET;
    try {
      const decoded = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
      return { decoded, hardReject: false };
    } catch (err) {
      if (err && (err.name === "TokenExpiredError" || err.name === "NotBeforeError")) {
        return { decoded: null, hardReject: true, reason: err.name };
      }
      return { decoded: null, hardReject: false, err };
    }
  }
  // Asymmetric RS256 / ES256 via pinned Supabase JWKS
  const keyEntry = await getSupabasePublicKeyForKid(full.header.kid, alg);
  if (!keyEntry) {
    return { decoded: null, hardReject: false };
  }
  try {
    const decoded = jwt.verify(token, keyEntry.keyObj, { algorithms: [keyEntry.alg] });
    return { decoded, hardReject: false };
  } catch (err) {
    return { decoded: null, hardReject: true, reason: err?.name || "jwks_verify_failed" };
  }
}

function verifySupabaseTokenRemote(token) {
  return new Promise((resolve) => {
    try {
      const req = https.get(SUPABASE_VERIFY_URL, {
        headers: {
          "apikey": SUPABASE_ANON_KEY,
          "Authorization": "Bearer " + token
        },
        signal: AbortSignal.timeout(4000)
      }, res => {
        if (res.statusCode !== 200) {
          res.destroy();
          return resolve(null);
        }
        let raw = "";
        res.setEncoding("utf8");
        res.once("error", () => resolve(null));
        res.once("aborted", () => resolve(null));
        res.on("data", c => {
          raw += c;
          if (raw.length > 256 * 1024) {
            resolve(null);
            res.destroy();
          }
        });
        res.on("end", () => {
          try {
            const data = JSON.parse(raw);
            if (res.statusCode === 200 && data && data.id) {
              resolve(data);
            } else {
              resolve(null);
            }
          } catch (e) { resolve(null); }
        });
      });
      req.on("error", () => resolve(null));
    } catch(e) {
      resolve(null);
    }
  });
}

const DEVICE_GET_ROUTES = new Set(["/api/profile", "/api/subscription", "/api/tracker"]);
const DEVICE_POST_ROUTES = new Set([
  "/api/profile", "/api/tracker", "/api/resume/generate",
  "/api/usage/authorize", "/api/usage/complete", "/api/usage/release",
  "/api/usage/autofill/authorize", "/api/usage/autofill/complete", "/api/usage/autofill/release"
]);

async function getRequestUser(req) {
  let token = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim();
  } else if (req.headers.cookie) {
    const match = req.headers.cookie.match(/(?:^|;\s*)token=([^;]+)/);
    if (match) { try { token = decodeURIComponent(match[1]).trim(); } catch { return null; } }
  }
  if (!token) {
    return null;
  }

  if (token.startsWith("jxa_at_")) {
    const path = req.url?.split("?")[0] || "";
    const permitted = req.method === "GET" ? DEVICE_GET_ROUTES.has(path) :
      req.method === "POST" && DEVICE_POST_ROUTES.has(path);
    if (!permitted || authHeader !== `Bearer ${token}` || !isExactExtensionOrigin(req.headers.origin)) return null;
    if (typeof auth.isTokenRevokedAsync === "function") {
      if (await auth.isTokenRevokedAsync(token)) return null;
    } else if (auth.isTokenRevoked && auth.isTokenRevoked(token)) {
      return null;
    }
    try {
      const user = await deviceSessions.authenticate(token, req.headers.origin);
      return user ? { ...user, role: "user", emailVerified: true, deviceSession: true } : null;
    } catch (error) {
      if (isProduction) throw error;
      return null;
    }
  }

  // Check if token has been revoked (SEC-12 / INFRA-01)
  if (typeof auth.isTokenRevokedAsync === "function") {
    if (await auth.isTokenRevokedAsync(token)) return null;
  } else if (auth.isTokenRevoked && auth.isTokenRevoked(token)) {
    return null;
  }

  const EXPECTED_SUPABASE_ISSUER = `${(process.env.SUPABASE_URL || "https://fbyjrfrejgzcpqtdwudu.supabase.co").replace(/\/+$/, "")}/auth/v1`;
  const isAllowedAudience = (aud, expected) => Array.isArray(aud) ? aud.includes(expected) : aud === expected;

  const adminEmailsList = (process.env.ADMIN_EMAILS || (process.env.NODE_ENV === "production" ? "" : "admin@jobxapply.app"))
    .split(",")
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
  const ADMIN_EMAILS = new Set(adminEmailsList);

  // 1. Try local / environment JWT verification first (HS256 or pinned Supabase JWKS RS256/ES256)
  const localVerify = await verifyJwtLocally(token);
  if (localVerify.hardReject) {
    if (localVerify.reason === "disallowed_alg" || localVerify.reason === "jwks_verify_failed") {
      db.recordSecurityEvent({
        eventType: "invalid_jwt_rejected",
        severity: "warning",
        summary: `Rejected JWT during verification (${localVerify.reason})`
      }).catch(() => {});
    }
    return null;
  }
  const decoded = localVerify.decoded;

  if (decoded) {
    if (decoded.role === "anon") return null;
    if (isProduction && (decoded.impersonated === true || decoded.app_metadata?.provider !== "google")) return null;
    if (decoded.impersonated === true) {
      if (decoded.iss && decoded.iss !== "jobxapply") return null;
      if (decoded.aud && !isAllowedAudience(decoded.aud, "jobxapply-impersonation")) return null;
    } else {
      if (decoded.iss && decoded.iss !== EXPECTED_SUPABASE_ISSUER) {
        db.recordSecurityEvent({
          eventType: "invalid_jwt_claims",
          severity: "warning",
          summary: "Rejected JWT with mismatched issuer"
        }).catch(() => {});
        return null;
      }
      if (decoded.aud && !isAllowedAudience(decoded.aud, "authenticated")) {
        db.recordSecurityEvent({
          eventType: "invalid_jwt_claims",
          severity: "warning",
          summary: "Rejected JWT with mismatched audience"
        }).catch(() => {});
        return null;
      }
      if (process.env.NODE_ENV === "production" && process.env.SUPABASE_JWT_SECRET) {
        if (decoded.iss !== EXPECTED_SUPABASE_ISSUER || !isAllowedAudience(decoded.aud, "authenticated")) {
          return null;
        }
      }
    }

    const userId = decoded.sub || decoded.id || decoded.userId;
    const email = decoded.email;
    const name = decoded.user_metadata?.full_name || decoded.name || (email ? email.split("@")[0] : "Operative");
    const isEmailConfirmed = Boolean(
      decoded.email_confirmed_at ||
      decoded.confirmed_at ||
      decoded.app_metadata?.email_confirmed ||
      decoded.email_verified === true ||
      decoded.app_metadata?.provider === "google"
    );
    if (process.env.NODE_ENV === "production" && (!userId || !email || !isEmailConfirmed)) return null;
    const normalizedEmail = (email || "").toLowerCase().trim();
    const isListedAdminEmail = ADMIN_EMAILS.has(normalizedEmail);
    const isAdminEmail = isListedAdminEmail && isEmailConfirmed;
    const isOAuthToken = Boolean(decoded.sub && (decoded.role === "authenticated" || decoded.app_metadata?.provider));
    const allowTestAdminRole = process.env.NODE_ENV !== "production" && !isOAuthToken && isListedAdminEmail && decoded.role === "admin";
    const effectiveRole = (isAdminEmail || allowTestAdminRole) ? "admin" : "user";

    if (userId && await db.isUserDeleted(userId)) {
      return null;
    }
    let user = userId ? await db.getUserById(userId) : null;
    if (!user && email && isEmailConfirmed) {
      user = await db.getUserByEmail(email);
    }
    if (!user && (userId || email)) {
      await db.createUserOnSync({
        id: userId || ("u_" + Math.random().toString(36).substring(2, 15)),
        email: email,
        name: name,
        role: effectiveRole,
        tier: isAdminEmail ? "paid" : "free"
      });
      user = userId ? await db.getUserById(userId) : await db.getUserByEmail(email);
    } else if (isAdminEmail && user && user.email?.toLowerCase() === email.toLowerCase() && user.role !== "admin") {
      await db.updateUserRole(user.id, "admin");
      user.role = "admin";
    }
    if (user) {
      if (user.status === "suspended") return null;
      if (user.sessionRevokedAt && !(Number(decoded.iat) * 1000 >= user.sessionRevokedAt)) {
        return null;
      }
      // A stale DB role or a changed account email cannot authorize admin access or live checkout.
      const sameEmail = Boolean(email) && String(user.email).trim().toLowerCase() === email.trim().toLowerCase();
      user = { ...user, emailVerified: isEmailConfirmed && sameEmail, googleSession: decoded.app_metadata?.provider === "google" };
      const canHoldAdmin = (process.env.NODE_ENV === "production" || isOAuthToken)
        ? (isAdminEmail && sameEmail)
        : (isListedAdminEmail && sameEmail);
      if (user.role === "admin" && !canHoldAdmin) user.role = "user";
      const extVer = typeof req.headers["x-extension-version"] === "string" ? req.headers["x-extension-version"].slice(0, 32) : null;
      const extBrw = typeof req.headers["x-extension-browser"] === "string" ? req.headers["x-extension-browser"].slice(0, 32) : null;
      db.touchUserActivity(user.id, { authMethod: "google", extensionVersion: extVer, extensionBrowser: extBrw }).catch(() => {});
      return user;
    }
    return null;
  }

  // 2. Authoritative Remote Supabase User Verification (for Supabase OAuth tokens where secret is on Supabase servers)
  try {
    const sbUser = await verifySupabaseTokenRemote(token);
    if (sbUser && sbUser.id) {
      if (isProduction && sbUser.app_metadata?.provider !== "google") return null;
      const userId = sbUser.id;
      const email = (sbUser.email || "").toLowerCase().trim();
      const name = sbUser.user_metadata?.full_name || sbUser.user_metadata?.name || (email ? email.split("@")[0] : "Candidate");
      const isEmailConfirmed = Boolean(sbUser.email_confirmed_at || sbUser.confirmed_at);
      if (process.env.NODE_ENV === "production" && (!email || !isEmailConfirmed)) return null;
      const isAdminEmail = ADMIN_EMAILS.has(email) && isEmailConfirmed;
      const effectiveRole = isAdminEmail ? "admin" : "user";

      if (userId && await db.isUserDeleted(userId)) {
        return null;
      }
      let user = await db.getUserById(userId);
      if (!user && email && isEmailConfirmed) {
        user = await db.getUserByEmail(email);
      }
      if (!user && (userId || email)) {
        await db.createUserOnSync({
          id: userId,
          email: email,
          name: name,
          role: effectiveRole,
          tier: isAdminEmail ? "paid" : "free"
        });
        user = await db.getUserById(userId);
      } else if (isAdminEmail && user && user.email?.toLowerCase() === email.toLowerCase() && user.role !== "admin") {
        await db.updateUserRole(user.id, "admin");
        user.role = "admin";
      }
      if (user) {
        if (user.status === "suspended") return null;
        if (user.sessionRevokedAt && !(Number(jwt.decode(token)?.iat) * 1000 >= user.sessionRevokedAt)) {
          return null;
        }
        // A stale DB role or a changed account email cannot authorize admin access or live checkout.
        const sameEmail = Boolean(email) && String(user.email).trim().toLowerCase() === email.trim().toLowerCase();
        user = { ...user, emailVerified: isEmailConfirmed && sameEmail, googleSession: sbUser.app_metadata?.provider === "google" };
        if (user.role === "admin" && (!isAdminEmail || !sameEmail)) user.role = "user";
        const extVer = typeof req.headers["x-extension-version"] === "string" ? req.headers["x-extension-version"].slice(0, 32) : null;
        const extBrw = typeof req.headers["x-extension-browser"] === "string" ? req.headers["x-extension-browser"].slice(0, 32) : null;
        db.touchUserActivity(user.id, { authMethod: "google", extensionVersion: extVer, extensionBrowser: extBrw }).catch(() => {});
        return user;
      }
    }
  } catch (err) {
    // Remote verification fallback failed
  }

  // 3. Legacy / local custom JWT check
  const decodedLocal = auth.verifyToken(req);
  if (decodedLocal) {
    const localId = decodedLocal.id || decodedLocal.userId;
    if (localId) {
      const localUser = await db.getUserById(localId);
      if (localUser) {
        if (localUser.status === "suspended") return null;
        if (localUser.sessionRevokedAt && !(Number(decodedLocal.iat) * 1000 >= localUser.sessionRevokedAt)) return null;
        if (process.env.NODE_ENV === "production" && localUser.role === "admin") return null;
        if (localUser.role === "admin" && !ADMIN_EMAILS.has(String(localUser.email || "").toLowerCase().trim())) {
          localUser.role = "user";
        }
        localUser.emailVerified = Boolean(decodedLocal.emailVerified && decodedLocal.email === localUser.email);
        return localUser;
      }
    }
  }


  return null;
}

function sendJson(res, code, payload) {
  if (res.req.bodyLimitExceeded) {
    code = 413;
    payload = { ok: false, error: "Request body too large." };
    res.setHeader("Connection", "close");
  } else if (isProduction && code === 500) {
    payload = { ok: false, error: "Service error. Please try again." };
  }
  if (code === 429 && !res.hasHeader("Retry-After")) res.setHeader("Retry-After", /hour/i.test(payload.error || "") ? "3600" : "60");
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": "frame-ancestors 'none'"
  };
  const currentOrigin = res.getHeader("Access-Control-Allow-Origin");
  if (currentOrigin) {
    headers["Access-Control-Allow-Origin"] = currentOrigin;
    headers["Access-Control-Allow-Methods"] = res.getHeader("Access-Control-Allow-Methods") || "GET,POST,PUT,DELETE,OPTIONS";
    headers["Access-Control-Allow-Headers"] = res.getHeader("Access-Control-Allow-Headers") || "Content-Type,Authorization";
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  res.writeHead(code, headers);
  res.end(JSON.stringify(payload));
}

function sendHtml(res, code, html) {
  res.writeHead(code, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(html);
}

function broadcast(userId, dataPayload, eventName = "profile") {
  const message = `event: ${eventName}\nid: ${dataPayload.version || Date.now()}\ndata: ${JSON.stringify(dataPayload)}\n\n`;
  for (const client of clients) {
    if (client.userId === userId) {
      try {
        client.res.write(message);
      } catch (e) {
        console.error("SSE write failed, removing client");
        clients.delete(client);
      }
    }
  }
}

function broadcastMaps(maps) {
  const message = `event: maps\nid: ${maps.version || 0}\ndata: ${JSON.stringify(maps)}\n\n`;
  for (const client of clients) {
    try {
      client.res.write(message);
    } catch (e) {
      clients.delete(client);
    }
  }
}

function sanitizeAnalyticsMetadata(raw, depth = 0) {
  if (!raw || typeof raw !== "object" || depth > 2) return {};
  const clean = {};
  for (const k of Object.keys(raw).slice(0, 10)) {
    if (/email|name|phone|password|token|resume|answer|secret|card|cvv|pin|passcode/i.test(k)) continue;
    const v = raw[k];
    if (typeof v === "string") {
      clean[k] = v.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]").slice(0, 120);
    } else if (typeof v === "number" || typeof v === "boolean") {
      clean[k] = v;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      clean[k] = sanitizeAnalyticsMetadata(v, depth + 1);
    }
  }
  return clean;
}

// Cache only a rate-limit bucket, never authorization. Each request still checks revocation.
const knownBuckets = new Map();
function requestBucket(req) {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return null;
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const hit = knownBuckets.get(hash);
  if (hit && hit.until > Date.now()) return hit.key;
  req.bucketHash = hash;
  try {
    const claims = jwt.verify(token, process.env.SUPABASE_JWT_SECRET || process.env.JWT_SECRET || auth.JWT_SECRET, { algorithms: ["HS256"] });
    if (claims.role !== "anon" && claims.sub && claims.exp) return "account:" + claims.sub;
  } catch { /* Remote tokens share the anonymous budget until verified. */ }
  return null;
}

// Smooth bursts into the ten-connection database pool. Health and payment callbacks
// must remain available while the profile and rendering queue is full.
const workQueue = [];
let activeWork = 0;
async function runWorkspaceRequest(req, res) {
  if (activeWork >= 20) {
    if (workQueue.length >= 250) {
      res.setHeader("Retry-After", "5");
      return sendJson(res, 503, { ok: false, error: "Workspace busy. Please retry shortly." });
    }
    const admitted = await new Promise(resolve => {
      const settle = admitted => {
        clearTimeout(timer);
        res.off("close", cancel);
        resolve(admitted);
      };
      const enter = () => settle(true);
      const cancel = () => {
        const index = workQueue.indexOf(enter);
        if (index !== -1) workQueue.splice(index, 1);
        settle(false);
      };
      const timer = setTimeout(cancel, 15000);
      res.once("close", cancel);
      workQueue.push(enter);
    });
    if (!admitted) {
      if (res.destroyed) return;
      res.setHeader("Retry-After", "5");
      return sendJson(res, 503, { ok: false, error: "Workspace busy. Please retry shortly." });
    }
  } else activeWork++;
  try {
    if (!res.destroyed) await routeRequest(req, res);
  } finally {
    const next = workQueue.shift();
    if (next) next();
    else activeWork--;
  }
}

function isExactExtensionOrigin(origin) {
  return typeof origin === "string" && origin.startsWith("chrome-extension://") &&
    allowedExtensionIds.has(origin.slice("chrome-extension://".length));
}

const deviceSessions = require("./extension-device-sessions").createDeviceSessions(db);
const pairing = require("./extension-pairing").createPostgresPairingStore(db, process.env.EXTENSION_PAIRING_KEY);

let shuttingDown = false;
let pendingApiRequests = 0;
let telemetryFlush = null;
function flushApiTelemetry() {
  if (telemetryFlush || !pendingApiRequests || (isProduction && !db.isPgAvailable())) return telemetryFlush;
  const count = pendingApiRequests;
  pendingApiRequests = 0;
  telemetryFlush = db.recordTelemetryHit("apiRequests", count).catch(() => {
    if (isProduction) console.warn(JSON.stringify({ event: "api_telemetry_flush_failed" }));
  }).finally(() => { telemetryFlush = null; });
  return telemetryFlush;
}

const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
eventLoopDelay.enable();
let requestCounters = {};
function observeRequest(req, res) {
  const route = req.url.split("?", 1)[0];
  const group = route.startsWith("/api/extension/") ? "extension" :
    route.startsWith("/api/marketing/") ? "marketing" :
    route.startsWith("/api/auth/") ? "auth" :
    /^\/api\/(payment|checkout|create-order|verify-payment)/.test(route) ? "payment" : "http";
  const start = performance.now();
  res.once("finish", () => {
    const counter = requestCounters[group] ||= { total: 0, rejected: 0, errors: 0, rateLimited: 0, latencyMs: 0, maxLatencyMs: 0 };
    const ms = performance.now() - start;
    counter.total++;
    counter.rejected += Number(res.statusCode >= 400 && res.statusCode < 500);
    counter.errors += Number(res.statusCode >= 500);
    counter.rateLimited += Number(res.statusCode === 429);
    counter.latencyMs += ms;
    counter.maxLatencyMs = Math.max(counter.maxLatencyMs, ms);
  });
}

const server = http.createServer({ headersTimeout: 10000, requestTimeout: 20000, connectionsCheckingInterval: 1000 }, (req, res) => {
  observeRequest(req, res);
  handleRequest(req, res).catch(() => {
    if (!res.headersSent) sendJson(res, 503, { ok: false, error: "Service temporarily unavailable. Please retry." });
    else if (!res.writableEnded) res.end();
  });
});

async function handleRequest(req, res) {
  writeCorsHeaders(req, res);
  const rawHost = req.headers.host;
  if (rawHost !== undefined) {
    if (typeof rawHost !== "string" || !rawHost.trim() || /[\s\\/@]/.test(rawHost)) {
      return sendJson(res, 400, { ok: false, error: "Bad request: malformed Host or URL" });
    }
  }
  try {
    new URL(req.url || "/", `http://${rawHost || "localhost"}`);
  } catch {
    return sendJson(res, 400, { ok: false, error: "Bad request: malformed Host or URL" });
  }
  const route = req.url.split("?", 1)[0];
  if (["GET", "HEAD"].includes(req.method)) {
    if (route === "/" || route === "/livez") return sendJson(res, 200, { ok: true, status: "alive" });
    if (["/health", "/api/health", "/readyz"].includes(route)) {
      const ready = !shuttingDown && (!isProduction || db.isPgAvailable());
      return sendJson(res, ready ? 200 : 503, { ok: ready, status: ready ? "healthy" : "unhealthy", timestamp: Date.now() });
    }
  }
  if (shuttingDown) return sendJson(res, 503, { ok: false, error: "Service restarting. Please retry shortly." });

  // Preflight must not consume rate-limit quota
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const clientIp = getClientIp(req);

  const bucket = requestBucket(req);
  if (isRateLimited(bucket || clientIp + ":global", 120, 60000, bucket ? userRateLimits : ipRateLimits)) {
    sendJson(res, 429, { ok: false, error: "Too many requests. Please slow down." });
    return;
  }

  if (route.startsWith("/api/")) pendingApiRequests = Math.min(pendingApiRequests + 1, 1000000);

  if (/^\/api\/(?:profile|legal\/accept|resume\/generate|resume\/normalize|ats\/analyze|cover-letter\/generate)(?:\?|$)/.test(req.url)) {
    return runWorkspaceRequest(req, res);
  }
  return routeRequest(req, res);
}

async function routeRequest(req, res) {
  const clientIp = getClientIp(req);

  // Parse URL safely (F-12: prevent uncaught TypeError crash on malformed Host/URL)
  let urlObj;
  try {
    urlObj = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch (urlErr) {
    sendJson(res, 400, { ok: false, error: "Bad request: malformed Host or URL" });
    return;
  }

  if (req.method === "POST" && urlObj.pathname === "/api/extension/session/read") {
    if (!isExactExtensionOrigin(req.headers.origin) || !req.headers.authorization?.startsWith("Bearer jxa_at_")) {
      return sendJson(res, 403, { error: "Unsupported extension origin or credential" });
    }
    const resource = urlObj.searchParams.get("resource");
    const target = "/api/" + resource;
    if (!DEVICE_GET_ROUTES.has(target)) return sendJson(res, 403, { error: "Unsupported device read" });
    req.method = "GET";
    req.url = target;
    urlObj = new URL(target, "http://localhost");
    if (target === "/api/profile") return runWorkspaceRequest(req, res);
  }

  const discoveryKey = Object.hasOwn(DISCOVERY_FILES, urlObj.pathname) && DISCOVERY_FILES[urlObj.pathname];
  if (discoveryKey && (req.method === "GET" || req.method === "HEAD")) {
    try {
      const discovery = await readDiscoveryConfig();
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=60",
        "X-Content-Type-Options": "nosniff"
      });
      res.end(req.method === "HEAD" ? undefined : discovery[discoveryKey]);
    } catch {
      sendJson(res, 503, { ok: false, error: "Discovery content is unavailable." });
    }
    return;
  }

  if (req.method === "GET" && urlObj.pathname === "/api/public-page") {
    const page = urlObj.searchParams.get("page");
    if (!publicPageKeys.has(page)) return sendJson(res, 404, { ok: false, error: "Unknown public page." });
    try {
      const saved = await db.getPlatformConfig(`public_page_${page}`);
      return sendJson(res, 200, { ok: true, content: saved?.value?.published || null });
    } catch {
      return sendJson(res, 503, { ok: false, error: "Public page settings are unavailable." });
    }
  }

  // Emergency Maintenance Mode Lockdown Check
  // Allow health checks, CMS config read, and admin authentication/APIs
  const isAdminRoute = urlObj.pathname.startsWith("/api/admin/");
  const cmsConfig = isAdminRoute ? null : await readCmsConfig();
  if (cmsConfig && cmsConfig.maintenance && cmsConfig.maintenance.active) {
    const isExempt = 
      urlObj.pathname === "/api/cms" ||
      urlObj.pathname === "/api/payment/webhook" ||
      urlObj.pathname === "/api/marketing/resend-webhook" ||
      urlObj.pathname === "/api/marketing/unsubscribe" ||
      (req.method === "POST" && urlObj.pathname === "/api/marketing/consent") ||
      urlObj.pathname === "/api/admin/login" ||
      urlObj.pathname.startsWith("/api/admin");

    if (!isExempt) {
      // If user provided a token, check if they are an admin (F-13: use getRequestUser)
      const user = await getRequestUser(req);
      const isAdminUser = Boolean(user && user.role === "admin");

      if (!isAdminUser) {
        sendJson(res, 503, {
          ok: false,
          maintenance: true,
          error: cmsConfig.maintenance.message || "Platform is currently under emergency maintenance. Please check back shortly."
        });
        return;
      }
    }
  }


  // GET /api/admin/banner -- public, read by user dashboard to display announcements
  if (req.method === "GET" && urlObj.pathname === "/api/admin/banner") {
    await ensurePlatformConfigLoaded();
    sendJson(res, 200, { ok: true, banner: platformConfig.banner });
    return;
  }

  // GET /api/admin/features -- public, read by frontend to show/hide tools
  if (req.method === "GET" && urlObj.pathname === "/api/admin/features") {
    await ensurePlatformConfigLoaded();
    sendJson(res, 200, { ok: true, features: platformConfig.featureFlags });
    return;
  }

  // GET /api/cms -- public site configuration and dynamic hero copy
  if (req.method === "GET" && urlObj.pathname === "/api/cms") {
    const cms = await readCmsConfig();
    sendJson(res, 200, { ok: true, cms });
    return;
  }

  // GET /api/plans -- public authoritative plan catalog
  if (req.method === "GET" && urlObj.pathname === "/api/plans") {
    sendJson(res, 200, planCatalog.getPublicPlansPayload());
    return;
  }

  // GET /api/legal/config -- public legal versions, age policy & operator disclosure status
  if (req.method === "GET" && urlObj.pathname === "/api/legal/config") {
    sendJson(res, 200, legalConfig.getPublicLegalConfig());
    return;
  }

  // POST Telemetry Hit
  if (req.method === "POST" && urlObj.pathname === "/api/telemetry/hit") {
    // Limit telemetry hits to 30 per minute per IP to prevent storage & memory flooding
    if (isRateLimited(clientIp + ":telemetry", 30, 60000, ipRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Too many telemetry requests." });
      return;
    }
    // HIGH-5: Whitelist metric names to prevent pollution of telemetry table
    const ALLOWED_METRICS = new Set(["pageViews", "apiRequests", "atsScans", "resumeBuilds", "coverLetters", "extensionDownloads", "autofillHits"]);
    try {
      const body = await readBody(req, 4096); // 4KB limit for this tiny payload
      const incoming = JSON.parse(body || "{}");
      const metric = incoming.metric;
      if (!metric || !ALLOWED_METRICS.has(metric)) {
        return sendJson(res, 400, { ok: false, error: "Invalid metric name" });
      }
      await db.recordTelemetryHit(metric);
      if (metric === "resumeBuilds") recordToolUsage("resumeBuilder");
      if (metric === "coverLetters") recordToolUsage("coverLetter");
      if (metric === "atsScans") recordToolUsage("atsChecker");
      if (metric === "autofillHits") recordToolUsage("autofill");
      sendJson(res, 200, { ok: true });
    } catch (e) {
      sendJson(res, e.message === "Request body too large" ? 413 : 400, { ok: false, error: "Bad request" });
    }
    return;
  }

  // POST /api/payment/webhook (Public Razorpay Webhook - Raw Body Signature Verified)
  if (req.method === "POST" && urlObj.pathname === "/api/payment/webhook") {
    let rawBodyBuffer;
    try {
      rawBodyBuffer = await readRawBody(req, 256 * 1024);
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Webhook payload too large" });
    }
    try {
      const result = await paymentService.handleWebhook({
        rawBodyBuffer,
        signatureHeader: req.headers["x-razorpay-signature"],
        eventIdHeader: req.headers["x-razorpay-event-id"],
      rzpClient: !isProduction && global.__RAZORPAY_TEST_CLIENT__ || null
      });
      console.log(JSON.stringify({ event: "payment_webhook", outcome: result.duplicate ? "duplicate" : (result.ignored ? "ignored" : "processed") }));
      return sendJson(res, 200, result);
    } catch (err) {
      const code = err.statusCode || 500;
      console.warn(JSON.stringify({ event: "payment_webhook_failure", status: code }));
      if (code === 400 || code === 401 || code === 403 || code >= 500) {
        db.recordSecurityEvent({
          eventType: "webhook_failure",
          severity: code >= 500 ? "high" : "warning",
          summary: `Webhook error status=${code}`
        }).catch(() => {});
      }
      return sendJson(res, code, { ok: false, error: err.message || "Webhook processing failed" });
    }
  }

  // Static Health check (minimal public status; no internal diagnostics)
  if ((req.method === "GET" || req.method === "HEAD") && urlObj.pathname === "/api/status") {
    const pHealth = validatePaymentEnv();
    sendJson(res, 200, {
      ok: true,
      status: "online",
      version: "1.2.0",
      paymentHealth: {
        configured: pHealth.configured,
        webhookConfigured: pHealth.webhookConfigured,
        environment: pHealth.environment,
        pgPersistence: db.isPgAvailable()
      }
    });
    return;
  }

  // POST /api/auth/logout -- revokes presented token and clears session (SEC-12 / SEC-02 / INFRA-01)
  // Positioned before generic PG gate so browser cookie clears even if PG revocation cannot persist, returning honest 503.
  if (req.method === "POST" && urlObj.pathname === "/api/auth/logout") {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    } else if (req.headers.cookie) {
      const match = req.headers.cookie.match(/(?:^|;\s*)token=([^;]+)/);
      if (match) { try { token = decodeURIComponent(match[1]).trim(); } catch { token = null; } }
    }
    const isSecureCookie = process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https";
    res.setHeader("Set-Cookie", `token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict${isSecureCookie ? "; Secure" : ""}`);

    const isDeviceToken = Boolean(token && token.startsWith("jxa_at_"));
    const logoutUser = token && !isDeviceToken ? await getRequestUser(req).catch(() => null) : null;
    const googleSessionId = logoutUser?.googleSession && jwt.decode(token)?.session_id;
    let tokenRevoked = !token;
    if (isDeviceToken) {
      let deviceDbRevoked = true;
      try {
        await deviceSessions.revokeAccessToken(token);
      } catch {
        deviceDbRevoked = false;
      }
      if (typeof auth.revokeToken === "function") {
        auth.revokeToken(token);
      }
      let hashRecorded = true;
      if (typeof db.recordRevokedToken === "function") {
        const expMs = Date.now() + 15 * 60 * 1000;
        const hash = crypto.createHash("sha256").update(token).digest("hex");
        hashRecorded = Boolean(await db.recordRevokedToken(hash, expMs));
      }
      tokenRevoked = deviceDbRevoked && hashRecorded;
    } else if (token && typeof auth.revokeToken === "function") {
      auth.revokeToken(token);
      if (typeof db.recordRevokedToken === "function") {
        const dec = jwt.decode(token);
        const expMs = (dec && typeof dec.exp === "number") ? dec.exp * 1000 : Date.now() + 7 * 24 * 60 * 60 * 1000;
        const hash = crypto.createHash("sha256").update(token).digest("hex");
        tokenRevoked = Boolean(await db.recordRevokedToken(hash, expMs));
      } else {
        tokenRevoked = true;
      }
    }
    if (googleSessionId && logoutUser?.id) {
      try {
        await db.revokeExtensionDevicesForGoogleSession(logoutUser.id, googleSessionId);
      } catch {
        tokenRevoked = false;
      }
    }
    if (token && !tokenRevoked) {
      return sendJson(res, 503, {
        ok: false,
        browserSessionCleared: true,
        tokenRevoked: false,
        code: "REVOCATION_PERSISTENCE_FAILED",
        error: "Browser session cleared locally, but credential revocation could not be persisted. Retry shortly."
      });
    }
    sendJson(res, 200, {
      ok: true,
      browserSessionCleared: true,
      tokenRevoked,
      message: "Logged out successfully"
    });
    return;
  }

  // F-04: Production fail-closed guard — never fall back to JSON/in-memory stores when PG is unavailable
  if (process.env.NODE_ENV === "production" && !db.isPgAvailable() && urlObj.pathname.startsWith("/api/")) {
    sendJson(res, 503, { ok: false, code: "DB_UNAVAILABLE", error: "Service temporarily unavailable. Please try again shortly." });
    return;
  }

  // GET /api/ats/check-limit (Check anonymous scan limit)
  if (req.method === "GET" && urlObj.pathname === "/api/ats/check-limit") {
    const lastScan = anonAtsScans.get(clientIp);
    const dayMs = 24 * 60 * 60 * 1000;
    const isLimited = lastScan && (Date.now() - lastScan < dayMs);
    sendJson(res, 200, { ok: true, allowed: !isLimited, remaining: isLimited ? 0 : 1 });
    return;
  }

  // POST /api/ats/record-scan (Record anonymous scan)
  if (req.method === "POST" && urlObj.pathname === "/api/ats/record-scan") {
    if (isRateLimited(clientIp + ":ats-record", 10, 3600000, ipRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Too many scan recording requests. Please wait." });
      return;
    }
    anonAtsScans.set(clientIp, Date.now());
    if (anonAtsScans.size > MAP_MAX_SIZE) anonAtsScans.delete(anonAtsScans.keys().next().value);
    sendJson(res, 200, { ok: true });
    return;
  }

  // Authentication routes
  // Legacy password endpoints (already disabled; durable rate limit prevents flood across restarts)
  if (req.method === "POST" && (urlObj.pathname === "/api/auth/register" || urlObj.pathname === "/api/auth/login" || urlObj.pathname === "/api/auth/forgot-password" || urlObj.pathname === "/api/auth/reset-password")) {
    if (await isCriticalRateLimited(clientIp + ":auth", 10, 60000, ipRateLimits)) {
      writeCorsHeaders(req, res);
      sendJson(res, 429, { ok: false, error: "Too many authentication attempts. Please wait a minute." });
      return;
    }
    sendJson(res, 410, { ok: false, error: "Password-based authentication is disabled. Please continue with Google." });
    return;
  }

  // Legacy password-based admin login is disabled in favor of Google-only OAuth + ADMIN_EMAILS
  if (req.method === "POST" && urlObj.pathname === "/api/admin/login") {
    if (await isCriticalRateLimited(clientIp + ":admin-login", 10, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many admin login attempts. Please wait a minute." });
    }
    let attemptedEmail = "";
    try {
      const body = await readBody(req, 4096);
      const parsed = JSON.parse(body || "{}");
      if (parsed && typeof parsed.email === "string") {
        attemptedEmail = parsed.email.trim().toLowerCase().slice(0, 255);
      }
    } catch (e) {
      if (e.message === "Request body too large") {
        return sendJson(res, 413, { ok: false, error: "Request body too large" });
      }
    }
    if (attemptedEmail && await isCriticalRateLimited(`admin-login:${attemptedEmail}`, 10, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many admin login attempts. Please wait a minute." });
    }
    db.recordSecurityEvent({
      eventType: "legacy_admin_login_attempt",
      severity: "warning",
      summary: "Blocked attempt to use disabled password-based /api/admin/login"
    }).catch(() => {});
    sendJson(res, 410, {
      ok: false,
      error: "Password-based admin authentication is disabled. Sign in with your authorized Google account."
    });
    return;
  }

  // Public Jobs Proxy Search
  if (req.method === "GET" && urlObj.pathname === "/api/jobs/search") {
    await handleJobsSearch(req, res, urlObj);
    return;
  }

  // Public extension download (handles both HEAD check and GET download)
  if ((req.method === "GET" || req.method === "HEAD") && urlObj.pathname === "/api/extension/download") {
    const zipPath = path.join(__dirname, "jobxapply-extension.zip");
    if (fs.existsSync(zipPath)) {
      res.writeHead(200, {
        "Content-Type": "application/zip",
        "Content-Disposition": "attachment; filename=jobxapply-extension.zip"
      });
      if (req.method === "GET") {
        fs.createReadStream(zipPath).pipe(res);
      } else {
        res.end();
      }
    } else {
      sendJson(res, 404, { ok: false, error: "Extension zip package not found" });
    }
    return;
  }

  // Public portal maps view (merges published PostgreSQL portal configs over static baseline)
  if (req.method === "GET" && urlObj.pathname === "/api/maps") {
    try {
      const dbPortals = await db.getPortalConfigs();
      if (dbPortals && dbPortals.length > 0) {
        const merged = { ...portalMaps, maps: { ...(portalMaps.maps || {}) } };
        for (const p of dbPortals) {
          if (!p || !p.portalKey || FORBIDDEN_PROTO_KEYS.has(p.portalKey)) continue;
          if (p.enabled === false) {
            delete merged.maps[p.portalKey];
          } else if (p.publishedFields && Object.keys(p.publishedFields).length > 0) {
            merged.maps[p.portalKey] = p.publishedFields;
          }
        }
        return sendJson(res, 200, merged);
      }
    } catch (_) {}
    sendJson(res, 200, portalMaps);
    return;
  }

  // Public broken field report submission — HIGH-4: Validate, sanitize, and rate-limit
  if (req.method === "POST" && urlObj.pathname === "/api/report") {
    if (isRateLimited(clientIp + ":report", 5, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many report submissions. Please wait a minute." });
    }
    try {
      const body = await readBody(req, 8192); // 8KB limit for reports
      const payload = JSON.parse(body || "{}");
      const turnstile = await verifyTurnstileToken(payload.turnstileToken, clientIp);
      if (!turnstile.ok) {
        return sendJson(res, 403, { ok: false, error: turnstile.error });
      }
      // Validate required fields and enforce max lengths
      const portal = typeof payload.portal === "string" ? payload.portal.slice(0, 128).trim() : null;
      const field = typeof payload.field === "string" ? payload.field.slice(0, 128).trim() : null;
      if (!portal || !field) {
        return sendJson(res, 400, { ok: false, error: "portal and field are required" });
      }
      const sanitized = {
        portal,
        field,
        selectorTried: typeof payload.selectorTried === "string" ? payload.selectorTried.slice(0, 512) : "",
        reporterEmail: typeof payload.reporterEmail === "string"
          ? (payload.reporterEmail.replace(/[\r\n\x00-\x1f\x7f]/g, "").trim().slice(0, 255) || "anonymous")
          : "anonymous"
      };
      const entry = await db.createReport(sanitized);
      logAdminActivity(`Broken field report filed for ${sanitized.portal} - ${sanitized.field}`);
      emailService.sendSupportNotification({
        category: "report",
        subject: `${sanitized.portal} / ${sanitized.field}`,
        message: sanitized.selectorTried || "(no details)",
        reporterEmail: sanitized.reporterEmail,
        referenceId: entry.id
      }).catch(() => {});
      sendJson(res, 200, { ok: true, report: entry });
    } catch (e) {
      sendJson(res, e.message === "Request body too large" ? 413 : 400, { ok: false, error: "Bad request" });
    }
    return;
  }

  // POST /api/feedback — Rich user Help & Feedback submission with screenshot uploads
  if (req.method === "POST" && urlObj.pathname === "/api/feedback") {
    if (isRateLimited(clientIp + ":feedback", 10, 600000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many feedback submissions. Please wait a few minutes." });
    }
    const ALLOWED_CATEGORIES = new Set([
      "bug", "autofill_issue", "payment_billing", "ui_ux", "account_sync", "feature_request", "other"
    ]);
    try {
      const body = await readBody(req, 8 * 1024 * 1024); // 8MB max for up to 4 screenshots
      const payload = JSON.parse(body || "{}");
      const reqUser = await getRequestUser(req).catch(() => null);

      const category = String(payload.category || "other").trim().toLowerCase();
      if (!ALLOWED_CATEGORIES.has(category)) {
        return sendJson(res, 400, { ok: false, error: "Invalid feedback category." });
      }
      const subject = typeof payload.subject === "string" ? payload.subject.trim().slice(0, 200) : "";
      const message = typeof payload.message === "string" ? payload.message.trim().slice(0, 5000) : "";
      if (subject.length < 3 || message.length < 5) {
        return sendJson(res, 400, { ok: false, error: "Subject (min 3 chars) and message (min 5 chars) are required." });
      }

      const rawScreenshots = Array.isArray(payload.screenshots) ? payload.screenshots : [];
      if (rawScreenshots.length > 4) {
        return sendJson(res, 400, { ok: false, error: "Maximum 4 screenshots allowed per submission." });
      }
      const screenshots = [];
      for (const item of rawScreenshots) {
        if (!item || typeof item.dataUrl !== "string") {
          return sendJson(res, 400, { ok: false, error: "Invalid screenshot payload." });
        }
        const m = item.dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
        if (!m) {
          return sendJson(res, 400, { ok: false, error: "Screenshots must be PNG, JPEG, or WebP images." });
        }
        const rawB64 = m[2];
        const decodedBytes = Math.floor((rawB64.length * 3) / 4);
        if (decodedBytes > 1.5 * 1024 * 1024) {
          return sendJson(res, 400, { ok: false, error: "Each screenshot must be 1.5 MB or smaller." });
        }
        // Magic-byte validation: decode first few bytes and verify image header
        try {
          const headerB64 = rawB64.slice(0, 16);
          const headerBuf = Buffer.from(headerB64, "base64");
          const isPng = headerBuf[0] === 0x89 && headerBuf[1] === 0x50 && headerBuf[2] === 0x4E && headerBuf[3] === 0x47;
          const isJpeg = headerBuf[0] === 0xFF && headerBuf[1] === 0xD8;
          const isWebp = headerBuf[8] === 0x57 && headerBuf[9] === 0x45 && headerBuf[10] === 0x42 && headerBuf[11] === 0x50;
          if (!isPng && !isJpeg && !isWebp) {
            return sendJson(res, 400, { ok: false, error: "Screenshot file content does not match declared image type." });
          }
        } catch (_) {
          return sendJson(res, 400, { ok: false, error: "Could not validate screenshot image data." });
        }
        screenshots.push({
          name: typeof item.name === "string" ? item.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) : `screenshot_${screenshots.length + 1}.png`,
          mimeType: m[1],
          sizeBytes: decodedBytes,
          dataUrl: item.dataUrl
        });
      }

      const reporterEmail = (typeof payload.reporterEmail === "string" && payload.reporterEmail.trim())
        ? payload.reporterEmail.replace(/[\r\n\x00-\x1f\x7f]/g, "").trim().slice(0, 255)
        : (reqUser && reqUser.email ? String(reqUser.email).replace(/[\r\n\x00-\x1f\x7f]/g, "").trim().slice(0, 255) : "");
      if (reporterEmail && !/^[^\s@<>,;:"'\\]+@[^\s@<>,;:"'\\]+\.[^\s@<>,;:"'\\]{2,}$/.test(reporterEmail)) {
        return sendJson(res, 400, { ok: false, error: "Invalid reporter email address." });
      }
      const reporterName = (typeof payload.reporterName === "string" && payload.reporterName.trim())
        ? payload.reporterName.replace(/[\r\n\x00-\x1f\x7f]/g, " ").trim().slice(0, 255)
        : (reqUser && reqUser.name ? reqUser.name : "");

      let cleanMetadata = {};
      if (payload.metadata !== undefined && payload.metadata !== null) {
        if (typeof payload.metadata !== "object" || Array.isArray(payload.metadata) ||
            (Object.getPrototypeOf(payload.metadata) !== Object.prototype && Object.getPrototypeOf(payload.metadata) !== null)) {
          return sendJson(res, 400, { ok: false, error: "Feedback metadata must be a plain object." });
        }
        const metaKeys = Object.keys(payload.metadata);
        if (metaKeys.length > 20 || JSON.stringify(payload.metadata).length > 2048) {
          return sendJson(res, 400, { ok: false, error: "Feedback metadata exceeds allowed bounds." });
        }
        cleanMetadata = Object.create(null);
        for (const k of metaKeys) {
          if (FORBIDDEN_PROTO_KEYS.has(k) || !/^[A-Za-z0-9_.-]{1,40}$/.test(k)) {
            return sendJson(res, 400, { ok: false, error: "Invalid feedback metadata key." });
          }
          const v = payload.metadata[k];
          if (typeof v === "string") {
            cleanMetadata[k] = v.replace(/[\r\n\x00-\x1f\x7f]+/g, " ").trim().slice(0, 256);
          } else if ((typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean" || v === null) {
            cleanMetadata[k] = v;
          } else {
            return sendJson(res, 400, { ok: false, error: "Feedback metadata values must be primitives." });
          }
        }
      }

      const fb = await db.createFeedback({
        userId: reqUser ? reqUser.id : null,
        reporterName,
        reporterEmail,
        category,
        subject,
        message,
        pageUrl: typeof payload.pageUrl === "string" ? payload.pageUrl.slice(0, 512) : "",
        screenshots,
        metadata: cleanMetadata
      });

      logAdminActivity(`Feedback submitted (${fb.category}) by ${fb.reporterEmail || "anonymous"} [${fb.id}]`);
      emailService.sendSupportNotification({
        category: fb.category,
        subject: fb.subject,
        message: fb.message,
        reporterEmail: fb.reporterEmail,
        referenceId: fb.id
      }).catch(() => {});
      return sendJson(res, 201, { ok: true, id: fb.id, status: fb.status, createdAt: fb.createdAt });
    } catch (e) {
      return sendJson(res, e.message === "Request body too large" ? 413 : 400, { ok: false, error: e.message || "Bad request" });
    }
  }

  if (urlObj.pathname === "/api/marketing/tick" && req.method === "POST") {
    const key = process.env.MARKETING_SCHEDULER_SECRET;
    const supplied = String(req.headers.authorization || "");
    if (isRateLimited(clientIp + ":marketing-tick", 12, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false });
    }
    if (!key || key.length < 32 || !require("node:crypto").timingSafeEqual(
      require("node:crypto").createHash("sha256").update(supplied).digest(),
      require("node:crypto").createHash("sha256").update("Bearer " + key).digest()
    )) return sendJson(res, 403, { ok: false });
    try {
      await drainMarketing();
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 503, { ok: false });
    }
  }

  if (urlObj.pathname === "/api/marketing/consent" && req.method === "POST") {
    if (isRateLimited(clientIp + ":marketing-consent", 10, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false });
    }
    const user = await getRequestUser(req).catch(() => null);
    if (!user?.emailVerified || !user.googleSession || user.deviceSession ||
        !String(req.headers.authorization || "").startsWith("Bearer ")) {
      return sendJson(res, 403, { ok: false, error: "Verified website session required" });
    }
    try {
      const input = JSON.parse(await readBody(req, 2048));
      if (input?.consent === false) {
        await db.withMarketingTransaction(async client => {
          const existing = await client.query("SELECT id FROM marketing_contacts WHERE email=$1", [user.email.toLowerCase()]);
          if (existing.rowCount) await marketingDelivery.suppress(client, existing.rows[0].id);
        });
        return sendJson(res, 200, { ok: true, note: "Unsubscribed from JobXApply marketing." });
      }
      if (input?.consent !== true) throw new RangeError("Explicit opt-in required");
      await db.withMarketingTransaction(client => marketingDelivery.consent(client, {
        email: user.email, segment: input.segment, version: input.version
      }));
      return sendJson(res, 200, { ok: true, note: "Consent recorded for new subscribers. Prior suppressions remain in effect." });
    } catch (error) {
      return sendJson(res, error instanceof RangeError || error instanceof SyntaxError ? 400 : 503, { ok: false });
    }
  }

  if (urlObj.pathname === "/api/marketing/resend-webhook" && req.method === "POST") {
    if (isRateLimited(clientIp + ":marketing-webhook", 120, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false });
    }
    let raw;
    try { raw = await readRawBody(req, 32768); } catch { return sendJson(res, 413, { ok: false }); }
    const event = marketingDelivery.verifiedResendEvent(raw, req.headers, process.env.MARKETING_RESEND_WEBHOOK_SECRET);
    if (!event) return sendJson(res, 403, { ok: false });
    try {
      const recorded = await db.withMarketingTransaction(client => marketingDelivery.recordResendEvent(client, event));
      return sendJson(res, recorded ? 200 : 503, { ok: recorded });
    } catch { return sendJson(res, 503, { ok: false }); }
  }

  if (urlObj.pathname === "/api/marketing/unsubscribe" && ["GET", "POST"].includes(req.method)) {
    const token = urlObj.searchParams.get("token");
    const id = marketingDelivery.verifyToken(token, process.env.MARKETING_UNSUBSCRIBE_SECRET);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (!id) return sendJson(res, 400, { ok: false, error: "Invalid unsubscribe link" });
    if (req.method === "GET") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Unsubscribe from JobXApply marketing</title><main><h1>Unsubscribe from JobXApply marketing</h1><form method="post"><button type="submit">Unsubscribe</button></form></main></html>');
    }
    try {
      await db.withMarketingTransaction(client => marketingDelivery.suppress(client, id));
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      return res.end("Unsubscribed from JobXApply marketing.");
    } catch {
      return sendJson(res, 503, { ok: false, error: "Please try the unsubscribe link again." });
    }
  }

  // POST /api/analytics/event (Privacy-safe funnel tracking — supports anonymous & signed-in users)
  if (req.method === "POST" && urlObj.pathname === "/api/analytics/event") {
    if (isRateLimited(clientIp + ":analytics", 60, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many analytics events" });
    }
    const ALLOWED_FUNNEL_EVENTS = new Set([
      "page_view",
      "landing_page_view",
      "primary_cta_clicked",
      "extension_install_clicked",
      "registration_started",
      "registration_completed",
      "onboarding_started",
      "profile_completed",
      "ats_checker_used",
      "resume_builder_used",
      "cover_letter_tool_used",
      "pricing_viewed",
      "paywall_shown",
      "paywall_upgrade_clicked",
      "checkout_started",
      "checkout_opened",
      "checkout_completed",
      "payment_completed",
      "checkout_failed",
      "checkout_dismissed",
      "receipt_viewed",
      "receipt_downloaded",
      "quota_limit_reached",
      "onboarding_skipped_to_free",
      "referral_shared",
      "referral_activated",
      "extension_installed",
      "extension_activated",
      "first_autofill_started",
      "first_autofill_succeeded",
      "autofill_succeeded",
      "autofill_failed",
      "subscription_status_synced"
    ]);
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      const eventName = String(payload.eventName || "");
      if (!ALLOWED_FUNNEL_EVENTS.has(eventName)) {
        return sendJson(res, 400, { ok: false, error: "Unsupported eventName" });
      }
      const reqUser = await getRequestUser(req).catch(() => null);
      if (reqUser && (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true")) {
        const acc = await db.getLegalAcceptance(reqUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
        if (!acc || !acc.analyticsOptIn) {
          return sendJson(res, 200, { ok: true, skipped: "analytics_consent_not_granted" });
        }
      }
      const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
      const actorKey = `${reqUser ? reqUser.id : clientIp}:${eventName}:${envName}`;
      const nowEvt = Date.now();
      if (!global.__jxaFunnelDedupe) global.__jxaFunnelDedupe = new Map();
      const lastEvtAt = global.__jxaFunnelDedupe.get(actorKey) || 0;
      if (nowEvt - lastEvtAt < 60000) {
        return sendJson(res, 200, { ok: true, deduplicated: true });
      }
      if (global.__jxaFunnelDedupe.size >= MAP_MAX_SIZE) {
        for (const [k, ts] of global.__jxaFunnelDedupe.entries()) {
          if (nowEvt - ts >= 60000) global.__jxaFunnelDedupe.delete(k);
        }
      }
      boundedMapSet(global.__jxaFunnelDedupe, actorKey, nowEvt);
      await db.recordAnalyticsEvent({
        eventName,
        userId: reqUser ? reqUser.id : null,
        environment: envName,
        source: payload.source || "web",
        metadata: sanitizeAnalyticsMetadata(payload.metadata)
      });
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: "Bad request" });
    }
  }

  const devicePath = urlObj.pathname;
  if (req.method === "POST" && [
    "/api/extension/pairing/issue", "/api/extension/pairing/redeem",
    "/api/extension/session/renew", "/api/extension/session/revoke", "/api/extension/session/verify"
  ].includes(devicePath)) {
    const issuing = devicePath.endsWith("/issue");
    const origin = req.headers.origin || "";
    if (issuing ? origin !== "https://jobxapply.netlify.app" : !isExactExtensionOrigin(origin)) {
      return sendJson(res, 403, { error: "Unsupported extension origin" });
    }
    if (devicePath.endsWith("/verify")) {
      const user = await getRequestUser(req);
      if (!user?.emailVerified || !user.googleSession) return sendJson(res, 401, { error: "Google session unavailable" });
      return sendJson(res, 200, { accountId: user.id });
    }
    const limit = pairing.configured && await db.checkDurableRateLimit(getClientIp(req) + ":" + devicePath, 30, 300000);
    if (!limit) return sendJson(res, 503, { error: "Extension sessions are temporarily unavailable." });
    if (limit.limited) return sendJson(res, 429, { error: "Too many requests. Try again later." });
    try {
      if (issuing) {
        const user = await getRequestUser(req);
        const authHeader = req.headers.authorization || "";
        if (!user?.emailVerified || !user.googleSession || !authHeader.startsWith("Bearer ")) {
          return sendJson(res, 401, { error: "Sign in with Google first." });
        }
        return sendJson(res, 200, await pairing.issue(user.id, authHeader.slice(7).trim()));
      }
      let body;
      try { body = JSON.parse(await readBody(req, 2048)); }
      catch { return sendJson(res, 400, { error: "Invalid extension session request" }); }
      const installationId = body?.installationId;
      if (typeof installationId !== "string" ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(installationId)) {
        return sendJson(res, 400, { error: "Invalid extension installation" });
      }
      if (devicePath.endsWith("/revoke")) {
        await deviceSessions.revoke({ installationId, origin, renewalToken: body?.renewalToken });
        return sendJson(res, 200, { ok: true });
      }
      if (devicePath.endsWith("/renew")) {
        const renewed = await deviceSessions.renew({ installationId, origin, renewalToken: body?.renewalToken });
        return renewed ? sendJson(res, 200, renewed) : sendJson(res, 401, { error: "Reconnect your Google account." });
      }
      const entry = await pairing.consume(body?.code);
      if (!entry) return sendJson(res, 401, { error: "Code expired, already used, or invalid." });
      const user = await getRequestUser({ headers: { authorization: "Bearer " + entry.token }, socket: req.socket });
      if (!user?.emailVerified || !user.googleSession || user.id !== entry.accountId) {
        return sendJson(res, 401, { error: "Sign in again and create a new code." });
      }
      const claims = jwt.decode(entry.token);
      const session = await deviceSessions.issue({
        user, installationId, origin, googleSessionId: claims?.session_id,
        googleIssuedAt: Number(claims?.iat) * 1000
      });
      return session ? sendJson(res, 200, session) : sendJson(res, 401, { error: "Google session could not be paired." });
    } catch {
      return sendJson(res, 503, { error: "Extension sessions are temporarily unavailable." });
    }
  }

  // ── Protected Authenticated Routes ────────────────────────────────────────

  let activeUser = await getRequestUser(req);
  if (activeUser && req.bucketHash) {
    boundedMapSet(knownBuckets, req.bucketHash, { key: "account:" + activeUser.id, until: Date.now() + 60000 });
  }
  const isUninitialized = !activeUser && process.env.NODE_ENV !== "production" && Boolean(process.env.INITIAL_SETUP_TOKEN) && !(await db.hasAnyUsers());

  // GET Data Export
  if (req.method === "GET" && urlObj.pathname === "/api/profile/export") {
    if (!activeUser) {
      writeCorsHeaders(req, res);
      sendJson(res, 401, { ok: false, error: "Authentication required" });
      return;
    }
    const profile = await db.getProfile(activeUser.id) || {};
    const apps = await db.getApplications(activeUser.id) || [];
    const acq = await db.getUserAcquisition(activeUser.id);
    
    writeCorsHeaders(req, res);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": "attachment; filename=jobxapply-data-export.json",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify({
      user: { id: activeUser.id, email: activeUser.email, name: activeUser.name, tier: activeUser.tier, role: activeUser.role },
      profile: profile,
      applications: apps,
      acquisition: acq,
      exportedAt: Date.now()
    }, null, 2));
    return;
  }

  // DELETE Candidate Profile & Permanent Account Deletion
  if (req.method === "DELETE" && urlObj.pathname === "/api/profile") {
    if (!activeUser) {
      writeCorsHeaders(req, res);
      sendJson(res, 401, { ok: false, error: "Authentication required" });
      return;
    }
    if (await isCriticalRateLimited(activeUser.id + ":delete-profile", 5, 3600000, userRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many account deletion requests. Please wait." });
    }
    // Require explicit confirmation header or body
    let confirmOk = String(req.headers["x-confirm-delete"] || "").trim().toUpperCase() === "DELETE";
    if (!confirmOk) {
      try {
        const rawDel = await readBody(req, 4096);
        const parsedDel = rawDel ? JSON.parse(rawDel) : {};
        if (String(parsedDel.confirm || "").trim().toUpperCase() === "DELETE") confirmOk = true;
      } catch (e) {}
    }
    if (!confirmOk) {
      return sendJson(res, 400, { ok: false, error: "Explicit deletion confirmation (confirm: 'DELETE') is required." });
    }

    // Delete Supabase Auth identity if service-role key is configured on backend
    let externalAuthDeleted = "skipped_no_service_role_key";
    const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (!serviceRoleKey && (process.env.NODE_ENV === "production" || process.env.REQUIRE_EXTERNAL_AUTH_DELETION === "true")) {
      return sendJson(res, 503, {
        ok: false,
        code: "EXTERNAL_AUTH_DELETION_UNAVAILABLE",
        error: "External authentication identity deletion is not configured on this server. Account deletion cannot be completed."
      });
    }
    if (serviceRoleKey) {
      try {
        const sbDelRes = await fetch(new URL("admin/users/" + encodeURIComponent(activeUser.id), SUPABASE_VERIFY_URL), {
          method: "DELETE",
          redirect: "error",
          signal: AbortSignal.timeout(8000),
          headers: {
            "apikey": serviceRoleKey,
            "Authorization": `Bearer ${serviceRoleKey}`
          }
        });
        if (!sbDelRes.ok && sbDelRes.status !== 404) {
          return sendJson(res, 502, { ok: false, error: "Failed to delete external authentication identity. Please try again or contact support." });
        }
        externalAuthDeleted = "deleted";
      } catch (e) {
        return sendJson(res, 502, { ok: false, error: "External authentication deletion error. Account was not deleted." });
      }
    }

    // Revoke presented token so it cannot be reused
    const authHdr = req.headers.authorization || "";
    if (authHdr.startsWith("Bearer ") && typeof auth.revokeToken === "function") {
      auth.revokeToken(authHdr.substring(7).trim());
    }

    await db.deleteUser(activeUser.id);
    logAdminActivity(`Permanent account deletion completed for ${activeUser.id} (externalAuth=${externalAuthDeleted})`);
    writeCorsHeaders(req, res);
    sendJson(res, 200, {
      ok: true,
      externalAuthDeleted,
      message: "Account and profile data permanently deleted. Anonymized statutory payment records (if any) are retained."
    });
    return;
  }
  
  const allowUninitializedSetup = isUninitialized &&
    process.env.NODE_ENV !== "production" &&
    Boolean(process.env.INITIAL_SETUP_TOKEN) &&
    req.headers["x-setup-token"] === process.env.INITIAL_SETUP_TOKEN;

  if (allowUninitializedSetup && urlObj.pathname === "/api/profile" && req.method === "GET") {
    sendJson(res, 200, {
      profile: { fullName: "", email: "" },
      version: 0,
      updatedAt: Date.now()
    });
    return;
  }

  if (allowUninitializedSetup && urlObj.pathname === "/api/profile" && req.method === "POST") {
    // Handled in POST /api/profile below
  } else if (!activeUser && urlObj.pathname.startsWith("/api/")) {
    const publicEndpoints = [
      "/api/events",
      "/api/resume/templates",
      "/api/ats/analyze",
      "/api/resume/generate",
      "/api/cover-letter/generate",
      "/api/status"
    ];
    if (!publicEndpoints.includes(urlObj.pathname)) {
      sendJson(res, 401, { ok: false, error: "Unauthorized access: Invalid or missing token" });
      return;
    }
  }

  // POST Update User Account Details (Name, Email, Password)
  if (req.method === "POST" && urlObj.pathname === "/api/auth/update") {
    if (!activeUser) {
      sendJson(res, 401, { ok: false, error: "Authentication required" });
      return;
    }
    let body;
    try {
      body = await readBody(req, 16 * 1024); // 16KB limit for update credentials
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const payload = JSON.parse(body || "{}");
      await auth.updateUserAccount(req, res, payload, activeUser);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid JSON format" });
    }
    return;
  }

  // GET Root Status Check
  if (req.method === "GET" && (urlObj.pathname === "/" || urlObj.pathname === "")) {
    sendJson(res, 200, { ok: true, message: "JobXApply Sync API Server is running. Access the user panel at http://localhost:8000" });
    return;
  }

  // GET User Profile
  if (req.method === "GET" && urlObj.pathname === "/api/profile") {
    let profile = await db.getProfile(activeUser.id);
    if (profile) {
      const effectiveEnt = await paymentService.getEffectiveEntitlement(activeUser.id, activeUser);

      sendJson(res, 200, {
        profiles: redactSensitiveUserData(profile.profiles),
        activeProfileId: profile.activeProfileId,
        profile: redactSensitiveUserData(profile.profile),
        version: profile.version || 1,
        updatedAt: profile.updatedAt || Date.now(),
        origin: profile.origin || "server",
        tier: effectiveEnt.tier,
        role: activeUser.role || "user",
        subscription: effectiveEnt
      });
    } else {
      const effectiveEnt = await paymentService.getEffectiveEntitlement(activeUser.id, activeUser);
      sendJson(res, 200, {
        profile: { fullName: "", email: activeUser.email },
        version: 0,
        updatedAt: Date.now(),
        tier: effectiveEnt.tier,
        role: activeUser.role || "user",
        subscription: effectiveEnt
      });
    }
    return;
  }

  // GET /api/subscription (Authoritative Entitlement, Capabilities, Usage & Payment History)
  if (req.method === "GET" && urlObj.pathname === "/api/subscription") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    const capabilities = await entitlementService.getUserCapabilities(activeUser.id, activeUser);
    const usage = await entitlementService.getUsageStatus(activeUser.id, activeUser);
    const payments = await db.getPaymentsByUser(activeUser.id);
    const receipts = await db.getReceiptsByUser(activeUser.id, capabilities.environment);
    const receiptByPayId = new Map(receipts.map(r => [r.razorpayPaymentId, r]));

    // Safe historical receipt fallback for pre-migration fulfilled payments (no fabricated fields)
    const enrichedReceipts = [...receipts];
    for (const p of payments) {
      if (p.environment === capabilities.environment && p.entitlementStatus === "fulfilled" && !receiptByPayId.has(p.razorpayPaymentId)) {
        const fallbackRcpt = {
          receiptId: `HIST-${String(p.razorpayPaymentId || p.internalPaymentId).slice(-8).toUpperCase()}`,
          userId: activeUser.id,
          razorpayPaymentId: p.razorpayPaymentId,
          razorpayOrderId: p.razorpayOrderId,
          environment: p.environment,
          planId: "pro",
          planName: "JobXApply Pro (Historical Record)",
          amount: p.amount,
          currency: p.currency,
          customerEmail: activeUser.email || null,
          paymentMethod: p.method || null,
          validityStart: p.createdAt,
          validityEnd: null,
          isHistoricalFallback: true,
          animationSeenAt: p.createdAt,
          createdAt: p.createdAt
        };
        enrichedReceipts.push(fallbackRcpt);
        receiptByPayId.set(p.razorpayPaymentId, fallbackRcpt);
      }
    }

    return sendJson(res, 200, {
      ok: true,
      tier: capabilities.tier,
      subscription: capabilities,
      usage,
      receipts: enrichedReceipts,
      payments: payments.map(p => {
        const rc = receiptByPayId.get(p.razorpayPaymentId);
        return {
          orderId: p.razorpayOrderId,
          paymentId: p.razorpayPaymentId,
          receiptId: rc ? rc.receiptId : null,
          amount: p.amount,
          currency: p.currency,
          status: p.paymentStatus,
          entitlementStatus: p.entitlementStatus,
          environment: p.environment,
          createdAt: p.createdAt
        };
      })
    });
  }

  // GET /api/usage (Authoritative Monthly Usage & Limits)
  if (req.method === "GET" && urlObj.pathname === "/api/usage") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    const capabilities = await entitlementService.getUserCapabilities(activeUser.id, activeUser);
    const usage = await entitlementService.getUsageStatus(activeUser.id, activeUser);
    return sendJson(res, 200, { ok: true, tier: capabilities.tier, capabilities, usage });
  }

  // GET /api/legal/acceptance — Check user's legal acceptance & optional consent state
  if (req.method === "GET" && urlObj.pathname === "/api/legal/acceptance") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
    const latest = acc || await db.getLegalAcceptance(activeUser.id);
    const acceptedCurrent = Boolean(
      acc &&
      acc.termsVersion === legalConfig.TERMS_VERSION &&
      acc.privacyVersion === legalConfig.PRIVACY_VERSION &&
      (!legalConfig.AGE_ELIGIBILITY.enabled || acc.ageConfirmed18Plus)
    );
    return sendJson(res, 200, {
      ok: true,
      accepted: acceptedCurrent,
      requiresAcceptance: !acceptedCurrent,
      currentVersions: {
        termsVersion: legalConfig.TERMS_VERSION,
        privacyVersion: legalConfig.PRIVACY_VERSION,
        checkoutTermsVersion: legalConfig.CHECKOUT_TERMS_VERSION
      },
      acceptance: latest
    });
  }

  // POST /api/legal/accept — Authoritatively record Terms, Privacy & 18+ acceptance
  if (req.method === "POST" && urlObj.pathname === "/api/legal/accept") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 8192);
      const payload = JSON.parse(body || "{}");
      if (payload.termsVersion && payload.termsVersion !== legalConfig.TERMS_VERSION) {
        return sendJson(res, 400, { ok: false, error: "Invalid or outdated Terms version." });
      }
      if (payload.privacyVersion && payload.privacyVersion !== legalConfig.PRIVACY_VERSION) {
        return sendJson(res, 400, { ok: false, error: "Invalid or outdated Privacy version." });
      }
      if (payload.acceptTerms !== true || payload.acceptPrivacy !== true) {
        return sendJson(res, 400, { ok: false, error: "You must accept the Terms of Service and Privacy Policy." });
      }
      if (legalConfig.AGE_ELIGIBILITY.enabled && payload.ageConfirmed18Plus !== true) {
        return sendJson(res, 400, { ok: false, error: "You must confirm that you are at least 18 years old." });
      }
      const record = await db.recordLegalAcceptance({
        userId: activeUser.id,
        termsVersion: legalConfig.TERMS_VERSION,
        privacyVersion: legalConfig.PRIVACY_VERSION,
        acceptanceType: String(payload.acceptanceType || "onboarding").slice(0, 64),
        ageConfirmed18Plus: Boolean(payload.ageConfirmed18Plus),
        analyticsOptIn: Boolean(payload.analyticsOptIn),
        acceptanceSource: String(payload.source || "web").slice(0, 64)
      });
      return sendJson(res, 200, { ok: true, acceptance: record });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Bad request" });
    }
  }

  // POST /api/legal/consent — Grant or withdraw optional analytics consent
  if (req.method === "POST" && urlObj.pathname === "/api/legal/consent") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      if (typeof payload.analyticsOptIn !== "boolean") {
        return sendJson(res, 400, { ok: false, error: "analyticsOptIn boolean is required." });
      }
      const updated = await db.updateAnalyticsConsent(activeUser.id, payload.analyticsOptIn);
      return sendJson(res, 200, { ok: true, acceptance: updated });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Bad request" });
    }
  }

  // GET /api/acquisition — Return authenticated user's own acquisition attribution record
  if (req.method === "GET" && urlObj.pathname === "/api/acquisition") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    const record = await db.getUserAcquisition(activeUser.id);
    return sendJson(res, 200, { ok: true, acquisition: record });
  }

  // POST /api/acquisition — Record self-reported onboarding attribution & consented observed UTM/referrer
  if (req.method === "POST" && urlObj.pathname === "/api/acquisition") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    if (isRateLimited(clientIp + ":acquisition:" + activeUser.id, 30, 60000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many acquisition requests. Please try again shortly." });
    }
    let body = "{}";
    try {
      body = await readBody(req, 4096);
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Payload too large" });
    }
    let payload;
    try {
      payload = JSON.parse(body || "{}");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return sendJson(res, 400, { ok: false, error: "Invalid JSON object payload" });
      }
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }

    const responseStatus = payload.responseStatus !== undefined ? String(payload.responseStatus).trim() : null;
    if (responseStatus !== null && !acquisition.ALLOWED_RESPONSE_STATUSES.has(responseStatus)) {
      return sendJson(res, 400, { ok: false, error: "Invalid responseStatus. Allowed: answered, skipped, unanswered" });
    }
    const reportedSource = payload.reportedSource !== undefined && payload.reportedSource !== null
      ? String(payload.reportedSource).trim()
      : null;
    if (responseStatus === "answered" && (!reportedSource || !acquisition.ALLOWED_SOURCES.has(reportedSource))) {
      return sendJson(res, 400, { ok: false, error: "Invalid or unsupported reportedSource identifier." });
    }
    if (reportedSource && !acquisition.ALLOWED_SOURCES.has(reportedSource)) {
      return sendJson(res, 400, { ok: false, error: "Unsupported reportedSource identifier." });
    }
    const rawDetails = payload.reportedSourceDetails;
    if (rawDetails !== undefined && rawDetails !== null && String(rawDetails).length > 300) {
      return sendJson(res, 400, { ok: false, error: "reportedSourceDetails exceeds maximum length." });
    }

    // Respect DNT / Sec-GPC headers AND explicit analytics consent before storing observed UTM/referrer
    const dntOrGpc = String(req.headers["dnt"] || "") === "1" || String(req.headers["sec-gpc"] || "") === "1";
    const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
    const analyticsConsented = Boolean(acc && acc.analyticsOptIn === true);
    const allowObserved = !dntOrGpc && analyticsConsented;

    try {
      const saved = await db.recordUserAcquisition({
        userId: activeUser.id,
        reportedSource,
        reportedSourceDetails: rawDetails,
        responseStatus,
        observedAttribution: payload.observedAttribution || null,
        allowObserved
      });
      return sendJson(res, 200, {
        ok: true,
        acquisition: saved,
        observedStored: allowObserved
      });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Could not save acquisition data" });
    }
  }

  // POST /api/usage/authorize (Generic server-side quota reservation for ats_match, resume_export, cover_letter_export, autofill)
  if (req.method === "POST" && urlObj.pathname === "/api/usage/authorize") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 8192);
      const payload = JSON.parse(body || "{}");
      const allowedMetrics = new Set([
        "autofill",
        "ats_match",
        "resume_export",
        "resume_tailored_export",
        "cover_letter_export",
        "cover_letter_tailored_export"
      ]);
      const metricKey = String(payload.metricKey || "").trim();
      if (!allowedMetrics.has(metricKey)) {
        return sendJson(res, 400, { ok: false, error: "Invalid metricKey" });
      }
      const resAuth = await entitlementService.reserveUsage({
        user: activeUser,
        metricKey,
        operationId: payload.operationId,
        metadata: payload.metadata || {}
      });
      return sendJson(res, resAuth.ok ? 200 : (resAuth.statusCode || 403), resAuth);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST /api/usage/complete
  if (req.method === "POST" && urlObj.pathname === "/api/usage/complete") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      const result = await entitlementService.finalizeUsage({ user: activeUser, operationId: payload.operationId });
      return sendJson(res, result.ok ? 200 : (result.statusCode || 400), result);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST /api/usage/release
  if (req.method === "POST" && urlObj.pathname === "/api/usage/release") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      const result = await entitlementService.releaseUsage({ user: activeUser, operationId: payload.operationId });
      return sendJson(res, result.ok ? 200 : (result.statusCode || 400), result);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST /api/usage/autofill/authorize
  if (req.method === "POST" && urlObj.pathname === "/api/usage/autofill/authorize") {
    await ensurePlatformConfigLoaded();
    if (!platformConfig.featureFlags.autofill) return sendJson(res, 503, { ok: false, code: "FEATURE_DISABLED", error: "Autofill temporarily disabled." });
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    if (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true") {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility first."
        });
      }
    }
    try {
      const body = await readBody(req, 8192);
      const payload = JSON.parse(body || "{}");
      const resAuth = await entitlementService.reserveUsage({
        user: activeUser,
        metricKey: "autofill",
        operationId: payload.operationId,
        metadata: { portal: payload.portal || "unknown", urlHost: payload.urlHost || "" }
      });
      return sendJson(res, resAuth.ok ? 200 : (resAuth.statusCode || 403), resAuth);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST /api/usage/autofill/complete
  if (req.method === "POST" && urlObj.pathname === "/api/usage/autofill/complete") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      const result = await entitlementService.finalizeUsage({ user: activeUser, operationId: payload.operationId });
      return sendJson(res, result.ok ? 200 : (result.statusCode || 400), result);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST /api/usage/autofill/release
  if (req.method === "POST" && urlObj.pathname === "/api/usage/autofill/release") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      const result = await entitlementService.releaseUsage({ user: activeUser, operationId: payload.operationId });
      return sendJson(res, result.ok ? 200 : (result.statusCode || 400), result);
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST /api/receipts/seen (Record account-scoped animated receipt seen state)
  if (req.method === "POST" && urlObj.pathname === "/api/receipts/seen") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    try {
      const body = await readBody(req, 4096);
      const payload = JSON.parse(body || "{}");
      if (!payload.receiptId) return sendJson(res, 400, { ok: false, error: "receiptId is required" });
      const seenAt = await db.markReceiptAnimationSeen(String(payload.receiptId), activeUser.id);
      return sendJson(res, 200, { ok: true, animationSeenAt: seenAt });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message || "Invalid request" });
    }
  }

  // POST Update Profile
  if (req.method === "POST" && urlObj.pathname === "/api/profile") {
    if (activeUser && (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true")) {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before saving your profile."
        });
      }
    }
    if (activeUser && isRateLimited(activeUser.id + ":profile", 60, 3600000, userRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Too many profile updates. Limit is 60 per hour." });
      return;
    }
    let body;
    try {
      body = await readBody(req, 10 * 1024 * 1024); // 10MB profile limit (supports document metadata and resumes)
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const incoming = JSON.parse(body || "{}");
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return sendJson(res, 400, { ok: false, error: "A profile object is required." });
      }
      if (!activeUser) {
        const setupToken = req.headers["x-setup-token"] || incoming.setupToken;
        if (process.env.NODE_ENV === "production" || !process.env.INITIAL_SETUP_TOKEN || setupToken !== process.env.INITIAL_SETUP_TOKEN) {
          return sendJson(res, 403, { ok: false, error: "Invalid or missing setup token for server initialization" });
        }
        if (!incoming.passcodeHash) {
          return sendJson(res, 400, { ok: false, error: "Passcode hash is required to initialize the server" });
        }
        const defaultUser = await db.createUser({
          email: "default@jobxapply.local",
          name: "Default Profile",
          passwordHash: ""
        });
        await db.updateUserPasscodeHash(defaultUser.id, incoming.passcodeHash);
        activeUser = defaultUser;
      }

      // Strip server-managed financial & entitlement fields from client-editable profile state
      const PROTECTED_ENTITLEMENT_KEYS = [
        "tier", "subscriptionTier", "subscriptionStartedAt", "subscriptionExpiresAt",
        "lastPaymentId", "lastOrderId", "entitlementStatus", "refundStatus", "rateLimitPrivileges"
      ];
      PROTECTED_ENTITLEMENT_KEYS.forEach(k => {
        delete incoming[k];
        if (incoming.profile && typeof incoming.profile === "object") delete incoming.profile[k];
        if (incoming.profiles && typeof incoming.profiles === "object") {
          Object.values(incoming.profiles).forEach(p => {
            if (p && typeof p === "object") delete p[k];
          });
        }
      });

      if (incoming.profiles && Object.keys(incoming.profiles).some(key =>
        !/^[A-Za-z0-9_-]{1,120}$/.test(key) || ["__proto__", "constructor", "prototype"].includes(key))) {
        return sendJson(res, 400, { ok: false, error: "Invalid persona identifier." });
      }
      const stateData = normalizeState(incoming);
      PROTECTED_ENTITLEMENT_KEYS.forEach(k => delete stateData[k]);
      const stored = await db.getProfile(activeUser.id);
      const revision = Number(stored?.version || 0);
      if (incoming.expectedVersion !== undefined && (!Number.isSafeInteger(incoming.expectedVersion) || incoming.expectedVersion < 0)) {
        return sendJson(res, 400, { ok: false, error: "Invalid profile revision." });
      }
      if (incoming.expectedVersion !== undefined && incoming.expectedVersion !== revision) {
        return sendJson(res, 409, { ok: false, code: "PROFILE_CONFLICT", error: "The server profile changed. Your local draft has been retained." });
      }
      stateData.version = revision + 1;
      stateData.updatedAt = Date.now();
      stateData.origin = incoming.origin || "server";

      const errors = validateState(stateData);
      if (errors.length) {
        return sendJson(res, 400, { ok: false, errors });
      }

      const saved = await db.saveProfile(activeUser.id, stateData, revision);
      if (!saved) return sendJson(res, 409, { ok: false, code: "PROFILE_CONFLICT", error: "The server profile changed. Retry after reviewing the latest profile." });
      if (incoming.passcodeHash) await db.updateUserPasscodeHash(activeUser.id, incoming.passcodeHash);
      logAdminActivity("Profile synchronized");
      recordToolUsage("profileSync");

      const responsePayload = {
        profiles: stateData.profiles,
        activeProfileId: stateData.activeProfileId,
        profile: stateData.profile,
        version: stateData.version,
        updatedAt: stateData.updatedAt,
        origin: stateData.origin
      };

      broadcast(activeUser.id, responsePayload);

      sendJson(res, 200, { ok: true, state: responsePayload });
    } catch (err) {
      if (!isProduction) return sendJson(res, 400, { ok: false, error: err.message });
      if (err instanceof SyntaxError || err instanceof TypeError) {
        return sendJson(res, 400, { ok: false, error: "Invalid profile data." });
      }
      sendJson(res, 503, { ok: false, error: "Profile could not be saved. Please retry." });
    }
    return;
  }

  // GET Applications Tracker
  if (req.method === "GET" && urlObj.pathname === "/api/tracker") {
    const apps = await db.getApplications(activeUser.id);
    sendJson(res, 200, { ok: true, applications: apps, revision: crypto.createHash("sha256").update(JSON.stringify(apps)).digest("hex") });
    return;
  }

  // POST Sync Applications Tracker
  if (req.method === "POST" && urlObj.pathname === "/api/tracker") {
    await ensurePlatformConfigLoaded();
    if (!platformConfig.featureFlags.tracker) return sendJson(res, 503, { ok: false, code: "FEATURE_DISABLED", error: "Tracker writes temporarily disabled." });
    if (activeUser && (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true")) {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before syncing applications."
        });
      }
    }
    if (activeUser && isRateLimited(activeUser.id + ":tracker", 60, 3600000, userRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Too many tracker updates. Limit is 60 per hour." });
      return;
    }
    let body;
    try {
      body = await readBody(req, 256 * 1024); // 256KB tracker limit
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const payload = JSON.parse(body || "{}");
      if (!Array.isArray(payload?.applications)) {
        return sendJson(res, 400, { ok: false, error: "applications must be an array" });
      }
      if (payload.expectedRevision !== undefined && !/^[a-f0-9]{64}$/.test(payload.expectedRevision || "")) {
        return sendJson(res, 400, { ok: false, error: "Invalid tracker revision." });
      }
      const trackerSave = await entitlementService.saveTrackerApplicationsAtomic(activeUser, payload.applications, payload.expectedRevision);
      if (!trackerSave.ok) {
        return sendJson(res, trackerSave.statusCode || 403, trackerSave);
      }
      logAdminActivity(`Tracker synced (${payload.applications.length} apps)`);
      recordToolUsage("trackerSync");
      broadcast(activeUser.id, payload.applications, "tracker");
      sendJson(res, 200, { ok: true, syncedCount: payload.applications.length });
    } catch (e) {
      if (!isProduction) return sendJson(res, 400, { ok: false, error: e.message });
      if (e instanceof SyntaxError) return sendJson(res, 400, { ok: false, error: "Invalid tracker data." });
      sendJson(res, 503, { ok: false, error: "Tracker could not be saved. Please retry." });
    }
    return;
  }

  // SSE Stream Events — uses short-lived one-time tickets (not JWT in URL)
  // Step 1: Client POSTs to /api/events/ticket to get a 30-second use-once ticket
  if (req.method === "POST" && urlObj.pathname === "/api/events/ticket") {
    if (!activeUser) {
      sendJson(res, 401, { ok: false, error: "Authentication required" });
      return;
    }
    const ticket = require("crypto").randomBytes(32).toString("hex");
    boundedMapSet(sseTickets, ticket, { userId: activeUser.id, issuedAt: Date.now(), expiresAt: Date.now() + 30000 });
    // Clean up ticket after 35s regardless
    const tCleanup = setTimeout(() => sseTickets.delete(ticket), 35000);
    if (typeof tCleanup.unref === "function") tCleanup.unref();
    sendJson(res, 200, { ok: true, ticket });
    return;
  }

  // Step 2: Client opens EventSource with /api/events?ticket=<one-time-ticket>
  if (req.method === "GET" && urlObj.pathname === "/api/events") {
    const ticket = urlObj.searchParams.get("ticket");
    let sseUser = null;

    if (ticket) {
      const entry = sseTickets.get(ticket);
      if (entry && Date.now() < entry.expiresAt) {
        sseTickets.delete(ticket); // consume immediately — one-time use
        if (!(await db.isUserDeleted(entry.userId))) {
          const cand = await db.getUserById(entry.userId);
          if (cand && (!cand.sessionRevokedAt || entry.issuedAt >= cand.sessionRevokedAt)) {
            sseUser = cand;
          }
        }
      }
    }

    // Backward-compat: also accept Authorization header (for server-side clients)
    if (!sseUser && req.headers.authorization) {
      sseUser = await getRequestUser(req);
    }

    if (!sseUser || sseUser.status === "suspended") {
      sendJson(res, 401, { ok: false, error: "Unauthorized SSE subscription" });
      return;
    }
    if (clients.size >= 250 || [...clients].filter(client => client.userId === sseUser.id).length >= 5) {
      return sendJson(res, 429, { ok: false, error: "Too many open sync connections. Please retry shortly." });
    }

    const sseHeaders = {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no" // Disable Nginx buffering
    };
    const sseCorsOrigin = res.getHeader("Access-Control-Allow-Origin");
    if (sseCorsOrigin) {
      sseHeaders["Access-Control-Allow-Origin"] = sseCorsOrigin;
      sseHeaders["Access-Control-Allow-Credentials"] = "true";
    }
    res.writeHead(200, sseHeaders);
    res.write(": SSE connected\n\n");

    const clientWrapper = { userId: sseUser.id, res };
    clients.add(clientWrapper);

    // Send heartbeat every 25s to prevent proxy timeout
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(": keepalive\n\n");
      } catch (e) {
        clearInterval(heartbeatTimer);
        clients.delete(clientWrapper);
      }
    }, 25000);

    res.once("close", () => {
      clearInterval(heartbeatTimer);
      clients.delete(clientWrapper);
    });
    return;
  }

  // ── Admin-Only Routes ───────────────────────────────────────────────────

  if (urlObj.pathname.startsWith("/api/admin/") || urlObj.pathname === "/api/reports" || (urlObj.pathname === "/api/maps" && req.method === "POST")) {
    if (!activeUser || activeUser.role !== "admin") {
      db.recordSecurityEvent({
        eventType: "unauthorized_admin_access",
        severity: "warning",
        actorId: activeUser ? activeUser.id : null,
        summary: `Unauthorized ${req.method} ${urlObj.pathname}`
      }).catch(() => {});
      sendJson(res, 403, { ok: false, code: "ADMIN_REQUIRED", error: "Forbidden: Admin privileges required" });
      return;
    }
    // Rate limit admin reads and durable rate limit admin mutations
    if (isRateLimited(activeUser.id, 120, 60000, userRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Too many admin requests. Please slow down." });
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      if (await isCriticalRateLimited(activeUser.id + ":admin-write", 60, 60000, userRateLimits)) {
        sendJson(res, 429, { ok: false, error: "Too many administrative mutation requests. Please slow down." });
        return;
      }
    }
    if (!global.__adminReadCache) global.__adminReadCache = new Map();
    const skipAdminCache = urlObj.pathname === "/api/admin/session" || urlObj.pathname.startsWith("/api/admin/users") || urlObj.pathname === "/api/admin/exports" || urlObj.pathname === "/api/admin/database/backup" || urlObj.pathname === "/api/admin/system/health";
    if (req.method !== "GET" && req.method !== "HEAD") {
      global.__adminReadCache.clear();
    } else if (req.method === "GET" && !skipAdminCache && urlObj.pathname !== "/api/admin/marketing") {
      const cacheKey = JSON.stringify([activeUser.id, urlObj.pathname, urlObj.search]);
      const hit = global.__adminReadCache.get(cacheKey);
      if (hit && (Date.now() - hit.ts) < 15000) {
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Admin-Cache", "HIT");
        res.end(hit.body);
        return;
      }
      const origEnd = res.end.bind(res);
      res.end = function (chunk, encoding, cb) {
        try {
          if (res.statusCode === 200 && typeof chunk === "string" && chunk.startsWith("{")) {
            if (global.__adminReadCache.size > 100) global.__adminReadCache.clear();
            global.__adminReadCache.set(cacheKey, { ts: Date.now(), body: chunk });
          }
        } catch (_) {}
        return origEnd(chunk, encoding, cb);
      };
    }
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/session") {
    sendJson(res, 200, { ok: true });
    return;
  }

  // GET Admin Telemetry Stats
  if (req.method === "GET" && urlObj.pathname === "/api/admin/stats") {
    const stats = await db.getStats();
    sendJson(res, 200, { ok: true, stats });
    return;
  }

  // GET Admin Activity Log
  if (req.method === "GET" && urlObj.pathname === "/api/admin/activity-log") {
    sendJson(res, 200, { ok: true, logs: adminActivityLog });
    return;
  }

  // GET User List (Server-side paginated, filtered, sorted, redacted operational metadata)
  if (req.method === "GET" && urlObj.pathname === "/api/admin/users") {
    const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
    const data = await db.getUsersPaginated({
      q: urlObj.searchParams.get("q") || "",
      status: urlObj.searchParams.get("status") || "all",
      tier: urlObj.searchParams.get("tier") || "all",
      role: urlObj.searchParams.get("role") || "all",
      sortBy: urlObj.searchParams.get("sortBy") || "createdAt",
      sortDir: urlObj.searchParams.get("sortDir") || "desc",
      page: Number(urlObj.searchParams.get("page") || 1),
      pageSize: Number(urlObj.searchParams.get("pageSize") || 25),
      environment: envName === "live" ? "live" : "test"
    });
    sendJson(res, 200, { ok: true, ...data });
    return;
  }

  // User Management Mutations (Strict method, body limit, owner protection, persistent audit)
  if (urlObj.pathname.startsWith("/api/admin/users/")) {
    const remainingPath = urlObj.pathname.substring("/api/admin/users/".length);
    const isOwnerProtected = (u, targetId) => Boolean(!u || ["admin", "owner"].includes(u.role) || targetId === activeUser.id);


    if (remainingPath.endsWith("/tier")) {
      return sendJson(res, 410, {
        ok: false,
        error: "Direct tier mutation is disabled. Use POST /api/admin/grants with a mandatory reason."
      });
    }

    // Disallow admin promotion/demotion via ordinary user management UI
    if (remainingPath.endsWith("/role")) {
      return sendJson(res, 403, {
        ok: false,
        error: "Administrator provisioning is restricted to ADMIN_EMAILS configuration."
      });
    }

    if (remainingPath.endsWith("/status")) {
      if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method not allowed" });
      const userId = remainingPath.substring(0, remainingPath.lastIndexOf("/status"));
      if (!userId) return sendJson(res, 400, { ok: false, error: "User ID is required" });
      let body;
      try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
      try {
        const incoming = JSON.parse(body || "{}");
        const status = incoming.status;
        if (!["active", "suspended"].includes(status)) {
          return sendJson(res, 400, { ok: false, error: "Status must be 'active' or 'suspended'" });
        }
        const target = await db.getUserById(userId);
        if (!target) return sendJson(res, 404, { ok: false, error: "User not found" });
        if (status === "suspended" && isOwnerProtected(target, userId)) {
          return sendJson(res, 403, { ok: false, error: "Owner and administrator accounts cannot be suspended here." });
        }
        await db.updateUserStatus(userId, status);
        await db.recordAdminAuditLog({
          adminUserId: activeUser.id,
          adminEmail: activeUser.email,
          action: status === "suspended" ? "admin_user_suspended" : "admin_user_reinstated",
          targetUserId: userId,
          reason: String(incoming.reason || "Admin status change").slice(0, 300)
        });
        await db.recordSecurityEvent({
          eventType: status === "suspended" ? "account_suspended" : "account_reinstated",
          severity: status === "suspended" ? "warning" : "info",
          actorId: activeUser.id,
          targetId: userId,
          summary: `Account ${userId.slice(0, 8)} status -> ${status}`
        });
        logAdminActivity(`Updated status for user ${userId.slice(0, 8)} to ${status}`);
        sendJson(res, 200, { ok: true, message: `User status updated to ${status}` });
      } catch (e) {
        sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
      }
      return;
    }

    if (remainingPath.endsWith("/suspend")) {
      if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method not allowed" });
      const userId = remainingPath.substring(0, remainingPath.lastIndexOf("/suspend"));
      if (!userId) return sendJson(res, 400, { ok: false, error: "User ID is required" });
      const target = await db.getUserById(userId);
      if (!target) return sendJson(res, 404, { ok: false, error: "User not found" });
      if (isOwnerProtected(target, userId)) {
        return sendJson(res, 403, { ok: false, error: "Owner and administrator accounts cannot be suspended." });
      }
      await db.updateUserStatus(userId, "suspended");
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_user_suspended", targetUserId: userId, reason: "Suspended via Admin Console" });
      await db.recordSecurityEvent({ eventType: "account_suspended", severity: "warning", actorId: activeUser.id, targetId: userId, summary: `Account ${userId.slice(0, 8)} suspended` });
      logAdminActivity(`Suspended account for user ${userId.slice(0, 8)}`);
      return sendJson(res, 200, { ok: true, message: "User suspended" });
    }

    if (remainingPath.endsWith("/reinstate")) {
      if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method not allowed" });
      const userId = remainingPath.substring(0, remainingPath.lastIndexOf("/reinstate"));
      if (!userId) return sendJson(res, 400, { ok: false, error: "User ID is required" });
      const success = await db.updateUserStatus(userId, "active");
      if (!success) return sendJson(res, 404, { ok: false, error: "User not found" });
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_user_reinstated", targetUserId: userId, reason: "Reinstated via Admin Console" });
      await db.recordSecurityEvent({ eventType: "account_reinstated", severity: "info", actorId: activeUser.id, targetId: userId, summary: `Account ${userId.slice(0, 8)} reinstated` });
      logAdminActivity(`Reinstated account for user ${userId.slice(0, 8)}`);
      return sendJson(res, 200, { ok: true, message: "User reinstated" });
    }

    if (remainingPath.endsWith("/revoke-sessions")) {
      if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method not allowed" });
      const userId = remainingPath.substring(0, remainingPath.lastIndexOf("/revoke-sessions"));
      if (!userId) return sendJson(res, 400, { ok: false, error: "User ID is required" });
      let body = "{}";
      try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
      let incoming;
      try { incoming = JSON.parse(body || "{}"); } catch {
        return sendJson(res, 400, { ok: false, error: "Invalid session revocation request." });
      }
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return sendJson(res, 400, { ok: false, error: "Invalid session revocation request." });
      }
      const target = await db.getUserById(userId);
      if (!target) return sendJson(res, 404, { ok: false, error: "User not found" });
      if (isOwnerProtected(target, userId)) {
        return sendJson(res, 403, { ok: false, error: "Owner and administrator sessions cannot be revoked here." });
      }
      const disconnectExt = incoming.disconnectExtension === true;
      const ok = await db.revokeUserSessions(userId, disconnectExt);
      if (!ok) return sendJson(res, 404, { ok: false, error: "User not found" });
      await db.recordAdminAuditLog({
        adminUserId: activeUser.id,
        adminEmail: activeUser.email,
        action: disconnectExt ? "admin_extension_disconnected" : "admin_sessions_revoked",
        targetUserId: userId,
        reason: String(incoming.reason || "Security / support action").slice(0, 300)
      });
      await db.recordSecurityEvent({
        eventType: "session_revoked",
        severity: "info",
        actorId: activeUser.id,
        targetId: userId,
        summary: `Sessions revoked (disconnectExtension=${disconnectExt}) for ${userId.slice(0, 8)}`
      });
      logAdminActivity(`Revoked sessions for ${userId.slice(0, 8)}`);
      return sendJson(res, 200, { ok: true, message: disconnectExt ? "Sessions & extension disconnected" : "User sessions revoked" });
    }

    if (remainingPath.endsWith("/notes")) {
      if (req.method !== "POST") return sendJson(res, 405, { ok: false, error: "Method not allowed" });
      const userId = remainingPath.substring(0, remainingPath.lastIndexOf("/notes"));
      if (!userId) return sendJson(res, 400, { ok: false, error: "User ID is required" });
      let body = "{}";
      try { body = await readBody(req, 8192); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
      try {
        const incoming = JSON.parse(body || "{}");
        const ok = await db.updateUserAdminNotes(userId, incoming.adminNotes || "");
        if (!ok) return sendJson(res, 404, { ok: false, error: "User not found" });
        await db.recordAdminAuditLog({
          adminUserId: activeUser.id,
          adminEmail: activeUser.email,
          action: "admin_user_notes_updated",
          targetUserId: userId,
          reason: "Support notes updated"
        });
        return sendJson(res, 200, { ok: true, message: "Support notes saved" });
      } catch (e) {
        return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
      }
    }

    if (req.method === "DELETE" && !remainingPath.includes("/")) {
      const userIdToDelete = remainingPath;
      if (!userIdToDelete) return sendJson(res, 400, { ok: false, error: "User ID is required" });
      const target = await db.getUserById(userIdToDelete);
      if (!target) return sendJson(res, 404, { ok: false, error: "User not found" });
      if (isOwnerProtected(target, userIdToDelete)) {
        return sendJson(res, 403, { ok: false, error: "Owner and administrator accounts cannot be deleted via user management." });
      }
      await db.deleteUser(userIdToDelete);
      await db.recordAdminAuditLog({
        adminUserId: activeUser.id,
        adminEmail: activeUser.email,
        action: "admin_user_deleted",
        targetUserId: userIdToDelete,
        reason: "Deleted via Admin Console"
      });
      await db.recordSecurityEvent({
        eventType: "account_deleted_by_admin",
        severity: "warning",
        actorId: activeUser.id,
        targetId: userIdToDelete,
        summary: `Account ${userIdToDelete.slice(0, 8)} deleted by admin`
      });
      logAdminActivity(`Permanently deleted user ${userIdToDelete.slice(0, 8)}`);
      return sendJson(res, 200, { ok: true, message: "User deleted" });
    }
  }

  // GET Field Reports Queue
  if (req.method === "GET" && urlObj.pathname === "/api/reports") {
    const reports = await db.getReports();
    sendJson(res, 200, { ok: true, reports });
    return;
  }

  // GET /api/admin/tool-usage
  if (req.method === "GET" && urlObj.pathname === "/api/admin/tool-usage") {
    const stats = await db.getStats();
    const dynamicTools = {
      ...toolUsageCounters,
      resumeBuilder: {
        ...toolUsageCounters.resumeBuilder,
        total: Math.max(toolUsageCounters.resumeBuilder.total, stats.resumeBuilds || 0)
      },
      coverLetter: {
        ...toolUsageCounters.coverLetter,
        total: Math.max(toolUsageCounters.coverLetter.total, stats.coverLetters || 0)
      },
      atsChecker: {
        ...toolUsageCounters.atsChecker,
        total: Math.max(toolUsageCounters.atsChecker.total, stats.atsScans || 0)
      },
      autofill: {
        ...toolUsageCounters.autofill,
        total: Math.max(toolUsageCounters.autofill.total, stats.autofillHits || 0)
      }
    };
    sendJson(res, 200, { ok: true, tools: dynamicTools });
    return;
  }

  // POST /api/admin/banner
  if (req.method === "POST" && urlObj.pathname === "/api/admin/banner") {
    let body;
    try { body = await readBody(req, 8192); } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const incoming = JSON.parse(body || "{}");
      const webUrl = value => {
        if (!value) return "";
        const url = new URL(String(value));
        if (url.protocol !== "https:" || url.username || url.password || String(value).length > 1000) {
          throw new Error("Use an HTTPS URL without credentials.");
        }
        return url.href;
      };
      const banner = {
        active: incoming.active === true,
        text: typeof incoming.text === "string" ? incoming.text.slice(0, 500).trim() : "",
        severity: ["info","warning","critical"].includes(incoming.severity) ? incoming.severity : "info",
        imageUrl: webUrl(incoming.imageUrl),
        imageAlt: String(incoming.imageAlt || "").trim().slice(0, 150),
        linkUrl: webUrl(incoming.linkUrl),
        linkLabel: String(incoming.linkLabel || "").trim().slice(0, 60),
        setAt: new Date().toISOString()
      };
      if ((banner.active && !banner.text) || (banner.imageUrl && !banner.imageAlt) ||
          Boolean(banner.linkUrl) !== Boolean(banner.linkLabel)) {
        return sendJson(res, 400, { ok: false, error: "Add a banner message, alt text for an image, and both a button label and link if used." });
      }
      await db.savePlatformConfig("banner", banner, activeUser.id, "Banner updated");
      platformConfig.banner = banner;
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_banner_updated", reason: `active=${platformConfig.banner.active}`, metadata: { severity: platformConfig.banner.severity } });
      logAdminActivity(`Banner ${platformConfig.banner.active ? "activated" : "cleared"}`);
      sendJson(res, 200, { ok: true, banner: platformConfig.banner });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid payload" });
    }
    return;
  }

  // POST /api/admin/features
  if (req.method === "POST" && urlObj.pathname === "/api/admin/features") {
    let body;
    try { body = await readBody(req, 4096); } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const incoming = JSON.parse(body || "{}");
      const feature = incoming.feature;
      if (!feature || !Object.prototype.hasOwnProperty.call(platformConfig.featureFlags, feature)) {
        return sendJson(res, 400, { ok: false, error: "Invalid feature name" });
      }
      await ensurePlatformConfigLoaded();
      if (typeof incoming.enabled !== "boolean") return sendJson(res, 400, { ok: false, error: "Invalid feature state" });
      const prev = platformConfig.featureFlags[feature];
      const next = { ...platformConfig.featureFlags, [feature]: incoming.enabled };
      await db.savePlatformConfig("feature_flags", next, activeUser.id, `${feature}: ${prev} -> ${incoming.enabled}`);
      platformConfig.featureFlags = next;
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_feature_flag_updated", reason: `${feature}=${platformConfig.featureFlags[feature]}`, metadata: { feature, prev, next: platformConfig.featureFlags[feature] } });
      logAdminActivity(`Feature '${feature}' set to ${platformConfig.featureFlags[feature]}`);
      sendJson(res, 200, { ok: true, features: platformConfig.featureFlags });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid payload" });
    }
    return;
  }

  // GET /api/admin/rate-limits — view active IP rate-limits and locked accounts
  if (req.method === "GET" && urlObj.pathname === "/api/admin/rate-limits") {
    const activeIps = [];
    const now = Date.now();
    const BUCKET_LIMITS = {
      ":global": 120,
      ":auth": 10,
      ":admin-auth": 5,
      ":feedback": 10,
      ":telemetry": 30,
      ":analytics": 60,
      ":ats-anon": 10,
      ":resume-anon": 10,
      ":cover-letter-anon": 10
    };
    for (const [ip, timestamps] of ipRateLimits.entries()) {
      const recent = timestamps.filter(t => now - t < 60000);
      if (recent.length > 0) {
        const suffix = Object.keys(BUCKET_LIMITS).find(s => ip.endsWith(s));
        const limit = suffix ? BUCKET_LIMITS[suffix] : 20;
        activeIps.push({ ip, attempts: recent.length, limit, isBlocked: recent.length >= limit });
      }
    }
    const lockedAccounts = [];
    for (const [email, entry] of loginFailures.entries()) {
      if (entry.lockedUntil && now < entry.lockedUntil) {
        lockedAccounts.push({ email, lockedUntil: entry.lockedUntil, remainingSec: Math.round((entry.lockedUntil - now) / 1000) });
      }
    }
    sendJson(res, 200, { ok: true, activeIps, lockedAccounts });
    return;
  }

  // POST /api/admin/rate-limits/unblock — unblock an IP or unlock an account
  if (req.method === "POST" && urlObj.pathname === "/api/admin/rate-limits/unblock") {
    let body;
    try { body = await readBody(req, 4096); } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const incoming = JSON.parse(body || "{}");
      if (incoming.ip) {
        ipRateLimits.delete(incoming.ip);
        logAdminActivity(`Unblocked IP: ${incoming.ip}`);
      }
      if (incoming.email) {
        clearLoginFailures(incoming.email);
        logAdminActivity(`Unlocked account: ${incoming.email}`);
      }
      sendJson(res, 200, { ok: true, message: "Unblocked successfully." });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Bad request" });
    }
    return;
  }

  // GET /api/admin/role-presets — view all ATS role presets
  if (req.method === "GET" && (urlObj.pathname === "/api/admin/role-presets" || urlObj.pathname === "/api/ats/roles")) {
    sendJson(res, 200, { ok: true, roles: platformConfig.rolePresets });
    return;
  }

  // POST /api/admin/role-presets — add or edit an ATS role preset
  if (req.method === "POST" && urlObj.pathname === "/api/admin/role-presets") {
    let body;
    try { body = await readBody(req, 16384); } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const incoming = JSON.parse(body || "{}");
      if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
        return sendJson(res, 400, { ok: false, error: "Invalid payload" });
      }
      const key = typeof incoming.key === "string" ? incoming.key.toLowerCase().trim().replace(/[^a-z0-9_]/g, "") : "";
      if (!key || FORBIDDEN_PROTO_KEYS.has(key)) return sendJson(res, 400, { ok: false, error: "Invalid role key identifier" });
      
      const name = typeof incoming.name === "string" ? incoming.name.slice(0, 100).trim() : key;
      const keywords = Array.isArray(incoming.keywords) ? incoming.keywords.map(k => String(k).toLowerCase().trim()).filter(Boolean) : [];
      const skills = Array.isArray(incoming.skills) ? incoming.skills.map(s => String(s).toLowerCase().trim()).filter(Boolean) : [];

      if (Object.getPrototypeOf(platformConfig.rolePresets) !== null) {
        platformConfig.rolePresets = Object.assign(Object.create(null), platformConfig.rolePresets);
      }
      platformConfig.rolePresets[key] = { name, keywords, skills };
      await db.savePlatformConfig("role_presets", platformConfig.rolePresets, activeUser.id, `Upserted preset ${key}`);
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_role_preset_updated", reason: `Preset ${key}` });
      logAdminActivity(`Updated ATS role preset: ${name} (${key})`);
      sendJson(res, 200, { ok: true, roles: platformConfig.rolePresets });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid payload" });
    }
    return;
  }

  // DELETE /api/admin/role-presets/:key — delete a role preset
  if (req.method === "DELETE" && /^\/api\/admin\/role-presets\/[^/]+$/.test(urlObj.pathname)) {
    const key = urlObj.pathname.split("/")[4];
    if (!key || FORBIDDEN_PROTO_KEYS.has(key)) return sendJson(res, 400, { ok: false, error: "Invalid role key identifier" });
    if (key === "default") return sendJson(res, 400, { ok: false, error: "Cannot delete default preset" });
    if (Object.hasOwn(platformConfig.rolePresets, key)) {
      delete platformConfig.rolePresets[key];
      await db.savePlatformConfig("role_presets", platformConfig.rolePresets, activeUser.id, `Deleted preset ${key}`);
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_role_preset_deleted", reason: `Preset ${key}` });
      logAdminActivity(`Deleted ATS role preset: ${key}`);
      sendJson(res, 200, { ok: true, roles: platformConfig.rolePresets });
    } else {
      sendJson(res, 404, { ok: false, error: "Role preset not found" });
    }
    return;
  }

  // GET /api/admin/access-log (backed by persistent security_events)
  if (req.method === "GET" && urlObj.pathname === "/api/admin/access-log") {
    const events = await db.getSecurityEvents({ limit: 100 });
    sendJson(res, 200, { ok: true, log: events });
    return;
  }

  // GET /api/admin/issues -- field reports + API error log combined
  if (req.method === "GET" && urlObj.pathname === "/api/admin/issues") {
    const reports = await db.getReports();
    sendJson(res, 200, { ok: true, fieldReports: reports, apiErrors: apiErrorLog });
    return;
  }

  // POST /api/admin/issues/:id/resolve
  if (req.method === "POST" && /^\/api\/admin\/issues\/[^/]+\/resolve$/.test(urlObj.pathname)) {
    const reportId = urlObj.pathname.split("/")[4];
    if (!reportId) return sendJson(res, 400, { ok: false, error: "Report ID required" });
    const success = await db.resolveReport(reportId);
    if (success) {
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_issue_resolved", targetUserId: reportId, reason: "Portal issue resolved" });
    }
    sendJson(res, success ? 200 : 404, { ok: success });
    return;
  }

  // GET /api/admin/analytics -- time-series and aggregate data for analytics page
  if (req.method === "GET" && urlObj.pathname === "/api/admin/analytics") {
    const stats = await db.getStats();
    const funnel = await db.getAnalyticsSummary(null);
    sendJson(res, 200, {
      ok: true,
      stats,
      toolSummary: toolUsageCounters,
      funnel,
      accessLog: accessAuditLog.slice(0, 20)
    });
    return;
  }

  if (urlObj.pathname === "/api/admin/public-page" && ["GET", "POST"].includes(req.method)) {
    const page = urlObj.searchParams.get("page");
    if (!publicPageKeys.has(page)) return sendJson(res, 404, { ok: false, error: "Unknown public page." });
    const key = `public_page_${page}`;
    try {
      if (req.method === "GET") {
        const [saved, history] = await Promise.all([db.getPlatformConfig(key), db.getPlatformConfigRevisions(key, 40)]);
        const revisions = history.filter(entry => ["publish", "rollback"].includes(entry.value?.lastAction))
          .map(({ id, createdAt, reason }) => ({ id, createdAt, reason }));
        return sendJson(res, 200, { ok: true, ...saved?.value, revisions });
      }
      let input;
      try { input = JSON.parse(await readBody(req, 8192)); } catch {
        return sendJson(res, 400, { ok: false, error: "Invalid page settings." });
      }
      if (!["draft", "publish", "rollback"].includes(input?.action)) {
        return sendJson(res, 400, { ok: false, error: "Unknown publishing action." });
      }
      return await withPublicPageWrite(page, async () => {
        const saved = await db.getPlatformConfig(key);
        const current = saved?.value || {};
        if ((input.revision || null) !== (current.revision || null)) {
          return sendJson(res, 409, { ok: false, error: "The page changed. Reload the draft before making changes." });
        }
        const next = { ...current, lastAction: input.action, revision: crypto.randomUUID() };
        if (input.action === "draft") {
          const draft = normalizePublicPageDraft(input.content);
          if (!draft) return sendJson(res, 400, { ok: false, error: "Enter plain text within the indicated field limits." });
          next.draft = draft;
        } else if (input.action === "publish") {
          if (!current.draft) return sendJson(res, 400, { ok: false, error: "Save a draft before publishing." });
          next.published = current.draft;
        } else {
          let restored = null;
          if (input.restore !== "default") {
            const history = await db.getPlatformConfigRevisions(key, 40);
            const entry = history.find(item => item.id === input.restore && ["publish", "rollback"].includes(item.value?.lastAction));
            if (!entry) return sendJson(res, 404, { ok: false, error: "Published revision is unavailable." });
            restored = entry.value.published || null;
          }
          next.published = restored;
        }
        await db.savePlatformConfig(key, next, activeUser.id, `Page ${page}: ${input.action}`);
        return sendJson(res, 200, { ok: true, ...next });
      });
    } catch {
      return sendJson(res, 503, { ok: false, error: "Page settings are unavailable. Try again." });
    }
  }

  // ── CMS CONTROLLER ENDPOINTS ──────────────────────────────────────
  // GET /api/admin/cms
  if (req.method === "GET" && urlObj.pathname === "/api/admin/cms") {
    const cms = await readCmsConfig();
    sendJson(res, 200, { ok: true, cms });
    return;
  }

  // POST /api/admin/cms
  if (req.method === "POST" && urlObj.pathname === "/api/admin/cms") {
    let body;
    try { body = await readBody(req, 64 * 1024); } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const incoming = JSON.parse(body || "{}");
      if (typeof incoming.maintenance?.active !== "boolean" || typeof incoming.maintenance.message !== "string") {
        return sendJson(res, 400, { ok: false, error: "Invalid maintenance settings" });
      }
      const next = { ...await readCmsConfig(), maintenance: {
        active: incoming.maintenance.active,
        message: incoming.maintenance.message.trim().slice(0, 500)
      } };
      await db.savePlatformConfig("cms", next, activeUser.id, "Maintenance settings updated");
      cmsRevision++;
      cmsCache = { value: next, expiresAt: Date.now() + 5000 };
      logAdminActivity(`Updated platform CMS & copy settings`);
      sendJson(res, 200, { ok: true, message: "CMS settings saved successfully" });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid CMS configuration format" });
    }
    return;
  }

  // Discovery file publishing uses the same revisioned store as other platform settings.
  if (urlObj.pathname === "/api/admin/llms-config") {
    if (req.method === "GET") {
      try {
        sendJson(res, 200, { ok: true, ...await readDiscoveryConfig() });
      } catch {
        sendJson(res, 503, { ok: false, error: "Discovery settings are unavailable." });
      }
      return;
    }
    if (req.method === "POST") {
      let body;
      try { body = await readBody(req, 128 * 1024); } catch {
        return sendJson(res, 413, { ok: false, error: "Discovery files are too large." });
      }
      let incoming;
      try { incoming = JSON.parse(body); } catch {
        return sendJson(res, 400, { ok: false, error: "Invalid discovery settings." });
      }
      const keys = ["llmsTxt", "llmsFullTxt"];
      if (!keys.every(key => typeof incoming?.[key] === "string" &&
          Boolean(incoming[key].trim()) && !incoming[key].includes("\u0000"))) {
        return sendJson(res, 400, { ok: false, error: "Both discovery files must contain plain text." });
      }
      try {
        const next = Object.fromEntries(keys.map(key => [key, incoming[key].replace(/\r\n/g, "\n")]));
        await db.savePlatformConfig("discovery", next, activeUser.id, "Published discovery files");
        sendJson(res, 200, { ok: true, message: "Discovery revision saved." });
      } catch {
        sendJson(res, 503, { ok: false, error: "Could not save the discovery revision." });
      }
      return;
    }
  }

  // Legacy full-database JSON download disabled for privacy & PG accuracy
  if (req.method === "GET" && urlObj.pathname === "/api/admin/database/backup") {
    return sendJson(res, 410, {
      ok: false,
      error: "Direct full-database download is disabled. Use Supabase automated backups or GET /api/admin/exports for bounded, redacted operational reports."
    });
  }

  // ── USER IMPERSONATION / MASQUERADE (Disabled by default; requires explicit flag & audit reason) ──
  // POST /api/admin/users/:id/impersonate
  if (req.method === "POST" && /^\/api\/admin\/users\/[^/]+\/impersonate$/.test(urlObj.pathname)) {
    if (process.env.ENABLE_ADMIN_IMPERSONATION !== "true") {
      return sendJson(res, 403, { ok: false, error: "User impersonation is disabled for privacy & least-privilege compliance." });
    }
    let body = "{}";
    try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    let reason = "";
    try { reason = String((JSON.parse(body || "{}").reason) || "").trim(); } catch (e) {}
    if (reason.length < 10) {
      return sendJson(res, 400, { ok: false, error: "An audit reason (minimum 10 characters) is required." });
    }
    const targetUserId = urlObj.pathname.split("/")[4];
    const targetUser = await db.getUserById(targetUserId);
    if (!targetUser) {
      sendJson(res, 404, { ok: false, error: "Target user not found" });
      return;
    }
    if (targetUser.role === "admin") {
      sendJson(res, 403, { ok: false, error: "Cannot impersonate administrative accounts" });
      return;
    }
    // Generate a short-lived JWT token for impersonating this non-admin user
    const jwtSecret = process.env.JWT_SECRET || auth.JWT_SECRET;
    const impersonateToken = jwt.sign(
      {
        sub: targetUser.id,
        email: targetUser.email,
        name: targetUser.name,
        role: "user",
        iss: "jobxapply",
        aud: "jobxapply-impersonation",
        impersonated: true,
        impersonatedBy: activeUser ? activeUser.id : "admin"
      },
      jwtSecret,
      { expiresIn: "15m" }
    );
    await db.recordAdminAuditLog({
      adminUserId: activeUser.id,
      adminEmail: activeUser.email,
      action: "admin_impersonate_user",
      targetUserId: targetUser.id,
      reason
    });
    logAdminActivity(`Admin initiated audited masquerade session for user: ${targetUser.email}`);
    sendJson(res, 200, {
      ok: true,
      token: impersonateToken,
      user: { id: targetUser.id, email: targetUser.email, name: targetUser.name, role: "user" }
    });
    return;
  }

  // GET /api/admin/users/:id/profile (Least-privilege redacted operational metadata ONLY — no private docs/PII)
  if (req.method === "GET" && /^\/api\/admin\/users\/[^/]+\/profile$/.test(urlObj.pathname)) {
    const targetUserId = urlObj.pathname.split("/")[4];
    try {
      const reason = String(urlObj.searchParams.get("reason") || req.headers["x-audit-reason"] || "").trim();
      const userMeta = await db.getUserById(targetUserId);
      if (!userMeta) return sendJson(res, 404, { ok: false, error: "User not found" });
      await db.recordAdminAuditLog({
        adminUserId: activeUser.id,
        adminEmail: activeUser.email,
        action: "admin_user_metadata_viewed",
        targetUserId,
        reason: reason || "Support metadata inspection"
      });
      const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
      const [ent, legalAcc] = await Promise.all([
        db.getEntitlement(targetUserId, envName === "live" ? "live" : "test").catch(() => null),
        db.getLegalAcceptance(targetUserId, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION).catch(() => null)
      ]);
      const maskEmailOp = (em) => {
        if (!em || !em.includes("@")) return "";
        const [u, d] = em.split("@");
        return (u.length > 2 ? u[0] + "***" + u[u.length - 1] : u[0] + "***") + "@" + d;
      };
      sendJson(res, 200, {
        ok: true,
        user: {
          id: userMeta.id,
          emailMasked: maskEmailOp(userMeta.email),
          nameMasked: userMeta.name ? String(userMeta.name).slice(0, 1) + "***" : "",
          role: userMeta.role,
          tier: ent && ent.status === "active" && (!ent.expiresAt || ent.expiresAt > Date.now()) ? "pro" : "free",
          status: userMeta.status || "active",
          createdAt: userMeta.createdAt,
          lastActiveAt: userMeta.lastActiveAt || userMeta.lastSync,
          authMethod: userMeta.authMethod || "google",
          extensionVersion: userMeta.extensionVersion || "",
          extensionBrowser: userMeta.extensionBrowser || "",
          adminNotes: userMeta.adminNotes || "",
          entitlement: ent ? { planId: ent.planId, status: ent.status, expiresAt: ent.expiresAt, source: String(ent.sourcePaymentId || "").startsWith("admin_grant_") ? "admin_grant" : "razorpay" } : null,
          legal: legalAcc ? { termsVersion: legalAcc.termsVersion, privacyVersion: legalAcc.privacyVersion, analyticsOptIn: Boolean(legalAcc.analyticsOptIn), acceptedAt: legalAcc.acceptedAt } : null
        }
      });
    } catch (_) {
      sendJson(res, 503, { ok: false, error: "Account metadata is temporarily unavailable." });
    }
    return;
  }

  // Unrestricted profile overwrite disabled for privacy & integrity
  if (req.method === "PUT" && /^\/api\/admin\/users\/[^/]+\/profile$/.test(urlObj.pathname)) {
    return sendJson(res, 410, {
      ok: false,
      error: "Direct administrative profile editing is disabled for user data privacy."
    });
  }

  // ── SYSTEM HEALTH & TELEMETRY ─────────────────────────────────────
  // GET /api/admin/system/health
  if (req.method === "GET" && urlObj.pathname === "/api/admin/system/health") {
    const mem = process.memoryUsage();
    const pHealth = validatePaymentEnv();
    sendJson(res, 200, {
      ok: true,
      nodeVersion: process.version,
      platform: process.platform,
      uptimeSeconds: Math.floor(process.uptime()),
      memory: {
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024)
      },
      pgAvailable: db.isPgAvailable(),
      poolStats: db.getPoolStats(),
      paymentHealth: pHealth,
      emailStatus: emailService.getConfigStatus(),
      activeSseClients: clients.size,
      workspace: { active: activeWork, queued: workQueue.length },
      eventLoopP99Ms: Math.round(eventLoopDelay.percentile(99) / 1e6),
      toolUsage: toolUsageCounters,
      rateLimitsActive: ipRateLimits.size,
      recentErrors: apiErrorLog.slice(0, 30)
    });
    return;
  }

  // GET /api/admin/overview — Real DB-backed executive dashboard metrics
  if (req.method === "GET" && urlObj.pathname === "/api/admin/overview") {
    const fromMs = urlObj.searchParams.get("from") ? Number(urlObj.searchParams.get("from")) : null;
    const toMs = urlObj.searchParams.get("to") ? Number(urlObj.searchParams.get("to")) : null;
    const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
    const activeEnv = envName === "live" ? "live" : "test";
    const metrics = await db.getExecutiveMetrics({ fromMs, toMs, environment: activeEnv });
    const allPayments = await db.getAdminPayments({ environment: activeEnv, limit: 500 });
    const allRefunds = await db.getAdminRefunds({ environment: activeEnv, limit: 500 });
    const funnel = await db.getAnalyticsSummary(activeEnv);
    let grossPaise = 0, capturedCount = 0, failedCount = 0, refundedPaise = 0;
    for (const p of allPayments) {
      if (String(p.razorpayPaymentId || "").startsWith("admin_grant_")) continue;
      if (p.entitlementStatus === "fulfilled" || p.paymentStatus === "captured") {
        grossPaise += Number(p.amount || 0);
        capturedCount++;
      } else if (p.paymentStatus === "failed") {
        failedCount++;
      }
    }
    for (const r of allRefunds) {
      if (r.refundStatus === "processed") refundedPaise += Number(r.amount || 0);
    }
    sendJson(res, 200, {
      ok: true,
      environment: activeEnv,
      metrics: {
        ...metrics,
        grossRevenuePaise: grossPaise,
        refundedPaise,
        netRevenuePaise: Math.max(0, grossPaise - refundedPaise),
        successfulPayments: capturedCount,
        failedPayments: failedCount,
        autofillSucceeded: funnel.autofill_succeeded || funnel.first_autofill_succeeded || 0,
        autofillFailed: funnel.autofill_failed || 0
      },
      definitions: {
        dau: "Unique users with last_active_at within past 24h",
        wau: "Unique users with last_active_at within past 7d",
        mau: "Unique users with last_active_at within past 30d",
        netRevenue: "Captured live/test Razorpay payments minus processed refunds (excludes admin grants)"
      }
    });
    return;
  }

  // ── DECLARATIVE PORTAL MANAGER & POST /api/maps ────────────────────
  const validatePortalFields = (fieldsObj) => {
    if (!fieldsObj || typeof fieldsObj !== "object" || Array.isArray(fieldsObj)) return null;
    const clean = Object.create(null);
    for (const [k, v] of Object.entries(fieldsObj)) {
      const key = String(k).trim().slice(0, 64);
      if (!key || FORBIDDEN_PROTO_KEYS.has(key)) {
        return { error: `Forbidden field key '${key}'` };
      }
      const sel = typeof v === "string" ? v.trim().slice(0, 256) : (v && typeof v.selector === "string" ? v.selector.trim().slice(0, 256) : "");
      if (!sel) continue;
      if (/javascript:|<script|on\w+\s*=|eval\s*\(|Function\s*\(/i.test(sel)) {
        return { error: `Unsafe selector rejected for field '${key}'` };
      }
      clean[key] = sel;
    }
    return { clean };
  };

  if (req.method === "GET" && urlObj.pathname === "/api/admin/portals") {
    const dbPortals = await db.getPortalConfigs();
    const byKey = new Map(dbPortals.map(p => [p.portalKey, p]));
    const staticMaps = portalMaps.maps || {};
    for (const [key, fields] of Object.entries(staticMaps)) {
      if (!byKey.has(key)) {
        byKey.set(key, {
          portalKey: key, name: key, domain: `${key}.com`, urlPattern: `^https://.*${key}.*`,
          tier: 2, enabled: true, draftFields: null, publishedFields: fields,
          version: 1, compatibilityStatus: "baseline", lastVerifiedAt: null, failureCount: 0
        });
      }
    }
    sendJson(res, 200, { ok: true, portals: Array.from(byKey.values()) });
    return;
  }

  if (req.method === "POST" && /^\/api\/admin\/portals\/[^/]+\/draft$/.test(urlObj.pathname)) {
    const portalKey = urlObj.pathname.split("/")[4].toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!portalKey || portalKey.length < 2) return sendJson(res, 400, { ok: false, error: "Invalid portal key" });
    let body;
    try { body = await readBody(req, 65536); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    try {
      const incoming = JSON.parse(body || "{}");
      const rawUrlPattern = incoming.urlPattern !== undefined && incoming.urlPattern !== null
        ? String(incoming.urlPattern)
        : `^https://.*${portalKey}.*`;
      if (rawUrlPattern.length > 300) {
        return sendJson(res, 400, { ok: false, error: "urlPattern exceeds maximum length (300)" });
      }
      if (!isSafeUrlPattern(rawUrlPattern)) {
        return sendJson(res, 400, { ok: false, error: "Unsafe or invalid regex in urlPattern" });
      }
      const urlPattern = rawUrlPattern;
      const val = validatePortalFields(incoming.fields || {});
      if (!val || val.error) return sendJson(res, 400, { ok: false, error: val?.error || "Invalid fields map" });
      const saved = await db.savePortalConfigDraft(portalKey, {
        name: String(incoming.name || portalKey).slice(0, 128),
        domain: String(incoming.domain || `${portalKey}.com`).slice(0, 255),
        urlPattern,
        tier: Number(incoming.tier || 2),
        enabled: incoming.enabled !== false,
        fields: val.clean
      }, activeUser.id);
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_portal_draft_saved", targetUserId: portalKey, reason: "Draft updated" });
      sendJson(res, 200, { ok: true, portal: saved });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    return;
  }

  if (req.method === "POST" && /^\/api\/admin\/portals\/[^/]+\/publish$/.test(urlObj.pathname)) {
    const portalKey = urlObj.pathname.split("/")[4];
    let body = "{}";
    try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    let incoming;
    try {
      incoming = JSON.parse(body || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    const published = await db.publishPortalConfig(portalKey, activeUser.id, incoming.note || "Published via Admin Console");
    if (!published) return sendJson(res, 404, { ok: false, error: "Portal config not found" });
    await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_portal_published", targetUserId: portalKey, reason: `v${published.version}` });
    sendJson(res, 200, { ok: true, portal: published });
    return;
  }

  if (req.method === "POST" && /^\/api\/admin\/portals\/[^/]+\/rollback$/.test(urlObj.pathname)) {
    const portalKey = urlObj.pathname.split("/")[4];
    let body = "{}";
    try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    let incoming;
    try {
      incoming = JSON.parse(body || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    const rolled = await db.rollbackPortalConfig(portalKey, incoming.version, activeUser.id);
    if (!rolled) return sendJson(res, 404, { ok: false, error: "Revision not found" });
    await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_portal_rollback", targetUserId: portalKey, reason: `Rolled back to v${incoming.version}` });
    sendJson(res, 200, { ok: true, portal: rolled });
    return;
  }

  if (req.method === "GET" && /^\/api\/admin\/portals\/[^/]+\/revisions$/.test(urlObj.pathname)) {
    const portalKey = urlObj.pathname.split("/")[4];
    const revisions = await db.getPortalConfigRevisions(portalKey, 20);
    sendJson(res, 200, { ok: true, revisions });
    return;
  }

  // POST /api/maps — Declarative save for portal-maps.html (validates & publishes safely)
  if (req.method === "POST" && urlObj.pathname === "/api/maps") {
    let body;
    try { body = await readBody(req, 131072); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    try {
      const incoming = JSON.parse(body || "{}");
      const mapsObj = incoming.maps;
      if (!mapsObj || typeof mapsObj !== "object" || Array.isArray(mapsObj)) return sendJson(res, 400, { ok: false, error: "maps object is required" });
      for (const [portalKey, fields] of Object.entries(mapsObj)) {
        const cleanKey = String(portalKey).toLowerCase().replace(/[^a-z0-9_-]/g, "");
        if (FORBIDDEN_PROTO_KEYS.has(portalKey) || FORBIDDEN_PROTO_KEYS.has(cleanKey)) {
          return sendJson(res, 400, { ok: false, error: "Forbidden portal key" });
        }
        if (!cleanKey) continue;
        const val = validatePortalFields(fields);
        if (!val || val.error) return sendJson(res, 400, { ok: false, error: val?.error || "Invalid field selector" });
        await db.savePortalConfigDraft(cleanKey, { name: portalKey, domain: `${cleanKey}.com`, urlPattern: `^https://.*${cleanKey}.*`, fields: val.clean }, activeUser.id);
        await db.publishPortalConfig(cleanKey, activeUser.id, "Published via /api/maps");
      }
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_maps_published", reason: "Updated portal selector maps" });
      sendJson(res, 200, { ok: true, message: "Portal maps validated and published" });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: "Invalid portal maps payload" });
    }
    return;
  }

  // ── CONFIG REVISIONS, CHECKOUT OVERRIDE & ADMIN RECONCILE ──────────
  if (req.method === "GET" && urlObj.pathname === "/api/admin/config/revisions") {
    const key = urlObj.searchParams.get("key") || "cms";
    const revisions = await db.getPlatformConfigRevisions(key, 20);
    sendJson(res, 200, { ok: true, revisions });
    return;
  }

  if (req.method === "POST" && urlObj.pathname === "/api/admin/checkout-override") {
    let body = "{}";
    try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    let incoming;
    try {
      incoming = JSON.parse(body || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    const disabled = Boolean(incoming.disabled);
    await db.savePlatformConfig("checkout_override", { disabled, reason: String(incoming.reason || "").slice(0, 200) }, activeUser.id, incoming.reason || "Checkout override");
    await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_checkout_override", reason: `disabled=${disabled}` });
    sendJson(res, 200, { ok: true, disabled });
    return;
  }

  if (req.method === "POST" && urlObj.pathname === "/api/admin/payments/reconcile") {
    let body = "{}";
    try { body = await readBody(req, 4096); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    try {
      const incoming = JSON.parse(body || "{}");
      const targetUserId = String(incoming.userId || "").trim();
      if (!targetUserId) return sendJson(res, 400, { ok: false, error: "userId is required" });
      const targetUser = await db.getUserById(targetUserId);
      if (!targetUser) return sendJson(res, 404, { ok: false, error: "User not found" });
      const result = await paymentService.reconcileUserOrders({
        user: { ...targetUser, emailVerified: true },
        orderId: incoming.orderId || null,
        rzpClient: !isProduction && global.__RAZORPAY_TEST_CLIENT__ || null
      });
      await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_payment_reconciled", targetUserId, reason: String(incoming.reason || "Manual reconciliation").slice(0, 300) });
      sendJson(res, 200, { ok: true, result });
    } catch (e) {
      sendJson(res, e.statusCode || 500, { ok: false, error: e.message || "Reconciliation failed" });
    }
    return;
  }

  // ── GROWTH, RETENTION, EXTENSION, COMMUNICATIONS, LEGAL, AUDIT & EXPORTS ──
  if (req.method === "GET" && urlObj.pathname === "/api/admin/analytics/growth") {
    const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
    const activeEnv = envName === "live" ? "live" : "test";
    const exec = await db.getExecutiveMetrics({ environment: activeEnv });
    const funnel = await db.getAnalyticsSummary(activeEnv);
    sendJson(res, 200, {
      ok: true,
      environment: activeEnv,
      funnel,
      retention: {
        dau: exec.dau,
        wau: exec.wau,
        mau: exec.mau,
        d1RetentionPct: null,
        d7RetentionPct: null,
        d30RetentionPct: null,
        cohortNote: "Cohort retention requires >= 30 days of consented analytics_events; insufficient historical data is reported as null rather than 0%."
      }
    });
    return;
  }

  // GET /api/admin/acquisition — Aggregated User Acquisition & Growth Analytics
  if (req.method === "GET" && urlObj.pathname === "/api/admin/acquisition") {
    const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
    const activeEnv = urlObj.searchParams.get("environment") === "live"
      ? "live"
      : (urlObj.searchParams.get("environment") === "test" ? "test" : (envName === "live" ? "live" : "test"));
    try {
      const data = await db.getAdminAcquisitionAnalytics({
        environment: activeEnv,
        range: urlObj.searchParams.get("range") || "all",
        from: urlObj.searchParams.get("from") || "",
        to: urlObj.searchParams.get("to") || "",
        source: urlObj.searchParams.get("source") || "all",
        category: urlObj.searchParams.get("category") || "all",
        attributionMode: urlObj.searchParams.get("attributionMode") || "self_reported",
        subscription: urlObj.searchParams.get("subscription") || "all",
        activity: urlObj.searchParams.get("activity") || "all",
        profileStatus: urlObj.searchParams.get("profileStatus") || "all",
        extensionStatus: urlObj.searchParams.get("extensionStatus") || "all",
        utmSource: urlObj.searchParams.get("utmSource") || "",
        utmCampaign: urlObj.searchParams.get("utmCampaign") || "",
        sortBy: urlObj.searchParams.get("sortBy") || "registrations",
        sortDir: urlObj.searchParams.get("sortDir") || "desc",
        page: urlObj.searchParams.get("page") || 1,
        pageSize: urlObj.searchParams.get("pageSize") || 25
      });
      return sendJson(res, 200, { ok: true, ...data });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: e.message || "Failed to load acquisition analytics" });
    }
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/extension") {
    const extStats = await db.getExtensionOverview();
    const policy = await db.getPlatformConfig("extension_policy");
    const manifestPath = path.join(__dirname, "..", "extension", "manifest.json");
    let currentVersion = "1.0.0";
    try { currentVersion = JSON.parse(fs.readFileSync(manifestPath, "utf8")).version || "1.0.0"; } catch (_) {}
    sendJson(res, 200, {
      ok: true,
      currentVersion,
      ...extStats,
      policy: policy?.value || { minSupportedVersion: "1.0.0", updateNotice: "", disabledFeatures: [] }
    });
    return;
  }

  if (req.method === "POST" && urlObj.pathname === "/api/admin/extension/policy") {
    let body = "{}";
    try { body = await readBody(req, 8192); } catch (e) { return sendJson(res, 413, { ok: false, error: "Payload too large" }); }
    let incoming;
    try {
      incoming = JSON.parse(body || "{}");
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
    }
    const policy = {
      minSupportedVersion: String(incoming.minSupportedVersion || "1.0.0").slice(0, 24),
      updateNotice: String(incoming.updateNotice || "").slice(0, 300),
      disabledFeatures: Array.isArray(incoming.disabledFeatures) ? incoming.disabledFeatures.slice(0, 20) : []
    };
    await db.savePlatformConfig("extension_policy", policy, activeUser.id, "Extension policy updated");
    await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_extension_policy_updated", reason: `min=${policy.minSupportedVersion}` });
    sendJson(res, 200, { ok: true, policy });
    return;
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/communications") {
    const attempts = await db.getEmailAttempts(50);
    sendJson(res, 200, {
      ok: true,
      providerStatus: emailService.getConfigStatus(),
      attempts: attempts.length ? attempts : emailService.getRecentAttempts(50)
    });
    return;
  }

  if (urlObj.pathname === "/api/admin/marketing" && ["GET", "POST"].includes(req.method)) {
    res.setHeader("Cache-Control", "no-store");
    let input;
    if (req.method === "POST") {
      try {
        input = JSON.parse(await readBody(req, 16384));
        if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error();
      } catch {
        return sendJson(res, 400, { ok: false, error: "Invalid or oversized request" });
      }
    }
    try {
      const state = await db.withMarketingWorkspace(input
        ? async (data, client) => {
          if (!await marketingDelivery.adminAction(client, data, input, marketingProvider?.name)) {
            marketing.apply(data, input);
          }
        }
        : null);
      const live = await db.withMarketingTransaction(client =>
        marketingDelivery.overview(client, state.campaigns.map(campaign => campaign.id)));
      for (const campaign of state.campaigns) delete campaign.contactIds;
      return sendJson(res, 200, { ok: true, state, reports: marketing.summary(state), live,
        liveReady: Boolean(marketingProvider), liveProvider: marketingProvider?.name || null });
    } catch (error) {
      const invalid = error instanceof RangeError || error.code === "ERR_INVALID_URL";
      return sendJson(res, invalid ? 400 : 503, {
        ok: false, error: invalid ? error.message : "Marketing storage unavailable"
      });
    }
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/legal") {
    const overview = await db.getLegalOverview(legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
    sendJson(res, 200, {
      ok: true,
      versions: {
        terms: legalConfig.TERMS_VERSION,
        privacy: legalConfig.PRIVACY_VERSION,
        checkout: legalConfig.CHECKOUT_TERMS_VERSION,
        effectiveDate: legalConfig.EFFECTIVE_DATE
      },
      operator: legalConfig.getOperatorIdentity(),
      ...overview
    });
    return;
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/audit-logs") {
    const logs = await db.getAdminAuditLogsFiltered({
      action: urlObj.searchParams.get("action") || "all",
      q: urlObj.searchParams.get("q") || "",
      limit: Math.min(200, Number(urlObj.searchParams.get("limit") || 100))
    });
    sendJson(res, 200, { ok: true, logs });
    return;
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/security") {
    const events = await db.getSecurityEvents({ limit: 100 });
    sendJson(res, 200, { ok: true, events, rateLimitsCount: ipRateLimits.size, lockedAccountsCount: loginFailures.size });
    return;
  }

  if (req.method === "GET" && urlObj.pathname === "/api/admin/exports") {
    const type = urlObj.searchParams.get("type") || "users";
    const format = urlObj.searchParams.get("format") || "csv";
    const envName = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
    const activeEnv = envName === "live" ? "live" : "test";
    let rows = [];
    if (type === "users") {
      const resUsers = await db.getUsersPaginated({ page: 1, pageSize: 500, environment: activeEnv });
      rows = resUsers.users;
    } else if (type === "payments") {
      rows = (await db.getAdminPayments({ environment: activeEnv, limit: 500 })).map(p => ({
        paymentId: p.razorpayPaymentId, orderId: p.razorpayOrderId, amount: p.amount, currency: p.currency,
        status: p.paymentStatus, entitlement: p.entitlementStatus, environment: p.environment, createdAt: p.createdAt
      }));
    } else if (type === "audit") {
      rows = await db.getAdminAuditLogsFiltered({ limit: 500 });
    } else if (type === "feedback") {
      const fb = await db.getFeedbacks({ limit: 500 });
      rows = fb.feedbacks.map(f => ({ id: f.id, category: f.category, status: f.status, subject: f.subject, createdAt: f.createdAt }));
    } else if (type === "acquisition") {
      const acqData = await db.getAdminAcquisitionAnalytics({
        environment: activeEnv,
        range: urlObj.searchParams.get("range") || "all",
        from: urlObj.searchParams.get("from") || "",
        to: urlObj.searchParams.get("to") || "",
        source: urlObj.searchParams.get("source") || "all",
        category: urlObj.searchParams.get("category") || "all",
        attributionMode: urlObj.searchParams.get("attributionMode") || "self_reported",
        subscription: urlObj.searchParams.get("subscription") || "all",
        activity: urlObj.searchParams.get("activity") || "all",
        profileStatus: urlObj.searchParams.get("profileStatus") || "all",
        extensionStatus: urlObj.searchParams.get("extensionStatus") || "all",
        utmSource: urlObj.searchParams.get("utmSource") || "",
        utmCampaign: urlObj.searchParams.get("utmCampaign") || "",
        sortBy: urlObj.searchParams.get("sortBy") || "registrations",
        sortDir: urlObj.searchParams.get("sortDir") || "desc"
      });
      rows = (acqData.allSourcesForExport || []).map(r => ({
        acquisitionSource: r.label,
        sourceId: r.source,
        category: r.categoryLabel,
        registeredUsers: r.registrations,
        sharePct: r.sharePct,
        completedProfiles: r.completedProfiles,
        activatedUsers: r.activatedUsers,
        connectedExtensions: r.connectedExtensions,
        freeUsers: r.freeUsers,
        proUsers: r.proUsers,
        payingUsers: r.payingUsers,
        paidConversionPct: r.conversionRate,
        grossRevenueInr: r.grossRevenueInr,
        refundsInr: r.refundsInr,
        netRevenueInr: r.netRevenueInr
      }));
    } else {
      return sendJson(res, 400, { ok: false, error: "Unsupported export type" });
    }
    await db.recordAdminAuditLog({ adminUserId: activeUser.id, adminEmail: activeUser.email, action: "admin_export_downloaded", reason: `type=${type},format=${format},rows=${rows.length}` });
    if (format === "json") {
      return sendJson(res, 200, { ok: true, type, count: rows.length, rows });
    }
    const escapeCsv = (val) => {
      let s = String(val === null || val === undefined ? "" : val);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const headers = rows.length ? Object.keys(rows[0]) : ["empty"];
    const csvLines = [headers.join(","), ...rows.map(r => headers.map(h => escapeCsv(r[h])).join(","))];
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="jobxapply-${type}-${Date.now()}.csv"`,
      "Cache-Control": "no-store"
    });
    res.end(csvLines.join("\n"));
    return;
  }

  // ── ADMIN PAYMENTS, WEBHOOKS, AUDITED GRANTS & FUNNEL ANALYTICS ───
  // GET /api/admin/payments
  if (req.method === "GET" && urlObj.pathname === "/api/admin/payments") {
    const envFilter = urlObj.searchParams.get("environment") || null;
    const allPayments = await db.getAdminPayments({ environment: envFilter, limit: 150 });
    const allRefunds = await db.getAdminRefunds({ environment: envFilter, limit: 100 });
    const webhooks = await db.getAdminWebhooks({ environment: envFilter, limit: 100 });
    const auditLogs = await db.getAdminAuditLogs(50);
    const funnel = await db.getAnalyticsSummary(envFilter);

    let liveGrossRevenuePaise = 0;
    let testGrossRevenuePaise = 0;
    let liveConfirmedRefundsPaise = 0;
    let testConfirmedRefundsPaise = 0;
    let liveCount = 0;
    let testCount = 0;
    for (const p of allPayments) {
      if ((p.entitlementStatus === "fulfilled" || p.paymentStatus === "captured") && !String(p.razorpayPaymentId || "").startsWith("admin_grant_")) {
        if (p.environment === "live") {
          liveGrossRevenuePaise += Number(p.amount || 0);
          liveCount += 1;
        } else {
          testGrossRevenuePaise += Number(p.amount || 0);
          testCount += 1;
        }
      }
    }
    for (const r of allRefunds) {
      if (r.refundStatus === "processed") {
        if (r.environment === "live") liveConfirmedRefundsPaise += Number(r.amount || 0);
        else testConfirmedRefundsPaise += Number(r.amount || 0);
      }
    }
    const liveRevenuePaise = Math.max(0, liveGrossRevenuePaise - liveConfirmedRefundsPaise);
    const testRevenuePaise = Math.max(0, testGrossRevenuePaise - testConfirmedRefundsPaise);

    sendJson(res, 200, {
      ok: true,
      currentEnvironment: planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID),
      summary: {
        liveRevenuePaise,
        liveGrossRevenuePaise,
        liveConfirmedRefundsPaise,
        testRevenuePaise,
        testGrossRevenuePaise,
        testConfirmedRefundsPaise,
        liveCount,
        testCount
      },
      payments: allPayments,
      refunds: allRefunds,
      webhooks,
      auditLogs,
      funnel
    });
    return;
  }

  // POST /api/admin/grants — audited manual Pro grant or revoke
  if (req.method === "POST" && urlObj.pathname === "/api/admin/grants") {
    let body;
    try {
      body = await readBody(req, 16384);
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const payload = JSON.parse(body || "{}");
      const targetUserId = String(payload.userId || "").trim();
      const action = String(payload.action || "grant").trim().toLowerCase();
      const reason = String(payload.reason || "").trim();
      const days = Math.max(1, Math.min(365, Number(payload.days || 30)));
      const activeEnv = planCatalog.getPaymentEnvironment(process.env.RAZORPAY_KEY_ID);
      const targetEnv = (payload.environment === "test" || payload.environment === "live")
        ? payload.environment
        : (activeEnv === "test" ? "test" : "live");

      if (!targetUserId || !reason) {
        return sendJson(res, 400, { ok: false, error: "userId and reason are required for audited grants." });
      }
      const targetUser = await db.getUserById(targetUserId);
      if (!targetUser) {
        return sendJson(res, 404, { ok: false, error: "Target user not found." });
      }

      const now = Date.now();
      await db.withPaymentTransaction(async (tx) => {
        const existing = await tx.getEntitlementForUpdate(targetUserId, targetEnv);
        if (action === "revoke") {
          await tx.upsertEntitlement({
            userId: targetUserId,
            planId: "free",
            status: "revoked_admin",
            startedAt: existing ? existing.startedAt : now,
            expiresAt: now,
            sourcePaymentId: existing ? existing.sourcePaymentId : "admin_grant",
            environment: targetEnv,
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now
          });
          if (targetEnv === activeEnv) await tx.updateUserTier(targetUserId, "free");
        } else {
          const baseExp = existing && existing.status === "active" && existing.expiresAt ? Number(existing.expiresAt) : 0;
          const newExp = Math.max(now, baseExp) + days * 86400000;
          await tx.upsertEntitlement({
            userId: targetUserId,
            planId: "pro",
            status: "active",
            startedAt: existing && existing.startedAt ? existing.startedAt : now,
            expiresAt: newExp,
            sourcePaymentId: `admin_grant_${now}`,
            environment: targetEnv,
            createdAt: existing ? existing.createdAt : now,
            updatedAt: now
          });
          if (targetEnv === activeEnv) await tx.updateUserTier(targetUserId, "pro");
        }
      });

      const auditEntry = await db.recordAdminAuditLog({
        adminUserId: activeUser.id,
        adminEmail: activeUser.email,
        action: action === "revoke" ? "admin_revoke_pro" : "admin_grant_pro",
        targetUserId,
        environment: targetEnv,
        reason,
        metadata: { days }
      });
      logAdminActivity(`Admin ${action} Pro (${targetEnv}) for ${targetUser.email}: ${reason}`);
      sendJson(res, 200, { ok: true, audit: auditEntry });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || "Grant operation failed" });
    }
    return;
  }

  // GET /api/admin/funnel
  if (req.method === "GET" && urlObj.pathname === "/api/admin/funnel") {
    const envFilter = urlObj.searchParams.get("environment") || null;
    const funnel = await db.getAnalyticsSummary(envFilter);
    sendJson(res, 200, { ok: true, funnel });
    return;
  }

  // GET /api/admin/feedback — list & filter user feedbacks
  if (req.method === "GET" && urlObj.pathname === "/api/admin/feedback") {
    const category = urlObj.searchParams.get("category") || "all";
    const status = urlObj.searchParams.get("status") || "all";
    const fromParam = urlObj.searchParams.get("from");
    const toParam = urlObj.searchParams.get("to");
    const hasScreenshotsParam = urlObj.searchParams.get("hasScreenshots");
    const q = urlObj.searchParams.get("q") || "";
    const sort = urlObj.searchParams.get("sort") === "oldest" ? "oldest" : "newest";

    const parseDateMs = (val, endOfDay = false) => {
      if (!val) return null;
      if (/^\d+$/.test(val)) return Number(val);
      const iso = endOfDay ? `${val}T23:59:59.999Z` : `${val}T00:00:00.000Z`;
      const t = Date.parse(iso);
      return Number.isFinite(t) ? t : null;
    };

    const result = await db.getFeedbacks({
      category,
      status,
      fromMs: parseDateMs(fromParam, false),
      toMs: parseDateMs(toParam, true),
      hasScreenshots: hasScreenshotsParam === "true" ? true : null,
      q,
      sort
    });
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  // POST / PATCH /api/admin/feedback/:id(/update) — update status & internal notes
  if ((req.method === "POST" || req.method === "PATCH") && urlObj.pathname.startsWith("/api/admin/feedback/")) {
    const ALLOWED_STATUSES = new Set(["new", "in_review", "resolved", "archived"]);
    const rawPart = urlObj.pathname.slice("/api/admin/feedback/".length).replace(/\/update$/, "");
    const fbId = decodeURIComponent(rawPart || "").trim();
    if (!fbId) {
      return sendJson(res, 400, { ok: false, error: "Feedback ID is required." });
    }
    try {
      const body = await readBody(req, 16384);
      const payload = JSON.parse(body || "{}");
      const nextStatus = payload.status ? String(payload.status).trim().toLowerCase() : null;
      if (nextStatus && !ALLOWED_STATUSES.has(nextStatus)) {
        return sendJson(res, 400, { ok: false, error: "Invalid feedback status." });
      }
      const adminNotes = payload.adminNotes !== undefined ? String(payload.adminNotes).slice(0, 2000) : null;
      const updated = await db.updateFeedback(fbId, { status: nextStatus, adminNotes });
      if (!updated) {
        return sendJson(res, 404, { ok: false, error: "Feedback not found." });
      }
      await db.recordAdminAuditLog({
        adminUserId: activeUser.id,
        adminEmail: activeUser.email,
        action: "admin_feedback_updated",
        targetUserId: updated.userId || updated.reporterEmail || fbId,
        reason: `Status: ${updated.status}`,
        metadata: { feedbackId: fbId, status: updated.status }
      });
      logAdminActivity(`Feedback ${fbId} updated to '${updated.status}' by ${activeUser.email}`);
      sendJson(res, 200, { ok: true, feedback: updated });
    } catch (e) {
      sendJson(res, 400, { ok: false, error: e.message || "Bad request" });
    }
    return;
  }

  // POST /api/ats/analyze — Rate limited to protect backend from DoS / automated scraping
  if (req.method === "POST" && urlObj.pathname === "/api/ats/analyze") {
    await ensurePlatformConfigLoaded();
    if (!platformConfig.featureFlags.atsChecker) {
      return sendJson(res, 503, { ok: false, error: "ATS Checker is temporarily disabled by administrator." });
    }
    if (activeUser && (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true")) {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before using authenticated ATS analysis."
        });
      }
    }
    // Authenticated users: 30 scans per hour
    if (activeUser && isRateLimited(activeUser.id + ":ats", 30, 3600000, userRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Too many ATS scans. Limit is 30 per hour for signed-in accounts." });
      return;
    }
    // Anonymous public users: 10 scans per 10 minutes per IP (sliding window)
    if (!activeUser && isRateLimited(clientIp + ":ats-anon", 10, 600000, ipRateLimits)) {
      sendJson(res, 429, { ok: false, error: "Public scan rate limit reached (10 scans per 10 minutes). Please wait a few minutes or sign in." });
      return;
    }
    let body;
    try {
      body = await readBody(req, 128 * 1024); // 128KB for JD + profile text
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const payload = JSON.parse(body || "{}");
        const role = payload.role || "default";
        const jdText = payload.jdText || "";
        const profile = payload.profile || {};

        const jdValidation = validateJobDescription(jdText);
        if (!jdValidation.valid) {
          sendJson(res, 400, { ok: false, code: "INVALID_JOB_DESCRIPTION", error: jdValidation.reason });
          return;
        }

        // 1. Roles dictionary configuration
        const ROLE_PRESETS = platformConfig.rolePresets || {};
        const preset = ROLE_PRESETS[role] || ROLE_PRESETS.default || { keywords: [], skills: [] };
        const targetWords = [...(preset.keywords || []), ...(preset.skills || [])];

        const flattenVal = (v) => {
          if (!v) return "";
          if (typeof v === "string") return v;
          if (Array.isArray(v)) return v.map(flattenVal).join(" ");
          if (typeof v === "object") return Object.values(v).map(flattenVal).join(" ");
          return String(v);
        };
        const resumeText = [
          profile.fullName,
          profile.summary,
          profile.skillsList?.length ? profile.skillsList : profile.skills,
          profile.experienceList?.length ? profile.experienceList : profile.experience,
          profile.educationEntries?.length ? profile.educationEntries : profile.education,
          profile.projectsList?.length ? profile.projectsList : profile.projects,
          profile.certificationsList?.length ? profile.certificationsList : profile.certifications,
          profile.additional
        ].map(flattenVal).join(" ").toLowerCase();

        // 2. Keyword Match (40%)
        const matchedKeywords = [];
        const missingKeywords = [];

        targetWords.forEach(word => {
          if (resumeText.includes(word.toLowerCase())) {
            matchedKeywords.push(word);
          } else {
            missingKeywords.push(word);
          }
        });

        const keywordScore = targetWords.length > 0 
          ? (matchedKeywords.length / targetWords.length) * 100 
          : 100;

        // 3. Deterministic JD Alignment (40%) via JdParser + AtsMatcher
        let jdAlignmentScore = 100;
        let jdTotalTerms = [];
        let parsedJdSummary = null;
        if (jdText && jdText.trim().length > 20) {
          const parsedJd = JdParser.parseJobDescription(jdText);
          const atsMatch = AtsMatcher.matchResumeToJd(profile, parsedJd);
          jdAlignmentScore = atsMatch.overallScore;
          jdTotalTerms = [...(parsedJd.requiredSkills || []), ...(parsedJd.preferredSkills || [])];
          parsedJdSummary = {
            jobTitle: parsedJd.jobTitle,
            companyName: parsedJd.companyName,
            requiredSkills: parsedJd.requiredSkills,
            preferredSkills: parsedJd.preferredSkills,
            alternativeGroups: parsedJd.alternativeGroups,
            negatedRequirements: parsedJd.negatedRequirements,
            matchedRequired: atsMatch.matchedRequired,
            missingRequired: atsMatch.missingRequired,
            matchedPreferred: atsMatch.matchedPreferred,
            missingPreferred: atsMatch.missingPreferred
          };
          // Merge structured JD matches into matchedKeywords / missingKeywords for UI parity
          for (const mk of atsMatch.matchedRequired) {
            if (!matchedKeywords.includes(mk)) matchedKeywords.push(mk);
          }
          for (const msk of atsMatch.missingRequired) {
            if (!missingKeywords.includes(msk)) missingKeywords.push(msk);
          }
        }

        // 4. Section Completeness (20%) — safe for both string and structured array fields
        let completenessScore = 0;
        const completenessReport = [];
        const hasContent = (v) => Array.isArray(v) ? v.length > 0 : (typeof v === "string" ? v.trim().length > 0 : Boolean(v && typeof v === "object" && Object.keys(v).length > 0));

        if (hasContent(profile.fullName)) { completenessScore += 15; } else { completenessReport.push("Missing Full Name profile header"); }
        if (hasContent(profile.email)) { completenessScore += 15; } else { completenessReport.push("Missing email contact information"); }
        if (hasContent(profile.summary)) { completenessScore += 20; } else { completenessReport.push("Professional summary field is empty"); }
        if (hasContent(profile.skills) || hasContent(profile.skillsList)) { completenessScore += 20; } else { completenessReport.push("Technical skills inventory is empty"); }
        if (hasContent(profile.experience) || hasContent(profile.experienceList)) { completenessScore += 15; } else { completenessReport.push("No work experience entries populated"); }
        if (hasContent(profile.education) || hasContent(profile.educationEntries) || hasContent(profile.eduGrad_college)) { completenessScore += 15; } else { completenessReport.push("No education qualifications listed"); }

        // Final score calculation
        const finalScore = Math.round(
          (keywordScore * 0.40) + 
          (jdAlignmentScore * 0.40) + 
          (completenessScore * 0.20)
        );

        // 5. Suggestions generation
        const suggestions = [];
        if (completenessReport.length > 0) {
          suggestions.push(`**Structural warnings**: Your profile is missing critical resume sections: ${completenessReport.join(", ")}.`);
        }
        if (missingKeywords.length > 0) {
          suggestions.push(`**Missing keywords**: Consider adding these industry-standard terms to your summary or skills list: ${missingKeywords.slice(0, 5).join(", ")}.`);
        }
        if (jdAlignmentScore < 50) {
          suggestions.push(`**Job description alignment**: Your vocabulary overlaps very little with this specific job description. Try adding terms like: "${jdTotalTerms.slice(0, 4).join('", "')}" to match their job description.`);
        }
        if (finalScore >= 80) {
          suggestions.push(`**Perfect layout & alignment**: Excellent compatibility! Your resume uses robust keyword mapping and exhibits complete structural integrity.`);
        } else if (finalScore >= 50) {
          suggestions.push(`**Needs optimization**: Good foundation. Include more role-specific tools in your skills list to cross the 80% compatibility bar.`);
        } else {
          suggestions.push(`**Critical revisions needed**: Align your resume keywords and summary with your target role preset to avoid auto-rejection by applicant trackers.`);
        }

        logAdminActivity(`ATS analysis run (${role}) for ${activeUser ? activeUser.email : "anonymous"} - Score: ${finalScore}%`);
        recordToolUsage("atsChecker");

        const atsCap = activeUser
          ? await entitlementService.canAccessFeature(activeUser.id, activeUser, "ats_full_breakdown")
          : { allowed: false };
        const isFullAts = Boolean(atsCap.allowed);

        if (isFullAts) {
          sendJson(res, 200, {
            ok: true,
            tier: "pro",
            detailLevel: "full",
            score: finalScore,
            matchedKeywords: matchedKeywords,
            missingKeywords: missingKeywords,
            suggestions: suggestions,
            parsedJd: parsedJdSummary,
            upgradeRequired: false
          });
        } else {
          sendJson(res, 200, {
            ok: true,
            tier: "free",
            detailLevel: "basic",
            score: finalScore,
            matchedCount: matchedKeywords.length,
            matchedKeywords: matchedKeywords.slice(0, 3),
            missingKeywords: missingKeywords.slice(0, 3),
            totalMissingKeywords: missingKeywords.length,
            suggestions: suggestions.slice(0, 1),
            summary: finalScore >= 80
              ? "Strong baseline match. Upgrade to Pro for full keyword gap & section breakdown."
              : (finalScore >= 50
                ? "Moderate match. Top 3 missing keywords shown; upgrade to Pro for the complete keyword & JD breakdown."
                : "Low match. Upgrade to Pro to unlock all missing keywords and section-level optimization guidance."),
            upgradeRequired: true
          });
        }
      } catch (err) {
        if (err instanceof SyntaxError) {
          return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
        }
        sendJson(res, 500, { ok: false, error: "Analysis failed. Please try again." });
      }
    return;
  }

  // GET /api/resume/templates
  if (req.method === "GET" && urlObj.pathname === "/api/resume/templates") {
    const templates = Object.values(resumeEngine.TEMPLATE_REGISTRY).map(t => ({
      id: t.id,
      name: t.name,
      designFamily: t.designFamily,
      careerVariant: t.careerVariant,
      version: t.version,
      referenceFile: t.referenceFile,
      pageSize: t.pageSize,
      margins: t.margins,
      typography: t.typography,
      defaultSectionOrder: t.defaultSectionOrder,
      supportedSections: t.supportedSections
    }));
    sendJson(res, 200, templates);
    return;
  }

  // POST /api/resume/normalize — Authenticated profile-to-resume normalization & live preview (no export)
  if (req.method === "POST" && urlObj.pathname === "/api/resume/normalize") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, code: "AUTH_REQUIRED", error: "Authentication required" });
    }
    if (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true") {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before using the Resume Builder."
        });
      }
    }
    if (isRateLimited(activeUser.id + ":resume-normalize", 120, 3600000, userRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many normalization requests. Please wait before retrying." });
    }
    let body;
    try {
      body = await readBody(req, 128 * 1024);
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    try {
      const payload = JSON.parse(body || "{}");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return sendJson(res, 400, { ok: false, error: "Normalization payload must be a JSON object." });
      }
      const rawState = await db.getProfile(activeUser.id);
      const activeKey = rawState?.activeProfileId || rawState?.activeProfile;
      const savedProfile = (rawState && (rawState.profile || (rawState.profiles && (rawState.profiles[activeKey] || Object.values(rawState.profiles)[0])))) || {};
      const normalized = resumeEngine.normalizeProfileToResume(
        payload.useProfile === false ? (payload.data || {}) : savedProfile,
        payload.draft || payload.data || {},
        {
          templateId: payload.templateId,
          designFamily: payload.designFamily,
          careerLevel: payload.careerLevel,
          targetRole: payload.targetRole
        }
      );
      const tpl = resumeEngine.routeTemplate({ explicitTemplateId: normalized.templateId });
      const relevance = resumeEngine.analyzeTargetRoleRelevance(normalized, payload.targetRole || normalized.professional.targetRole, payload.jdText || "", payload.mode || "comprehensive");
      const validation = resumeEngine.validateNormalizedResume(normalized);
      const html = payload.includeHtml === false ? "" : resumeEngine.renderResumeHtml(normalized, tpl.id);
      return sendJson(res, 200, {
        ok: true,
        profileRevision: rawState?.updatedAt || rawState?.version || 0,
        template: tpl,
        normalized,
        relevance,
        validation,
        html
      });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e instanceof SyntaxError ? "Invalid JSON payload" : (e.message || "Normalization failed") });
    }
  }

  // POST /api/resume/generate
  if (req.method === "POST" && urlObj.pathname === "/api/resume/generate") {
    await ensurePlatformConfigLoaded();
    if (!platformConfig.featureFlags.resumeBuilder) {
      return sendJson(res, 503, { ok: false, error: "Resume Builder is temporarily disabled by administrator." });
    }
    if (activeUser && (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true")) {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before generating resumes."
        });
      }
    }
    if (activeUser) {
      const effectiveEnt = await paymentService.getEffectiveEntitlement(activeUser.id, activeUser);
      const limit = effectiveEnt.tier === "pro" ? 50 : 5;
      if (isRateLimited(activeUser.id + ":resume", limit, 3600000, userRateLimits)) {
        sendJson(res, 429, { ok: false, error: `Too many resume generation attempts. Limit is ${limit} per hour.` });
        return;
      }
    } else {
      if (isRateLimited(clientIp + ":resume-anon", 10, 3600000, ipRateLimits)) {
        sendJson(res, 429, { ok: false, error: "Too many resume generation attempts. Limit is 10 per hour for anonymous sessions. Please sign in." });
        return;
      }
    }
    let body;
    try {
      body = await readBody(req, 128 * 1024); // 128KB limit for structured resume data
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    let resumeQuotaOpId = null;
    try {
      const payload = JSON.parse(body || "{}");
      const isPreviewOnly = payload.preview === true;
      if (!activeUser && !isPreviewOnly) {
        return sendJson(res, 401, {
          ok: false,
          code: "AUTH_REQUIRED",
          error: "Please sign in with Google to generate and export full resumes."
        });
      }

      const rawTpl = String(payload.templateId || "F01").trim();
      if (rawTpl.includes("..") || rawTpl.includes("/") || rawTpl.includes("\\")) {
        return sendJson(res, 400, { ok: false, error: "Invalid template ID format" });
      }
      const LEGACY_ALIASES = new Map([["01", "F01"], ["02", "F02"], ["03", "F03"]]);
      const resolvedTplId = LEGACY_ALIASES.get(rawTpl) || rawTpl.toUpperCase();
      if (!Object.hasOwn(resumeEngine.TEMPLATE_REGISTRY, resolvedTplId)) {
        return sendJson(res, 400, { ok: false, error: `Unknown template ID: ${rawTpl}` });
      }

      const fmt = String(payload.format || "latex").toLowerCase();
      const targeted = payload.mode === "targeted";
      let parsedJd;
      if (targeted) {
        const origin = req.headers.origin || "";
        if (!origin.startsWith("chrome-extension://") || !isAllowedOrigin(origin)) {
          return sendJson(res, 403, { ok: false, error: "Targeted resume exports use the JobXApply extension." });
        }
        const check = validateJobDescription(payload.jdText);
        if (!check.valid) return sendJson(res, 400, { ok: false, code: "INVALID_JOB_DESCRIPTION", error: check.reason });
        parsedJd = JdParser.parseJobDescription(payload.jdText);
      }

      let rawProfile = {};
      if (activeUser && payload.useProfile !== false) {
        const rawState = await db.getProfile(activeUser.id);
        rawProfile = (rawState && (rawState.profile || (rawState.profiles && (rawState.profiles[rawState.activeProfile] || Object.values(rawState.profiles)[0])))) || {};
      }
      const normalized = resumeEngine.normalizeProfileToResume(
        rawProfile,
        targeted ? {} : payload.draft || payload.data || {},
        { templateId: resolvedTplId, designFamily: payload.designFamily, careerLevel: payload.careerLevel, targetRole: parsedJd?.jobTitle || payload.targetRole }
      );
      const validation = resumeEngine.validateNormalizedResume(normalized);
      if (targeted) {
        if (!validation.valid || validation.warnings.some(warning => warning.code === "EMPTY_CONTENT")) {
          return sendJson(res, 400, { ok: false, code: "PROFILE_REQUIRED", error: "A readable saved Career Profile with a name and professional records is required." });
        }
        const mandatory = new Set([...parsedJd.requiredSkills, ...parsedJd.alternativeGroups.flatMap(group => group.options)]);
        const preferred = new Set(parsedJd.preferredSkills);
        const rank = skill => {
          const aliases = SkillTaxonomy.extractSkillsFromText(skill, { explicit: true }).map(item => item.canonical);
          const names = [skill, ...aliases];
          return names.some(name => mandatory.has(name)) ? 2 : names.some(name => preferred.has(name)) ? 1 : 0;
        };
        for (const group of normalized.skillGroups) {
          group.items.sort((a, b) => rank(b) - rank(a));
        }
        normalized.skillGroups.sort((a, b) => rank(b.items[0]) - rank(a.items[0]));
      }

      if (activeUser && !isPreviewOnly) {
        const templateAccess = await entitlementService.canAccessFeature(activeUser.id, activeUser, "resume_template", { templateId: resolvedTplId });
        if (!templateAccess.allowed) {
          return sendJson(res, 403, { ok: false, code: templateAccess.code, error: "Upgrade to Pro to export this resume template." });
        }
        if (!["pdf", "html"].includes(fmt) && !templateAccess.cap.limits.latexExport) {
          return sendJson(res, 403, { ok: false, code: entitlementService.ERROR_CODES.FEATURE_REQUIRES_PRO, error: "LaTeX export is available on Pro." });
        }
        const qRes = await entitlementService.reserveUsage({
          user: activeUser,
          metricKey: targeted ? "resume_tailored_export" : "resume_export",
          operationId: payload.operationId,
          metadata: { templateId: resolvedTplId }
        });
        if (!qRes.ok) {
          return sendJson(res, qRes.statusCode || 403, qRes);
        }
        resumeQuotaOpId = qRes.operationId;
      }

      const tpl = resumeEngine.routeTemplate({ explicitTemplateId: resolvedTplId });
      const relevance = resumeEngine.analyzeTargetRoleRelevance(normalized, payload.targetRole || normalized.professional.targetRole, payload.jdText || "", payload.mode || "comprehensive");
      const latex = isPreviewOnly || !["pdf", "html"].includes(fmt) ? resumeEngine.renderResumeLatex(normalized, tpl.id) : "";
      const html = !isPreviewOnly && ["html", "bundle"].includes(fmt) ? resumeEngine.renderResumeHtml(normalized, tpl.id) : "";
      const pdfBuf = !isPreviewOnly && ["pdf", "bundle"].includes(fmt) ? resumePdf.generateResumePdfBuffer(normalized, tpl.id) : null;
      const filename = resumePdf.buildSanitizedPdfFilename(normalized.contact.fullName, normalized.professional.targetRole);

      logAdminActivity(`Resume generated (template ${tpl.id}, format=${payload.format || "latex"}, preview=${isPreviewOnly}) for ${activeUser ? activeUser.email : "anonymous"}`);
      recordToolUsage("resumeBuilder");
      if (activeUser && resumeQuotaOpId) {
        await entitlementService.finalizeUsage({ user: activeUser, operationId: resumeQuotaOpId });
      }

      if (isPreviewOnly) {
        const previewLines = latex.split("\n").slice(0, 40).join("\n").slice(0, 1600);
        const previewOut = `${previewLines}\n% [PREVIEW TRUNCATED — SIGN IN & EXPORT FOR FULL DOCUMENT]\n`;
        res.writeHead(200, { "Content-Type": "text/plain", "X-JobXApply-Preview": "truncated" });
        res.end(previewOut);
        return;
      }

      if (fmt === "pdf") {
        res.writeHead(200, {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Access-Control-Expose-Headers": "Content-Disposition, X-JobXApply-Template",
          "Content-Length": pdfBuf.length,
          "X-JobXApply-Template": tpl.id
        });
        res.end(pdfBuf);
        return;
      }
      if (fmt === "bundle") {
        return sendJson(res, 200, {
          ok: true,
          template: tpl,
          normalized,
          relevance,
          validation,
          html,
          latex,
          pdfBase64: pdfBuf.toString("base64"),
          filename
        });
      }
      if (fmt === "html") {
        return sendJson(res, 200, { ok: true, template: tpl, normalized, relevance, validation, html });
      }

      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end(latex);
    } catch (err) {
      if (activeUser && resumeQuotaOpId) {
        try { await entitlementService.releaseUsage({ user: activeUser, operationId: resumeQuotaOpId }); } catch (e) {}
      }
      if (err instanceof SyntaxError) {
        return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
      }
      if (err.code === "UNSUPPORTED_PDF_CHARACTERS") {
        return sendJson(res, 422, { ok: false, code: err.code, error: err.message });
      }
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === "POST" && urlObj.pathname === "/api/cover-letter/generate") {
    await ensurePlatformConfigLoaded();
    if (!platformConfig.featureFlags.coverLetter) {
      return sendJson(res, 503, { ok: false, error: "Cover Letter generator is temporarily disabled by administrator." });
    }
    if (activeUser && (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true")) {
      const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
      if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
        return sendJson(res, 403, {
          ok: false,
          code: "LEGAL_ACCEPTANCE_REQUIRED",
          error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before generating cover letters."
        });
      }
    }
    if (activeUser) {
      const effectiveEnt = await paymentService.getEffectiveEntitlement(activeUser.id, activeUser);
      const limit = effectiveEnt.tier === "pro" ? 50 : 5;
      if (isRateLimited(activeUser.id + ":cover-letter", limit, 3600000, userRateLimits)) {
        sendJson(res, 429, { ok: false, error: `Too many cover letter generation attempts. Limit is ${limit} per hour.` });
        return;
      }
    } else {
      if (isRateLimited(clientIp + ":cover-letter-anon", 10, 3600000, ipRateLimits)) {
        sendJson(res, 429, { ok: false, error: "Too many cover letter generation attempts. Limit is 10 per hour for anonymous sessions. Please sign in." });
        return;
      }
    }
    let body;
    try {
      body = await readBody(req, 64 * 1024); // 64KB cover letter data limit
    } catch (e) {
      return sendJson(res, 413, { ok: false, error: "Request body too large" });
    }
    let coverQuotaOpId = null;
    try {
      const payload = JSON.parse(body || "{}");
      const isPreviewOnly = payload.preview === true;
      if (!activeUser && !isPreviewOnly) {
        return sendJson(res, 401, {
          ok: false,
          code: "AUTH_REQUIRED",
          error: "Please sign in with Google to generate and export full cover letters."
        });
      }
      const templateId = String(payload.templateId || "01");
      if (!/^(?:0[1-9]|10)$/.test(templateId)) {
        return sendJson(res, 400, { ok: false, error: "Unknown cover letter template." });
      }
      if (activeUser) {
        const tplCheck = await entitlementService.canAccessFeature(activeUser.id, activeUser, "cover_letter_template", { templateId });
        if (!tplCheck.allowed) {
          return sendJson(res, 403, {
            ok: false,
            code: entitlementService.ERROR_CODES.FEATURE_REQUIRES_PRO,
            upgradeRequired: true,
            templateId,
            error: "Free plan includes the Standard Cover Letter template (01). Upgrade to Pro for all 10 templates."
          });
        }
        if (!isPreviewOnly) {
          const qRes = await entitlementService.reserveUsage({
            user: activeUser,
            metricKey: "cover_letter_export",
            operationId: payload.operationId,
            metadata: { templateId }
          });
          if (!qRes.ok) {
            return sendJson(res, qRes.statusCode || 403, qRes);
          }
          coverQuotaOpId = qRes.operationId;
        }
      } else if (templateId !== "01") {
        return sendJson(res, 403, {
          ok: false,
          code: entitlementService.ERROR_CODES.FEATURE_REQUIRES_PRO,
          upgradeRequired: true,
          templateId,
          error: "Sign in and upgrade to Pro to use premium cover letter templates."
        });
      }
      const data = payload.data || {};

      const templates = {
        "01": "cover_01_classic.tex",
        "02": "cover_02_minimal.tex",
        "03": "cover_03_narrative.tex",
        "04": "cover_04_executive.tex",
        "05": "cover_05_technical.tex",
        "06": "cover_06_bold.tex",
        "07": "cover_07_academic.tex",
        "08": "cover_08_startup.tex",
        "09": "cover_09_transition.tex",
        "10": "cover_10_referral.tex"
      };

      const fileName = templates[templateId];
      const coverDir = path.join(__dirname, "templates", "coverletter");
      const templatePath = path.join(coverDir, fileName);

      // Path traversal check
      if (!templatePath.startsWith(coverDir + path.sep) && templatePath !== coverDir) {
        sendJson(res, 400, { ok: false, error: "Invalid template" });
        return;
      }

      if (!fs.existsSync(templatePath)) {
        sendJson(res, 404, { ok: false, error: "Cover letter template file not found" });
        return;
      }

      let content = fs.readFileSync(templatePath, "utf8");

      // LaTeX Escaper (single-pass to avoid double-escaping backslashes/braces)
      const escapeLatex = (str) => {
        if (!str) return "";
        const escapeMap = {
          "\\": "\\textbackslash{}",
          "&": "\\&",
          "%": "\\%",
          "$": "\\$",
          "#": "\\#",
          "_": "\\_",
          "{": "\\{",
          "}": "\\}",
          "~": "\\textasciitilde{}",
          "^": "\\textasciicircum{}",
          "<": "\\textless{}",
          ">": "\\textgreater{}",
          "\n": " "
        };
        return String(str)
          .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "")
          .replace(/[\u2600-\u27BF]|[\u{1F300}-\u{1FAFF}]/gu, "")
          .replace(/[\\&%$#_{}~^<>\n]/g, (ch) => escapeMap[ch]);
      };

      // Substitute placeholders
      content = content
        .replace(/\{\{FULL_NAME\}\}/g, escapeLatex(data.fullName || ""))
        .replace(/\{\{EMAIL\}\}/g, escapeLatex(data.email || ""))
        .replace(/\{\{PHONE\}\}/g, escapeLatex(data.phone || ""))
        .replace(/\{\{LINKEDIN_URL\}\}/g, escapeLatex(data.linkedinUrl || ""))
        .replace(/\{\{PORTFOLIO_URL\}\}/g, escapeLatex(data.portfolioUrl || ""))
        .replace(/\{\{DATE\}\}/g, escapeLatex(data.date || ""))
        .replace(/\{\{RECIPIENT_NAME\}\}/g, escapeLatex(data.recipientName || "Hiring Team"))
        .replace(/\{\{RECIPIENT_TITLE\}\}/g, escapeLatex(data.recipientTitle || "Hiring Manager"))
        .replace(/\{\{COMPANY_NAME\}\}/g, escapeLatex(data.companyName || ""))
        .replace(/\{\{COMPANY_ADDRESS\}\}/g, escapeLatex(data.companyAddress || ""))
        .replace(/\{\{SUBJECT_LINE\}\}/g, data.subjectLine ? `\\textbf{Subject: ${escapeLatex(data.subjectLine)}}` : "")
        .replace(/\{\{SALUTATION\}\}/g, escapeLatex(data.salutation || "Dear Hiring Team,"))
        .replace(/\{\{OPENING_PARAGRAPH\}\}/g, escapeLatex(data.openingParagraph || ""))
        .replace(/\{\{BODY_PARAGRAPH_1\}\}/g, escapeLatex(data.bodyParagraph1 || ""))
        .replace(/\{\{BODY_PARAGRAPH_2\}\}/g, escapeLatex(data.bodyParagraph2 || ""))
        .replace(/\{\{CLOSING_PARAGRAPH\}\}/g, escapeLatex(data.closingParagraph || ""))
        .replace(/\{\{SIGN_OFF\}\}/g, escapeLatex(data.signOff || "Sincerely,"))
        .replace(/\{\{ENCLOSURE_LINE\}\}/g, data.enclosureLine ? `Enclosures: ${escapeLatex(data.enclosureLine)}` : "");

      logAdminActivity(`Cover letter generated (template ${templateId}, preview=${isPreviewOnly}) for ${activeUser ? activeUser.email : "anonymous"}`);
      recordToolUsage("coverLetter");
      if (activeUser && coverQuotaOpId) {
        await entitlementService.finalizeUsage({ user: activeUser, operationId: coverQuotaOpId });
      }
      if (isPreviewOnly) {
        const previewLines = content.split("\n").slice(0, 35).join("\n").slice(0, 1400);
        const previewOut = `${previewLines}\n% [PREVIEW TRUNCATED — SIGN IN & EXPORT FOR FULL DOCUMENT]\n`;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, preview: true, truncated: true, latex: previewOut }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, latex: content }));
    } catch (err) {
      if (activeUser && coverQuotaOpId) {
        try { await entitlementService.releaseUsage({ user: activeUser, operationId: coverQuotaOpId }); } catch (e) {}
      }
      if (err instanceof SyntaxError) {
        return sendJson(res, 400, { ok: false, error: "Invalid JSON payload" });
      }
      sendJson(res, 500, { ok: false, error: err.message });
    }
    return;
  }

  // ── Razorpay Standard Checkout & Reconciliation Routes ──────────────────────

  if (req.method === "GET" && urlObj.pathname === "/api/payments/checkout-status") {
    res.setHeader("Cache-Control", "private, no-store");
    if (!activeUser) return sendJson(res, 401, { ok: false });
    try {
      paymentService.checkoutAccess(activeUser);
      db.assertPaymentPersistenceAvailable();
      return sendJson(res, 200, { ok: true, available: true });
    } catch {
      return sendJson(res, 200, { ok: true, available: false });
    }
  }

  // POST /api/create-order
  if (req.method === "POST" && urlObj.pathname === "/api/create-order") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, error: "Authentication required" });
    }
    if (await isCriticalRateLimited(activeUser.id + ":create-order", 10, 3600000, userRateLimits) ||
        await isCriticalRateLimited(clientIp + ":create-order-ip", 20, 3600000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many checkout order attempts. Please wait before trying again." });
    }
    try {
      const body = await readBody(req, 16384);
      const payload = JSON.parse(body || "{}");
      if (process.env.NODE_ENV === "production" || process.env.ENFORCE_LEGAL_ACCEPTANCE === "true") {
        const acc = await db.getLegalAcceptance(activeUser.id, legalConfig.TERMS_VERSION, legalConfig.PRIVACY_VERSION);
        if (!acc || (legalConfig.AGE_ELIGIBILITY.enabled && !acc.ageConfirmed18Plus)) {
          return sendJson(res, 403, {
            ok: false,
            code: "LEGAL_ACCEPTANCE_REQUIRED",
            error: "Please accept the current Terms of Service, Privacy Policy, and 18+ age eligibility before purchasing."
          });
        }
        if (payload.checkoutAccepted !== true) {
          return sendJson(res, 400, {
            ok: false,
            code: "CHECKOUT_CONFIRMATION_REQUIRED",
            error: "Please confirm the Pro Pass purchase terms (₹199 one-time for 30 days, no auto-renewal)."
          });
        }
      }

      const checkoutAcceptedAt = payload.checkoutAccepted === true ? Date.now() : null;
      const result = await paymentService.createOrderForUser({
        user: activeUser,
        planId: payload.plan || payload.planId || "pro",
        clientAmount: payload.amount,
        clientCurrency: payload.currency,
        receipt: payload.receipt,
        checkoutTermsVersion: legalConfig.CHECKOUT_TERMS_VERSION,
        checkoutAcceptedAt,
        rzpClient: !isProduction && global.__RAZORPAY_TEST_CLIENT__ || null
      });

      logAdminActivity(`Razorpay order created (${result.order_id}) for ${activeUser.email}`);
      return sendJson(res, 200, {
        ...result,
        checkoutTermsVersion: legalConfig.CHECKOUT_TERMS_VERSION,
        checkoutAcceptedAt
      });
    } catch (err) {
      const statusCode = err instanceof SyntaxError ? 400 : (err.statusCode || 500);
      return sendJson(res, statusCode, { ok: false, error: err instanceof SyntaxError ? "Invalid JSON payload" : (err.message || "Failed to create Razorpay order") });
    }
  }

  // POST /api/verify-payment
  if (req.method === "POST" && urlObj.pathname === "/api/verify-payment") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, error: "Authentication required" });
    }
    if (await isCriticalRateLimited(activeUser.id + ":verify-payment", 20, 60000, userRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many verification attempts. Retry in a minute." });
    }
    try {
      const body = await readBody(req, 16384);
      const payload = JSON.parse(body || "{}");

      const result = await paymentService.verifyCheckoutAndFulfill({
        user: activeUser,
        razorpayOrderId: payload.razorpay_order_id,
        razorpayPaymentId: payload.razorpay_payment_id,
        razorpaySignature: payload.razorpay_signature,
        rzpClient: !isProduction && global.__RAZORPAY_TEST_CLIENT__ || null
      });

      if (!result.alreadyProcessed) {
        logAdminActivity(`Payment verified (${result.payment_id}) - upgraded ${activeUser.email} to Pro`);
        emailService.sendProActivationReceipt({
          to: activeUser.email,
          receiptNumber: result.receipt?.receiptId || result.order_id,
          amountInr: 199,
          expiresAt: result.subscription?.expiresAt || null,
          paymentId: result.payment_id
        }).catch(() => {});
      }
      return sendJson(res, 200, result);
    } catch (err) {
      const statusCode = err instanceof SyntaxError ? 400 : (err.statusCode || 500);
      return sendJson(res, statusCode, { ok: false, error: err instanceof SyntaxError ? "Invalid JSON payload" : (err.message || "Payment verification failed") });
    }
  }

  // POST /api/payment/reconcile (Authenticated Customer Recovery)
  if (req.method === "POST" && urlObj.pathname === "/api/payment/reconcile") {
    if (!activeUser) {
      return sendJson(res, 401, { ok: false, error: "Authentication required" });
    }
    if (await isCriticalRateLimited(activeUser.id + ":reconcile", 10, 3600000, userRateLimits) ||
        await isCriticalRateLimited(clientIp + ":reconcile-ip", 20, 3600000, ipRateLimits)) {
      return sendJson(res, 429, { ok: false, error: "Too many payment reconciliation requests. Please wait." });
    }
    try {
      const body = await readBody(req, 8192);
      const payload = JSON.parse(body || "{}");
      const result = await paymentService.reconcileUserOrders({
        user: activeUser,
        orderId: payload.order_id || null,
        rzpClient: !isProduction && global.__RAZORPAY_TEST_CLIENT__ || null
      });
      return sendJson(res, 200, result);
    } catch (err) {
      const statusCode = err instanceof SyntaxError ? 400 : (err.statusCode || 500);
      return sendJson(res, statusCode, { ok: false, error: err instanceof SyntaxError ? "Invalid JSON payload" : (err.message || "Reconciliation failed") });
    }
  }

  sendJson(res, 404, { ok: false, error: "Not found" });
}

// One read-only authentication check per live deployment. Discard order data.
async function checkLiveGateway() {
  if (process.env.NODE_ENV !== "production" || validatePaymentEnv().environment !== "live") return;
  try {
    const credentials = Buffer.from(process.env.RAZORPAY_KEY_ID + ":" + process.env.RAZORPAY_KEY_SECRET).toString("base64");
    const response = await fetch("https://api.razorpay.com/v1/orders?count=1", {
      headers: { Authorization: "Basic " + credentials },
      redirect: "error", signal: AbortSignal.timeout(8000)
    });
    await response.body?.cancel();
    console.log("[GATEWAY_CHECK] read-only HTTP " + response.status);
  } catch {
    console.warn("[GATEWAY_CHECK] read-only check unavailable");
  }
}

const backgroundTimers = [];
server.listen(PORT, () => {
  backgroundTimers.push(setInterval(flushApiTelemetry, 5000).unref());
  if (isProduction) {
    backgroundTimers.push(setInterval(() => {
      if (db.isPgAvailable() && !db.getPoolStats().waitingCount) {
        void db.probePgHealth({ reason: "readiness" }).then(ok => {
          if (!ok) db.schedulePgRecoveryProbe({ reason: "readiness" });
        });
      }
    }, 5000).unref());
    let lastCpuUsage = process.cpuUsage();
    backgroundTimers.push(setInterval(() => {
      const cpu = process.cpuUsage(lastCpuUsage);
      lastCpuUsage = process.cpuUsage();
      console.log(JSON.stringify({
        event: "service_metrics", intervalSeconds: 30, requests: requestCounters,
        cpuMs: Math.round((cpu.user + cpu.system) / 1000), rssBytes: process.memoryUsage.rss(),
        eventLoopP99Ms: Math.round(eventLoopDelay.percentile(99) / 1e6),
        pgReady: db.isPgAvailable(), pool: db.getPoolStats(),
        workspace: { active: activeWork, queued: workQueue.length }
      }));
      requestCounters = {};
      eventLoopDelay.reset();
    }, 30000).unref());
  }
  if (process.env.MARKETING_DRY_RUN_WORKER === "1") {
    const drain = () => drainMarketing().catch(() => {});
    void drain();
    backgroundTimers.push(setInterval(drain, 30000).unref());
  }
  if (process.env.NODE_ENV === "production" && validatePaymentEnv().environment === "live") {
    const entries = (process.env.LIVE_CHECKOUT_EMAILS || "").split(",").map(x => x.trim()).filter(Boolean);
    const eligible = (email, emailVerified) => {
      try {
        paymentService.checkoutAccess({ email, emailVerified });
        return true;
      } catch { return false; }
    };
    const restricted = entries.length === 1 && eligible(entries[0], true) &&
      !eligible(entries[0], false) && !eligible("outside-checkout@example.invalid", true);
    console.log("[CHECKOUT_ACCESS] single verified account only: " + restricted);
  }
  void checkLiveGateway();
  console.log(`JobXApply sync server running on http://localhost:${PORT}`);
});

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const timer of backgroundTimers) clearInterval(timer);
  const deadline = setTimeout(() => {
    console.warn(JSON.stringify({ event: "shutdown_deadline" }));
    process.exit(1);
  }, 25000).unref();
  server.close(async () => {
    try {
      await marketingDrain?.catch(() => {});
      await telemetryFlush;
      await flushApiTelemetry();
      await db.closeDatabase();
      eventLoopDelay.disable();
      clearTimeout(deadline);
      console.log(JSON.stringify({ event: "shutdown_complete" }));
    } catch {
      process.exitCode = 1;
      console.warn(JSON.stringify({ event: "shutdown_failed" }));
    }
  });
  for (const client of clients) client.res.end();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
