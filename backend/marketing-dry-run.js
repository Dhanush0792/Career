const { randomUUID } = require("node:crypto");

const segments = new Set(["experienced", "senior", "switcher", "returner", "international",
  "remote", "nontechnical", "early-career", "exam"]);
const channels = new Set(["email", "linkedin", "x", "facebook", "instagram", "threads",
  "pinterest", "telegram", "other"]);
const origin = "https://jobxapply.netlify.app";

function required(value, max) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new RangeError("Missing or invalid field");
  }
  return value.trim();
}

function apply(state, input, now = Date.now()) {
  const { action } = input;
  if (action === "pause" || action === "resume") {
    state.paused = action === "pause";
    return;
  }
  if (action === "save-template") {
    if (!Array.isArray(state.templates)) state.templates = [];
    const key = required(input.key, 60);
    if (!/^[a-z0-9_-]+$/.test(key)) throw new RangeError("Invalid template key");
    const tpl = {
      key,
      name: required(input.name || key, 100),
      subject: input.subject ? required(input.subject, 150) : null,
      text: required(input.text, 4000),
      channel: channels.has(input.channel) ? input.channel : "email",
      segment: segments.has(input.segment) ? input.segment : "early-career",
      updatedAt: now
    };
    const idx = state.templates.findIndex(t => t.key === key);
    if (idx >= 0) state.templates[idx] = tpl;
    else if (state.templates.length < 100) state.templates.push(tpl);
    return;
  }
  if (action === "recipient" || action === "suppress") {
    const email = required(input.email, 160).toLowerCase();
    if (!/^[a-z0-9._+-]+@example\.test$/.test(email)) {
      throw new RangeError("Use a synthetic address ending in @example.test");
    }
    const existing = state.recipients.find(item => item.email === email);
    if (action === "suppress") {
      if (!existing) throw new RangeError("Recipient not found");
      existing.suppressed = true;
      return;
    }
    if (existing || state.recipients.length >= 100 || !segments.has(input.segment) || input.consent !== true) {
      throw new RangeError("New synthetic recipient, valid segment and explicit test consent required");
    }
    state.recipients.push({ email, segment: input.segment, consentAt: now, suppressed: false });
    return;
  }
  if (action === "opportunity-status") {
    const opp = state.opportunities.find(item => item.url === input.url || item.name === input.name);
    if (!opp) throw new RangeError("Opportunity not found");
    if (!["review", "approved", "contacted", "declined"].includes(input.status)) throw new RangeError("Invalid opportunity status");
    opp.status = input.status;
    opp.updatedAt = now;
    return;
  }
  if (action === "opportunity") {
    const url = new URL(required(input.url, 512));
    if (url.protocol !== "https:" || url.username || url.password || state.opportunities.length >= 100) {
      throw new RangeError("Valid HTTPS evidence URL required");
    }
    if (input.category === "campus") throw new RangeError("Campus outreach is on hold");
    if (state.opportunities.some(item => item.url === url.href)) throw new RangeError("Opportunity already exists");
    state.opportunities.push({
      name: required(input.name, 100), url: url.href,
      evidence: required(input.evidence, 750),
      signalType: input.signalType ? required(input.signalType, 40) : "community_thread",
      segment: segments.has(input.segment) ? input.segment : "early-career",
      confidence: ["high", "medium", "low"].includes(input.confidence) ? input.confidence : "medium",
      status: "review",
      createdAt: now
    });
    return;
  }
  if (action === "create") {
    if (state.campaigns.length >= 100 || !segments.has(input.segment) || !channels.has(input.channel)) {
      throw new RangeError("Select a valid segment and channel");
    }
    const id = randomUUID();
    const landing = new URL(required(input.landing, 256), origin);
    if (landing.origin !== origin || landing.username || landing.password || landing.search || landing.hash) {
      throw new RangeError("Use an untagged public JobXApply tool URL");
    }
    if (!new Set(["/", "/ats-checker.html", "/resume-builder-info.html", "/cover-letter-info.html",
      "/tracker-info.html", "/gov-resizer.html"]).has(landing.pathname)) {
      throw new RangeError("Unsupported campaign landing page");
    }
    landing.searchParams.set("utm_source", input.channel);
    landing.searchParams.set("utm_medium", input.channel === "email" ? "email" : "organic_social");
    landing.searchParams.set("utm_campaign", id);
    if (input.utmContent) landing.searchParams.set("utm_content", required(input.utmContent, 80));
    state.campaigns.push({
      id, name: required(input.name, 100), text: required(input.text, 4000),
      followupText: input.followupText ? required(input.followupText, 4000) : null,
      followupDelayDays: Number.isFinite(Number(input.followupDelayDays)) ? Math.max(1, Math.min(30, Number(input.followupDelayDays))) : 7,
      channel: input.channel, segment: input.segment, landing: landing.href,
      status: "draft", createdAt: now, deliveries: []
    });
    return;
  }
  const campaign = state.campaigns.find(item => item.id === input.id);
  if (!campaign) throw new RangeError("Campaign not found");
  if (action === "approve" && campaign.status === "draft") {
    campaign.audience = state.recipients.filter(
      item => item.segment === campaign.segment && !item.suppressed
    ).map(item => item.email);
    campaign.status = "approved";
  } else if (action === "schedule" && campaign.status === "approved") {
    const dueAt = Date.parse(input.dueAt);
    if (!Number.isFinite(dueAt)) throw new RangeError("Invalid schedule");
    if (campaign.channel === "email" && !campaign.audience.length) {
      throw new RangeError("Approval snapshot has no consenting recipients");
    }
    campaign.dueAt = dueAt;
    campaign.status = "scheduled";
  } else if (action === "mark-published" && campaign.status === "manual_publish_ready") {
    campaign.status = "published";
    campaign.publishedAt = now;
    if (input.publishedUrl) campaign.publishedUrl = required(input.publishedUrl, 512);
    if (input.connector) campaign.connector = required(input.connector, 60);
  } else if (action === "cancel" && ["draft", "approved", "scheduled"].includes(campaign.status)) {
    campaign.status = "cancelled";
  } else {
    throw new RangeError("Action unavailable in this state");
  }
}

function tick(state, now = Date.now()) {
  if (state.paused) return false;
  let changed = false;
  for (const campaign of state.campaigns) {
    if (campaign.status !== "scheduled" || campaign.dueAt > now) continue;
    if (campaign.channel === "email") {
      campaign.deliveries = campaign.audience.map(email => {
        const recipient = state.recipients.find(item => item.email === email);
        return { email, at: now, status: recipient && !recipient.suppressed ? "simulated" : "suppressed" };
      });
      campaign.status = "dry_run_complete";
    } else {
      campaign.status = "manual_publish_ready";
    }
    changed = true;
  }
  return changed;
}

function summary(state, now = Date.now()) {
  const counts = days => state.campaigns.flatMap(campaign => campaign.deliveries)
    .filter(item => item.at >= now - days * 86400000 && item.at <= now)
    .reduce((result, item) => {
      result[item.status]++;
      return result;
    }, { simulated: 0, suppressed: 0 });
  return { daily: counts(1), weekly: counts(7) };
}

module.exports = { apply, tick, summary };

