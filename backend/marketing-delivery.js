const { createHmac, randomUUID, timingSafeEqual } = require("node:crypto");
const { buildGmailProvider } = require("./marketing-gmail");

const CONSENT_VERSION = "career-tips-v1";
const segments = new Set(["experienced", "senior", "switcher", "returner", "international",
  "remote", "nontechnical", "early-career", "exam"]);

function buildProvider(env, fetchImpl = globalThis.fetch) {
  if (env.MARKETING_LIVE_ENABLED !== "1") return null;
  if (!env.MARKETING_UNSUBSCRIBE_SECRET || env.MARKETING_UNSUBSCRIBE_SECRET.length < 32 ||
      !env.MARKETING_SENDER_DISCLOSURE ||
      !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(env.MARKETING_PUBLIC_API_ORIGIN || "")) return null;
  const provider = env.MARKETING_EMAIL_PROVIDER || "resend";
  if (provider === "gmail") return buildGmailProvider(env, fetchImpl);
  if (provider !== "resend") return null;
  const from = env.MARKETING_EMAIL_FROM || "";
  const webhookSecret = env.MARKETING_RESEND_WEBHOOK_SECRET || "";
  if (!env.MARKETING_RESEND_API_KEY || env.MARKETING_RESEND_API_KEY === env.RESEND_API_KEY ||
      !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(webhookSecret) ||
      Buffer.from(webhookSecret.slice(6), "base64").length < 16 ||
      /[\r\n]/.test(from) || !/^[^<>]+ <[^@ <>]+@[^@ <>]+\.[^@ <>]+>$/.test(from)) return null;
  return {
    name: "resend",
    async send({ id, email, subject, text, unsubscribe }) {
      try {
        const response = await fetchImpl("https://api.resend.com/emails", {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: "Bearer " + env.MARKETING_RESEND_API_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": "marketing-" + id
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({ from, to: [email], subject, text, headers: {
            "List-Unsubscribe": "<" + unsubscribe + ">",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
          } })
        });
        if (response.status === 429) return { status: "retry" };
        if ([400, 401, 403, 404, 422].includes(response.status)) return { status: "failed" };
        if (!response.ok) return { status: "unknown" };
        const { id: providerId } = await response.json();
        return typeof providerId === "string" && providerId.length <= 128
          ? { status: "accepted", providerId }
          : { status: "unknown" };
      } catch {
        return { status: "unknown" };
      }
    }
  };
}

function tokenFor(id, secret) {
  return id + "." + createHmac("sha256", secret).update("marketing-unsubscribe:" + id).digest("hex");
}

function verifyToken(token, secret) {
  if (!secret || !/^[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(token || "")) return null;
  const id = token.split(".")[0];
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return null;
  return timingSafeEqual(Buffer.from(token), Buffer.from(tokenFor(id, secret))) ? id : null;
}

async function consent(client, { email, segment, version }) {
  if (!segments.has(segment) || version !== CONSENT_VERSION ||
      typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RangeError("Invalid marketing consent");
  }
  await client.query(`INSERT INTO marketing_contacts (id,email,segment,consent_version) VALUES ($1,$2,$3,$4)
    ON CONFLICT (email) DO NOTHING`, [randomUUID(), email.toLowerCase(), segment, version]);
}

async function suppress(client, id) {
  await client.query("UPDATE marketing_contacts SET suppressed_at=COALESCE(suppressed_at,clock_timestamp()) WHERE id=$1", [id]);
  await client.query(`UPDATE marketing_deliveries SET status='suppressed',updated_at=clock_timestamp()
    WHERE contact_id=$1 AND status='queued'`, [id]);
}

function verifiedResendEvent(raw, headers, secret, now = Date.now()) {
  const id = headers["svix-id"];
  const timestamp = headers["svix-timestamp"];
  const signatures = headers["svix-signature"];
  if (!secret?.startsWith("whsec_") || typeof id !== "string" || typeof signatures !== "string" ||
      !/^\d{1,12}$/.test(timestamp || "") || Math.abs(now / 1000 - Number(timestamp)) > 300) return null;
  const mac = createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(id + "." + timestamp + ".").update(raw).digest();
  const valid = signatures.split(" ").some(signature => {
    if (!signature.startsWith("v1,")) return false;
    const given = Buffer.from(signature.slice(3), "base64");
    return given.length === mac.length && timingSafeEqual(given, mac);
  });
  if (!valid) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function recordResendEvent(client, event) {
  const status = { "email.delivered": "delivered", "email.bounced": "bounced", "email.complained": "bounced" }[event.type];
  const id = event.data?.email_id;
  if (!status || typeof id !== "string" || id.length > 128) return true;
  const result = await client.query(`SELECT id,contact_id FROM marketing_deliveries
    WHERE provider_id=$1 AND provider='resend'`, [id]);
  if (!result.rowCount) return false;
  const row = result.rows[0];
  await client.query("SELECT id FROM marketing_contacts WHERE id=$1 FOR UPDATE", [row.contact_id]);
  await client.query(`UPDATE marketing_deliveries SET status=$2,updated_at=clock_timestamp()
    WHERE id=$1 AND (status='accepted' OR ($2='bounced' AND status='delivered'))`, [row.id, status]);
  if (status === "bounced") await suppress(client, row.contact_id);
  return true;
}

async function claim(client, provider = "resend") {
  // Serialize quota and emergency-pause decisions with campaign mutations.
  await client.query("SELECT id FROM marketing_workspace WHERE id=1 FOR UPDATE");
  // A committed claim is never replayed after an ambiguous send or a crashed worker.
  await client.query(`UPDATE marketing_deliveries SET status='unknown',updated_at=clock_timestamp()
    WHERE status='sending' AND claimed_at < clock_timestamp() - interval '5 minutes'`);
  await client.query(`UPDATE marketing_deliveries SET status='cancelled',updated_at=clock_timestamp()
    WHERE status='queued' AND due_at < clock_timestamp() - interval '7 days'`);
  const result = await client.query(`
    WITH next AS (
      SELECT d.id FROM marketing_deliveries d JOIN marketing_contacts c ON c.id=d.contact_id
      JOIN marketing_workspace w ON w.id=1
      WHERE d.status='queued' AND d.provider=$1 AND d.due_at<=clock_timestamp()
        AND c.suppressed_at IS NULL AND c.email IS NOT NULL
        AND NOT (w.state->>'paused')::boolean
        AND (SELECT count(*) FROM marketing_deliveries
          WHERE provider=$1 AND claimed_at >= clock_timestamp() - interval '24 hours') < $2
        AND (d.step=0 OR ($1='resend' AND EXISTS (SELECT 1 FROM marketing_deliveries p
          WHERE p.contact_id=d.contact_id AND p.campaign_id=d.campaign_id AND p.provider='resend'
            AND p.step=0 AND p.status='delivered')))
      ORDER BY d.due_at,d.id LIMIT 1 FOR UPDATE OF d,c SKIP LOCKED
    )
    UPDATE marketing_deliveries d SET status='sending', attempts=attempts+1,
      claimed_at=clock_timestamp(),updated_at=clock_timestamp()
    FROM next, marketing_contacts c
    WHERE d.id=next.id AND c.id=d.contact_id RETURNING d.*, c.email`,
  [provider, provider === "gmail" ? 5 : 20]);
  return result.rows[0];
}

async function runOne(withClient, provider, env) {
  if (!provider) return false;
  const delivery = await withClient(client => claim(client, provider.name || "resend"));
  if (!delivery) return false;
  const unsubscribe = env.MARKETING_PUBLIC_API_ORIGIN + "/api/marketing/unsubscribe?token=" +
    tokenFor(delivery.contact_id, env.MARKETING_UNSUBSCRIBE_SECRET);
  let outcome;
  try {
    outcome = await provider.send({
      id: delivery.id, email: delivery.email, subject: delivery.subject, unsubscribe,
      text: [delivery.body, delivery.landing, env.MARKETING_SENDER_DISCLOSURE, "Unsubscribe: " + unsubscribe].join("\n\n")
    });
  } catch {
    outcome = { status: "unknown" };
  }
  const allowed = ["accepted", "failed", "unknown"];
  const status = outcome?.status === "retry" && delivery.attempts < 3 ? "queued"
    : allowed.includes(outcome?.status) ? outcome.status
    : outcome?.status === "retry" ? "failed" : "unknown";
  await withClient(client => client.query(`
    UPDATE marketing_deliveries d SET status=CASE WHEN $2='queued' AND c.suppressed_at IS NOT NULL THEN 'suppressed' ELSE $2 END,
      provider_id=$3, updated_at=clock_timestamp(),
      due_at=CASE WHEN $2='queued' THEN clock_timestamp() + interval '1 hour' ELSE due_at END
    FROM marketing_contacts c WHERE d.id=$1 AND d.status='sending' AND c.id=d.contact_id`,
  [delivery.id, status, outcome?.providerId || null]));
  return true;
}

async function report(client) {
  await client.query(`
    INSERT INTO marketing_reports(period,end_date,counts)
    SELECT p.period, (now() AT TIME ZONE 'UTC')::date,
      COALESCE((SELECT jsonb_object_agg(status, total) FROM (
        SELECT status, count(*) AS total FROM marketing_deliveries
        WHERE updated_at >= ((now() AT TIME ZONE 'UTC')::date - p.days) AT TIME ZONE 'UTC'
          AND updated_at < (now() AT TIME ZONE 'UTC')::date AT TIME ZONE 'UTC'
        GROUP BY status
      ) counts), '{}'::jsonb)
    FROM (VALUES ('daily',1),('weekly',7)) AS p(period,days)
    ON CONFLICT (period,end_date) DO UPDATE SET counts=excluded.counts`);
}

function field(value, max) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new RangeError("Invalid marketing field");
  }
  return value.trim();
}

async function adminAction(client, state, input, provider) {
  if (input.action === "save-template") {
    const key = field(input.key, 60);
    const subject = field(input.subject, 150);
    if (!/^[a-z0-9_-]+$/.test(key) || /[\r\n]/.test(subject)) throw new RangeError("Invalid template");
    await client.query(`INSERT INTO marketing_templates VALUES ($1,$2,$3)
      ON CONFLICT (key) DO UPDATE SET subject=excluded.subject, body=excluded.body`,
    [key, subject, field(input.text, 4000)]);
    return true;
  }
  if (input.action === "outcome") {
    if (!["delivered", "bounced"].includes(input.outcome) ||
        typeof input.id !== "string" || !/^[0-9a-f-]{36}$/.test(input.id)) {
      throw new RangeError("Invalid verified delivery outcome");
    }
    const row = await client.query("SELECT contact_id,provider FROM marketing_deliveries WHERE id=$1 AND status IN ('accepted','delivered')", [input.id]);
    if (!row.rowCount) throw new RangeError("Delivery not found or not accepted");
    if (row.rows[0].provider === "gmail" && input.outcome === "delivered") {
      throw new RangeError("Gmail API cannot verify delivery");
    }
    await client.query("SELECT id FROM marketing_contacts WHERE id=$1 FOR UPDATE", [row.rows[0].contact_id]);
    await client.query(`UPDATE marketing_deliveries SET status=$2,updated_at=clock_timestamp()
      WHERE id=$1 AND status IN ('accepted','delivered')`, [input.id, input.outcome]);
    if (input.outcome === "bounced") await suppress(client, row.rows[0].contact_id);
    return true;
  }
  if (!["approve-live", "schedule-live", "cancel-live"].includes(input.action)) return false;
  const campaign = state.campaigns.find(item => item.id === input.id && item.channel === "email");
  if (!campaign) throw new RangeError("Email campaign not found");
  if (input.action === "cancel-live") {
    if (!["approved_live", "scheduled_live"].includes(campaign.status)) throw new RangeError("Campaign cannot be cancelled");
    await client.query(`UPDATE marketing_deliveries SET status='cancelled', updated_at=clock_timestamp()
      WHERE campaign_id=$1 AND status='queued'`, [campaign.id]);
    campaign.status = "cancelled";
    return true;
  }
  if (provider !== "resend" && provider !== "gmail") throw new RangeError("Verified marketing provider configuration is required");
  if (input.action === "approve-live" && campaign.status === "draft") {
    if (provider === "gmail" && input.followupKey) {
      throw new RangeError("Delivery-dependent follow-ups are unavailable with Gmail");
    }
    const keys = [field(input.key, 60)];
    if (input.followupKey) keys.push(field(input.followupKey, 60));
    const templates = await client.query("SELECT key,subject,body FROM marketing_templates WHERE key=ANY($1)", [keys]);
    campaign.liveTemplates = keys.map(key => templates.rows.find(row => row.key === key));
    if (campaign.liveTemplates.some(row => !row)) throw new RangeError("Template missing");
    const audience = await client.query(`SELECT id FROM marketing_contacts
      WHERE segment=$1 AND suppressed_at IS NULL ORDER BY consent_at,id LIMIT 101`, [campaign.segment]);
    if (!audience.rowCount || audience.rowCount > 100) throw new RangeError("Live consented audience must contain 1–100 recipients");
    campaign.contactIds = audience.rows.map(row => row.id);
    campaign.liveProvider = provider;
    campaign.status = "approved_live";
    return true;
  }
  if (input.action === "schedule-live" && campaign.status === "approved_live") {
    if ((campaign.liveProvider || "resend") !== provider) {
      throw new RangeError("The approved provider changed; cancel and approve a new campaign");
    }
    const due = Date.parse(input.dueAt);
    if (!Number.isFinite(due) || due <= Date.now()) throw new RangeError("Choose a future schedule");
    for (const [step, template] of campaign.liveTemplates.entries()) {
      const at = new Date(due + step * 7 * 86400000);
      await client.query(`INSERT INTO marketing_deliveries
        (campaign_id,contact_id,step,subject,body,landing,due_at,provider)
        SELECT $1,id,$2,$3,$4,$5,$6,$8 FROM marketing_contacts
        WHERE id=ANY($7::uuid[]) AND suppressed_at IS NULL ON CONFLICT DO NOTHING`,
      [campaign.id, step, template.subject, template.body, campaign.landing, at, campaign.contactIds, provider]);
    }
    campaign.status = "scheduled_live";
    campaign.dueAt = due;
    return true;
  }
  throw new RangeError("Action unavailable in this campaign state");
}

async function overview(client, campaignIds = []) {
  const templates = await client.query("SELECT key,subject,body FROM marketing_templates ORDER BY key LIMIT 100");
  const reports = await client.query("SELECT * FROM marketing_reports ORDER BY end_date DESC LIMIT 30");
  const deliveries = await client.query(`SELECT id, campaign_id, step, status, attempts, provider, provider_id, updated_at
    FROM marketing_deliveries ORDER BY updated_at DESC LIMIT 100`);
  const acquisition = campaignIds.length ? await client.query(`
    SELECT metadata->>'campaignId' AS campaign_id, event_name, count(*)::int AS total
    FROM analytics_events WHERE created_at >= $1 AND metadata->>'campaignId'=ANY($2::text[])
      AND event_name IN ('page_view','landing_page_view','ats_checker_used')
    GROUP BY 1,2`, [Date.now() - 30 * 86400000, campaignIds]) : { rows: [] };
  return { templates: templates.rows, reports: reports.rows, deliveries: deliveries.rows,
    consentedCampaignEventsLast30Days: acquisition.rows };
}

module.exports = {
  CONSENT_VERSION, buildProvider, consent, suppress, tokenFor, verifyToken, verifiedResendEvent,
  recordResendEvent, claim, runOne, report, adminAction, overview
};

