document.querySelectorAll('.tone-pill').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tone-pill').forEach(b => b.classList.remove('on'));
    btn.classList.add('on');
    document.getElementById('cl-preview-text').textContent = btn.dataset.msg;
  });
});
if (localStorage.getItem('jxa_token')) {
  ['cl-primary-cta', 'cl-bottom-cta'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = 'cover-letter.html';
  });
}
