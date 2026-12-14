(function initProfileV2Router() {
  const ROUTE_SECTIONS = new Map([
    ['personal', ['section-basics']],
    ['education', ['section-academic', 'section-projects']],
    ['employment', ['section-experience', 'section-skills']],
    ['credentials', ['section-certifications', 'section-links']],
    ['documents', ['section-documents']],
    ['resumes', ['section-resumes']],
    ['preferences', ['section-preferences', 'section-screening']],
    ['answers', ['section-vault']],
    ['account', ['section-security']]
  ]);
  const aliases = new Map([
    ['overview', 'personal'], ['skills', 'employment'], ['projects', 'education'],
    ['links', 'credentials'], ['authorization', 'preferences']
  ]);

  window.navigateProfileSection = function(route, updateHash = true) {
    const resolved = aliases.get(route) || route;
    const cleanRoute = ROUTE_SECTIONS.has(resolved) ? resolved : 'personal';
    const shown = ROUTE_SECTIONS.get(cleanRoute);
    document.querySelectorAll('.profile-section-card').forEach(sec => {
      sec.classList.toggle('pv2-active', shown.includes(sec.id));
    });
    document.querySelectorAll('.pv2-nav-btn').forEach(btn => {
      const active = btn.dataset.route === cleanRoute;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    if (updateHash && window.location.hash !== '#' + cleanRoute) {
      try { history.pushState(null, '', '#' + cleanRoute); } catch (_) { window.location.hash = cleanRoute; }
    }
    updateOverviewSummary();
  };

  function updateOverviewSummary() {
    const name = document.getElementById('f-fullName')?.value?.trim() || 'Complete your profile';
    const headline = document.getElementById('f-headline')?.value?.trim() || 'Add your headline, education, and skills';
    const city = document.getElementById('f-city')?.value?.trim() || '';
    const email = document.getElementById('f-email')?.value?.trim() || '';
    const college = document.getElementById('f-eduGrad_college')?.value?.trim() || document.getElementById('f-edu12_school')?.value?.trim() || '';
    const locs = document.getElementById('f-preferredLocations')?.value?.trim() || '';

    const av = document.getElementById('pv2-avatar');
    if (av) av.textContent = name && name !== 'Complete your profile' ? name.charAt(0).toUpperCase() : 'U';
    const ovName = document.getElementById('pv2-ov-name');
    if (ovName) ovName.textContent = name;
    const ovSub = document.getElementById('pv2-ov-sub');
    if (ovSub) ovSub.textContent = [headline, city].filter(Boolean).join(' • ');

    const sp = document.getElementById('pv2-sum-personal');
    if (sp) sp.textContent = email ? email : 'Missing contact email';
    const se = document.getElementById('pv2-sum-education');
    if (se) se.textContent = college ? college : 'Add academic record';
    const ss = document.getElementById('pv2-sum-skills');
    if (ss && typeof currentSkills !== 'undefined') ss.textContent = currentSkills.length + ' skill(s)';
    const spr = document.getElementById('pv2-sum-prefs');
    if (spr) spr.textContent = locs ? locs : 'Set preferred locations';
  }
  window.updateOverviewSummary = updateOverviewSummary;

  window.addEventListener('hashchange', () => {
    const querySection = new URLSearchParams(window.location.search).get('section');
    const h = (window.location.hash.slice(1) || querySection || 'personal').toLowerCase();
    window.navigateProfileSection(h, false);
  });

  function applyProfileDeepLink() {
    if (window.location.hash) return;
    const params = new URLSearchParams(window.location.search);
    const sec = (params.get('section') || '').trim().toLowerCase();
    const fieldId = (params.get('field') || '').trim();
    if (sec && (ROUTE_SECTIONS.has(sec) || aliases.has(sec))) {
      window.navigateProfileSection(sec, false);
    }
    if (fieldId) {
      requestAnimationFrame(() => {
        const target = document.getElementById(fieldId);
        if (target) {
          const cardId = target.closest(".profile-section-card")?.id;
          const route = [...ROUTE_SECTIONS].find(([, cards]) => cards.includes(cardId))?.[0];
          if (route) window.navigateProfileSection(route, false);
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (typeof target.focus === 'function') target.focus({ preventScroll: true });
          const prevShadow = target.style.boxShadow;
          const prevBorder = target.style.borderColor;
          target.style.borderColor = '#635BFF';
          target.style.boxShadow = '0 0 0 4px rgba(99, 91, 255, 0.28)';
          setTimeout(() => {
            target.style.boxShadow = prevShadow;
            target.style.borderColor = prevBorder;
          }, 2400);
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const qSection = (params.get('section') || '').trim().toLowerCase();
    const initial = (window.location.hash.slice(1) || qSection || 'personal').toLowerCase();
    window.navigateProfileSection(initial, false);
    applyProfileDeepLink();
    setTimeout(updateOverviewSummary, 400);
  });
  document.addEventListener('jobxapply:profile', () => applyProfileDeepLink());
})();

document.addEventListener("DOMContentLoaded", function () {
  var bindId = function (id, ev, fn) { var el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  bindId("persona-selector", "change", function () { switchActivePersona(this.value); });
  bindId("profile-form", "submit", function (e) { e.preventDefault(); });
  bindId("new-skill-input", "keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); addSkillFromInput(); } });
  bindId("f-employmentStatus", "change", toggleEmploymentFields);
  bindId("loc-chip-other", "change", function () { toggleOtherLocationInput(this.checked); });
  bindId("f-currentSalary", "input", function () { syncSalaryPair("current", "simple"); });
  bindId("f-expectedSalary", "input", function () { syncSalaryPair("expected", "simple"); });
  bindId("f-noticePeriod", "change", function () { syncNoticePair("select"); });
  bindId("f-noticePeriodDays", "input", function () { syncNoticePair("text"); });
  bindId("f-currentFixedSalary", "input", function () { syncSalaryPair("current", "fixed"); });
  bindId("f-expectedFixedSalary", "input", function () { syncSalaryPair("expected", "fixed"); });

  var acts = {
    saveCloud: saveCloudProfile,
    addCert: addCertificationCard,
    addSkillInput: addSkillFromInput,
    addSnippet: addCustomSnippet,
    importAnswers: importApprovedApplicationAnswers,
    createPersona: createPersona,
    dupPersona: duplicatePersona,
    renPersona: renamePersona,
    delPersona: deletePersona,
    scrollTop: function () { window.scrollTo({ top: 0, behavior: "smooth" }); }
  };

  document.addEventListener("click", function (e) {
    if (!e.target || !e.target.closest) return;
    var el;
    if ((el = e.target.closest("[data-ps-trigger]"))) { var inp = document.getElementById(el.dataset.psTrigger); if (inp) inp.click(); return; }
    if ((el = e.target.closest("[data-ps-nav]"))) { navigateProfileSection(el.dataset.psNav); return; }
    if ((el = e.target.closest("[data-ps-collapse]"))) { toggleCollapsible(el.dataset.psCollapse, el); return; }
    if ((el = e.target.closest("[data-ps-skill-tag]"))) { addSkillTag(el.dataset.psSkillTag); return; }
    if ((el = e.target.closest("[data-ps-rm-doc]"))) { removeDoc(el.dataset.psRmDoc, el.dataset.psStatusId, el.dataset.psInputId); return; }
    if ((el = e.target.closest("[data-ps-rm-skill]"))) { removeSkillTag(Number(el.dataset.psRmSkill)); return; }
    if ((el = e.target.closest("[data-ps-rm-cert]"))) { removeCertificationCard(Number(el.dataset.psRmCert)); return; }
    if ((el = e.target.closest("[data-ps-rm-snip]"))) { currentCustomSnippets.splice(Number(el.dataset.psRmSnip), 1); renderCustomSnippets(); triggerAutoSave(); return; }
    if ((el = e.target.closest("[data-ps-act]"))) { var fn = acts[el.dataset.psAct]; if (fn) fn(); }
  });

  document.addEventListener("change", function (e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.psDocKey) {
      handleDocUpload(t.files && t.files[0], t.dataset.psDocKey, t.dataset.psStatusId);
      if (t.dataset.psResumeHook && typeof handleResumeFile === "function") handleResumeFile(t.files && t.files[0]);
      return;
    }
    if (t.dataset.psCertIdx !== undefined) {
      var val = t.dataset.psCertField === "noExpiry" ? t.checked : t.value;
      updateCertField(Number(t.dataset.psCertIdx), t.dataset.psCertField, val);
      return;
    }
    if (t.dataset.psSnipIdx !== undefined) {
      currentCustomSnippets[Number(t.dataset.psSnipIdx)][t.dataset.psSnipField] = t.value;
      triggerAutoSave();
    }
  });
});
