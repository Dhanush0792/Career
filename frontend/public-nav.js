/**
 * CareerHub // public-nav.js
 * Injects the unified 4-group dropdown navigation into all public pages.
 * Usage: <script src="public-nav.js"></script>
 *        Call injectPublicNav() after DOM ready, or it auto-runs on load.
 * Contact: missionhousehq@gmail.com
 */

(function () {
  const NAV_CSS = `
/* ─── Approved Light Public Dropdown Nav (Claude Geist System) ─────────────────── */
.ch-nav {
  position: fixed; top: 0; left: 0; right: 0; height: 72px;
  background: rgba(255,255,255,0.92);
  border-bottom: 1px solid #E3E8EE;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  z-index: 9000;
  display: flex; align-items: center;
}
.ch-nav__inner {
  max-width: 1200px; margin: 0 auto; padding: 0 32px;
  width: 100%; display: flex; align-items: center; gap: 6px;
}
.ch-nav__logo {
  font-family: 'Geist', system-ui, -apple-system, sans-serif; font-size: 19px; font-weight: 600;
  color: #0A2540; text-decoration: none;
  display: flex; align-items: center; gap: 9px;
  margin-right: 24px; flex-shrink: 0; letter-spacing: -0.03em;
}
.ch-nav__logo-icon {
  width: 26px; height: 26px; border-radius: 7px;
  background: #FFFFFF; border: 1px solid #E3E8EE;
  padding: 2px; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
}
.ch-nav__logo-icon img { width: 100%; height: 100%; object-fit: contain; }

.ch-nav__groups { display: flex; gap: 2px; align-items: center; margin-left: auto; margin-right: 12px; }
.ch-nav__group { position: relative; }

.ch-nav__group-btn {
  display: inline-flex; align-items: center; gap: 5px;
  font-family: 'Geist', system-ui, -apple-system, sans-serif; font-size: 15px; font-weight: 500;
  color: #0A2540; padding: 8px 13px; background: transparent; border: none; cursor: pointer;
  border-radius: 99px; transition: background .18s; white-space: nowrap;
}
.ch-nav__group-btn:hover,
.ch-nav__group:hover .ch-nav__group-btn {
  color: #0A2540; background: rgba(10,37,64,0.06);
}
.ch-nav__group-btn .caret {
  width: 10px; height: 10px; flex-shrink: 0; opacity: .6;
  transition: transform .2s cubic-bezier(.2,1,.2,1);
}
.ch-nav__group:hover .ch-nav__group-btn .caret { transform: rotate(180deg); opacity: 1; }

.ch-nav__dropdown {
  position: absolute; top: calc(100% + 8px); left: 0;
  min-width: 248px;
  background: #FFFFFF;
  border: 1px solid #E3E8EE;
  border-radius: 14px; padding: 10px 8px;
  box-shadow: 0 30px 60px -15px rgba(50,50,93,0.22), 0 18px 36px -18px rgba(0,0,0,0.18);
  opacity: 0; pointer-events: none;
  transform: translateY(-6px) scale(.98);
  transform-origin: top left;
  transition: opacity .18s cubic-bezier(.2,1,.2,1), transform .18s cubic-bezier(.2,1,.2,1);
  z-index: 9001;
}
.ch-nav__group:hover .ch-nav__dropdown,
.ch-nav__group:focus-within .ch-nav__dropdown {
  opacity: 1; pointer-events: all; transform: translateY(0) scale(1);
}

.ch-nav__dd-label {
  font-family: 'Geist Mono', ui-monospace, monospace; font-size: 11px; font-weight: 500;
  letter-spacing: .06em; text-transform: uppercase;
  color: #635BFF; padding: 8px 12px 6px;
}
.ch-nav__dd-link {
  display: flex; align-items: center; gap: 10px;
  padding: 9px 12px; border-radius: 9px;
  font-family: 'Geist', system-ui, -apple-system, sans-serif; font-size: 14px; font-weight: 500;
  color: #0A2540; text-decoration: none;
  transition: background .14s, color .14s; white-space: nowrap;
}
.ch-nav__dd-link:hover { background: #F6F9FC; color: #635BFF; }
.ch-nav__dd-icon {
  width: 24px; height: 24px; border-radius: 7px; flex-shrink: 0;
  background: #F6F9FC; border: 1px solid #E3E8EE;
  display: flex; align-items: center; justify-content: center; font-size: 12px;
}
.ch-nav__dd-divider { height: 1px; background: #E3E8EE; margin: 6px 8px; }

.ch-nav__cta { position: relative; flex-shrink: 0; }
.ch-nav__cta-btn {
  display: inline-flex; align-items: center; gap: 6px;
  height: 38px; padding: 0 18px;
  background: #635BFF; color: #fff; border: none;
  font-family: 'Geist', system-ui, -apple-system, sans-serif; font-size: 14px; font-weight: 500;
  border-radius: 99px; cursor: pointer;
  transition: background .2s;
}
.ch-nav__cta-btn:hover { background: #5249F0; }
.ch-nav__cta-btn .caret { width: 10px; height: 10px; transition: transform .2s; }
.ch-nav__cta:hover .ch-nav__cta-btn .caret { transform: rotate(180deg); }
.ch-nav__cta:hover .ch-nav__dropdown,
.ch-nav__cta:focus-within .ch-nav__dropdown {
  opacity: 1; pointer-events: all; transform: translateY(0) scale(1);
}
.ch-nav__cta .ch-nav__dropdown { right: 0; left: auto; transform-origin: top right; }
.ch-nav__dd-link--accent { color: #635BFF; }
.ch-nav__dd-link--accent:hover { background: #EDEBFF; color: #5249F0; }

.ch-nav__hamburger {
  display: none; background: none; border: none;
  color: #0A2540; cursor: pointer; padding: 8px;
  margin-left: auto; flex-direction: column; gap: 5px; align-items: center;
}
.ch-nav__hamburger span { display: block; width: 22px; height: 2px; background: currentColor; border-radius: 2px; transition: all .2s; }

.ch-nav__drawer {
  display: none; position: fixed; top: 72px; left: 0; right: 0; bottom: 0;
  background: rgba(255,255,255,0.98); backdrop-filter: blur(20px);
  overflow-y: auto; z-index: 8999; padding: 20px 24px 40px;
  flex-direction: column; gap: 4px;
}
.ch-nav__drawer.open { display: flex; }
.ch-nav__drawer-section { margin-bottom: 8px; }
.ch-nav__drawer-title {
  font-family: 'Geist Mono', ui-monospace, monospace; font-size: 11px; letter-spacing: .08em;
  text-transform: uppercase; color: #5F7089; padding: 12px 4px 6px;
  border-bottom: 1px solid #E3E8EE; margin-bottom: 4px;
}
.ch-nav__drawer-link {
  display: flex; align-items: center; gap: 10px;
  padding: 11px 8px; border-radius: 10px;
  font-family: 'Geist', system-ui, -apple-system, sans-serif; font-size: 15px;
  color: #0A2540; text-decoration: none; transition: background .15s;
}
.ch-nav__drawer-link:hover { background: #F6F9FC; color: #635BFF; }
.ch-nav__drawer-cta {
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0; width: 100%; height: 46px; min-height: 46px; margin-top: 16px;
  background: #635BFF; color: #fff; border-radius: 99px;
  font-family: 'Geist', system-ui, -apple-system, sans-serif; font-size: 15px; font-weight: 500;
  text-decoration: none;
}

@media (max-width: 780px) {
  .ch-nav__groups { display: none; }
  .ch-nav__cta { display: none; }
  .ch-nav__hamburger { display: flex; }
}
`;

  const CARET_SVG = `<svg class="caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>`;

  const NAV_HTML = `
<nav class="ch-nav" id="ch-pub-nav" role="navigation" aria-label="Main">
  <div class="ch-nav__inner">

    <a href="index.html" class="ch-nav__logo" aria-label="JobXApply Home">
      <img src="assets/brand/app-icon.svg?v=8" alt="" width="28" height="28" style="width:28px;height:28px;border-radius:7px;display:block;flex-shrink:0;">
      <img src="assets/brand/logo-primary-dark.svg?v=8" alt="JobXApply" width="110" height="25" style="height:25px;width:auto;display:block;">
    </a>

    <div class="ch-nav__groups">

      <!-- ① DISCOVER -->
      <div class="ch-nav__group" role="menuitem">
        <button class="ch-nav__group-btn" aria-haspopup="true" aria-expanded="false">
          Discover ${CARET_SVG}
        </button>
        <div class="ch-nav__dropdown" role="menu">
          <div class="ch-nav__dd-label">Explore</div>
          <a href="features.html"    class="ch-nav__dd-link">Features</a>
          <a href="portals.html"     class="ch-nav__dd-link">Job Portals <small style="opacity:.6;font-size:10px;margin-left:6px;padding:1px 6px;border-radius:10px;background:rgba(255,255,255,0.08);">50+</small></a>
          <a href="how-it-works.html" class="ch-nav__dd-link">How it Works</a>
          <div class="ch-nav__dd-divider"></div>
          <div class="ch-nav__dd-label">Resources</div>
          <a href="blog.html"        class="ch-nav__dd-link">Blog &amp; Career Intel</a>
          <a href="pricing.html"     class="ch-nav__dd-link">Pricing</a>
        </div>
      </div>

      <!-- ② TOOLS -->
      <div class="ch-nav__group" role="menuitem">
        <button class="ch-nav__group-btn" aria-haspopup="true" aria-expanded="false">
          Tools ${CARET_SVG}
        </button>
        <div class="ch-nav__dropdown" role="menu">
          <div class="ch-nav__dd-label">Free Public Tools</div>
          <a href="ats-checker.html"       class="ch-nav__dd-link">ATS Resume Checker <small style="opacity:.85;font-size:10px;margin-left:6px;padding:1px 6px;border-radius:10px;background:rgba(47,221,196,0.15);color:#2FDDC4;font-weight:700;">FREE</small></a>
          <a href="salary-calculator.html" class="ch-nav__dd-link">Salary Benchmark &amp; Counter-Offer <small style="opacity:.85;font-size:10px;margin-left:6px;padding:1px 6px;border-radius:10px;background:rgba(47,221,196,0.15);color:#2FDDC4;font-weight:700;">FREE</small></a>
          <div class="ch-nav__dd-divider"></div>
          <div class="ch-nav__dd-label">Career Tools</div>
          <a href="resume-builder-info.html" class="ch-nav__dd-link">Resume Builder</a>
          <a href="cover-letter-info.html"   class="ch-nav__dd-link">Cover Letter</a>
          <div class="ch-nav__dd-divider"></div>
          <div class="ch-nav__dd-label">Automation</div>
          <a href="autofill-lab-info.html"   class="ch-nav__dd-link">Autofill Lab</a>
          <a href="extension-landing.html" class="ch-nav__dd-link">Browser Extension</a>
        </div>
      </div>

      <!-- ③ COMPANY -->
      <div class="ch-nav__group" role="menuitem">
        <button class="ch-nav__group-btn" aria-haspopup="true" aria-expanded="false">
          Company ${CARET_SVG}
        </button>
        <div class="ch-nav__dropdown" role="menu">
          <a href="about.html"         class="ch-nav__dd-link">About Us</a>
          <a href="contact.html"       class="ch-nav__dd-link">Help &amp; Feedback</a>
          <a href="mailto:missionhousehq@gmail.com" class="ch-nav__dd-link">missionhousehq@gmail.com</a>
          <div class="ch-nav__dd-divider"></div>
          <a href="privacy-terms.html" class="ch-nav__dd-link">Privacy &amp; Terms</a>
        </div>
      </div>

    </div><!-- end groups -->

    <!-- ④ GET STARTED / DASHBOARD (CTA dropdown) -->
    <div class="ch-nav__cta" role="menuitem">
      <button class="ch-nav__cta-btn" aria-haspopup="true" aria-expanded="false" id="ch-cta-btn">
        ${isLoggedInSession() ? 'Dashboard' : 'Get Started'} ${CARET_SVG}
      </button>
      <div class="ch-nav__dropdown" role="menu">
        <div class="ch-nav__dd-label">Account</div>
        ${isLoggedInSession()
          ? `<a href="dashboard.html" class="ch-nav__dd-link ch-nav__dd-link--accent">Open Dashboard</a>
             <a href="settings.html" class="ch-nav__dd-link">Settings &amp; Billing</a>
             <a href="#" id="ch-nav-signout" class="ch-nav__dd-link">Sign Out</a>`
          : `<a href="auth.html" class="ch-nav__dd-link ch-nav__dd-link--accent">Sign In</a>
             <a href="auth.html#signup" class="ch-nav__dd-link">Create Account</a>`}
      </div>
    </div>

    <!-- Mobile hamburger -->
    <button class="ch-nav__hamburger" id="ch-hamburger" aria-label="Open menu">
      <span></span><span></span><span></span>
    </button>

  </div>
</nav>

<!-- Mobile drawer -->
<div class="ch-nav__drawer" id="ch-drawer" role="dialog" aria-modal="true">
  <div class="ch-nav__drawer-section">
    <div class="ch-nav__drawer-title">Discover</div>
    <a href="features.html"     class="ch-nav__drawer-link">Features</a>
    <a href="portals.html"      class="ch-nav__drawer-link">Job Portals (50+)</a>
    <a href="how-it-works.html" class="ch-nav__drawer-link">How it Works</a>
    <a href="blog.html"         class="ch-nav__drawer-link">Blog &amp; Intel</a>
    <a href="pricing.html"      class="ch-nav__drawer-link">Pricing</a>
  </div>
  <div class="ch-nav__drawer-section">
    <div class="ch-nav__drawer-title">Free Public Tools</div>
    <a href="ats-checker.html"       class="ch-nav__drawer-link">ATS Resume Checker (Free)</a>
    <a href="salary-calculator.html" class="ch-nav__drawer-link">Salary Benchmark &amp; Counter-Offer (Free)</a>
    <div class="ch-nav__drawer-title" style="margin-top:12px;">Career Tools</div>
    <a href="resume-builder-info.html" class="ch-nav__drawer-link">Resume Builder</a>
    <a href="cover-letter-info.html"   class="ch-nav__drawer-link">Cover Letter</a>
    <a href="autofill-lab-info.html"   class="ch-nav__drawer-link">Autofill Lab</a>
    <a href="extension-landing.html" class="ch-nav__drawer-link">Browser Extension</a>
  </div>
  <div class="ch-nav__drawer-section">
    <div class="ch-nav__drawer-title">Company</div>
    <a href="about.html"          class="ch-nav__drawer-link">About Us</a>
    <a href="contact.html"        class="ch-nav__drawer-link">Help &amp; Feedback</a>
    <a href="mailto:missionhousehq@gmail.com" class="ch-nav__drawer-link">missionhousehq@gmail.com</a>
    <a href="privacy-terms.html"  class="ch-nav__drawer-link">Privacy &amp; Terms</a>
  </div>
  <div class="ch-nav__drawer-section">
    <div class="ch-nav__drawer-title">Account</div>
    ${isLoggedInSession()
      ? `<a href="dashboard.html" class="ch-nav__drawer-link">Open Dashboard</a>
         <a href="settings.html"  class="ch-nav__drawer-link">Settings &amp; Billing</a>`
      : `<a href="auth.html"        class="ch-nav__drawer-link">Sign In</a>
         <a href="auth.html#signup" class="ch-nav__drawer-link">Create Account</a>`}
  </div>
  <a href="${isLoggedInSession() ? 'dashboard.html' : 'auth.html'}" class="ch-nav__drawer-cta">${isLoggedInSession() ? 'GO TO DASHBOARD' : 'GET STARTED'}</a>
</div>
`;

  function isLoggedInSession() {
    try {
      const token = localStorage.getItem('jxa_token') || localStorage.getItem('jxa_refresh_token');
      if (!token) return false;
      const lastActive = Number(localStorage.getItem('jxa_last_active') || 0);
      const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
      if (lastActive && (Date.now() - lastActive >= FIVE_DAYS_MS)) return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  function injectPublicNav() {
    // 1) Inject CSS
    if (!document.getElementById('ch-nav-style')) {
      const style = document.createElement('style');
      style.id = 'ch-nav-style';
      style.textContent = NAV_CSS;
      document.head.appendChild(style);
    }

    // 2) Remove any existing inline nav (the old flat nav)
    const oldNav = document.querySelector('nav:not(#ch-pub-nav)');
    if (oldNav && !oldNav.id) oldNav.remove();

    // 3) Inject nav HTML at top of body
    if (!document.getElementById('ch-pub-nav')) {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = NAV_HTML;
      // Insert nav and drawer before first child
      const body = document.body;
      const firstChild = body.firstChild;
      while (wrapper.firstChild) {
        body.insertBefore(wrapper.firstChild, firstChild);
      }
    }

    // 4) Wire up hamburger toggle
    const hamburger = document.getElementById('ch-hamburger');
    const drawer    = document.getElementById('ch-drawer');
    if (hamburger && drawer) {
      hamburger.addEventListener('click', () => {
        const isOpen = drawer.classList.toggle('open');
        hamburger.setAttribute('aria-expanded', isOpen);
        hamburger.querySelectorAll('span')[0].style.transform = isOpen ? 'rotate(45deg) translate(5px,5px)' : '';
        hamburger.querySelectorAll('span')[1].style.opacity  = isOpen ? '0' : '1';
        hamburger.querySelectorAll('span')[2].style.transform = isOpen ? 'rotate(-45deg) translate(5px,-5px)' : '';
      });
      // Close drawer on link click
      drawer.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => {
          drawer.classList.remove('open');
          hamburger.setAttribute('aria-expanded', false);
        });
      });
    }

    // 5) Ensure body padding accounts for nav height
    document.body.style.paddingTop = '62px';

    // 6) Wire Sign Out link if logged in
    const signoutEl = document.getElementById('ch-nav-signout');
    if (signoutEl) {
      signoutEl.addEventListener('click', (e) => {
        e.preventDefault();
        try {
          Object.keys(localStorage).forEach(k => {
            if (k.startsWith('jxa_') || (k.startsWith('sb-') && k.endsWith('-auth-token'))) {
              localStorage.removeItem(k);
            }
          });
          Object.keys(sessionStorage).forEach(k => {
            if (k.startsWith('jxa_') || (k.startsWith('sb-') && k.endsWith('-auth-token'))) {
              sessionStorage.removeItem(k);
            }
          });
          if (window.supabaseClient?.auth?.signOut) {
            window.supabaseClient.auth.signOut().catch(() => {});
          }
          sessionStorage.setItem('jxa_logged_out', '1');
        } catch (err) {}
        window.location.replace('index.html?logged_out=1');
      });
    }
  }

  // Auto-run
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectPublicNav);
  } else {
    injectPublicNav();
  }

  // Emergency Maintenance Mode check on public pages
  (async function checkPublicMaintenance() {
    if (typeof window === 'undefined' || !window.location) return;
    const path = window.location.pathname.toLowerCase();
    if (path.includes('maintenance.html') || path.includes('/admin/')) return;
    try {
      const apiBase = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:')
        ? 'http://localhost:8787/api'
        : 'https://jobxapply-backend.onrender.com/api';
      const res = await fetch(`${apiBase}/cms`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.cms && data.cms.maintenance && data.cms.maintenance.active) {
          let isJwtAdmin = false;
          try {
            const tok = localStorage.getItem('jxa_token') || '';
            const parts = tok.split('.');
            if (parts.length === 3) {
              const pl = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
              isJwtAdmin = pl?.role === 'admin' || pl?.app_metadata?.role === 'admin';
            }
          } catch (_) {}
          if (!isJwtAdmin) {
            const msg = encodeURIComponent(data.cms.maintenance.message || '');
            window.location.replace(`maintenance.html${msg ? '?msg=' + msg : ''}`);
          }
        }
      }
    } catch(e) {}
  })();

  // Expose globally for manual calls
  window.injectPublicNav = injectPublicNav;
})();
