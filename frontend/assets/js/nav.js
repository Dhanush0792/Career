/**
 * JobXApply — Phase 2 Navigation & Morphing Mega-Menu
 * Keyboard-accessible, Escape & outside-click dismissible, zero double-scrollbars on mobile.
 */
(function () {
  const nav = document.getElementById('jx-nav');
  if (!nav) return;

  const triggers = Array.from(nav.querySelectorAll('.jx-nav__trigger[data-mega]'));
  const mega = document.getElementById('jx-mega');
  const backdrop = document.getElementById('jx-mega-backdrop');
  const panels = mega ? Array.from(mega.querySelectorAll('.jx-mega__panel[data-panel]')) : [];
  const hamburger = document.getElementById('jx-nav-hamburger');
  const drawer = document.getElementById('jx-mobile-drawer');

  let activeId = null;
  let openedByHoverAt = 0;
  let closeTimer = null;

  function openMega(id, triggerEl, viaHover = false) {
    if (!mega || !triggerEl) return;
    clearTimeout(closeTimer);

    const targetPanel = panels.find((p) => p.dataset.panel === id);
    if (!targetPanel) return;

    if (viaHover && activeId !== id) {
      openedByHoverAt = Date.now();
    }
    activeId = id;
    triggers.forEach((btn) => {
      btn.setAttribute('aria-expanded', btn === triggerEl ? 'true' : 'false');
    });

    panels.forEach((p) => {
      p.classList.toggle('is-active', p === targetPanel);
    });

    // Measure target panel dimensions for smooth morphing
    const panelWidth = Math.min(targetPanel.offsetWidth || 560, window.innerWidth - 32);
    const panelHeight = targetPanel.offsetHeight || 280;
    const rect = triggerEl.getBoundingClientRect();
    const desiredLeft = Math.max(
      16,
      Math.min(rect.left + rect.width / 2 - panelWidth / 2, window.innerWidth - panelWidth - 16)
    );

    mega.style.width = panelWidth + 'px';
    mega.style.height = panelHeight + 'px';
    mega.style.left = desiredLeft + 'px';

    mega.classList.add('is-open');
    if (backdrop) backdrop.classList.add('is-open');
  }

  function closeMega() {
    activeId = null;
    triggers.forEach((btn) => btn.setAttribute('aria-expanded', 'false'));
    panels.forEach((p) => p.classList.remove('is-active'));
    if (mega) mega.classList.remove('is-open');
    if (backdrop) backdrop.classList.remove('is-open');
  }

  function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closeMega, 140);
  }

  triggers.forEach((btn, idx) => {
    const id = btn.dataset.mega;
    btn.addEventListener('mouseenter', () => openMega(id, btn, true));
    btn.addEventListener('mouseleave', scheduleClose);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (activeId === id) {
        if (Date.now() - openedByHoverAt > 1200) {
          closeMega();
        }
      } else {
        openMega(id, btn, false);
      }
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = triggers[(idx + 1) % triggers.length];
        next.focus();
        openMega(next.dataset.mega, next);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = triggers[(idx - 1 + triggers.length) % triggers.length];
        prev.focus();
        openMega(prev.dataset.mega, prev);
      } else if (e.key === 'Escape') {
        closeMega();
        btn.focus();
      }
    });
  });

  if (mega) {
    mega.addEventListener('mouseenter', () => clearTimeout(closeTimer));
    mega.addEventListener('mouseleave', scheduleClose);
  }

  if (backdrop) {
    backdrop.addEventListener('click', closeMega);
  }

  document.addEventListener('click', (e) => {
    if (!activeId) return;
    if (!nav.contains(e.target) && !(mega && mega.contains(e.target))) {
      closeMega();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (activeId) closeMega();
      if (drawer && drawer.classList.contains('is-open')) toggleDrawer(false);
    }
  });

  window.addEventListener('resize', () => {
    if (activeId && window.innerWidth <= 900) closeMega();
    if (drawer && drawer.classList.contains('is-open') && window.innerWidth > 900) {
      toggleDrawer(false);
    }
  });

  function toggleDrawer(forceState) {
    if (!hamburger || !drawer) return;
    const isOpen = typeof forceState === 'boolean' ? forceState : !drawer.classList.contains('is-open');
    drawer.classList.toggle('is-open', isOpen);
    hamburger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    hamburger.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    document.body.style.overflow = isOpen ? 'hidden' : '';
  }

  if (hamburger && drawer) {
    hamburger.addEventListener('click', () => toggleDrawer());
    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => toggleDrawer(false));
    });
  }
})();
