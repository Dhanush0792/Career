document.addEventListener("DOMContentLoaded", () => {
  const filterBtns = document.querySelectorAll(".filter-btn");
  const articles = document.querySelectorAll(".featured-card, .grid .card");

  function getSlug(text) {
    return text.toLowerCase().replace(/\s+/g, '-');
  }

  function getLabel(slug) {
    if (!slug || slug === 'all') return 'all';
    return slug.replace(/-/g, ' ');
  }

  function applyFilter(filterLabel) {
    filterBtns.forEach(btn => {
      const btnText = btn.textContent.trim().toLowerCase();
      btn.classList.toggle("active", btnText === filterLabel);
    });

    articles.forEach(article => {
      const categoryElement = article.querySelector(".article-category");
      if (!categoryElement) return;
      const categoryText = categoryElement.textContent.trim().toLowerCase();
      article.style.display = (filterLabel === "all" || categoryText === filterLabel) ? "flex" : "none";
    });
  }

  filterBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      window.location.hash = getSlug(btn.textContent.trim());
    });
  });

  window.addEventListener("hashchange", () => {
    applyFilter(getLabel(window.location.hash.substring(1)));
  });

  applyFilter(getLabel(window.location.hash.substring(1)));
});
