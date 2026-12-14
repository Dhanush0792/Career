if (localStorage.getItem('jxa_token')) {
  ['tr-primary-cta', 'tr-bottom-cta'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = 'tracker.html';
  });
}
