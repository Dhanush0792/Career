"use strict";

const form = document.getElementById("marketing-form");
const action = document.getElementById("marketing-action");
const fields = document.getElementById("marketing-fields");
const status = document.getElementById("marketing-status");
const output = document.getElementById("marketing-output");
const segments = ["experienced", "senior", "switcher", "returner", "international",
  "remote", "nontechnical", "early-career", "exam"];
const channels = ["email", "linkedin", "x", "facebook", "instagram", "threads", "pinterest", "telegram", "other"];
const definitions = {
  create: [["name", "Campaign name"], ["segment", "Audience", segments], ["channel", "Channel", channels],
    ["landing", "Untagged JobXApply tool path"], ["text", "Draft content", "textarea"]],
  recipient: [["email", "Synthetic email (@example.test)", "email"], ["segment", "Audience", segments],
    ["consent", "Confirm synthetic consent", "checkbox"]],
  suppress: [["email", "Synthetic email", "email"]],
  opportunity: [["name", "Opportunity name"], ["url", "HTTPS evidence URL", "url"],
    ["evidence", "Source and eligibility notes", "textarea"]],
  approve: [["id", "Campaign ID"]],
  schedule: [["id", "Campaign ID"], ["dueAt", "Local schedule", "datetime-local"]],
  cancel: [["id", "Campaign ID"]],
  "save-template": [["key", "Template key"], ["subject", "Subject"], ["text", "Email body", "textarea"]],
  "approve-live": [["id", "Campaign ID"], ["key", "Template key"], ["followupKey", "Follow-up template key (optional)"]],
  "schedule-live": [["id", "Campaign ID"], ["dueAt", "Local schedule", "datetime-local"]],
  "cancel-live": [["id", "Campaign ID"]],
  outcome: [["id", "Delivery ID from provider reconciliation"], ["outcome", "Provider-confirmed outcome", ["delivered", "bounced"]]]
};

function renderFields() {
  fields.replaceChildren();
  for (const [name, title, kind] of definitions[action.value] || []) {
    const row = document.createElement("div");
    row.className = "field";
    const label = document.createElement("label");
    label.htmlFor = "marketing-" + name;
    label.textContent = title;
    const item = document.createElement(Array.isArray(kind) ? "select" : kind === "textarea" ? kind : "input");
    item.id = label.htmlFor;
    item.name = name;
    item.className = "input";
    item.required = name !== "followupKey";
    if (Array.isArray(kind)) item.append(...kind.map(value => new Option(value, value)));
    if (item.tagName === "INPUT") item.type = kind || "text";
    row.append(label, item);
    fields.append(row);
  }
}

async function request(options) {
  status.textContent = "Loading…";
  try {
    const response = await adminFetch("/admin/marketing", options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Marketing workspace unavailable.");
    output.textContent = JSON.stringify({ ...body.state, dryRunReports: body.reports, delivery: body.live }, null, 2);
    status.textContent = (body.state.paused ? "Emergency pause is on." : "Queue processing is enabled.") +
      (body.liveReady ? " Configured live provider: " + body.liveProvider + "." : " Live delivery disabled.");
  } catch (error) {
    status.textContent = error.message;
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  if (input.consent) input.consent = true;
  if (input.dueAt) input.dueAt = new Date(input.dueAt).toISOString();
  void request({ method: "POST", body: JSON.stringify(input) });
});
action.addEventListener("change", renderFields);
document.getElementById("marketing-refresh").addEventListener("click", () => request());
renderFields();
void verifyAdminAccess(() => request());
