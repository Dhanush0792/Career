(function (root, factory) {
  const node = typeof module === "object" && module.exports;
  const api = factory(node ? require("./parsing/skill-taxonomy") : root.JXA_SkillTaxonomy);
  if (node) module.exports = api;
  else root.JXA_ResumeReadiness = api;
})(globalThis, function (taxonomy) {
  "use strict";

  const algorithmVersion = "readiness-2.0.0";
  const spec = [
    ["document", "Document structure and parseability", [
      ["text-recovery", 6, "Recover selected content from the exported PDF", "btn-export-pdf"],
      ["reading-order", 4, "Recover section headings in the selected order", "btn-export-pdf"],
      ["layout", 4, "Check PDF text bounds and overlapping lines", "acc-layout-settings"],
      ["headings", 3, "Use distinct headings for meaningful sections", "res-template-id"],
      ["typography", 3, "Check the effective PDF body font size", "acc-layout-settings"]
    ]],
    ["content", "Professional content quality", [
      ["introduction", 4, "Write a focused introduction grounded in the resume", "res-summary"],
      ["specificity", 5, "Describe actual actions and their context", "resume-add-project"],
      ["clarity", 4, "Use complete, understandable descriptions", "resume-add-project"],
      ["repetition", 3, "Remove repeated descriptions", "resume-add-project"],
      ["density", 4, "Provide enough context across selected records", "resume-add-project"]
    ]],
    ["evidence", "Evidence and demonstrated competencies", [
      ["application", 10, "Show how you applied a competency in real work or study", "resume-add-project"],
      ["contribution", 6, "Identify your personal contribution", "resume-add-project"],
      ["outcomes", 5, "Document a deliverable or outcome where available", "resume-add-project"],
      ["evidence-context", 4, "Connect a contribution to its project, activity or organization", "resume-add-project"]
    ]],
    ["role", "Target-role relevance", [
      ["role-competencies", 6, "Document relevant competencies from your actual background", "res-skills"],
      ["role-application", 5, "Show application of relevant competencies", "resume-add-project"],
      ["direction", 4, "Choose a target role and make the direction clear in the resume", "res-title"]
    ]],
    ["stage", "Career-stage completeness", [
      ["background", 4, "Add relevant education, training, or work if available", "resume-section-menu"],
      ["stage-evidence", 6, "Describe practical experience appropriate to your career stage", "resume-add-project"]
    ]],
    ["integrity", "Contact and data integrity", [
      ["name", 2, "Enter your name as it should appear on the resume", "res-name"],
      ["contact", 4, "Provide a usable email address or international phone number", "res-email"],
      ["links", 2, "Review the syntax and duplication of contact methods and links", "res-email"],
      ["conflicts", 2, "Review placeholders, reversed dates and invalid grades", "resume-section-menu"]
    ]]
  ];

  const key = text => String(text ?? "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  const placeholder = /^(?:n\/?a|none|nil|not applicable|no (?:experience|projects?|education)|tbd|unknown|your name|company name|[-–—.]+)$/i;
  const embeddedPlaceholder = /\[(?:insert|company|metric|your|placeholder)\b|\blorem ipsum\b/i;
  const usable = value => Boolean(key(value) && !placeholder.test(key(value)) && !embeddedPlaceholder.test(String(value)));
  const words = value => key(value).match(/[\p{L}\d]+(?:[-'][\p{L}\d]+)*/gu) || [];
  const ratio = (count, target) => target ? Math.min(count / target, 1) : 0;
  const unique = values => [...new Set(values.map(key).filter(Boolean))];
  const selectedSection = (model, id) => model.sectionVisibility?.[id] !== false &&
    (!model.sectionOrder?.length || model.sectionOrder.includes(id));
  const selected = (model, id, values = model[id]) => selectedSection(model, id) ?
    (values || []).filter(item => item?.selected !== false) : [];
  const named = (rows, fields) => rows.filter(row => fields.some(field => usable(row[field])));
  const skillKey = value => key(taxonomy?.extractSkillsFromText(String(value), {isSkillsSection: true})[0]?.canonical || value);
  const action = /^(?:i\s+)?(?:\w{3,}(?:ed|ing)|built|led|wrote|ran|made|held|set|taught|oversaw|design|develop|manage|build|test|support|review|maintain|create|handle|resolve|organize)\b/i;
  const result = /\b(?:delivered|resolved|reduced|increased|improved|saved|published|completed|launched|passed|verified|produced|released|created|built|implemented|documented)\b/i;
  const context = /\b(?:for|using|with|across|during|against|by|through|to|within|from)\b/i;
  const inflated = /\b(?:world[- ]class|best[- ]in[- ]class|rockstar|guru|unparalleled|visionary)\b/i;
  const negation = /\b(?:no experience|not proficient|without using|never used|currently learning|hope to learn)\b/i;
  const practicalSection = /\b(?:coursework|assignments?|projects?|training|research|publications?|volunt(eer|ary)|leadership|activities|apprentice(?:ship)?|portfolio)\b/i;
  const stageEvidence = /\b(?:mentor|supervis|train|led|lead|direct|manag|owner|coordinat)/i;
  const important = new Set(["name", "contact", "links", "conflicts"]);

  function contentModel(model) {
    const summary = selectedSection(model, "summary") && usable(model.professional?.summary) ? model.professional.summary : "";
    const experience = named(selected(model, "experience"), ["role", "organization"]);
    const projects = named(selected(model, "projects"), ["name"]);
    const education = named(selected(model, "education"), ["degree", "institution"]);
    const skillGroups = selected(model, "skills", model.skillGroups);
    const certifications = named(selected(model, "certifications"), ["name"]);
    const custom = (model.customSections || []).filter(row => selectedSection(model, row.id) && row.selected !== false && usable(row.title) &&
      (usable(row.paragraphs) || (row.items || []).some(usable)));
    return { summary, experience, projects, education, skillGroups, certifications, custom };
  }

  function mapEvidence(model, view = contentModel(model)) {
    const statements = new Map();
    const skills = new Map();
    const addSkill = (label, source) => {
      const id = skillKey(label);
      if (!id || !usable(label)) return;
      const previous = skills.get(id) || { id, label, sources: [] };
      if (!previous.sources.some(item => item.section === source.section && item.record === source.record && item.kind === source.kind)) previous.sources.push(source);
      skills.set(id, previous);
    };
    const add = (section, record, value, kind) => {
      if (!usable(value) || negation.test(value)) return;
      const text = String(value).trim();
      const id = key(text).replace(/^[•*-]\s*/, "").replace(/[.!?]+$/, "");
      const source = { section, record, kind, excerpt: text };
      const acts = action.test(text) && words(text).length >= 5;
      const contextual = context.test(text);
      if (!statements.has(id)) statements.set(id, { ...source, acts, contextual,
        outcome: acts && words(text).length >= 7 && result.test(text) &&
          /\b(?:report|tool|workflow|service|application|dashboard|request|issue|portal|record|plan|campaign|document|process|test|feature)s?\b/i.test(text) });
      if (acts) for (const hit of taxonomy?.extractSkillsFromText(text) || []) addSkill(hit.canonical, source);
    };
    for (const [i, group] of view.skillGroups.entries()) for (const label of group.items || []) addSkill(label, { section: "skills", record: i, kind: "self_declared" });
    for (const [i, row] of view.experience.entries()) {
      const label = [row.employmentType, row.role].join(" ");
      const kind = /\b(?:intern|trainee|apprentice)/i.test(label) ? "internship_application" :
        /\b(?:freelance|independent|contract)/i.test(label) ? "freelance_application" :
        /\bpart[- ]time\b/i.test(label) ? "part_time_application" : "employment_application";
      for (const value of row.bullets || []) add("experience", row.id || i, value, kind);
    }
    for (const [i, row] of view.projects.entries()) for (const value of row.bullets || []) add("projects", row.id || i, value, "project_application");
    for (const [i, row] of view.education.entries()) for (const value of row.achievements || []) add("education", row.id || i, value, "coursework");
    for (const row of view.custom.filter(item => practicalSection.test(item.title))) {
      for (const value of [...(row.items || []), ...(row.paragraphs || "").split(/(?<=[.!?])\s+/)]) add(row.id, row.id, value, "practical_activity");
    }
    for (const [i, row] of view.certifications.entries()) {
      for (const hit of taxonomy?.extractSkillsFromText(row.name) || []) addSkill(hit.canonical, { section: "certifications", record: row.id || i, kind: "certification" });
    }
    return { skills: [...skills.values()], statements: [...statements.values()] };
  }

  function documentSnapshot(model, view = contentModel(model)) {
    const heading = new Map([["summary", ["Summary", view.summary]], ["education", ["Education", view.education]],
      ["experience", ["Experience", view.experience]], ["projects", ["Projects", view.projects]],
      ["skills", ["Skills", view.skillGroups.flatMap(group => group.items || []).filter(usable)]],
      ["certifications", ["Certifications", view.certifications]], ["languages", ["Languages", selected(model, "languages")]],
      ["achievements", ["Achievements", selected(model, "achievements").filter(usable)]],
      ["additional", ["Additional Information", selected(model, "additional", model.additionalInformation).filter(usable)]],
      ...view.custom.map(row => [row.id, [row.title, [row]]])]);
    const order = model.sectionOrder?.length ? model.sectionOrder : [...heading.keys()];
    const headings = order.map(id => heading.get(id)).filter(item => item?.[1]?.length).map(item => item[0]);
    const contact = model.contact || {};
    const references = [];
    const add = (section, values, record = null) => {
      for (const value of values) if (usable(value)) references.push({ section, record, excerpt: value });
    };
    add("contact", [contact.fullName, contact.email, contact.phone, contact.location]);
    add("summary", [view.summary]);
    for (const row of view.experience) add("experience", [row.role, row.organization, ...(row.bullets || [])], row.id);
    for (const row of view.education) add("education", [row.degree, row.institution, row.board, row.grade, ...(row.achievements || [])], row.id);
    for (const row of view.projects) add("projects", [row.name, row.duration, ...(row.technologies || []), ...(row.bullets || [])], row.id);
    for (const row of view.skillGroups) add("skills", row.items || []);
    for (const row of view.certifications) add("certifications", [row.name, row.issuer], row.id);
    for (const row of view.custom) add(row.id, [row.paragraphs, ...(row.items || [])], row.id);
    add("languages", selected(model, "languages").map(row => row.name));
    add("achievements", selected(model, "achievements"));
    add("additional", selected(model, "additional", model.additionalInformation));
    const links = [...(contact.links || []).map(link => link.url),
      ...view.projects.flatMap(row => [row.liveUrl, row.githubUrl]), ...view.certifications.map(row => row.credentialUrl)].filter(Boolean);
    return { headings, fragments: references.map(item => item.excerpt), references, links };
  }

  function validateDocument(snapshot, { text = "", links = [], geometry } = {}) {
    const normalize = value => key(value)
      // The existing PDF writer spells these currency characters out.
      .replace(/₹/g, "inr ").replace(/€/g, "eur ").replace(/[^\p{L}\p{N}]/gu, "");
    const recovered = normalize(text);
    const fragments = [...new Set(snapshot.fragments.map(normalize).filter(Boolean))];
    const missingKeys = new Set(fragments.filter(value => !recovered.includes(value)));
    const missing = missingKeys.size;
    const missingFragments = (snapshot.references || snapshot.fragments.map(excerpt => ({excerpt})))
      .filter(item => missingKeys.delete(normalize(item.excerpt)));
    const lines = String(text).split(/\r?\n/).map(key);
    let cursor = -1, ordered = 0;
    for (const label of snapshot.headings) {
      const index = lines.indexOf(key(label), cursor + 1);
      if (index >= 0) { cursor = index; ordered++; }
    }
    const linkIds = new Set(links.map(link => key(typeof link === "string" ? link : link.url).replace(/\/$/, "")));
    const lostLinks = [...new Set(snapshot.links.map(link => key(link).replace(/\/$/, "")))].filter(link => !linkIds.has(link)).length;
    const expected = fragments.length;
    return {
      assessmentType: "document_parseability", schemaVersion: 2, algorithmVersion: "pdf-validation-1.1.0",
      recovery: expected ? (expected - missing) / expected : 0,
      order: snapshot.headings.length ? ordered / snapshot.headings.length : null,
      bounds: typeof geometry?.outside === "boolean" ? (geometry.outside || geometry.overlap ? 0 : 1) : null,
      typography: Number.isFinite(geometry?.smallestBodyPt) ? ratio(geometry.smallestBodyPt, 9) : null,
      missing, missingFragments, expected, lostLinks, unexpectedCharacters: /\uFFFD|\blorem ipsum\b/i.test(text)
    };
  }

  function fieldState(value, { selected = true, imported = false, confirmed = false,
    suggested = false, consistent = true, evaluated = true } = {}) {
    if (!evaluated) return "assessment_unavailable";
    if (!selected) return "intentionally_excluded";
    if (suggested && !confirmed) return "unconfirmed_suggestion";
    if (!consistent) return "present_inconsistent";
    if (placeholder.test(key(value))) return "explicitly_not_applicable";
    if (!usable(value)) return String(value || "").trim() ? "present_incomplete" : "missing";
    if (confirmed) return "user_confirmed";
    return imported ? "imported_awaiting_review" : "present_usable";
  }

  function compose(model, level) {
    const document = documentSnapshot(model);
    const early = ["student", "internship", "fresher", "early_career", "vocational"].includes(level);
    const order = early ? ["summary", "education", "projects", "experience", "skills"] :
      ["summary", "experience", "projects", "skills", "education"];
    if (level === "vocational") order.splice(1, 4, "skills", "projects", "experience", "education");
    if (level === "freelance" || level === "career_switcher") order.splice(1, 4, "projects", "skills", "experience", "education");
    return {
      sectionOrder: [...new Set([...order, ...(model.sectionOrder || [])])],
      templateId: model.templateId,
      summaryStyle: early ? "entry-level" : level === "career_switcher" ? "career-transition" : "professional",
      document
    };
  }

  function assess(model, role, level, options = {}) {
    const view = contentModel(model);
    const graph = mapEvidence(model, view);
    const document = documentSnapshot(model, view);
    const contact = model.contact || {};
    const records = [...view.experience, ...view.education, ...view.projects];
    const isEarly = ["student", "internship", "fresher", "early_career", "vocational"].includes(level);
    const active = graph.statements.filter(item => item.acts);
    const applications = active.filter(item => item.contextual);
    const applied = graph.skills.filter(item => item.sources.some(source => !["self_declared", "certification"].includes(source.kind)));
    const core = unique((role?.skills || []).slice(0, 3).map(skillKey));
    const supporting = unique((role?.skills || []).slice(3).map(skillKey));
    const roleIds = new Set([...core, ...supporting]);
    const matching = graph.skills.filter(item => roleIds.has(item.id) && item.sources.some(source => source.kind !== "certification"));
    const matchApplications = applied.filter(item => roleIds.has(item.id));
    const summaryWords = words(view.summary);
    const summaryMentions = taxonomy?.extractSkillsFromText(view.summary) || [];
    const declared = new Set(graph.skills.map(item => item.id));
    const summaryUnsupported = summaryMentions.some(hit => !declared.has(skillKey(hit.canonical)));
    const summaryGrounded = summaryMentions.some(hit => declared.has(skillKey(hit.canonical))) ||
      records.some(row => [row.role, row.degree, row.name].some(value => words(value).length && key(view.summary).includes(key(value))));
    const leadership = active.some(item => stageEvidence.test(item.excerpt));
    const experienceSignal = applications.some(item => ["employment_application", "part_time_application", "freelance_application"].includes(item.kind));
    const stageSignal = isEarly || ["career_switcher", "returning"].includes(level) ? applications.length > 0 :
      level === "senior" ? experienceSignal && leadership : experienceSignal;
    const summaryHidden = model.sectionVisibility?.summary === false && Boolean(active.length && document.headings.length >= 3);
    const repeats = view.experience.concat(view.projects).flatMap(row => row.bullets || []).filter(usable).map(key);
    const repeatCount = repeats.length - new Set(repeats).size;
    const references = active.slice(0, 6).map(({section, record, kind, excerpt}) => ({section, record, kind, excerpt}));
    const skillReferences = matching.flatMap(item => item.sources).slice(0, 6);
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email || "");
    const validPhone = /^\+?[\d(). -]+$/.test(contact.phone || "") && /^\d{7,15}$/.test(String(contact.phone || "").replace(/\D/g, ""));
    const safeUrl = url => { try { return ["https:", "http:"].includes(new URL(url).protocol); } catch { return false; } };
    const linksOkay = document.links.every(safeUrl) && unique(document.links).length === document.links.length;
    const datesOkay = records.every(item => {
      const year = value => String(value || "").match(/\b(?:19|20)\d{2}\b/)?.[0];
      const start = year(item.startDate), end = year(item.endDate);
      const grade = String(item.grade || "").match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
      return (!start || !end || Number(start) <= Number(end)) && (!grade || Number(grade[1]) <= Number(grade[2]));
    });
    const pdf = options.documentValidation;
    const linkRatio = pdf && document.links.length ? Math.max(0, 1 - pdf.lostLinks / document.links.length) : 1;
    const facts = {
      "text-recovery": pdf ? pdf.recovery * (pdf.unexpectedCharacters ? 0.5 : 1) : null,
      "reading-order": pdf?.order ?? null, layout: pdf?.bounds ?? null, typography: pdf?.typography ?? null,
      headings: document.headings.length ? ratio(unique(document.headings).length, document.headings.length) : 0,
      introduction: summaryHidden ? "NOT_APPLICABLE" : (view.summary ? (Number(summaryWords.length >= 10 && summaryWords.length <= 90) +
        Number(summaryGrounded) + Number(!summaryUnsupported && !inflated.test(view.summary)) + Number(Boolean(model.professional?.targetRole))) / 4 : 0),
      specificity: ratio(applications.length + active.length, 4),
      clarity: ratio(active.filter(item => words(item.excerpt).length <= 48 && !inflated.test(item.excerpt)).length, 2),
      repetition: active.length ? (repeats.length ? Math.max(0, 1 - repeatCount / repeats.length) : 1) : 0,
      density: ratio(applications.length, 2),
      application: ratio(applications.length, 2),
      contribution: ratio(active.length, 2),
      outcomes: ratio(active.filter(item => item.outcome).length, 2),
      "evidence-context": ratio(applications.length, 2),
      "role-competencies": role ? ratio(matching.filter(item => core.includes(item.id)).length * 2 + matching.filter(item => supporting.includes(item.id)).length, Math.min(4, core.length * 2 + supporting.length)) : null,
      "role-application": role ? ratio(matchApplications.length, Math.min(2, roleIds.size)) : null,
      direction: role ? (matchApplications.length || summaryGrounded && view.summary ? 1 : 0.5) : null,
      background: records.length || view.certifications.length || view.custom.some(row => practicalSection.test(row.title)) ? 1 : 0,
      "stage-evidence": stageSignal ? 1 : applications.length ? 0.5 : 0,
      name: Number(usable(contact.fullName)), contact: Number(validEmail || validPhone),
      links: (linksOkay && (!contact.email || validEmail) && (!contact.phone || validPhone) ? 1 : 0) * linkRatio,
      conflicts: Number(datesOkay && ![model.professional?.summary, contact.fullName, ...document.fragments,
        ...view.experience.flatMap(row => row.bullets || []), ...view.projects.flatMap(row => row.bullets || [])
      ].some(value => embeddedPlaceholder.test(value || "")))
    };
    const states = {
      name: fieldState(contact.fullName), contact: fieldState(contact.email || contact.phone, { consistent: !contact.email && !contact.phone || validEmail || validPhone }),
      summary: fieldState(model.professional?.summary, { selected: selectedSection(model, "summary") }),
      projects: !selectedSection(model, "projects") ? "intentionally_excluded" : view.projects.some(item => item.bullets?.some(usable)) ? "present_usable" : view.projects.length ? "present_incomplete" : "missing",
      chronology: datesOkay ? "present_usable" : "present_inconsistent",
      document: pdf ? "present_usable" : "assessment_unavailable"
    };
    const breakdown = spec.map(([id, name, definitions]) => {
      const checks = definitions.map(([checkId, max, description, editorField]) => {
        const factor = facts[checkId];
        const evaluationStatus = factor === "NOT_APPLICABLE" ? factor : factor === null ?
          (id === "document" ? "NOT_EVALUATED" : "UNKNOWN") : factor === 1 ? "PASS" : factor === 0 ? "FAIL" : "PARTIAL";
        const field = editorField === "resume-add-project" && view.experience.length ? "resume-add-experience" : editorField;
        const source = id === "evidence" || ["density", "specificity", "clarity"].includes(checkId) ? references :
          id === "role" ? skillReferences : id === "document" ? document.headings.map(section => ({section})) :
          id === "integrity" ? [{section: checkId === "conflicts" ? "education/experience" : "contact"}] : [];
        const explanation = evaluationStatus === "PASS" ? "The available document evidence satisfies this check." :
          evaluationStatus === "NOT_APPLICABLE" ? "An introduction was intentionally excluded and the document contains alternative context." :
          evaluationStatus === "NOT_EVALUATED" ? "Export this revision as a PDF to assess this check." :
          evaluationStatus === "UNKNOWN" ? "Select a recognized target role to assess this check." :
          id === "evidence" && !active.length ? "The selected resume contains no usable practical contribution descriptions." :
          id === "role" && !matchApplications.length ? "Listed competencies alone do not establish practical application." :
          description + ". The available evidence supports " + Math.round((factor || 0) * 100) + "% of the check.";
        return { id: checkId, description, maximumPoints: max, applicability: evaluationStatus !== "NOT_APPLICABLE",
          points: typeof factor === "number" ? max * factor : 0, evaluationStatus, explanation, evidenceReferences: source,
          improvementAction: description, field, algorithmVersion };
      });
      return { id, name, weight: checks.reduce((sum, item) => sum + Number(item.applicability) * item.maximumPoints, 0),
        points: checks.reduce((sum, item) => sum + item.points, 0), checks };
    });
    const checks = breakdown.flatMap(item => item.checks);
    const applicableMaximum = breakdown.reduce((sum, item) => sum + item.weight, 0);
    const earnedPoints = breakdown.reduce((sum, item) => sum + item.points, 0);
    const unevaluatedChecks = checks.filter(item => ["UNKNOWN", "NOT_EVALUATED"].includes(item.evaluationStatus));
    const unevaluatedPoints = unevaluatedChecks.reduce((sum, item) => sum + item.maximumPoints, 0);
    const hasContent = Boolean(summaryWords.length >= 8 || records.length || view.custom.length || view.certifications.length);
    const score = !hasContent ? null : Math.floor(100 * earnedPoints / applicableMaximum + 1e-9);
    const potentialScore = !hasContent ? null : Math.floor(100 * (earnedPoints + unevaluatedPoints) / applicableMaximum + 1e-9);
    const recommendations = checks.filter(item => ["FAIL", "PARTIAL"].includes(item.evaluationStatus)).map(item => {
      const priority = important.has(item.id) ? 1 : ["text-recovery", "reading-order", "layout"].includes(item.id) ? 2 :
        ["application", "contribution", "outcomes", "evidence-context", "stage-evidence"].includes(item.id) ? 3 : item.id.startsWith("role-") ? 5 : 6;
      const target = item.evidenceReferences.find(source => source.record);
      return { id: `readiness:${item.id}`, checkId: item.id, priority, section: target?.section || item.field,
        affectedRecordId: target?.record || null, fieldId: item.field, category: breakdown.find(area => area.checks.includes(item))?.id,
        actionType: item.id === "introduction" ? "reviewable" : "manual",
        confirmation: item.id === "introduction" ? "review" : "manual", revision: options.documentRevision ?? null, resolutionStatus: "available",
        text: item.id === "application" ? (graph.skills.length ? "Describe what you did with a listed skill in a real project, assignment, training exercise, volunteer activity or job." :
          "Describe what you did in a project, internship, job or other verified activity.") : item.improvementAction + ".",
        finding: item.explanation, why: item.explanation, evidenceReferences: item.evidenceReferences,
        pointsAvailable: item.maximumPoints - item.points, requiresConfirmation: true, field: item.field };
    }).sort((a, b) => a.priority - b.priority || b.pointsAvailable - a.pointsAvailable);
    return { schemaVersion: 2, algorithmVersion, scoringVersion: 3, assessmentType: "resume_readiness", documentRevision: options.documentRevision ?? null,
      roleId: role?.id || null, careerStage: level, experienceLevel: level,
      status: !hasContent ? "unavailable" : unevaluatedPoints ? "provisional" : "assessed", score, potentialScore,
      earnedPoints, applicableMaximum, evaluationCoverage: (applicableMaximum - unevaluatedPoints) / applicableMaximum,
      unevaluatedPoints, nonApplicablePoints: 100 - applicableMaximum,
      unevaluatedChecks: unevaluatedChecks.map(item => item.id), breakdown, individualChecks: checks, states,
      recommendations, evidenceReferences: references, evidence: graph, document, documentValidation: pdf || null, strengths: checks.filter(check => check.evaluationStatus === "PASS").map(check => check.description) };
  }

  function questions(role, level) {
    const category = [role?.category, role?.title].filter(Boolean).join(" ");
    const alternatives = ["What did you personally do, and for whom?", "Which tools or methods did you actually use?", "What did you deliver, learn or observe?"];
    if (/software|developer|engineering|quality assur/i.test(category)) return ["What did you build or test?", "Which problem did it solve?", ...alternatives];
    if (/support|customer|retail|service/i.test(category)) return ["Which channels or tools did you use?", "What types of customer issues did you handle?", ...alternatives];
    if (/market|content|seo/i.test(category)) return ["Which campaign or content did you work on?", "Which platforms or analytics did you use?", ...alternatives];
    return [["student", "internship", "fresher", "vocational"].includes(level) ? "Is there a project, assignment, training exercise or volunteer activity you could describe?" :
      "Which genuine responsibility or deliverable is most relevant to your next role?", ...alternatives];
  }

  return { algorithmVersion, spec, assess, mapEvidence, documentSnapshot, validateDocument, fieldState, compose, questions };
});
