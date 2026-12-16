(function () {
  'use strict';

  if (!document.querySelector('footer')) return;

  var stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = 'assets/css/public-footer.css?v=1';
  document.head.appendChild(stylesheet);

  document.querySelectorAll('footer .fg > div:first-child').forEach(function (column) {
    if (column.querySelector('.jxa-footer-social')) return;

    var social = document.createElement('div');
    social.className = 'jxa-footer-social';
    social.setAttribute('aria-label', 'Contact JobXApply');
    social.innerHTML =
      '<a class="jxa-footer-social__link" href="mailto:missionhousehq@gmail.com" aria-label="Email MissionHouse" data-tooltip="Email us" title="Email us">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.75 5.25h16.5A1.75 1.75 0 0 1 22 7v10a1.75 1.75 0 0 1-1.75 1.75H3.75A1.75 1.75 0 0 1 2 17V7a1.75 1.75 0 0 1 1.75-1.75Zm.2 2.1 7.43 5.68a1 1 0 0 0 1.24 0l7.43-5.68H3.95Zm16.05 9.3V9.85l-6.1 4.66a3 3 0 0 1-3.8 0L4 9.85v6.8c0 .05.04.1.1.1h15.8c.06 0 .1-.05.1-.1Z"/></svg>' +
      '</a>' +
      '<a class="jxa-footer-social__link" href="https://www.linkedin.com/company/jobxapply/" target="_blank" rel="noopener noreferrer" aria-label="Visit JobXApply on LinkedIn" data-tooltip="LinkedIn" title="Visit JobXApply on LinkedIn">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5.1 3.5A2.1 2.1 0 1 1 5.1 7.7a2.1 2.1 0 0 1 0-4.2ZM3.3 8.8h3.6v11.7H3.3V8.8Zm5.8 0h3.45v1.6h.05c.48-.92 1.65-1.9 3.4-1.9 3.64 0 4.32 2.4 4.32 5.52v6.48h-3.6v-5.75c0-1.37-.03-3.13-1.91-3.13-1.91 0-2.2 1.5-2.2 3.04v5.84H9.1V8.8Z"/></svg>' +
      '</a>';

    column.appendChild(social);
  });
}());
