(function (root) {
  "use strict";

  const CUSTOM_SECTION_PRESETS = [
    "Achievements", "Awards", "Internships", "Relevant Coursework",
    "Academic Projects", "Research", "Publications", "Workshops",
    "Volunteer Experience", "Leadership", "Professional Memberships",
    "Languages", "Interests", "Custom Section"
  ];

  // Sanitize pasted or edited HTML in Visual Mode (no scripts, no event handlers, no unsafe URLs)
  function sanitizeVisualHtml(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = String(html || "");
    const allowedTags = new Set(["DIV", "P", "BR", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI", "H1", "H2", "H3", "A", "SPAN", "SECTION", "HEADER"]);
    const walk = (node) => {
      const children = Array.from(node.childNodes);
      for (const ch of children) {
        if (ch.nodeType === 1) {
          if (!allowedTags.has(ch.tagName)) {
            const txt = document.createTextNode(ch.textContent || "");
            node.replaceChild(txt, ch);
            continue;
          }
          for (const attr of Array.from(ch.attributes)) {
            const name = attr.name.toLowerCase();
            if (ch.tagName === "A" && name === "href") {
              const val = attr.value.trim();
              if (!/^(https?:\/\/|mailto:)/i.test(val)) {
                ch.removeAttribute(attr.name);
              } else {
                ch.setAttribute("rel", "noopener noreferrer");
                ch.setAttribute("target", "_blank");
              }
            } else if (name === "data-sec" || name === "data-field" || name === "class") {
              // preserve safe structural markers
            } else {
              ch.removeAttribute(attr.name);
            }
          }
          walk(ch);
        }
      }
    };
    walk(tmp);
    return tmp.innerHTML;
  }

  // Parse Visual Mode DOM back into structured overrides cleanly
  function extractDraftUpdatesFromVisual(container) {
    if (!container) return {};
    const updates = {};
    const nameEl = container.querySelector('[data-field="fullName"]');
    if (nameEl) updates.fullName = nameEl.innerText.trim();
    const hlEl = container.querySelector('[data-field="headline"]');
    if (hlEl) updates.headline = hlEl.innerText.trim();
    const sumEl = container.querySelector('[data-sec="summary"] [data-field="summary"]');
    if (sumEl) updates.summary = sumEl.innerText.trim();

    // Extract custom section edits
    const customUpdates = [];
    container.querySelectorAll('[data-custom-id]').forEach(secEl => {
      const id = secEl.getAttribute('data-custom-id');
      const titleEl = secEl.querySelector('[data-field="customTitle"]');
      const paraEl = secEl.querySelector('[data-field="customParagraph"]');
      const listItems = Array.from(secEl.querySelectorAll('li')).map(li => li.innerText.trim()).filter(Boolean);
      if (id) {
        customUpdates.push({
          id,
          title: titleEl ? titleEl.innerText.trim() : "Custom Section",
          paragraphs: paraEl ? paraEl.innerText.trim() : "",
          items: listItems
        });
      }
    });
    if (customUpdates.length) updates.customSectionsPatch = customUpdates;
    return updates;
  }

  // Render editable Visual Mode surface from normalized resume
  function renderVisualEditableHtml(norm, escHtml) {
    const parts = [];
    parts.push(`<div class="vis-header" style="margin-bottom:12px;border-bottom:1px solid #cbd5e1;padding-bottom:8px;">
      <h1 data-field="fullName" contenteditable="true" style="margin:0;font-size:20px;font-weight:700;outline:none;">${escHtml(norm.contact.fullName || "Your Name")}</h1>
      <div data-field="headline" contenteditable="true" style="font-size:13px;color:#475569;margin-top:2px;outline:none;">${escHtml(norm.professional.headline || "")}</div>
      <div style="font-size:12px;color:#64748b;margin-top:4px;">${escHtml([norm.contact.email, norm.contact.phone, norm.contact.location].filter(Boolean).join(" | "))}</div>
    </div>`);

    parts.push(`<section data-sec="summary" style="margin-bottom:12px;">
      <h2 style="font-size:13px;font-weight:700;text-transform:uppercase;border-bottom:1px solid #cbd5e1;margin:0 0 6px;">Summary</h2>
      <p data-field="summary" contenteditable="true" style="margin:0;font-size:13px;line-height:1.45;outline:none;min-height:24px;">${escHtml(norm.professional.summary || "")}</p>
    </section>`);

    for (const cs of (norm.customSections || [])) {
      if (cs.selected === false) continue;
      const itemsHtml = (cs.items || []).map(it => `<li>${escHtml(it)}</li>`).join("");
      parts.push(`<section data-custom-id="${escHtml(cs.id)}" style="margin-bottom:12px;">
        <h2 data-field="customTitle" contenteditable="true" style="font-size:13px;font-weight:700;text-transform:uppercase;border-bottom:1px solid #cbd5e1;margin:0 0 6px;outline:none;">${escHtml(cs.title)}</h2>
        <p data-field="customParagraph" contenteditable="true" style="margin:0 0 4px;font-size:13px;line-height:1.4;outline:none;">${escHtml(cs.paragraphs || "")}</p>
        ${itemsHtml ? `<ul contenteditable="true" style="margin:0;padding-left:18px;font-size:13px;outline:none;">${itemsHtml}</ul>` : ""}
      </section>`);
    }
    return parts.join("");
  }

  function formatLineNumbers(text) {
    const count = String(text || "").split("\n").length;
    const arr = [];
    for (let i = 1; i <= count; i++) arr.push(i);
    return arr.join("\n");
  }

  // Multi-draft local storage manager scoped by userId
  function getDraftsKey(userId) {
    return `jxa_resume_drafts_v2_${userId || "anon"}`;
  }

  function loadAllDrafts(userId) {
    try {
      const raw = localStorage.getItem(getDraftsKey(userId));
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && Array.isArray(parsed.drafts)) return parsed;
    } catch (_) {}
    return { activeDraftId: "draft_default", drafts: [] };
  }

  function saveAllDrafts(userId, store) {
    try {
      localStorage.setItem(getDraftsKey(userId), JSON.stringify(store));
      return true;
    } catch (_) {
      return false;
    }
  }

  root.JobXApplyResumeStudio = {
    CUSTOM_SECTION_PRESETS,
    sanitizeVisualHtml,
    extractDraftUpdatesFromVisual,
    renderVisualEditableHtml,
    formatLineNumbers,
    loadAllDrafts,
    saveAllDrafts
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
