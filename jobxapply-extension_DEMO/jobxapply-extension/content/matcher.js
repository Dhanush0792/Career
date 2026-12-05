// Field matching rules. Pure functions, no side effects, easy to unit test.
(function () {
  if (window.JXMatcher) return;

  // Order matters: the first rule that matches wins.
  const RULES = [
    ['email',     /e-?mail|reach you/],
    ['phone',     /phone|mobile|whatsapp|contact number/],
    ['first',     /first name|given name|forename/],
    ['last',      /last name|surname|family name/],
    ['fullName',  /full name|your name|applicant|candidate name|\bname\b/],
    ['location',  /city|location|where do you (live|stay)|current address|based in/],
    ['college',   /college|university|institution|school/],
    ['education', /degree|qualification|education|graduat/],
    ['role',      /current (role|title|designation|position)|job title|designation/],
    ['experience',/years? of experience|experience|how many years/],
    ['skills',    /skills?|expertise|technolog|tech stack|work with/],
    ['linkedin',  /linkedin/],
    ['github',    /github|portfolio|website/],
  ];

  // Questions the profile should never answer on its own.
  const REVIEW = /ctc|salary|compensation|notice|cover letter|\bwhy\b|authori[sz]ation|visa|gender|disab|veteran|relocat|sponsor|referr|hear about|consent|agree|terms/;

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  function labelOf(el) {
    const doc = el.ownerDocument;
    let t = '';
    if (el.id) {
      try { const l = doc.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l) t = l.textContent; } catch (e) {}
    }
    if (!t) {
      const p = el.closest('label');
      if (p) { const c = p.cloneNode(true); c.querySelectorAll('input,select,textarea').forEach((n) => n.remove()); t = c.textContent; }
    }
    if (!t && el.getAttribute('aria-label')) t = el.getAttribute('aria-label');
    if (!t && el.getAttribute('aria-labelledby')) {
      t = el.getAttribute('aria-labelledby').split(/\s+/).map((id) => { const n = doc.getElementById(id); return n ? n.textContent : ''; }).join(' ');
    }
    if (!t) { const s = el.previousElementSibling; if (s && /^(label|span|div|p|b|strong|legend)$/i.test(s.tagName)) t = s.textContent; }
    if (!t && el.parentElement) { const l = el.parentElement.querySelector('label'); if (l) t = l.textContent; }
    return norm(t);
  }

  // Returns { key, status: 'match' | 'review' | 'skip', method, label }
  function classify(el) {
    // Per-portal override hook (see content/portals.js)
    const reg = window.JXPortals || {};
    for (const host in reg) {
      if (location.hostname.endsWith(host) && reg[host].classify) {
        const r = reg[host].classify(el, { labelOf });
        if (r) return Object.assign({ label: labelOf(el) }, r);
      }
    }
    const type = (el.type || el.tagName).toLowerCase();
    const label = labelOf(el);
    const nameId = [el.getAttribute('name'), el.id, el.getAttribute('aria-label')].filter(Boolean).join(' ');
    const ph = el.getAttribute('placeholder') || '';
    const sources = [['label match', label], ['name or id match', nameId], ['placeholder match', ph]];
    const shown = label || nameId || ph || '(no label)';

    for (const [method, text] of sources) {
      if (REVIEW.test(text.toLowerCase())) return { key: null, status: 'review', method, label: shown, note: 'needs your answer' };
    }
    if (type === 'file') {
      const all = sources.map((s) => s[1]).join(' ').toLowerCase();
      if (/cover|transcript|certificate|photo|signature|portfolio|id proof|marksheet/.test(all)) return { key: null, status: 'review', method: 'type match', label: shown, note: 'upload this one yourself' };
      return { key: 'resume', status: 'match', method: 'type match', label: shown };
    }
    if (type === 'email') return { key: 'email', status: 'match', method: 'type match', label: shown };
    if (type === 'tel') return { key: 'phone', status: 'match', method: 'type match', label: shown };
    for (const [method, text] of sources) {
      const t = text.toLowerCase();
      for (const [key, re] of RULES) if (re.test(t)) return { key, status: 'match', method, label: shown };
    }
    return { key: null, status: 'skip', method: '', label: shown, note: 'no match' };
  }

  function valueFor(profile, key) {
    const full = norm(profile.fullName);
    if (key === 'first') return full.split(' ')[0] || '';
    if (key === 'last') return full.split(' ').slice(1).join(' ');
    return norm(profile[key]);
  }

  window.JXMatcher = { RULES, REVIEW, labelOf, classify, valueFor };
})();
