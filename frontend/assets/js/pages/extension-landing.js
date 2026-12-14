const token = localStorage.getItem('jxa_token') || '';
if (token) {
  const ctaBtn = document.querySelector('.hero-ctas .btn');
  if (ctaBtn) ctaBtn.textContent = 'Go to Extension Setup & Pairing ›';
}
document.getElementById('download-zip-btn').addEventListener('click', (e) => {
  e.preventDefault();
  if (!localStorage.getItem('jxa_token')) {
    window.location.href = 'auth.html?redirect=extension-setup.html#signup';
    return;
  }
  const host = window.location.hostname;
  const apiBase = (host === 'localhost' || host === '127.0.0.1') ? 'http://localhost:8787/api' : 'https://jobxapply-backend.onrender.com/api';
  window.location.href = `${apiBase}/extension/download`;
});
