/* Student Help Club free-sample lead form + NEWYEAR2027 promo expiry.
   Loaded on every page by theme.js at build time.
   - Hides the promo line after 5 January 2027 (IST), so an old page can
     never keep advertising an expired offer.
   - Renders the free-sample form on the homepage and on product pages
     (pages with a #buy section), prefilled with that page's course code
     and medium from its Buy-now link. Leads go to our own backend
     (/api/backend?action=free-sample-lead) and are stored in Firestore;
     no third-party form service, no cost. */
(function () {
  var PROMO_END = Date.parse('2027-01-05T18:29:59Z'); // 5 Jan 2027, 23:59 IST
  var WHATSAPP = '919776986830'; // support number shown on the site

  function hideExpiredPromo() {
    if (Date.now() <= PROMO_END) return;
    var els = document.querySelectorAll('.shc-promo-line');
    for (var i = 0; i < els.length; i++) els[i].remove();
  }

  function pageCodeMedium() {
    var a = document.querySelector('#buy a[href*="code="]');
    if (!a) return { code: '', medium: '' };
    try {
      var u = new URL(a.getAttribute('href'), window.location.origin);
      return {
        code: (u.searchParams.get('code') || '').toUpperCase(),
        medium: (u.searchParams.get('medium') || '').toLowerCase()
      };
    } catch (e) { return { code: '', medium: '' }; }
  }

  function buildForm() {
    if (document.getElementById('shc-lead-form')) return;
    var buy = document.getElementById('buy');
    var isHome = document.body && document.body.getAttribute('data-shc-page') === 'index';
    if (!buy && !isHome) return;
    var cm = pageCodeMedium();

    var wrap = document.createElement('section');
    wrap.className = 'shc-lead-wrap';
    wrap.innerHTML =
      '<div class="shc-lead-card">' +
      '<h2 class="shc-lead-title">Free sample chahiye?</h2>' +
      '<p class="shc-lead-sub">Apna course code bhejo, hum WhatsApp par usi code ka free sample bhej denge. ' +
      'Pasand aaye to pura solved PDF sirf Rs 25 me milega.</p>' +
      '<form id="shc-lead-form" novalidate>' +
      '<label class="shc-lead-label">Aapka naam' +
      '<input name="name" type="text" autocomplete="name" maxlength="60" required placeholder="Naam likho"></label>' +
      '<label class="shc-lead-label">WhatsApp number' +
      '<input name="whatsapp" type="tel" autocomplete="tel" inputmode="numeric" maxlength="13" required placeholder="10 digit WhatsApp number"></label>' +
      '<label class="shc-lead-label">Course code' +
      '<input name="courseCode" type="text" maxlength="12" required placeholder="Jaise BEGC-107" value="' + cm.code + '"></label>' +
      '<label class="shc-lead-label">Medium' +
      '<select name="medium" required>' +
      '<option value="Hindi"' + (cm.medium === 'hindi' ? ' selected' : '') + '>Hindi medium</option>' +
      '<option value="English"' + (cm.medium === 'english' ? ' selected' : '') + '>English medium</option>' +
      '</select></label>' +
      '<input name="website" type="text" tabindex="-1" autocomplete="off" class="shc-lead-hp" aria-hidden="true">' +
      '<label class="shc-lead-consent"><input name="consent" type="checkbox" required> ' +
      'Main apni marzi se apna number de raha/rahi hun. Student Help Club mujhe free sample aur ' +
      'assignment ki jaankari WhatsApp par bhej sakta hai. Spam nahi hoga, kabhi bhi STOP bol sakta/sakti hun.</label>' +
      '<button type="submit" class="shc-lead-btn">Free sample bhejo</button>' +
      '<p class="shc-lead-msg" role="status"></p>' +
      '</form></div>';

    if (buy && buy.parentNode) {
      buy.parentNode.insertBefore(wrap, buy.nextSibling);
    } else {
      var main = document.getElementById('main-content');
      if (main) main.appendChild(wrap); else document.body.appendChild(wrap);
    }

    var form = document.getElementById('shc-lead-form');
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var msg = form.querySelector('.shc-lead-msg');
      var btn = form.querySelector('.shc-lead-btn');
      var data = {
        name: form.name.value.trim(),
        whatsapp: form.whatsapp.value.trim(),
        courseCode: form.courseCode.value.trim().toUpperCase(),
        medium: form.medium.value,
        consent: form.consent.checked,
        website: form.website.value,
        sourcePage: window.location.pathname
      };
      if (!data.name || !data.whatsapp || !data.courseCode) {
        msg.textContent = 'Naam, WhatsApp number aur course code teeno bharo.';
        return;
      }
      if (!data.consent) {
        msg.textContent = 'Pehle consent wala box tick karo, tabhi hum WhatsApp par bhej sakte hain.';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Bhej rahe hain...';
      fetch('/api/backend?action=free-sample-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok || !res.j.success) throw new Error((res.j && res.j.error) || 'fail');
          var text = encodeURIComponent(
            'Namaste, mujhe ' + data.courseCode + ' (' + data.medium + ' medium) ka free sample chahiye. Mera naam ' + data.name + ' hai.');
          msg.innerHTML = 'Ho gaya! Ab ek tap me WhatsApp par confirm karo, sample wahi milega: ' +
            '<a href="https://wa.me/' + WHATSAPP + '?text=' + text + '" target="_blank" rel="noopener">WhatsApp par sample maango</a>';
          btn.textContent = 'Request mil gayi';
        })
        .catch(function () {
          btn.disabled = false;
          btn.textContent = 'Free sample bhejo';
          msg.innerHTML = 'Form nahi gaya. Seedha WhatsApp kar do: ' +
            '<a href="https://wa.me/' + WHATSAPP + '" target="_blank" rel="noopener">WhatsApp support</a>';
        });
    });
  }

  function init() { hideExpiredPromo(); buildForm(); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else { init(); }
})();
