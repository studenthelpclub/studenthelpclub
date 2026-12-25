/* Student Help Club cookie consent banner.
   Loaded on every page by theme.js at build time. Shows a small bottom
   banner once; the visitor's choice is saved in localStorage
   (shc-cookie-consent = accepted / rejected) and the banner is not
   shown again after that. Styling lives in theme.css (.shc-cookie-*),
   matching the homepage theme. */
(function () {
  var KEY = 'shc-cookie-consent';
  try {
    if (window.localStorage.getItem(KEY)) return;
    // Older pages carry their own inline consent banner (key
    // shc_cookie_consent) that also gates analytics/ads scripts.
    // Never show two banners: if that choice exists, mirror it and stop.
    var legacy = window.localStorage.getItem('shc_cookie_consent');
    if (legacy) { window.localStorage.setItem(KEY, legacy); return; }
  } catch (e) { /* storage blocked: still show, choice just won't persist */ }

  function save(choice) {
    try {
      window.localStorage.setItem(KEY, choice);
      window.localStorage.setItem('shc_cookie_consent', choice);
      window.localStorage.setItem(KEY + '-at', new Date().toISOString());
    } catch (e) {}
    var el = document.getElementById('shc-cookie-banner');
    if (el) el.remove();
  }

  function show() {
    if (document.getElementById('shc-cookie-banner')) return;
    // Page already has the older inline banner; let it handle consent.
    if (document.getElementById('cookie-consent')) return;
    var bar = document.createElement('div');
    bar.id = 'shc-cookie-banner';
    bar.className = 'shc-cookie-banner';
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Cookie consent');
    bar.innerHTML =
      '<p class="shc-cookie-text">Hum cookies use karte hain taaki website sahi chale ' +
      'aur aapka experience behtar ho. Details ke liye ' +
      '<a href="/privacy-policy.html">Privacy Policy</a> dekhein.</p>' +
      '<div class="shc-cookie-actions">' +
      '<button type="button" class="shc-cookie-btn shc-cookie-reject" id="shc-cookie-reject">Reject</button>' +
      '<button type="button" class="shc-cookie-btn shc-cookie-accept" id="shc-cookie-accept">Accept</button>' +
      '</div>';
    document.body.appendChild(bar);
    document.getElementById('shc-cookie-accept').addEventListener('click', function () { save('accepted'); });
    document.getElementById('shc-cookie-reject').addEventListener('click', function () { save('rejected'); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(show, 600); });
  } else {
    setTimeout(show, 600);
  }
})();
