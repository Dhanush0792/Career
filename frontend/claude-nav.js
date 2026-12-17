// claude-nav.js — Unified Claude Mega-Nav Header for all JobXApply public pages
(function initClaudeMegaNav() {
  if (typeof document === 'undefined') return;

  const NAV_CSS = `
    .jxa-hd{position:sticky;top:0;z-index:60;height:76px;background:rgba(255,255,255,.92);backdrop-filter:blur(14px);border-bottom:1px solid #E3E8EE;font-family:"Geist",system-ui,-apple-system,"Segoe UI",sans-serif;transition:box-shadow .25s}
    .jxa-hd.s{box-shadow:0 1px 0 #E3E8EE,0 8px 24px -18px rgba(10,37,64,.25)}
    .jxa-bar{max-width:1200px;margin:0 auto;height:100%;display:flex;align-items:center;gap:8px;padding:0 32px}
    .jxa-brand{display:flex;align-items:center;gap:9px;font-weight:600;font-size:19px;letter-spacing:-.03em;margin-right:24px;color:#0A2540;text-decoration:none}
    .jxa-brand:hover{text-decoration:none}
    .jxa-mk{display:inline-block;width:22px;height:22px;border-radius:6px;background:#0A2540;position:relative;flex:none}
    .jxa-mk::before,.jxa-mk::after{content:"";position:absolute;left:5px;right:5px;height:2px;border-radius:2px;background:#fff}
    .jxa-mk::before{top:7px}.jxa-mk::after{top:12px;right:10px}
    .jxa-lk{display:flex;gap:2px}
    .jxa-lk button,.jxa-lk a{font:500 15px "Geist",system-ui,-apple-system,sans-serif;padding:8px 13px;border-radius:99px;border:0;background:none;cursor:pointer;display:flex;align-items:center;gap:5px;color:#0A2540;text-decoration:none;transition:background .15s}
    .jxa-lk button:hover,.jxa-lk a:hover,.jxa-lk button[aria-expanded=true]{background:rgba(10,37,64,.05);text-decoration:none}
    .jxa-lk svg{transition:transform .2s cubic-bezier(.2,1,.2,1)}
    .jxa-lk button[aria-expanded=true] svg{transform:rotate(180deg)}
    .jxa-cta{margin-left:auto;display:flex;align-items:center;gap:8px}
    .jxa-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 18px;border-radius:99px;background:#635BFF;color:#fff !important;font:500 14.5px "Geist",system-ui,sans-serif;border:0;cursor:pointer;text-decoration:none !important;transition:background .15s,transform .15s}
    .jxa-btn:hover{background:#5249F0}
    .jxa-btn.g{background:none;color:#0A2540 !important}.jxa-btn.g:hover{background:rgba(10,37,64,.05)}
    .jxa-mega{position:fixed;left:0;right:0;top:76px;pointer-events:none;z-index:59;opacity:0;visibility:hidden;transition:opacity .18s}
    .jxa-mega.o{opacity:1;visibility:visible;pointer-events:auto}
    .jxa-mbg{position:absolute;top:8px;background:#fff;border-radius:20px;box-shadow:0 50px 100px -20px rgba(50,50,93,.25),0 30px 60px -30px rgba(0,0,0,.3),0 0 0 1px #E3E8EE;overflow:hidden;transition:transform .28s cubic-bezier(.2,1,.2,1),width .28s cubic-bezier(.2,1,.2,1),height .28s cubic-bezier(.2,1,.2,1);font-family:"Geist",system-ui,sans-serif}
    .jxa-mp{position:absolute;top:0;left:0;padding:24px;opacity:0;pointer-events:none;transition:opacity .2s}
    .jxa-mp.on{opacity:1;pointer-events:auto}
    .jxa-mg{display:grid;grid-template-columns:1fr 1fr;gap:4px;min-width:440px}
    .jxa-mg a{display:block;padding:10px 12px;border-radius:12px;text-decoration:none !important;transition:background .15s}
    .jxa-mg a:hover{background:#F6F9FC}
    .jxa-mg b{display:block;font-weight:500;font-size:14.5px;color:#0A2540}
    .jxa-mg span{display:block;font-size:13px;color:#33465C}
    .jxa-mf2{display:block;margin-top:14px;padding:12px;border-top:1px solid #E3E8EE;font-size:13.5px;color:#635BFF;font-weight:500;text-decoration:none !important}
    .jxa-mf2:hover{text-decoration:underline !important}
    .jxa-mob-btn{display:none;background:#F6F9FC;border:1px solid #E3E8EE;color:#0A2540;border-radius:99px;padding:7px 14px;font:500 13.5px "Geist",sans-serif;cursor:pointer}
    .jxa-mob-drawer{display:none;position:fixed;inset:76px 0 0 0;background:#fff;z-index:58;padding:20px;overflow-y:auto;border-top:1px solid #E3E8EE;font-family:"Geist",sans-serif}
    .jxa-mob-drawer.open{display:block}
    @media(max-width:860px){
      .jxa-lk,.jxa-cta .g,.jxa-mega{display:none}
      .jxa-mob-btn{display:inline-flex;align-items:center;gap:6px}
      .jxa-bar{padding:0 18px}
    }
  `;

  if (!document.getElementById('jxa-claude-nav-css')) {
    const st = document.createElement('style');
    st.id = 'jxa-claude-nav-css';
    st.textContent = NAV_CSS;
    document.head.appendChild(st);
  }

  const M = {
    product: [
      ['Autofill extension', 'Fills supported fields on desktop', 'extension-landing.html'],
      ['Resume builder', 'ATS-ready A4 resumes', 'resume-builder-info.html'],
      ['ATS checker', 'Score against a job description', 'ats-checker.html'],
      ['Cover letters', 'Role-targeted letters', 'cover-letter-info.html'],
      ['Application tracker', 'Status and follow-ups', 'tracker-info.html'],
      ['Portal coverage', 'Dedicated field maps', 'portals.html']
    ],
    tools: [
      ['ATS resume checker', 'Free real-time score', 'ats-checker.html'],
      ['Resume builder', 'Dual-pane editor', 'resume-builder-info.html'],
      ['Cover letter generator', 'Tone and length', 'cover-letter-info.html'],
      ['Salary calculator', 'Benchmark and negotiate', 'salary-calculator.html'],
      ['Autofill Lab', 'Test form field mappings', 'autofill-lab-info.html'],
      ['Photo and sign resizer', 'For exam forms', 'gov-resizer.html']
    ],
    res: [
      ['SSC CGL guide', 'Application walkthrough', 'gov-ssc-cgl.html'],
      ['IBPS PO guide', 'Application walkthrough', 'gov-ibps-po.html'],
      ['Software engineer path', 'Career roadmap', 'roadmap-software-engineer.html'],
      ['Data science path', 'Career roadmap', 'roadmap-data-scientist.html'],
      ['Resume formatting', 'Why it matters', 'resume-importance.html'],
      ['Career blog', 'Knowledge and strategy', 'blog.html']
    ]
  };
  const FT = {
    product: ['See all products', 'features.html'],
    tools: ['See all free tools', 'tools.html'],
    res: ['See all guides', 'blog.html']
  };

  function mount() {
    const target = document.getElementById('pub-hd') || document.querySelector('header.hd');
    if (!target) return;
    if (target.style.display === 'none' && localStorage.getItem('jxa_token')) return;

    const isSignedIn = !!localStorage.getItem('jxa_token');
    const ctaHtml = isSignedIn
      ? '<a class="jxa-btn" href="dashboard.html">Workspace &#8250;</a>'
      : '<a class="jxa-btn g" href="auth.html">Sign in</a><a class="jxa-btn" href="auth.html">Get started &#8250;</a>';

    target.className = 'jxa-hd';
    if (!target.id) target.id = 'pub-hd';
    target.innerHTML = `
      <div class="jxa-bar">
        <a class="jxa-brand" href="index.html"><img src="assets/brand/logo-with-icon.svg?v=8" alt="JobXApply" width="114" height="28" style="height:28px;width:auto;display:block;"></a>
        <nav class="jxa-lk" id="jxa-lk" aria-label="Primary">
          <button type="button" data-p="product" aria-expanded="false">Product <svg width="10" height="6" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
          <button type="button" data-p="tools" aria-expanded="false">Free tools <svg width="10" height="6" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
          <button type="button" data-p="res" aria-expanded="false">Guides <svg width="10" height="6" viewBox="0 0 10 6" fill="none"><path d="M1 1l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
          <a href="pricing.html">Pricing</a>
        </nav>
        <div class="jxa-cta">
          <button type="button" class="jxa-mob-btn" id="jxa-mob-btn" aria-expanded="false">Menu</button>
          ${ctaHtml}
        </div>
      </div>
    `;

    let mega = document.getElementById('jxa-mega');
    if (!mega) {
      mega = document.createElement('div');
      mega.id = 'jxa-mega';
      mega.className = 'jxa-mega';
      mega.innerHTML = '<div class="jxa-mbg" id="jxa-mbg"></div>';
      target.insertAdjacentElement('afterend', mega);
    }
    const bg = document.getElementById('jxa-mbg');
    bg.innerHTML = '';

    Object.keys(M).forEach(k => {
      const d = document.createElement('div');
      d.className = 'jxa-mp';
      d.id = 'jxa-p-' + k;
      d.innerHTML = `<div class="jxa-mg">${M[k].map(l => `<a href="${l[2]}"><b>${l[0]}</b><span>${l[1]}</span></a>`).join('')}</div><a class="jxa-mf2" href="${FT[k][1]}">${FT[k][0]} &#8250;</a>`;
      bg.appendChild(d);
    });

    const btns = [].slice.call(target.querySelectorAll('#jxa-lk button'));
    let tm;
    function openP(b) {
      clearTimeout(tm);
      const pn = document.getElementById('jxa-p-' + b.dataset.p);
      const w = Math.min(560, window.innerWidth - 24);
      pn.style.width = w + 'px';
      const h = pn.offsetHeight;
      const r = b.getBoundingClientRect();
      const x = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2));
      if (!mega.classList.contains('o')) {
        bg.style.transition = 'opacity .2s';
        bg.style.transform = `translateX(${x}px)`;
        bg.style.width = w + 'px';
        bg.style.height = h + 'px';
        void bg.offsetWidth;
        bg.style.transition = '';
      }
      bg.style.width = w + 'px';
      bg.style.height = h + 'px';
      bg.style.transform = `translateX(${x}px)`;
      [].forEach.call(bg.children, c => c.classList.toggle('on', c === pn));
      btns.forEach(q => q.setAttribute('aria-expanded', q === b ? 'true' : 'false'));
      mega.classList.add('o');
    }
    function closeP() {
      tm = setTimeout(() => {
        mega.classList.remove('o');
        btns.forEach(q => q.setAttribute('aria-expanded', 'false'));
      }, 140);
    }

    btns.forEach(b => {
      b.addEventListener('mouseenter', () => openP(b));
      b.addEventListener('focus', () => openP(b));
      b.addEventListener('click', () => openP(b));
    });
    target.addEventListener('mouseleave', closeP);
    bg.addEventListener('mouseenter', () => clearTimeout(tm));
    bg.addEventListener('mouseleave', closeP);
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        clearTimeout(tm);
        mega.classList.remove('o');
      }
    });
    window.addEventListener('scroll', () => {
      target.classList.toggle('s', window.scrollY > 8);
    }, { passive: true });

    // Mobile drawer
    let drawer = document.getElementById('jxa-mob-drawer');
    if (!drawer) {
      drawer = document.createElement('div');
      drawer.id = 'jxa-mob-drawer';
      drawer.className = 'jxa-mob-drawer';
      drawer.innerHTML = Object.entries({ Product: M.product, 'Free tools': M.tools, Guides: M.res }).map(([title, list]) =>
        `<div style="margin-bottom:20px;"><div style="font-size:12px;font-weight:600;color:#635BFF;text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px;">${title}</div>${list.map(l => `<a href="${l[2]}" style="display:block;padding:8px 0;color:#0A2540;font-weight:500;text-decoration:none;border-bottom:1px solid #F1F5F9;">${l[0]}</a>`).join('')}</div>`
      ).join('') + '<a href="pricing.html" style="display:block;padding:10px 0;color:#0A2540;font-weight:600;text-decoration:none;">Pricing</a>';
      document.body.appendChild(drawer);
    }
    const mobBtn = document.getElementById('jxa-mob-btn');
    if (mobBtn) {
      mobBtn.addEventListener('click', () => {
        const open = drawer.classList.toggle('open');
        mobBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
