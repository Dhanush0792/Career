// Consolidate public GET/HEAD aliases while retaining campaign query parameters.
export default function redirectPublicAlias(request, context) {
  const url = new URL(request.url);
  if (!["GET", "HEAD"].includes(request.method) || !config.path.includes(url.pathname)) {
    return context.next();
  }
  url.pathname = ["/index", "/index.html"].includes(url.pathname) ? "/" : url.pathname + ".html";
  return Response.redirect(url, 301);
}

export const config = {
  path: [
    "/index",
    "/index.html",
    "/ats-checker",
    "/resume-builder-info",
    "/cover-letter-info",
    "/salary-calculator",
    "/extension-landing",
    "/tracker-info",
    "/tools",
    "/portals",
    "/gov-resizer",
    "/gov-ssc-cgl",
    "/gov-ibps-po",
    "/roadmap-software-engineer",
    "/roadmap-data-scientist",
    "/resume-importance",
    "/how-it-works",
    "/features",
    "/pricing",
    "/blog",
    "/blog-ats-friendly-resume",
    "/blog-reduce-repetitive-applications",
    "/blog-safe-autofill-review",
    "/about",
    "/contact",
    "/privacy-terms",
  ]
};
