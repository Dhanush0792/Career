import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../netlify/edge-functions/public-page.js", import.meta.url), "utf8");
const { default: servePublicPage } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const base = new TextDecoder().decode(await readFile(new URL("../frontend/features.html", import.meta.url)));
const request = new Request("https://jobxapply.netlify.app/features.html");
const context = { next: () => new Response(base, { headers: {
  "Content-Type": "text/html; charset=utf-8", "ETag": "static", "Content-Security-Policy": "default-src 'self'"
} }) };
globalThis.fetch = async url => {
  assert.match(url, /\/api\/public-page\?page=features$/);
  return Response.json({ content: {
    heading: "Public & private", introduction: "Fixture introduction", title: 'Fixture "title"',
    description: "Escaped <example>"
  } });
};
const result = await servePublicPage(request, context);
const html = await result.text();
assert.match(html, /<h1 data-published-heading>Public &amp; private<\/h1>/);
assert.match(html, /<title>Fixture &quot;title&quot;<\/title>/);
assert.match(html, /name="description" content="Escaped &lt;example&gt;"/);
assert.match(html, /property="og:title" content="Fixture &quot;title&quot;"/);
assert.equal(result.headers.get("etag"), null);
assert.equal(result.headers.get("content-security-policy"), "default-src 'self'");
globalThis.fetch = async () => Response.json({ content: null });
assert.equal(await (await servePublicPage(request, context)).text(), base);
globalThis.fetch = async () => { throw new Error("Fixture outage"); };
assert.equal(await (await servePublicPage(request, context)).text(), base);
console.log("PASS published HTML, safe metadata escaping, security headers, and static rollback.");
