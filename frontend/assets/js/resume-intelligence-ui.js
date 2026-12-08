(() => {
  "use strict";
  const intelligence = window.JXA_ResumeIntelligence;
  const engine = window.JXA_ResumeReadiness;
  const byId = id => document.getElementById(id);
  function element(name, text) {
    const node = document.createElement(name);
    if (text) node.textContent = text;
    return node;
  }
  function button(text, action) {
    const node = element("button", text);
    node.type = "button";
    node.className = "resume-intelligence-action";
    node.addEventListener("click", action);
    return node;
  }
  function setupPicker(input) {
    if (!input) return;
    const wrapper = element("div");
    wrapper.className = "role-picker";
    input.before(wrapper);
    const options = element("div");
    options.className = "role-picker-options";
    options.id = input.id + "-options";
    options.setAttribute("role", "listbox");
    options.setAttribute("aria-label", "Target role suggestions");
    options.hidden = true;
    wrapper.append(input, options);
    const toggle = element("button", "▾");
    toggle.type = "button";
    toggle.className = "role-picker-toggle";
    toggle.setAttribute("aria-label", "Show target role choices");
    toggle.setAttribute("aria-controls", options.id);
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener("pointerdown", event => event.preventDefault());
    toggle.addEventListener("click", () => {
      if (!options.hidden && document.activeElement === input) return close();
      input.focus();
      render();
    });
    wrapper.insertBefore(toggle, options);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", options.id);
    input.setAttribute("aria-expanded", "false");
    let choices = [];
    let active = -1;
    function close() {
      options.hidden = true;
      input.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    }
    function choose(index) {
      const choice = choices[index];
      if (!choice) return;
      input.value = choice.title;
      close();
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function render() {
      const query = input.value.trim();
      choices = intelligence.search(query);
      if (query && !choices.some(role => role.title.toLowerCase() === query.toLowerCase())) {
        choices.push({ title: query, category: "Use custom role" });
      }
      options.replaceChildren(...choices.map((choice, index) => {
        const option = element("div", choice.title);
        option.id = options.id + "-" + index;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.append(element("small", choice.category));
        option.addEventListener("pointerdown", event => event.preventDefault());
        option.addEventListener("click", () => choose(index));
        return option;
      }));
      active = -1;
      input.removeAttribute("aria-activedescendant");
      options.hidden = !choices.length;
      input.setAttribute("aria-expanded", String(!options.hidden));
      toggle.setAttribute("aria-expanded", String(!options.hidden));
    }
    input.addEventListener("focus", render);
    input.addEventListener("input", render);
    input.addEventListener("blur", close);
    input.addEventListener("keydown", event => {
      if (event.key === "Escape") { close(); return; }
      if (event.key === "Enter" && active >= 0) {
        event.preventDefault();
        choose(active);
        return;
      }
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
      if (options.hidden) render();
      if (!choices.length) return;
      event.preventDefault();
      active = active < 0 ? (event.key === "ArrowDown" ? 0 : choices.length - 1) :
        (active + choices.length + (event.key === "ArrowDown" ? 1 : -1)) % choices.length;
      [...options.children].forEach((option,i) => option.setAttribute("aria-selected", String(i === active)));
      const highlighted = options.children[active];
      input.setAttribute("aria-activedescendant", highlighted.id);
      highlighted.scrollIntoView({ block: "nearest" });
    });
  }
  setupPicker(byId("intake-role"));
  setupPicker(byId("res-title"));
  const level = byId("res-experience-category");
  level.append(new Option("Use profile recommendation", ""));
  Object.entries(intelligence.levels).forEach(([value, label]) => level.append(new Option(label, value)));
  const readiness = byId("resume-readiness");
  const readinessContent = byId("readiness-content");

  const guidance = byId("role-guidance-content");
  const summary = byId("res-summary");
  let timer, latest, undo, validated, pendingEdit = false, batchUndo;
  const operations = window.JXA_ResumeImprovements;
  const dismissed = new Set();
  const writing = element("details");
  writing.className = "role-guidance";
  writing.append(element("summary", "Write an experience or project bullet"));
  const record = element("select");
  record.setAttribute("aria-label", "Existing experience or project");
  const position = element("select");
  position.setAttribute("aria-label", "Bullet to replace");
  const wording = element("textarea");
  wording.setAttribute("aria-label", "Draft bullet in your own words");
  wording.rows = 2;
  wording.placeholder = "What did you do, how did you do it, and what happened?";
  const checked = element("input");
  checked.type = "checkbox";
  const confirmation = element("label");
  confirmation.append(checked, document.createTextNode(" I confirm this describes my work"));
  const outcome = element("p");
  outcome.setAttribute("role", "status");
  let targets = [];
  function loadPositions() {
    const target = targets[Number(record.value)];
    position.replaceChildren(new Option("Add a new bullet", ""));
    target?.value.split("\n").forEach((line, index) => {
      if (line.trim()) position.append(new Option(line.slice(0, 90), String(index)));
    });
  }
  writing.addEventListener("toggle", () => {
    if (!writing.open) return;
    targets = Array.from(document.querySelectorAll("#experience-list .experience-item, #projects-list .project-item"))
      .filter(row => row.querySelector('[data-f="selected"]').checked && row.querySelector('[data-f="role"], [data-f="name"]').value.trim())
      .map(row => row.querySelector('[data-f="bullets"]'));
    record.replaceChildren(...targets.map((target, index) => new Option(
      target.closest(".experience-item, .project-item").querySelector('[data-f="role"], [data-f="name"]').value.trim(), String(index))));
    outcome.textContent = targets.length ? "" : "Add a named experience or project record first.";
    loadPositions();
  });
  for (const eventName of ["input", "change"]) writing.addEventListener(eventName, event => event.stopPropagation());
  record.addEventListener("change", loadPositions);
  const applyBullet = button("Confirm and apply", () => {
    const target = targets[Number(record.value)];
    const text = wording.value.trim().replace(/\r?\n+/g, " ");
    if (!target?.isConnected || !text || !checked.checked) {
      outcome.textContent = "Choose a record, write the bullet and confirm it describes your work.";
      return;
    }
    if (position.value === "") {
      target.value = [target.value.trimEnd(), text].filter(Boolean).join("\n");
    } else {
      const lines = target.value.split("\n");
      lines[Number(position.value)] = text;
      target.value = lines.join("\n");
    }
    target.dispatchEvent(new Event("input", { bubbles: true }));
    wording.value = "";
    checked.checked = false;
    loadPositions();
    outcome.textContent = "Bullet applied. Save the draft to keep it.";
  });
  writing.append(record, position, wording, confirmation, applyBullet, button("Dismiss", () => {
    wording.value = "";
    checked.checked = false;
    writing.open = false;
  }), outcome);
  guidance.after(writing);
  function showPending(label) {
    byId("readiness-label").textContent = `Resume readiness · ${label}`;
    byId("readiness-meter").replaceChildren();
    readinessContent.replaceChildren();
  }

  document.addEventListener("jxa:resume-edit-pending", () => {
    pendingEdit = true;
    clearTimeout(timer);
    showPending("Updating…");
  });
  document.addEventListener("jxa:resume-model", event => {
    latest = event.detail;
    pendingEdit = false;
    if (validated?.revision !== latest.revision) validated = null;
    clearTimeout(timer);
    showPending("Assessing…");
    timer = setTimeout(refresh, 300);
  });
  document.addEventListener("jxa:resume-pdf", event => {
    if (pendingEdit || !latest || event.detail.revision !== latest.revision) return;
    validated = event.detail;
    clearTimeout(timer);
    refresh();
  });

  const questions = element("details");
  questions.className = "role-guidance";
  questions.append(element("summary", "Find useful evidence"));
  const questionList = element("ul");
  const questionNote = element("p");
  questionNote.setAttribute("role", "status");
  questions.append(questionList, button("No relevant example to add", () => {
    questions.open = false;
    questionNote.textContent = "Continue with the information you have.";
  }), questionNote);
  guidance.closest("details").after(questions);

  const draftId = () => byId("draft-selector").value;
  const matchesRecord = (section, id) => Array.from(byId(`${section}-list`)?.children || []).find(row => row.dataset.recordId === String(id));

  function reviewField(id, section, record) {
    const row = record && matchesRecord(section, record);
    const field = row?.querySelector('[data-f="bullets"], textarea, input') || byId(id);
    if (!field) return;
    if (!byId("mode-fields-pane").getClientRects().length) byId("tab-mode-fields").click();
    const accordion = field.closest(".accordion-section");
    const heading = accordion?.querySelector(".accordion-header");
    if (accordion && !accordion.classList.contains("open")) heading?.click();
    (field.matches(".accordion-section") ? heading : field)?.focus({ preventScroll: true });
    field.scrollIntoView({ block: "center" });
  }

  function batchControls(revision) {
    const fields = [];
    const add = (field, section, record, input, kind) => {
      if (input) fields.push({ field, section, record, input, kind, value: input.value });
    };
    const visible = section => latest.model.sectionVisibility?.[section] !== false &&
      (!latest.model.sectionOrder?.length || latest.model.sectionOrder.includes(section));
    if (visible("summary")) add("res-summary", "summary", "", summary, "trim");
    for (const section of ["experience", "projects"].filter(visible)) {
      for (const row of byId(`${section}-list`)?.children || []) {
        if (!row.dataset.recordId || !row.querySelector('[data-f="selected"]')?.checked) continue;
        add("bullets", section, row.dataset.recordId, row.querySelector('[data-f="bullets"]'), "lines");
      }
    }
    const changes = operations.safeChanges(fields, revision);
    const controls = element("div");
    const status = element("p");
    status.setAttribute("role", "status");
    if (changes.length) {
      const panel = element("details");
      panel.append(element("summary", `Review ${changes.length} safe formatting ${changes.length === 1 ? "fix" : "fixes"}`));
      const appliedDraft = draftId();
      for (const change of changes) {
        panel.append(element("p", `${change.section}: ${change.explanation}`), element("p", `Current: ${change.current}`),
          element("p", `Proposed: ${change.replacement}`));
      }
      const inputFor = change => fields.find(item => item.field === change.field && item.record === change.record && item.section === change.section)?.input;
      panel.append(button("Apply all safe fixes", () => {
        const check = operations.checkChanges(changes, latest?.revision, item => inputFor(item)?.isConnected ? inputFor(item).value : undefined);
        if (!check.ok || pendingEdit || draftId() !== appliedDraft) {
          status.textContent = "The draft changed. Review the fixes again.";
          return;
        }
        const affected = changes.map(change => ({ ...change, input: inputFor(change) }));
        for (const change of affected) change.input.value = change.replacement;
        batchUndo = { draft: appliedDraft, affected };
        affected[0].input.dispatchEvent(new Event("input", { bubbles: true }));
      }));
      controls.append(panel);
    }
    if (batchUndo?.draft === draftId()) controls.append(button("Undo safe fixes", () => {
      if (batchUndo.affected.some(item => !item.input.isConnected || item.input.value !== item.replacement)) {
        status.textContent = "Later edits touch these fields. Undo requires manual review.";
        return;
      }
      const { affected } = batchUndo;
      for (const item of affected) item.input.value = item.current;
      batchUndo = null;
      affected[0].input.dispatchEvent(new Event("input", { bubbles: true }));
    }));
    controls.append(status);
    return controls;
  }

  function scorePoints(value, maximum) {
    return value < maximum && Number(value.toFixed(2)) === maximum ? `< ${maximum}` : value.toFixed(2);
  }

  function refresh() {
    const { model, revision } = latest;
    const role = intelligence.resolve(model.professional.targetRole);
    const selected = level.value || intelligence.recommendLevel(model);
    const assessment = intelligence.assess(model, role, selected, { documentRevision: revision, documentValidation: validated?.validation });
    const score = assessment.score;
    const band = score < 45 ? "Incomplete" : score < 65 ? "Needs improvement" : score < 80 ? "Good foundation" : score < 90 ? "Strong" : "Excellent";
    byId("readiness-label").textContent = score === null ? "Resume readiness · Insufficient evidence" :
      `Resume readiness · ${score}/100 · ${assessment.status === "provisional" ? "Provisional" : band}`;
    readiness.style.setProperty("--readiness-tone", score === null ? "#526B82" : score < 45 ? "#AD252D" : score < 80 ? "#805117" : "#0E7A38");
    byId("readiness-meter").replaceChildren(...Array.from({length:20}, (_, index) => {
      const segment = element("i");
      if (score !== null && (index + 1) * 5 <= score) segment.className = "filled";
      return segment;
    }));
    readinessContent.replaceChildren(element("p", "Readiness evaluates this resume and its documented evidence. Use ATS Checker to compare it with a job listing."));
    if (score !== null) {
      const coverage = Math.round(assessment.evaluationCoverage * 100);
      readinessContent.append(element("p", `Assessment coverage ${coverage}%. ${assessment.unevaluatedPoints ? `Pending checks account for ${assessment.unevaluatedPoints} points.` : band + "."}`));
      if (validated?.error) readinessContent.append(element("p", validated.error));
      if (validated?.validation) {
        const pdf = validated.validation;
        readinessContent.append(element("p", `Export checked. ${pdf.expected - pdf.missing} of ${pdf.expected} expected text fragments recovered. ${pdf.lostLinks} missing link targets.`));
        if (pdf.missingFragments?.length) {
          const reviewPdf = element("details");
          reviewPdf.append(element("summary", "Review unrecovered PDF text"), element("p", "Compare each excerpt with the exported document. A difference can reflect extraction or layout."));
          const fields = { contact: "res-name", summary: "res-summary", skills: "res-skills", education: "acc-education", experience: "acc-experience", projects: "acc-projects", certifications: "acc-certs" };
          for (const item of pdf.missingFragments) {
            reviewPdf.append(element("p", `${item.section || "Document"} · ${item.excerpt}`),
              button("Go to source", () => reviewField(fields[item.section] || "resume-section-menu", item.section, item.record)));
          }
          readinessContent.append(reviewPdf);
        }
      }
      for (const area of assessment.breakdown) {
        const row = element("details");
        row.append(element("summary", `${area.name} · ${scorePoints(area.points, area.weight)} / ${area.weight}`));
        for (const check of area.checks) {
          const label = check.evaluationStatus.replaceAll("_", " ").toLowerCase();
          const paragraph = element("p", `${check.description} · ${scorePoints(check.points, check.maximumPoints)}/${check.maximumPoints} · ${label}. ${check.explanation}`);
          row.append(paragraph);
          const excerpt = check.evidenceReferences.find(item => item.excerpt)?.excerpt;
          if (excerpt) row.append(element("p", `Evidence: ${excerpt}`));
        }
        readinessContent.append(row);
      }
      readinessContent.append(batchControls(revision));
      const positive = element("details");
      positive.append(element("summary", "Positive findings"), ...assessment.strengths.slice(0, 8).map(text => element("p", text)));
      if (assessment.strengths.length) readinessContent.append(positive);
      const next = element("details");
      next.append(element("summary", "Suggested improvements"));
      const visibleIssues = assessment.recommendations.filter(item => !dismissed.has(draftId() + ":" + item.id));
      const more = element("details");
      more.append(element("summary", "More improvements"));
      visibleIssues.forEach((issue, index) => {
        const line = element("div");
        const repeatsAction = issue.finding.startsWith(issue.text);
        line.append(element("p", issue.text), element("p", `${repeatsAction ? "" : issue.finding + " "}Up to ${issue.pointsAvailable.toFixed(1)} points available.`),
          button(issue.actionType === "reviewable" ? "Review summary" : "Go to field", () => {
            reviewField(issue.field, issue.section, issue.affectedRecordId);
            if (issue.actionType === "reviewable") guidance.closest("details").open = true;
          }));
        if (issue.priority > 2) line.append(button("Dismiss", () => { dismissed.add(draftId() + ":" + issue.id); line.remove(); }));
        (index < 4 ? next : more).append(line);
      });
      if (visibleIssues.length > 4) next.append(more);
      if (visibleIssues.length) readinessContent.append(next);
    }
    questionList.replaceChildren(...engine.questions(role, selected).map(text => element("li", text)));
    const skills = intelligence.skillsFor(model, role);
    const review = byId("resume-skill-review");
    const omitted = intelligence.skillsToReview(model);
    if (review) {
      review.hidden = omitted.length === 0;
      review.replaceChildren();
      if (omitted.length) {
        const list = element("ul");
        list.append(...omitted.map(item => element("li", item.title ? `${item.skill} · ${item.title}` : item.skill)));
        const details = element("details");
        details.append(element("summary", "Technologies to review"), list,
          element("p", "These appear in selected work or projects. Add a skill to the list only if it accurately describes your work."));
        review.append(details);
      }
    }
    guidance.replaceChildren(element("p", `Experience guidance: ${intelligence.levels[selected]}`));
    if (role) {
      guidance.append(element("p", role.prompt));
      guidance.append(element("p", skills.matching.length ? `Matching skills: ${skills.matching.join(", ")}` : "No matching skills found in the draft."));
      if (skills.transferable.length) guidance.append(element("p", `Other saved skills: ${skills.transferable.slice(0, 8).join(", ")}`));
      if (skills.recommended.length) guidance.append(element("p", `Skills to review: ${skills.recommended.join(", ")}. Add only skills you can demonstrate.`));
    }
    const suggestions = intelligence.summaries(model, role, selected);
    for (const candidate of suggestions) {
      const block = element("div");
      block.append(element("strong", candidate.style.replace("-", " ")), element("p", candidate.text));
      block.append(button("Review summary change", () => {
        const original = summary.value;
        const currentDraft = draftId();
        const review = element("div");
        review.className = "role-guidance";
        const label = element("label", "Proposed summary");
        const proposal = element("textarea");
        proposal.rows = 4;
        proposal.value = candidate.text;
        label.append(proposal);
        const status = element("p");
        status.setAttribute("role", "status");
        for (const type of ["input", "change"]) proposal.addEventListener(type, event => event.stopPropagation());
        review.append(element("p", original ? `Current summary: ${original}` : "Current summary is blank."), label,
          button("Apply summary", () => {
            if (draftId() !== currentDraft || summary.value !== original || pendingEdit || latest?.revision !== revision) {
              status.textContent = "The draft changed. Open a fresh review.";
              return;
            }
            const text = proposal.value.trim();
            if (!text) return;
            undo = { previous: original, applied: text, draft: currentDraft };
            summary.value = text;
            summary.dispatchEvent(new Event("input", { bubbles: true }));
          }), button("Cancel review", () => review.remove()), status);
        block.append(review);
        proposal.focus();
      }));
      guidance.append(block);
    }
    if (!suggestions.length) guidance.append(element("p", "Add education, experience, projects or verified skills to generate a summary."));
    if (undo && summary.value === undo.applied && byId("draft-selector").value === undo.draft) {
      guidance.append(button("Restore previous summary", () => {
        summary.value = undo.previous;
        undo = null;
        summary.dispatchEvent(new Event("input", { bubbles: true }));
      }));
    }
  }
})();
