const origin = "https://jobxapply-backend.onrender.com";
const publicFiles = new Set(["/llms.txt", "/llms-full.txt"]);

export default async function serveDiscovery(request, context) {
  const pathname = new URL(request.url).pathname;
  if (!publicFiles.has(pathname) || !["GET", "HEAD"].includes(request.method)) {
    return context.next();
  }

  try {
    const upstream = await fetch(origin + "/api/discovery" + pathname, {
      method: request.method,
      redirect: "error",
      signal: AbortSignal.timeout(3000)
    });
    const type = upstream.headers.get("content-type") || "";
    if (upstream.ok && /^text\/plain(?:\s*;|$)/i.test(type)) {
      return new Response(request.method === "HEAD" ? null : upstream.body, {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=60",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    await upstream.body?.cancel();
  } catch {
    // Keep the bundled files available during a backend deploy or cold start.
  }
  return context.next();
}
