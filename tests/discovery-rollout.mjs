import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../netlify/edge-functions/public-discovery.js", import.meta.url), "utf8");
const { default: serveDiscovery } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
const context = { next: () => new Response("Bundled discovery file") };
const request = new Request("https://jobxapply.netlify.app/llms.txt", { headers: { cookie: "fixture-only" } });

globalThis.fetch = async (url, options) => {
  assert.equal(url, "https://jobxapply-backend.onrender.com/api/discovery/llms.txt");
  assert.equal(options.headers, undefined);
  return new Response("Published discovery content", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
assert.equal(await (await serveDiscovery(request, context)).text(), "Published discovery content");
globalThis.fetch = async () => new Response("Unauthorized", { status: 401 });
assert.equal(await (await serveDiscovery(request, context)).text(), "Bundled discovery file");
globalThis.fetch = async () => new Response("Wrong media type", { headers: { "Content-Type": "text/html" } });
assert.equal(await (await serveDiscovery(request, context)).text(), "Bundled discovery file");
globalThis.fetch = async () => { throw new Error("Backend unavailable"); };
assert.equal(await (await serveDiscovery(request, context)).text(), "Bundled discovery file");
globalThis.fetch = async (url, options) => {
  assert.equal(options.method, "HEAD");
  return new Response(null, { headers: { "Content-Type": "text/plain" } });
};
assert.equal(await (await serveDiscovery(new Request(request.url, { method: "HEAD" }), context)).text(), "");
console.log("PASS public discovery publishing, HEAD, and static fallback for old, invalid, or unavailable backends.");
