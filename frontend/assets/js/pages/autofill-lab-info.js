if (localStorage.getItem('jxa_token')) {
  ['al-primary-cta', 'al-bottom-cta'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = 'autofill-lab.html';
  });
}
