const origin = process.env.MARKETING_PUBLIC_API_ORIGIN || "";
const key = process.env.MARKETING_SCHEDULER_SECRET || "";
if (!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) || key.length < 32) {
  console.error("Scheduler origin or credential is missing.");
  process.exitCode = 1;
} else {
  try {
    const response = await fetch(origin + "/api/marketing/tick", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(90000),
      headers: { Authorization: "Bearer " + key }
    });
    console.log("Marketing tick HTTP " + response.status);
    if (!response.ok) process.exitCode = 1;
  } catch {
    console.error("Marketing tick could not reach the backend.");
    process.exitCode = 1;
  }
}
