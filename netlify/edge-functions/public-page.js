const pages = new Map([
  ["/", "home"], ["/index.html", "home"], ["/features.html", "features"], ["/pricing.html", "pricing"]
]);
const origin = "https://jobxapply-backend.onrender.com";
const escaped = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = value => value.replace(/[&<>"']/g, character => escaped[character]);

export function applyPublishedContent(html, fields) {
  const elements = [
    ["heading", /(<h1 data-published-heading>)[\s\S]*?(<\/h1>)/i],
    ["introduction", /(<p\b[^>]* data-published-introduction>)[\s\S]*?(<\/p>)/i],
    ["title", /(<title>)[\s\S]*?(<\/title>)/i],
    ["title", /(<meta property="og:title" content=")[^"]*(")/i],
    ["title", /(<meta name="twitter:title" content=")[^"]*(")/i],
    ["description", /(<meta name="description" content=")[^"]*(")/i],
    ["description", /(<meta property="og:description" content=")[^"]*(")/i],
    ["description", /(<meta name="twitter:description" content=")[^"]*(")/i]
  ];
  for (const [key, pattern] of elements) {
    const value = fields[key];
    if (typeof value === "string" && value) {
      html = html.replace(pattern, (_, before, after) => before + escapeHtml(value) + after);
    }
  }
  return html;
}

export default async function servePublicPage(request, context) {
  const page = pages.get(new URL(request.url).pathname);
  if (request.method !== "GET" || !page) return context.next();

  const published = fetch(origin + "/api/public-page?page=" + page, {
    redirect: "error",
    signal: AbortSignal.timeout(1800)
  }).then(response => response.ok ? response.json() : null).catch(() => null);

  const [base, result] = await Promise.all([context.next(), published]);
  if (!result?.content || !base.ok || !base.headers.get("content-type")?.includes("text/html")) return base;
  const headers = new Headers(base.headers);
  for (const name of ["content-length", "content-encoding", "etag", "last-modified"]) headers.delete(name);
  headers.set("Cache-Control", "no-store");
  try {
    return new Response(applyPublishedContent(await base.clone().text(), result.content), { status: base.status, headers });
  } catch {
    return base;
  }
}
