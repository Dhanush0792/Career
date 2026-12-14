const urlParams = new URLSearchParams(window.location.search);
const msg = urlParams.get('msg');
if (msg) {
  document.getElementById('maint-text').textContent = decodeURIComponent(msg);
}
