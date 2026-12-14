if (localStorage.getItem('jxa_token') && typeof renderNav === 'function') {
  const pubHd = document.getElementById('pub-hd');
  if (pubHd) pubHd.style.display = 'none';
  renderNav(document.getElementById('main-nav'), 'privacy-terms.html');
}
function switchTab(tab, btn) {
  const targetId = tab === 'storage' ? 'cookies' : tab;
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById('tab-' + targetId);
  if (panel) panel.classList.add('active');
  if (btn) btn.classList.add('active');
  else {
    const matchBtn = document.querySelector(`.tab-btn[data-tab="${targetId}"]`);
    if (matchBtn) matchBtn.classList.add('active');
  }
}
document.addEventListener('DOMContentLoaded', () => {
  const h = (window.location.hash || '').replace('#', '');
  if (h === 'tab-terms' || h === 'terms') switchTab('terms');
  else if (h === 'tab-storage' || h === 'tab-cookies' || h === 'refund-policy') switchTab('cookies');
  else if (h === 'extension-privacy' || h === 'data-rights' || h === 'data-retention' || h === 'tab-privacy') {
    switchTab('privacy');
    const el = document.getElementById(h);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }
});

document.addEventListener("DOMContentLoaded", function () {
  document.querySelectorAll(".tab-btn[data-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () { switchTab(btn.dataset.tab, btn); });
  });
});
