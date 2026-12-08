(function (root) {
  "use strict";

  function cleanExactLines(value) {
    const lines = String(value || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return [...new Set(lines)].join("\n");
  }

  function safeChanges(fields, revision) {
    return fields.flatMap(({field, record, section, value, kind}) => {
      const current = String(value || "");
      const replacement = kind === "lines" ? cleanExactLines(current) : current.trim();
      if (!current || current === replacement) return [];
      return [{ id: `safe:${section}:${record || field}:${field}`, category: "formatting", priority: 6, section,
        record, field, current, replacement, revision, actionType: "safe", confirmation: "preview",
        resolutionStatus: "available", explanation: kind === "lines" ? "Remove identical or empty lines and trim whitespace." : "Trim surrounding whitespace." }];
    });
  }

  function checkChanges(changes, revision, getValue) {
    if (changes.some(change => change.revision !== revision)) return { ok: false, status: "outdated" };
    const fields = new Set();
    for (const item of changes) {
      const key = [item.section, item.record, item.field].join("/");
      if (fields.has(key) || getValue(item) !== item.current) return { ok: false, status: "conflicting" };
      fields.add(key);
    }
    return { ok: true };
  }

  const api = { safeChanges, checkChanges };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JXA_ResumeImprovements = api;
})(globalThis);
