(() => {
  "use strict";
  const intelligence = window.JXA_ResumeIntelligence;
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
  readinessContent.tabIndex = 0;
  const guidance = byId("role-guidance-content");
  const summary = byId("res-summary");
  let timer, latest, undo;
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
  // Build the assessment from the exact snapshot emitted by the preview.
  document.addEventListener("jxa:resume-model", event => {
    latest = event.detail;
    clearTimeout(timer);
    byId("readiness-label").textContent = "ATS readiness · Updating…";
    byId("readiness-meter").replaceChildren();
    readinessContent.replaceChildren();
    timer = setTimeout(refresh, 350);
  });
  function refresh() {
    const model = latest;
    const role = intelligence.resolve(model.professional.targetRole);
    const selected = level.value || intelligence.recommendLevel(model);
    const assessment = intelligence.assess(model, role, selected);
    const score = assessment.score;
    byId("readiness-label").textContent = score === null ? "ATS readiness · Add resume details" :
      `ATS readiness · ${score}/100 · ${score < 40 ? "Needs substantial improvement" : score < 60 ? "Needs improvement" : score < 80 ? "Good foundation" : score < 90 ? "Strong" : "Excellent"}`;
    readiness.style.setProperty("--readiness-tone", score < 40 ? "#AD252D" : score < 80 ? "#805117" : "#0E7A38");
    byId("readiness-meter").replaceChildren(...Array.from({length:20}, (_, index) => {
      const segment = element("i");
      if (score !== null && (index + 1) * 5 <= score) segment.className = "filled";
      return segment;
    }));
    readinessContent.replaceChildren(element("p", "Internal estimate of resume readiness. An employer’s ATS may evaluate it differently."));
    if (score !== null) {
      readinessContent.append(element("p", assessment.coverage === "document only" ? "Document checks. Select a recognized role to include role relevance." : "Document and role checks."));
      for (const area of assessment.breakdown) readinessContent.append(element("p", `${area.name} · ${area.points.toFixed(1)} / ${area.weight}`));
      for (const strength of assessment.strengths.slice(0, 3)) readinessContent.append(element("p", strength));
      for (const issue of assessment.recommendations) {
        const line = element("p", issue.text + " ");
        line.append(button("Review", () => {
          const field = byId(issue.field);
          const accordion = field?.closest(".accordion-section");
          if (accordion && !accordion.classList.contains("open")) accordion.querySelector(".accordion-header")?.click();
          field?.focus();
          field?.scrollIntoView({ block: "center" });
        }));
        readinessContent.append(line);
      }
    }
    const skills = intelligence.skillsFor(model, role);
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
      block.append(button("Use summary", () => {
        undo = { previous: summary.value, applied: candidate.text, draft: byId("draft-selector").value };
        summary.value = candidate.text;
        summary.dispatchEvent(new Event("input", { bubbles: true }));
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
