function handleHashScroll() {
  if (window.location.hash) {
    const target = document.querySelector(window.location.hash);
    if (target) {
      setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('highlight-flash');
        setTimeout(() => target.classList.remove('highlight-flash'), 1600);
      }, 300);
    }
  }
}
window.addEventListener('load', handleHashScroll);
window.addEventListener('hashchange', handleHashScroll);
