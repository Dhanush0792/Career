if (localStorage.getItem('jxa_token')) {
  ['rb-primary-cta', 'rb-bottom-cta'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = 'resume-builder.html';
  });
}
