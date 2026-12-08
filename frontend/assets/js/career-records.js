(function (root) {
  "use strict";

  const definitions = {
    experienceList: {
      title: "Employment and internships",
      singular: "employment record",
      fields: [
        ["role", "Job title", 140, ["position", "title"]],
        ["organization", "Employer or organization", 180, ["company", "employer"]],
        ["employmentType", "Employment type", 40, ["type"]],
        ["location", "Location", 120],
        ["startDate", "Start date", 40],
        ["endDate", "End date", 40],
        ["technologies", "Tools or technologies", 1000, ["tech"], "list"],
        ["bullets", "Responsibilities and outcomes, one per line", 10000, ["responsibilities", "description", "summary"], "lines"],
        ["current", "I currently work here", 0, ["isCurrent", "currentlyWorking"], "boolean"]
      ]
    },
    projectsList: {
      title: "Projects",
      singular: "project",
      fields: [
        ["name", "Project name", 160, ["title"]],
        ["duration", "Date or duration", 80],
        ["teamType", "Individual or team project", 80],
        ["technologies", "Tools or technologies", 1000, ["tech", "stack"], "list"],
        ["liveUrl", "Project website", 500, ["demoUrl", "url", "link"], "url"],
        ["githubUrl", "Repository URL", 500, ["repoUrl", "github"], "url"],
        ["bullets", "Contributions and outcomes, one per line", 10000, ["responsibilities", "description", "summary"], "lines"]
      ]
    }
  };
  const MAX_RECORDS = 60;
  const text = value => typeof value === "string" ? value.trim() : "";
  const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
  const safeUrl = value => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password;
    } catch { return false; }
  };

  function source(profile, name) {
    const primary = profile[name];
    const old = profile[name === "experienceList" ? "experience" : "projects"];
    if (profile.careerRecordsVersion === 1 && Array.isArray(primary)) return primary;
    if (Array.isArray(primary) && primary.length) return primary;
    return Array.isArray(old) ? old : [];
  }

  function read(profile, name) {
    const seen = new Set();
    return source(profile, name).flatMap((row, index) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) return [];
      const record = {};
      for (const [key, , , aliases = [], kind] of definitions[name].fields) {
        const v = [key, ...aliases].map(field => row[field]).find(value => value !== undefined && value !== null);
        record[key] = kind === "boolean" ? v === true :
          kind === "lines" || kind === "list" ? (Array.isArray(v) ? v.filter(value => typeof value === "string") :
            text(v).split(kind === "lines" ? /\r?\n/ : /[,;\n]/).map(text).filter(Boolean)) : text(v);
      }
      const base = idPattern.test(row.id || "") ? row.id : `legacy_${name}_${index + 1}`;
      let id = base;
      for (let suffix = 2; seen.has(id); suffix++) id = `${base.slice(0, 90)}_${suffix}`;
      seen.add(id);
      return [{ ...record, id, ...(row.selected === false ? { selected: false } : {}) }];
    });
  }

  function month(value, end = false) {
    const raw = text(value);
    const iso = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(raw);
    if (iso) return Number(iso[1]) * 12 + (iso[2] ? Number(iso[2]) - 1 : end ? 0 : 11);
    const match = /^([a-z]+)\s+(\d{4})$/i.exec(raw);
    const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
    const index = match ? months.indexOf(match[1].slice(0, 3).toLowerCase()) : -1;
    return index < 0 ? null : Number(match[2]) * 12 + index;
  }

  function experienceSummary(records, asOf = new Date()) {
    const buckets = new Map();
    let undated = 0;
    for (const record of records) {
      const start = month(record.startDate);
      const today = asOf.getUTCFullYear() * 12 + asOf.getUTCMonth();
      const end = record.current ? today : month(record.endDate, true);
      if (start === null || end === null || end < start || end > today) { undated++; continue; }
      const value = text(record.employmentType).toLowerCase();
      const role = text(record.role).toLowerCase();
      const category = /intern|trainee|apprentice/.test(value + " " + role) ? "internship" :
        /freelance|contract|self.employ/.test(value) ? "contract" : /part.time/.test(value) ? "part-time" : /full.time/.test(value) ? "full-time" : "unspecified";
      if (!buckets.has(category)) buckets.set(category, new Set());
      for (let i = start; i < end; i++) buckets.get(category).add(i);
    }
    return { months: new Set([...buckets.values()].flatMap(set => [...set])).size, undated,
      byType: Object.fromEntries([...buckets].map(([category, values]) => [category, values.size])) };
  }

  function validate(profile) {
    if (profile.careerRecordsVersion !== 1) return [];
    const errors = [];
    for (const [name, definition] of Object.entries(definitions)) {
      const records = profile[name];
      if (!Array.isArray(records) || records.length > MAX_RECORDS) {
        errors.push(`${definition.title} must contain at most ${MAX_RECORDS} records.`);
        continue;
      }
      const seen = new Set();
      records.forEach((record, i) => {
        const label = `${definition.title} record ${i + 1}`;
        if (!record || typeof record !== "object" || Array.isArray(record) || !idPattern.test(record.id || "") || seen.has(record.id)) {
          errors.push(`${label} needs a unique record ID.`);
          return;
        }
        seen.add(record.id);
        if (!text(name === "experienceList" ? record.role || record.organization : record.name)) errors.push(`${label} needs a name or title.`);
        if (name === "experienceList" && !record.current) {
          const start = month(record.startDate), end = month(record.endDate, true);
          if (start !== null && end !== null && start > end && !/^\d{4}$/.test(record.startDate) && !/^\d{4}$/.test(record.endDate)) {
            errors.push(`${label} ends before it starts.`);
          }
        }
        for (const [field, title, max, , kind] of definition.fields) {
          const value = record[field];
          if (value === undefined) continue;
          const valid = kind === "boolean" ? typeof value === "boolean" :
            kind === "list" || kind === "lines" ? Array.isArray(value) && value.length <= 120 &&
              value.every(item => typeof item === "string") && value.join("\n").length <= max :
              typeof value === "string" && value.length <= max && (kind !== "url" || safeUrl(value));
          if (!valid) errors.push(`${label} has invalid ${title.toLowerCase()}.`);
        }
      });
    }
    return errors;
  }

  function legacyNotes(profile, key) {
    const value = profile[key];
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.filter(item => typeof item === "string").join("\n\n");
    return "";
  }

  const api = { definitions, MAX_RECORDS, read, validate, legacyNotes, experienceSummary };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.JXA_CareerRecords = api;
})(globalThis);
