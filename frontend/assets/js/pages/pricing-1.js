  document.addEventListener('DOMContentLoaded', () => {
    const signedIn = Boolean(localStorage.getItem('jxa_token'));
    if (signedIn && typeof renderNav === 'function') {
      const pubHd = document.getElementById('hd');
      if (pubHd) pubHd.style.display = 'none';
      renderNav(document.getElementById('main-nav'), 'pricing.html');
      document.getElementById('v')?.classList.add('jxa-main');
    }
    const apiBase = (typeof SYNC_API !== 'undefined') ? SYNC_API : ((window.location.hostname==='localhost'||window.location.hostname==='127.0.0.1') ? 'http://localhost:8787/api' : 'https://jobxapply-backend.onrender.com/api');
    fetch(apiBase + '/plans').then(r => r.ok ? r.json() : null).then(data => {
      if (!data || !data.plans) return;
      const pro = data.plans.find(p => p.id === 'pro');
      if (pro) {
        document.querySelectorAll('.plan.pro .pp').forEach(el => { el.textContent = '₹' + pro.amountInr; });
      }
      if (signedIn) {
        const comparison = document.querySelector('.pt tbody');
        const plans = ['free', 'pro'].map(id => data.plans.find(plan => plan.id === id));
        if (!comparison || !plans.every(plan => plan?.limits)) return;
        const amount = (value, suffix = '') => value == null ? 'Unlimited' : value + suffix;
        const rows = [
          limits => amount(limits.autofillsPerMonth, ' per 30 days'),
          limits => amount(limits.trackerMaxApplications),
          limits => amount(limits.atsMatchesPerMonth, ' per 30 days'),
          limits => {
            const resume = amount(limits.resumeExportsPerMonth);
            const cover = amount(limits.coverLetterExportsPerMonth);
            if (limits.resumeExportsPerMonth == null && limits.coverLetterExportsPerMonth == null) return 'Unlimited';
            return `${resume} resumes and ${cover} letters per 30 days. Tailored limits: ${amount(limits.tailoredResumeExportsPerMonth)} resumes and ${amount(limits.tailoredCoverLetterExportsPerMonth)} letters.`;
          },
          limits => amount(limits.savedResumeDraftsMax),
          limits => `${limits.resumeTemplates.length} resume and ${limits.coverLetterTemplates.length} cover letter`,
          limits => [limits.latexExport && 'LaTeX export', limits.advancedAnalytics && 'advanced analytics'].filter(Boolean).join(', ') || '—',
          limits => limits.cloudSync ? 'Included' : '—'
        ];
        for (const [index, describe] of rows.entries()) {
          plans.forEach((plan, column) => {
            comparison.rows[index].cells[column + 1].textContent = describe(plan.limits);
          });
        }
      }
    }).catch(() => {});

    document.querySelectorAll('a[href="auth.html?plan=pro"]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const token = localStorage.getItem('jxa_token');
        if (!token) return;
        e.preventDefault();
        JobXApplyPaywall.show({
          title: 'Review your upgrade',
          message: 'Get full ATS results, all résumé templates and tailored exports.',
          onSuccess: () => location.assign('settings.html#subscription-card')
        });
      });
    });
  });
