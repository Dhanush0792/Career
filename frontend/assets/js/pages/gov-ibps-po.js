document.addEventListener("DOMContentLoaded", function () {
  var btn = document.getElementById("ibps-copy-decl-btn");
  if (btn) {
    btn.addEventListener("click", function () {
      var decl = document.getElementById("ibps-decl-text");
      if (decl && navigator.clipboard) {
        navigator.clipboard.writeText(decl.innerText.trim());
      }
      btn.textContent = "Copied!";
      setTimeout(function () { btn.textContent = "Copy Declaration Text"; }, 1800);
    });
  }
});
