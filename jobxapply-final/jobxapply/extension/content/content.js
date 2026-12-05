// Scans a page and fills fields. Injected on demand by lib/runner.js.
(function () {
  if (window.JX) return;
  const M = window.JXMatcher;

  function eligible(el) {
    const t = (el.type || '').toLowerCase();
    if (el.tagName === 'INPUT' && /^(hidden|submit|button|reset|image|password|checkbox|radio|range|color)$/.test(t)) return false;
    if (el.disabled || el.readOnly) return false;
    if (t === 'file') return true; // many sites hide the native file input behind a styled button
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  }
  const fields = () => [...document.querySelectorAll('input,select,textarea')].filter(eligible);

  const fire = (el) => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };

  // React and other frameworks track values themselves, so use the native setter and fire events.
  function setValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    fire(el);
  }
  function setSelect(el, value) {
    const want = value.toLowerCase();
    const opts = [...el.options];
    const o = opts.find((x) => x.text.trim().toLowerCase() === want || x.value.toLowerCase() === want) ||
              opts.find((x) => x.text.toLowerCase().includes(want));
    if (!o) return false;
    el.value = o.value;
    fire(el);
    return true;
  }
  // Rebuild the saved resume as a File and assign it to the input through DataTransfer.
  function toFile(r) {
    const bin = atob(r.data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], r.name, { type: r.type || 'application/octet-stream' });
  }
  function setFile(el, r) {
    try {
      const dt = new DataTransfer();
      dt.items.add(toFile(r));
      el.files = dt.files;
      fire(el);
      return !!el.files && el.files.length === 1;
    } catch (e) { return false; }
  }

  function mark(el, status) {
    if (!('jxOutline' in el.dataset)) el.dataset.jxOutline = el.style.outline || '';
    el.dataset.jx = status;
    el.style.outline = '2px solid ' + (status === 'filled' ? '#635BFF' : '#FF8A3D');
    el.style.outlineOffset = '2px';
  }
  function clearMarks() {
    document.querySelectorAll('[data-jx]').forEach((el) => {
      el.style.outline = el.dataset.jxOutline || '';
      delete el.dataset.jx; delete el.dataset.jxOutline;
    });
  }

  const row = (c, status, note) => ({ label: c.label, key: c.key, status, method: c.method, note: note || c.note || '', frame: location.hostname });

  // Read-only pass: what would be filled?
  function scan(hasResume) {
    return fields().map((el) => {
      const c = M.classify(el);
      if (c.key === 'resume') return row(c, hasResume ? 'fill' : 'review', hasResume ? '' : 'no resume saved');
      return row(c, c.status === 'match' ? 'fill' : c.status);
    });
  }

  // Fill pass. Never overwrites a field that already has a value. Never submits anything.
  function fill(profile, resume) {
    clearMarks();
    let resumeUsed = false;
    return fields().map((el) => {
      const c = M.classify(el);
      if (c.status === 'review') { mark(el, 'review'); return row(c, 'review'); }
      if (c.status === 'skip') return row(c, 'skip');

      if (c.key === 'resume') {
        if (!resume) return row(c, 'review', 'no resume saved');
        if (resumeUsed) return row(c, 'review', 'only one resume per form');
        if (el.files && el.files.length) return row(c, 'skip', 'already filled');
        if (setFile(el, resume)) { resumeUsed = true; mark(el, 'filled'); return row(c, 'filled', resume.name); }
        return row(c, 'review', 'the page blocked the upload');
      }

      const isSelect = el.tagName === 'SELECT';
      if (!isSelect && el.value) return row(c, 'skip', 'already filled');
      const v = M.valueFor(profile || {}, c.key);
      if (!v) { mark(el, 'review'); return row(c, 'review', 'not in your profile'); }
      if (isSelect ? setSelect(el, v) : (setValue(el, v), true)) { mark(el, 'filled'); return row(c, 'filled'); }
      mark(el, 'review'); return row(c, 'review', 'no matching option');
    });
  }

  window.JX = { scan, fill, clear: clearMarks };
})();
