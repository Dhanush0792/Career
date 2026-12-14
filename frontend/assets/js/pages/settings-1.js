function filterSettingsCards(cat, btn) {
  document.querySelectorAll('#settings-cat-tabs button').forEach(b => {
    b.classList.remove('on');
    b.setAttribute('aria-selected', 'false');
  });
  if (btn) { btn.classList.add('on'); btn.setAttribute('aria-selected', 'true'); }
  document.querySelectorAll('.settings-card').forEach(card => {
    const txt = (card.textContent || '').toLowerCase();
    let show = cat === 'all';
    if (!show && cat === 'plan') show = txt.includes('subscription') || txt.includes('quota') || txt.includes('usage');
    if (!show && cat === 'sync') show = txt.includes('sync') || txt.includes('passcode') || txt.includes('encryption') || txt.includes('extension');
    if (!show && cat === 'privacy') show = txt.includes('export') || txt.includes('delete') || txt.includes('danger') || txt.includes('privacy');
    card.style.display = show ? '' : 'none';
  });
}
