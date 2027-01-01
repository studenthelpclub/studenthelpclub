// Builds the guides surface and links it from every page.
// Runs last in the Vercel build, after build.js/seo.js, so it sees the final index.html and can
// add its own sitemap rows after build.js has written sitemap.xml.
//
// What it does, in order:
//   1. writes guides.html (the listing) and guides/<slug>.html (one page per guide)
//   2. puts the guides link into the footer of every root page that has a footer
//   3. adds the guides pages to sitemap.xml
//   4. fills the homepage strip from the same guide list, so the strip and the pages cannot drift
//
// A guide is display data only. What a buyer is charged, and which file they get, comes from the
// guide's own record in pdf_store, read by api/backend.js.
const fs = require('fs');
const path = require('path');

const GUIDES = require('./api/guides-data.js');
const SITE = 'https://www.studenthelpclub.in';
const ROOT = __dirname;
const GUIDES_DIR = path.join(ROOT, 'guides');
const LIST = (Array.isArray(GUIDES) ? GUIDES : []).filter((g) => g && g.code && g.slug);

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const rupees = (n) => '\u20b9' + Number(n || 0);

const NAV = `  <header class="bg-white/90 backdrop-blur-md border-b px-4 sm:px-6 py-4 sticky top-0 z-[1000]">
    <div class="max-w-7xl mx-auto flex items-center justify-between gap-2">
      <a href="/" class="flex items-center gap-2 min-w-0">
        <img src="/shc-logo.jpg" alt="Student Help Club" class="w-10 h-10 rounded-xl border shadow-sm object-cover" onerror="this.style.display='none'">
        <span class="min-w-0">
          <span class="block text-lg sm:text-xl font-black italic uppercase tracking-tighter text-[#d32f2f] leading-none">Student Help Club</span>
          <span class="block text-[8px] font-bold uppercase tracking-[0.18em] text-gray-400 mt-1">Instant Automated Portal (SHC)</span>
        </span>
      </a>
      <nav class="flex items-center gap-2 text-[11px] font-black uppercase tracking-wide">
        <a href="/" class="px-3 py-2 rounded-lg text-slate-600 hover:text-[#d32f2f]">Study PDFs</a>
        <a href="/guides" class="px-3 py-2 rounded-lg bg-[#d32f2f] text-white">Guides</a>
      </nav>
    </div>
  </header>`;

const FOOTER = `  <footer class="bg-[#0c0c0c] text-white/70 text-sm mt-16 rounded-t-[3rem] md:rounded-t-[4rem] border-t-4 border-[#d32f2f]">
    <div class="max-w-7xl mx-auto px-6 md:px-10 py-10 md:py-16 grid grid-cols-2 md:grid-cols-4 gap-6 font-medium">
      <div>
        <p class="text-white font-black mb-3">Student Help Club</p>
        <p class="text-xs leading-relaxed">IGNOU विद्यार्थियों के लिए अध्ययन PDFs और गाइड.</p>
      </div>
      <div class="space-y-2">
        <p class="text-white font-black mb-3">पृष्ठ</p>
        <p><a href="/" class="hover:text-white">होम</a></p>
        <p><a href="/course.html" class="hover:text-white">कोर्सेज़</a></p>
        <p><a href="/guides" class="hover:text-white">Question Bank Guides</a></p>
        <p><a href="/blog.html" class="hover:text-white">ब्लॉग</a></p>
        <p><a href="/about.html" class="hover:text-white">हमारे बारे में</a></p>
      </div>
      <div class="space-y-2">
        <p class="text-white font-black mb-3">सहायता</p>
        <p><a href="/contact.html" class="hover:text-white">संपर्क करें</a></p>
        <p><a href="/refund-policy.html" class="hover:text-white">रिफंड नीति</a></p>
        <p><a href="/privacy-policy.html" class="hover:text-white">गोपनीयता नीति</a></p>
        <p><a href="/terms.html" class="hover:text-white">नियम व शर्तें</a></p>
      </div>
      <div class="space-y-2">
        <p class="text-white font-black mb-3">जुड़ें</p>
        <p><a href="https://t.me/studenthelpclub" target="_blank" rel="noopener noreferrer" class="hover:text-white"><i class="fab fa-telegram mr-1"></i> Telegram</a></p>
        <p><a href="https://www.youtube.com/@vishalhelpclub" target="_blank" rel="noopener noreferrer" class="hover:text-white"><i class="fab fa-youtube mr-1"></i> YouTube</a></p>
      </div>
    </div>
    <p class="text-center text-[10px] text-white/40 pb-6 font-bold">&copy; 2026 Student Help Club</p>
  </footer>`;

function head(opts) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}">
<meta name="robots" content="index, follow">
${opts.keywords ? '<meta name="keywords" content="' + esc(opts.keywords.join(', ')) + '">' : ''}
<link rel="canonical" href="${esc(opts.canonical)}">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(opts.canonical)}">
<script src="https://cdn.tailwindcss.com"></script>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  body { font-family: 'Plus Jakarta Sans', sans-serif; background: #fdfdfd; }
</style>
${(Array.isArray(opts.jsonld) ? opts.jsonld : (opts.jsonld ? [opts.jsonld] : []))
  .map((j) => '<script type="application/ld+json">\n' + JSON.stringify(j) + '\n</script>').join('\n')}
</head>
<body>`;
}

// The cover on a guide's page, in the same dark card the store uses for a subject.
function cover(g) {
  return `<div class="rounded-3xl bg-slate-900 text-white p-6 sm:p-7 shadow-xl">
      <div class="flex items-start justify-between mb-6">
        <span class="text-[9px] font-black uppercase tracking-[0.22em] text-amber-300">Question Bank</span>
        <span class="text-[9px] font-black uppercase tracking-[0.22em] text-white/40">PDF</span>
      </div>
      <p class="text-[10px] font-bold uppercase tracking-[0.22em] text-white/40 mb-3">IGNOU</p>
      <p class="text-2xl font-black italic uppercase tracking-tight leading-none">${esc(g.subject)}</p>
      <p class="text-[12px] font-bold text-white/70 mt-2">${esc(g.subjectName)}</p>
      <div class="mt-8 pt-4 border-t border-white/10 text-[10px] font-bold text-white/50 space-y-1">
        <p>${esc(g.medium)} Medium</p>
      </div>
      <div class="mt-4 flex items-center justify-between text-[8px] font-black uppercase tracking-[0.18em] text-white/30">
        <span>eGyanKosh Sourced</span><span>PDF</span>
      </div>
    </div>`;
}

// A guide is on sale only when its own record in pdf_store carries a live file. Until the four
// activation checks have been run against the live till, the page shows the guide and its price
// but the button cannot be pressed at all: no bag, no order, no payment.
function buyBlock(g) {
  const onSale = g.onSale === true;
  const button = onSale
    ? `<button type="button" id="guideBuyBtn" onclick="addGuideToBag()" class="px-6 py-3 rounded-xl bg-[#d32f2f] text-white text-[12px] font-black uppercase tracking-wider shadow-[0_4px_0_#8e1b1b] active:translate-y-[2px] active:shadow-[0_2px_0_#8e1b1b]">Buy Guide ${rupees(g.price)}</button>`
    : `<button type="button" id="guideBuyBtn" disabled aria-disabled="true" class="px-6 py-3 rounded-xl bg-gray-200 text-gray-500 text-[12px] font-black uppercase tracking-wider cursor-not-allowed">Buy Guide ${rupees(g.price)}</button>`;
  const note = onSale
    ? '<p id="guideBuyNote" class="hidden text-[11px] font-bold text-[#b71c1c] mt-3"></p>'
    : `<p id="guideBuyNote" class="text-[11px] font-bold text-[#b71c1c] mt-3">This guide is not on sale yet. Its download is still being set up, so nothing can be paid for it today.</p>`;
  return `<div class="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p class="text-3xl font-black text-[#b71c1c] leading-none">${rupees(g.price)}</p>
          <p class="text-[11px] font-bold text-gray-500 mt-2">${onSale ? 'Instant PDF download after payment' : 'Coming soon'}</p>
        </div>
        ${button}
      </div>
      ${note}
      <p class="text-[11px] font-bold text-gray-500 mt-4">This is the guide, not the Rs 25 solved assignment.</p>
    </div>`;
}

function detailPage(g) {
  const canonical = SITE + '/guides/' + g.slug;
  // Search results cut the title at about 60 characters, so the code leads and nothing that
  // matters falls off the end. The description runs 150 to 160 and carries the facts a student
  // is looking for: medium, units, how many past questions, and the price.
  const title = g.subject + ' Question Bank ' + g.medium + ' Medium: ' + g.questionCount + ' IGNOU Questions';
  const description = g.subject + ' question bank in ' + g.medium + ' Medium: ' + g.chapters.length + ' units, ' + g.questionCount + ' questions from 10 IGNOU question papers, each with an answer and the unit paragraph behind it. ' + rupees(g.price) + ' PDF.';
  const product = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: g.bookTitle + ' question bank (' + g.medium + ' medium)',
    description: description,
    brand: { '@type': 'Brand', name: 'Student Help Club' },
    offers: { '@type': 'Offer', price: String(g.price), priceCurrency: 'INR', availability: 'https://schema.org/InStock', url: canonical },
    url: canonical
  };
  const course = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: g.subject + ' ' + g.subjectName + ' question bank (' + g.medium + ' medium)',
    description: description,
    inLanguage: 'hi',
    courseCode: g.subject,
    provider: { '@type': 'Organization', name: 'Student Help Club', url: SITE },
    offers: { '@type': 'Offer', price: String(g.price), priceCurrency: 'INR', availability: 'https://schema.org/InStock', url: canonical },
    hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online', courseWorkload: 'PT2H' }
  };
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: g.faqs.map((f) => ({ '@type': 'Question', name: f[0], acceptedAnswer: { '@type': 'Answer', text: f[1] } }))
  };
  const chapterRows = g.chapters.map((c, i) =>
    `<tr class="border-t border-gray-100">
          <td class="py-2.5 pr-3 text-[11px] font-black text-gray-400 align-top">${i + 1}</td>
          <td class="py-2.5 pr-3 text-[12px] font-bold text-slate-800 align-top">${esc(c[0])}<span class="block text-[11px] font-semibold text-gray-500">${esc(c[1])}</span></td>
          <td class="py-2.5 text-right text-[12px] font-black text-slate-900 whitespace-nowrap align-top">${c[2]}</td>
        </tr>`).join('');
  const examRows = g.exam.map((r) => `<tr class="border-t border-gray-100"><td class="py-2.5 pr-4 text-[11px] font-black uppercase tracking-wide text-gray-500 align-top">${esc(r[0])}</td><td class="py-2.5 text-[12px] font-bold text-slate-800">${esc(r[1])}</td></tr>`).join('');
  const faqBlocks = g.faqs.map((f) => `
      <div class="border-t border-gray-100 pt-4">
        <h3 class="text-[12px] font-black text-slate-900 mb-1.5">${esc(f[0])}</h3>
        <p class="text-[12px] font-semibold text-gray-600 leading-relaxed">${esc(f[1])}</p>
      </div>`).join('');
  return head({ title, description, canonical, keywords: g.keywords, jsonld: [product, course, faq] }) + `
${NAV}
<main class="max-w-6xl mx-auto px-4 py-6 sm:py-8">
  <p class="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 mb-5">
    <a href="/" class="hover:text-[#d32f2f]">Home</a> / <a href="/guides" class="hover:text-[#d32f2f]">Guides</a> / ${esc(g.subject)}
  </p>
  <div class="grid md:grid-cols-[300px_1fr] gap-6 sm:gap-8 items-start">
    <div class="max-w-[300px] w-full">${cover(g)}</div>
    <div>
      <div class="flex flex-wrap gap-2 mb-4">
        <span class="text-[9px] font-black uppercase tracking-[0.12em] bg-slate-900 text-white px-3 py-1.5 rounded-lg">Question bank</span>
        <span class="text-[9px] font-black uppercase tracking-[0.12em] bg-gray-100 text-gray-600 px-3 py-1.5 rounded-lg">${esc(g.medium)} Medium</span>
        <span class="text-[9px] font-black uppercase tracking-[0.12em] bg-gray-100 text-gray-600 px-3 py-1.5 rounded-lg">${g.pageCount} pages</span>
      </div>
      <h1 class="text-2xl sm:text-4xl font-black italic uppercase tracking-tight text-slate-900 leading-none mb-3">${esc(g.title)} (${esc(g.medium)} Medium)</h1>
      <p class="text-[13px] font-bold text-gray-500 mb-6">${g.chapters.length} chapters, one per IGNOU unit &middot; ${g.questionCount} questions from 10 IGNOU question papers &middot; an answer and the unit paragraph behind it for each question.</p>
      ${buyBlock(g)}
    </div>
  </div>

  <section class="mt-10 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-3">What this book is</h2>
    <p class="text-[13px] font-semibold text-gray-600 leading-relaxed mb-3">A ${g.pageCount}-page Hindi question bank for ${esc(g.bookTitle)}, the ${esc(g.programme)}. It has ${g.chapters.length} chapters, one for each IGNOU unit from 1 to ${g.chapters.length}. Every chapter carries a summary of that unit in plain Hindi, the key points to revise, and MCQs for the unit.</p>
    <p class="text-[13px] font-semibold text-gray-600 leading-relaxed mb-3">Every question comes with its answer, and the answer points to the paragraph of the unit it was taken from, so you can check it against the unit text instead of taking it on trust. ${g.questionCount} questions were counted across the ten sessions below; a question that repeats appears once with all its sessions listed, so the book holds fewer questions than that count.</p>
    <p class="text-[13px] font-semibold text-gray-600 leading-relaxed">Sessions covered: ${g.sessions.join(', ')}.</p>
  </section>

  <section class="mt-8 max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-5">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-2">The answers are model answers, not official ones</h2>
    <p class="text-[12px] font-semibold text-gray-700 leading-relaxed">IGNOU does not publish official answers to these questions. The answers in this book are Student Help Club model answers written from the unit text. Questions whose answer could not be pinned to the unit text were removed rather than guessed, which is why the book does not claim to hold every question ever asked.</p>
  </section>

  <section class="mt-8 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-2">How this differs from the Rs 25 solved assignment</h2>
    <p class="text-[13px] font-semibold text-gray-600 leading-relaxed mb-2">The Rs 25 PDF on this site is the TMA answer set for the current session: the assignment you write and submit, which changes every session. This book is for the objective exam. It contains no TMA answers and it is not tied to a session.</p>
    <p class="text-[13px] font-semibold text-gray-600 leading-relaxed">If you are looking for the assignment answers, <a class="text-[#b71c1c] underline" href="/?search=${encodeURIComponent(g.subject)}">search ${esc(g.subject)} on the store</a>. If you are preparing for the 50-mark objective paper, this is the book.</p>
  </section>

  <section class="mt-8 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-3">The exam it is built for</h2>
    <table class="w-full text-left">
      <tbody>${examRows}</tbody>
    </table>
  </section>

  <section class="mt-8 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-1">The ${g.chapters.length} chapters</h2>
    <p class="text-[11px] font-bold text-gray-500 mb-3">In book order, with the number of questions each unit carries across the ten sessions.</p>
    <table class="w-full text-left">
      <thead><tr><th class="text-[9px] font-black uppercase tracking-wider text-gray-400 pb-2">#</th><th class="text-[9px] font-black uppercase tracking-wider text-gray-400 pb-2">Unit</th><th class="text-[9px] font-black uppercase tracking-wider text-gray-400 pb-2 text-right">Questions</th></tr></thead>
      <tbody>${chapterRows}</tbody>
    </table>
    <p class="text-[11px] font-bold text-gray-500 mt-3">Where the paper concentrates: unit 9 carries the most questions at 45, then unit 6 at 42, then units 2 and 3 at 41 each. Unit 12 carries the fewest at 25. If you have one evening, spend it on units 9, 6, 2 and 3.</p>
  </section>

  <section class="mt-8 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-3">How to use it for an objective paper</h2>
    <ol class="list-decimal pl-5 space-y-2 text-[12px] font-semibold text-gray-600 leading-relaxed">
      <li>Read the unit summary and the key points first, so the vocabulary of the unit is familiar before you meet a question.</li>
      <li>Attempt the MCQs for that unit closed-book, one unit at a time. Fifty questions in two hours is a fast paper; practice at that speed.</li>
      <li>Mark against the given answer, then read the unit paragraph it points to. The paragraph is the point of the book: it tells you why the answer is right, in the course's own words.</li>
      <li>Keep a list of the paragraphs you had to re-read. Those are your weak units, not the ones you scored badly on by accident.</li>
      <li>Work the heavier units first - 9, 6, 2 and 3 carry the most questions in the papers this book covers.</li>
      <li>In the last week, re-attempt only the questions you got wrong, then read the exam format above once more so nothing about the OMR sheet surprises you on the day.</li>
    </ol>
  </section>

  <section class="mt-8 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-2">What is not in it</h2>
    <ul class="list-disc pl-5 space-y-1.5 text-[12px] font-semibold text-gray-600">
      <li>No TMA assignment answers. Those change every session, and the Rs 25 assignment PDF is where they live.</li>
      <li>No full old question papers. It contains questions taken from them, not the papers themselves.</li>
      <li>Not a replacement for the self-study material. It is a revision and practice book for the objective paper.</li>
    </ul>
  </section>

  <section class="mt-8 max-w-3xl">
    <h2 class="text-[13px] font-black uppercase tracking-[0.18em] text-slate-900 mb-4">Questions people ask before buying</h2>
    <div class="space-y-4">${faqBlocks}
    </div>
  </section>

  <p class="text-[10px] font-bold text-gray-400 mt-8">Independent study material. Not affiliated with IGNOU. The answers are Student Help Club model answers, not official IGNOU answers, and no marks or result is guaranteed.</p>
</main>
${FOOTER}
<script>
  // The guide goes into the same bag the store already uses, then the buyer lands on the store
  // with that bag open. Nothing here decides a price or a file: the till does.
  var GUIDE_CODE = ${JSON.stringify(g.code)};
  var BUY_LABEL = ${JSON.stringify('Buy Guide ' + rupees(g.price))};
  async function addGuideToBag() {
    var btn = document.getElementById('guideBuyBtn');
    var note = document.getElementById('guideBuyNote');
    function say(msg) { if (note) { note.textContent = msg; note.classList.remove('hidden'); } }
    if (btn) { btn.disabled = true; btn.textContent = 'Checking...'; }
    // Ask the till the same question the checkout will ask, before the buyer is sent anywhere.
    // A guide whose file is not in the store yet is refused here, so nobody pays for a file we
    // cannot deliver and no order is created.
    try {
      var res = await fetch('/api/backend?action=verify-cart-amount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemIds: [GUIDE_CODE] })
      });
      if (!res.ok) {
        var why = {};
        try { why = await res.json(); } catch (e) {}
        say((why && why.error) || 'Yeh guide abhi order nahi ho sakti. WhatsApp par message karein.');
        if (btn) { btn.disabled = false; btn.textContent = BUY_LABEL; }
        return;
      }
    } catch (e) {
      say('Network issue. Dobara try karein.');
      if (btn) { btn.disabled = false; btn.textContent = BUY_LABEL; }
      return;
    }
    // No session: a guide is the same book next year, so it is never sold against an exam session.
    var item = { id: GUIDE_CODE, subjectCode: ${JSON.stringify(g.title)}, medium: ${JSON.stringify(g.medium + ' Medium')}, mode: 'Guide', price: ${Number(g.price) || 0} };
    var bag = [];
    try { bag = JSON.parse(localStorage.getItem('shc_cart_v2') || '[]'); } catch (e) { bag = []; }
    if (!Array.isArray(bag)) bag = [];
    bag = bag.filter(function (c) { return c && String(c.id || '').toUpperCase() !== String(item.id).toUpperCase(); });
    bag.push(item);
    try { localStorage.setItem('shc_cart_v2', JSON.stringify(bag)); } catch (e) {}
    window.location.href = '/?bag=1';
  }
</script>
</body>
</html>
`;
}

// Free original study guides already published on the site. Discovered from the root article
// files at build time so every published guide is listed, not a hand-picked subset: a reviewer
// (and a student) landing on /guides or the homepage sees the full editorial library.
const FEATURED_FREE = [
  ['ignou-assignment-front-page-format', 'Assignment front page format'],
  ['ignou-assignment-submission-checklist', 'Assignment submission checklist'],
  ['ignou-assignment-writing-in-your-own-words', 'Writing answers in your own words'],
  ['ignou-study-timetable-for-working-students', 'Study timetable for working students'],
  ['ignou-term-end-exam-preparation-plan', 'Term-end exam preparation plan'],
  ['ignou-exam-form-basics', 'Exam form basics: what to check before submitting'],
  ['ignou-note-making-methods', 'Note-making methods from IGNOU material'],
  ['ignou-first-semester-tips-for-new-students', 'First semester tips for new students'],
  ['ignou-re-evaluation-basics', 'Re-evaluation basics'],
];
function discoverFreeGuides() {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(ROOT); } catch (e) { return out; }
  for (const f of files) {
    if (!/^(ignou-|assignment-)[a-z0-9-]+\.html$/i.test(f)) continue;
    if (/assignment-(english|hindi)/i.test(f)) continue;
    let html = '';
    try { html = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { continue; }
    if (/name="robots"[^>]*noindex/i.test(html)) continue;
    const slug = f.replace(/\.html$/i, '');
    let label = '';
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = html.match(/<title>([\s\S]*?)<\/title>/i);
    label = ((h1 && h1[1]) || (title && title[1]) || slug)
      .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
      .replace(/\s*[|–-]\s*Student Help Club.*$/i, '').trim();
    if (label.length > 90) label = label.slice(0, 87).trim() + '…';
    let cat = 'Study skills';
    if (/assignment|front-page|handwriting|plagiarism|long-answers|introduction|submit|checklist|apne-shabdon/i.test(slug)) cat = 'Assignment writing';
    else if (/exam|re-evaluation|reappear|backlog|previous-year|question-paper|last-week|stress/i.test(slug)) cat = 'Exams';
    else if (/admission|registration|re-registration|result|date|form|fee|id-card|study-centre|regional/i.test(slug)) cat = 'Admission, dates and student services';
    out.push({ slug, label: label || slug, cat });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
let DISCOVERED_FREE = [];
try { DISCOVERED_FREE = discoverFreeGuides(); } catch (e) { console.warn('guides: discover failed: ' + (e && e.message)); }
function freeGuidesSection() {
  const cats = ['Assignment writing', 'Study skills', 'Exams', 'Admission, dates and student services'];
  const groups = cats.map((name) => {
    const items = DISCOVERED_FREE.filter((g) => g.cat === name);
    if (!items.length) return '';
    return `
    <section class="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 class="text-sm font-black uppercase text-slate-800 mb-3">${esc(name)} (${items.length})</h3>
      <ul class="space-y-2 text-[13px] font-bold text-slate-600 leading-snug">
        ${items.map((g) => `<li><a class="hover:text-[#d32f2f]" href="/${esc(g.slug)}">${esc(g.label)}</a></li>`).join('')}
      </ul>
    </section>`;
  }).join('');
  return `
  <section class="mt-12" data-shc-free-guides="1">
    <h2 class="text-2xl sm:text-3xl font-black italic uppercase tracking-tight text-slate-900 mb-3">Free study guides (${DISCOVERED_FREE.length})</h2>
    <p class="text-[13px] font-bold text-gray-500 max-w-2xl leading-relaxed mb-6">Student Help Club also publishes free, original guidance for IGNOU students: how to plan study around a job, write assignments in your own words, prepare for term-end exams and check official dates and rules. These guides are written for distance learners studying on their own, are free to read without an account, and are separate from the paid study PDFs. For official notices, dates and submission rules, always check IGNOU directly.</p>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">${groups}
    </div>
    <p class="text-[11px] font-bold text-gray-400 mt-6">More articles are on the <a class="text-[#b71c1c]" href="/blog">blog</a>. About the site and who runs it: <a class="text-[#b71c1c]" href="/about">About Student Help Club</a>.</p>
  </section>`;
}
function freeGuidesStrip() {
  const cards = FEATURED_FREE.map(([slug, label]) => `
      <li class="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"><a class="text-[13px] font-black text-slate-700 leading-snug hover:text-[#d32f2f]" href="/${slug}">${esc(label)}</a><p class="text-[10px] font-bold text-gray-400 mt-1 uppercase tracking-wider">Free guide · no account needed</p></li>`).join('');
  return `
<section data-shc-free-guides-home="1" style="max-width:72rem;margin:0 auto;padding:2.5rem 1rem">
  <h2 style="font-size:1.6rem;font-weight:900;font-style:italic;text-transform:uppercase;letter-spacing:-.02em;color:#0f172a;margin:0 0 .5rem">Free IGNOU study guides</h2>
  <p style="font-size:13px;font-weight:700;color:#64748b;max-width:42rem;line-height:1.7;margin:0 0 1.25rem">Alongside the study PDFs, Student Help Club publishes ${DISCOVERED_FREE.length} free, original guides for distance learners: assignment writing, study planning around a job, exam preparation and student-service basics. Read them free, without an account, and always confirm dates and rules on the official IGNOU website.</p>
  <ul style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem;list-style:none;margin:0;padding:0">${cards}
  </ul>
  <p style="margin:1.25rem 0 0"><a href="/guides" style="display:inline-block;background:#d32f2f;color:#fff;font-weight:900;text-transform:uppercase;font-size:11px;letter-spacing:.08em;padding:.8rem 1.2rem;border-radius:.8rem;text-decoration:none">See all free guides</a> <a href="/blog" style="display:inline-block;border:1px solid #e5e7eb;color:#0f172a;font-weight:900;text-transform:uppercase;font-size:11px;letter-spacing:.08em;padding:.8rem 1.2rem;border-radius:.8rem;text-decoration:none;margin-left:.5rem">Read the blog</a></p>
</section>`;
}
function injectBeforeFooter(html, marker, block) {
  if (html.includes(marker)) return html;
  const idx = html.search(/<footer[\s>]/i);
  if (idx !== -1) return html.slice(0, idx) + block + '\n' + html.slice(idx);
  return html.replace(/<\/body>/i, block + '\n</body>');
}
// Related-links blocks go inside <main>, like hub-links/dedupe blocks: content
// placed between </main> and <footer> on product/article pages did not show
// up in live page checks, while in-main blocks do.
function injectInMain(html, marker, block) {
  if (html.includes(marker)) return html;
  const main = html.lastIndexOf('</main>');
  if (main !== -1) return html.slice(0, main) + block + '\n' + html.slice(main);
  return injectBeforeFooter(html, marker, block);
}
const RELATED_FREE = `
<section data-shc-related-free="1" style="max-width:72rem;margin:0 auto;padding:2rem 1rem">
  <h2 style="font-size:1.25rem;font-weight:900;color:#0f172a;margin:0 0 .5rem">Free guides to write it in your own words</h2>
  <p style="font-size:13px;font-weight:600;color:#64748b;line-height:1.7;margin:0 0 1rem">This PDF is study and reference material. These free Student Help Club guides explain how to plan, write and submit your own assignment:</p>
  <ul style="font-size:13px;font-weight:700;color:#334155;line-height:2;margin:0;padding-left:1.1rem">
    <li><a href="/ignou-assignment-writing-in-your-own-words">Writing answers in your own words</a></li>
    <li><a href="/ignou-assignment-front-page-format">Assignment front page format</a></li>
    <li><a href="/ignou-assignment-submission-checklist">Assignment submission checklist</a></li>
    <li><a href="/guides">All free study guides</a></li>
  </ul>
</section>`;

function listingPage() {
  const canonical = SITE + '/guides';
  const title = 'IGNOU Question Bank Guides: Unit-wise MCQ and Past Papers';
  const description = 'IGNOU question bank guides: one chapter per unit, 485 past questions for ' + (LIST[0] ? LIST[0].subject : 'BEVAE-181') + ', each with an answer and the unit paragraph behind it. ' + rupees(LIST[0] ? LIST[0].price : 60) + ' download.';
  const keywords = ['IGNOU question bank', 'IGNOU previous year question paper', 'IGNOU objective questions MCQ', 'IGNOU question bank guide', 'पर्यावरण अध्ययन question bank', 'BEVAE-181 question bank'];
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Question Bank Guides',
    url: canonical,
    description: description
  };
  const cards = LIST.map((g) => `
      <article class="subject-card rounded-2xl border border-gray-200 bg-white p-4 shadow-sm flex flex-col">
        <div class="flex items-start justify-between mb-2">
          <span class="text-[8px] font-black uppercase tracking-[0.12em] bg-slate-900 text-white px-2 py-1 rounded-md">Guide</span>
          <span class="text-base font-black text-[#b71c1c]">${rupees(g.price)}</span>
        </div>
        <h2 class="text-sm font-black uppercase text-slate-800 leading-tight">${esc(g.subject)} Question Bank</h2>
        <p class="text-[10px] font-bold text-gray-500 mt-1 mb-2">${esc(g.subjectName)} &middot; ${esc(g.medium)} Medium &middot; ${g.chapters.length} units &middot; ${g.questionCount} past questions</p>
        <div class="flex flex-wrap gap-1.5 mb-2">
          <span class="text-[8px] font-black uppercase tracking-[0.1em] bg-gray-100 text-gray-600 px-2 py-1 rounded-md">${esc(g.medium)} Medium</span>
          <span class="text-[8px] font-black uppercase tracking-[0.1em] bg-gray-100 text-gray-600 px-2 py-1 rounded-md">Question Bank</span>
        </div>
        <p class="text-[11px] font-bold text-gray-500 leading-snug mb-3">${g.pageCount} pages, one chapter per unit, ${g.questionCount} questions from 10 IGNOU papers, each with an answer and the unit paragraph it comes from. Not the Rs 25 solved assignment.</p>
        <div class="mt-auto flex items-center gap-2">
          <a href="/guides/${esc(g.slug)}" class="px-3 py-2 rounded-lg border border-gray-200 text-[10px] font-black uppercase tracking-wider text-slate-600">Details</a>
          <a href="/guides/${esc(g.slug)}" class="flex-1 text-center px-3 py-2 rounded-lg bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider">View Guide</a>
        </div>
      </article>`).join('');
  return head({ title, description, canonical, keywords, jsonld }) + `
${NAV}
<main class="max-w-6xl mx-auto px-4 py-6 sm:py-8">
  <p class="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400 mb-5"><a href="/" class="hover:text-[#d32f2f]">Home</a> / Guides</p>
  <section class="rounded-[2.5rem] bg-gradient-to-br from-[#d32f2f] to-[#a81d1d] text-white p-7 sm:p-10 mb-8">
    <p class="text-[9px] font-black uppercase tracking-[0.3em] text-amber-300 mb-3">Question Bank Guides</p>
    <h1 class="text-3xl sm:text-5xl font-black italic uppercase tracking-tight leading-none mb-3">Chapter-wise question banks</h1>
    <p class="text-[12px] sm:text-[13px] font-bold text-white/70 max-w-xl leading-relaxed">One chapter per unit: a summary of the unit, the key points to revise, and MCQs from past question papers with an answer and the unit paragraph behind it. ${rupees(60)}, instant download.</p>
  </section>
  <div class="flex items-center justify-between mb-4">
    <p class="text-[11px] font-bold text-gray-500">${LIST.length} guide${LIST.length === 1 ? '' : 's'}</p>
    <span class="text-[9px] font-black uppercase tracking-[0.12em] bg-red-50 text-[#b71c1c] px-3 py-2 rounded-full">Instant download</span>
  </div>
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">${cards}
  </div>
  ${freeGuidesSection()}
  <p class="text-[10px] font-bold text-gray-400 mt-8">Guides live on their own pages and never inside the assignment grid.</p>
</main>
${FOOTER}
</body>
</html>
`;
}

function writeFile(p, content) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  return content.length;
}

// 1. The guides pages themselves.
let written = 0;
written += writeFile(path.join(ROOT, 'guides.html'), listingPage());
LIST.forEach((g) => { written += writeFile(path.join(GUIDES_DIR, g.slug + '.html'), detailPage(g)); });

// 1b. A guides link in the page's own header navigation, not only in the footer.
// The site has three header shapes: the store pages carry a dark "Store" pill, the article pages
// carry a .navlinks row, and the homepage carries its own nav with the login button. Each gets a
// link built from that header's own classes, so it sits in the row instead of on top of it.
const STORE_PILL = /<a\s+href="[^"]*"\s+class="bg-slate-900[^"]*"[^>]*>[\s\S]*?<\/a>/i;
function headerLink(html) {
  // Store pages use <header>; the article pages use <nav class="top"> with a .navlinks row. A
  // page can have both, so each shape is tried in turn and the first one that fits is used.
  const blocks = [];
  const hm = html.match(/<header[\s\S]*?<\/header>/i);
  if (hm) blocks.push(hm[0]);
  const nm = html.match(/<nav class="top"[\s\S]*?<\/nav>/i);
  if (nm) blocks.push(nm[0]);
  if (!blocks.length) {
    // No header and no nav row at all (the legal pages and all-courses). A slim bar above the
    // content carries the link inside the page rather than only in the footer.
    const bar = '<div style="background:#fff;border-bottom:1px solid #e5e7eb;padding:10px 16px;font:800 11px/1.4 system-ui;letter-spacing:.08em;text-transform:uppercase"><a href="/guides" style="color:#b71c1c;text-decoration:none">Question Bank Guides</a><span style="color:#cbd5e1;padding:0 8px">/</span><a href="/" style="color:#0f172a;text-decoration:none">Store</a></div>';
    return { html: html.replace(/<body([^>]*)>/i, '<body$1>' + bar), how: 'bar' };
  }
  for (const block of blocks) {
  if (/href="\/guides"/.test(block)) return { html, how: 'already' };
  // Store pages: a red pill next to the dark Store pill.
  const pill = block.match(STORE_PILL);
  if (pill) {
    const link = '<a href="/guides" class="bg-[#d32f2f] text-white px-4 py-2.5 rounded-xl font-black uppercase text-[9px] tracking-widest hover:bg-slate-900 transition flex items-center gap-2"><i class="fas fa-book-open"></i> Guides</a>';
    return { html: html.replace(block, block.replace(pill[0], link + pill[0])), how: 'pill' };
  }
  // The homepage: a red pill before the login button.
  const login = block.match(/<button[^>]*id="headerAuthBtn"[^>]*>/i);
  if (login) {
    const link = '<a href="/guides" class="bg-[#d32f2f] text-white px-3.5 sm:px-4 py-2.5 rounded-xl font-black uppercase text-[9px] tracking-widest hover:bg-slate-900 transition flex items-center gap-2"><i class="fas fa-book-open"></i> Guides</a>\n      ';
    return { html: html.replace(block, block.replace(login[0], link + login[0])), how: 'home' };
  }
  // Article pages: the plain text row of nav links.
  const navlinks = block.match(/<div class="navlinks">/i);
  if (navlinks) {
    // These rows already carried a link called "Guides" that points at the blog. Next to
    // "Question Bank Guides" that reads as two guide links, so the old one is renamed to what it
    // actually is.
    const renamed = block.replace(/(<a\b[^>]*href="\/?blog(?:\.html)?"[^>]*>)Guides(<\/a>)/i, '$1Blog$2');
    return { html: html.replace(block, renamed.replace(navlinks[0], navlinks[0] + '<a href="/guides">Question Bank Guides</a>')), how: 'navlinks' };
  }
  }
  return { html, how: 'none' };
}

// Pages where a guides link does not belong: the app pages and the error pages.
const NO_BAR = /^(dashboard|login|vishal|404|maintenance|blog-template|google[0-9a-z]+)\.html$/i;

// 2. A guides link in the footer of every root page that has one.
// The link copies the classes of the page's own footer link, so it inherits that page's styling
// instead of inventing a new one. Pages with no footer are left alone.
const SKIP = new Set(['guides.html', 'blog-template.html', '404.html']);
let linked = 0;
let noFooter = 0;
let headerLinked = 0;
let noHeader = 0;
for (const f of fs.readdirSync(ROOT)) {
  if (!f.endsWith('.html') || SKIP.has(f)) continue;
  const p = path.join(ROOT, f);
  let html;
  try { html = fs.readFileSync(p, 'utf8'); } catch (e) { continue; }
  if (/href="\/?guides"/.test(html)) { linked++; continue; }
  const headRes = headerLink(html);
  let htmlLinkedThisPage = false;
  if (headRes.how === 'pill' || headRes.how === 'home' || headRes.how === 'navlinks' || headRes.how === 'bar') {
    html = headRes.html;
    headerLinked++;
    htmlLinkedThisPage = true;
  } else if (headRes.how === 'none') {
    noHeader++;
  }
  // A page whose header carried none of the known nav shapes still gets the bar, unless it is an
  // app or error page where a shop link does not belong.
  if (!htmlLinkedThisPage && !NO_BAR.test(f)) {
    const bar = '<div style="background:#fff;border-bottom:1px solid #e5e7eb;padding:10px 16px;font:800 11px/1.4 system-ui;letter-spacing:.08em;text-transform:uppercase"><a href="/guides" style="color:#b71c1c;text-decoration:none">Question Bank Guides</a><span style="color:#cbd5e1;padding:0 8px">/</span><a href="/" style="color:#0f172a;text-decoration:none">Store</a></div>';
    html = html.replace(/<body([^>]*)>/i, '<body$1>' + bar);
    headerLinked++;
    htmlLinkedThisPage = true;
  }
  const footerMatch = html.match(/<footer[\s\S]*?<\/footer>/i);
  if (!footerMatch) {
    noFooter++;
    // A page with neither a header nav nor a footer (all-courses is the only one) still gets a
    // link, as a plain bar above the content and a line at the end. Nothing else on the page is
    // touched.
    {
      const line = '<p style="text-align:center;padding:26px 16px;font:800 11px/1.4 system-ui;letter-spacing:.08em;text-transform:uppercase"><a href="/guides" style="color:#b71c1c;text-decoration:none">Question Bank Guides</a></p>';
      fs.writeFileSync(p, html.replace(/<\/body>/i, line + '</body>'));
      linked++;
      continue;
    }
  }
  const footer = footerMatch[0];
  // Prefer the page's own link to the blog, so the guides link sits next to it. Pages written
  // before the clean URLs point at /blog instead of /blog.html, and a few footers carry no blog
  // link at all; for those the link follows the footer's first link, with that link's classes.
  const blogMatch = footer.match(/<a\b[^>]*href="\/?blog(?:\.html)?"[^>]*>[\s\S]*?<\/a>/i)
    || footer.match(/<a\b[^>]*href="[^"]*"[^>]*>[\s\S]*?<\/a>/i);
  if (!blogMatch) { noFooter++; continue; }
  const anchor = blogMatch[0];
  const cls = (anchor.match(/class="([^"]*)"/i) || [null, ''])[1];
  const link = '<a href="/guides"' + (cls ? ' class="' + cls + '"' : '') + '>Question Bank Guides</a>';
  const start = footer.indexOf(anchor);
  const end = start + anchor.length;
  const before = footer.slice(0, start);
  const after = footer.slice(end);
  const wrappedInP = /<p>\s*$/.test(before) && /^\s*<\/p>/.test(after);
  const insert = wrappedInP ? '<p>' + link + '</p>' : link;
  const newFooter = wrappedInP
    ? before + anchor + '</p>' + insert + after.replace(/^\s*<\/p>/, '')
    : before + anchor + insert + after;
  fs.writeFileSync(p, html.replace(footer, newFooter));
  linked++;
}

// 3. The guides pages in the sitemap. build.js writes sitemap.xml from the root pages, and it
// does not look inside subfolders, so the guide pages are added here.
try {
  const smPath = path.join(ROOT, 'sitemap.xml');
  let sm = fs.readFileSync(smPath, 'utf8');
  const urls = [SITE + '/guides'].concat(LIST.map((g) => SITE + '/guides/' + g.slug));
  const add = urls.filter((u) => sm.indexOf('<loc>' + u + '</loc>') === -1)
    .map((u) => '  <url>\n    <loc>' + u + '</loc>\n  </url>\n').join('');
  if (add) {
    sm = sm.replace('</urlset>', add + '</urlset>');
    fs.writeFileSync(smPath, sm);
  }
} catch (e) {
  console.warn('guides: sitemap not updated: ' + (e && e.message));
}

// 4. The homepage strip, from the same list the pages are built from.
try {
  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  const data = LIST.map((g) => ({
    code: g.subject,
    title: g.title,
    meta: g.subjectName + ' \u00b7 ' + g.medium + ' Medium \u00b7 ' + g.questionCount + ' questions',
    price: Number(g.price) || 0,
    href: '/guides/' + g.slug
  }));
  const replacement = 'const SHC_GUIDES = ' + JSON.stringify(data) + ';';
  const next = html.replace(/const SHC_GUIDES = \[[\s\S]*?\];/, replacement);
  if (next !== html) fs.writeFileSync(indexPath, next);
} catch (e) {
  console.warn('guides: homepage strip not filled: ' + (e && e.message));
}


// 5. Editorial surface: homepage free-guides section, About editorial policy, Contact details,
//    related free guides on product and article pages. Body only; titles/meta untouched.
try {
  const edit = (file, marker, block, inMain) => {
    const p = path.join(ROOT, file);
    if (!fs.existsSync(p)) return 0;
    const html = fs.readFileSync(p, 'utf8');
    const next = inMain ? injectInMain(html, marker, block) : injectBeforeFooter(html, marker, block);
    if (next !== html) { fs.writeFileSync(p, next); return 1; }
    return 0;
  };
  let editorial = 0;
  editorial += edit('index.html', 'data-shc-free-guides-home', freeGuidesStrip());
  editorial += edit('about.html', 'data-shc-editorial', `
<section data-shc-editorial="1" style="max-width:72rem;margin:0 auto;padding:2rem 1rem">
  <h2 style="font-size:1.4rem;font-weight:900;color:#0f172a;margin:0 0 .75rem">Our free guides and how we write them</h2>
  <p style="font-size:14px;line-height:1.8;color:#334155">Student Help Club publishes ${DISCOVERED_FREE.length} free study guides for IGNOU distance learners, covering assignment writing, study skills, exam preparation and student-service basics. The guides are written by the Student Help Club team in Delhi for students who study on their own, often alongside a job and family. They explain processes, checklists and study methods in plain language; they are not copied from IGNOU material and they do not reproduce paid PDF content.</p>
  <p style="font-size:14px;line-height:1.8;color:#334155">Where a guide mentions dates, fees, submission routes or rules, it points readers to the official IGNOU website and their study or regional centre, because those details change by session and programme. If you spot an error in a guide, email <a href="mailto:support@studenthelpclub.in">support@studenthelpclub.in</a> and we will check and correct it; corrections are also noted on our updates page.</p>
  <p style="font-size:14px;line-height:1.8;color:#334155">Start with the <a href="/guides">free study guides index</a> or the <a href="/blog">blog</a>. The paid study PDFs are separate reference material and are never a substitute for your own answers.</p>
</section>`);
  editorial += edit('contact.html', 'data-shc-contact-details', `
<section data-shc-contact-details="1" style="max-width:72rem;margin:0 auto;padding:2rem 1rem">
  <h2 style="font-size:1.4rem;font-weight:900;color:#0f172a;margin:0 0 .75rem">Support details</h2>
  <p style="font-size:14px;line-height:1.8;color:#334155">Student Help Club is run by Vishal Kumar from Delhi, India. Email: <a href="mailto:support@studenthelpclub.in">support@studenthelpclub.in</a>. Support hours: Monday to Saturday, 9 AM to 8 PM IST; Sunday, support only for order problems. Include your course code, academic session and medium so we can help faster. Never send passwords, OTPs or card details.</p>
  <p style="font-size:14px;line-height:1.8;color:#334155">Before writing, these free guides answer the most common questions: <a href="/ignou-assignment-submission-checklist">assignment submission checklist</a>, <a href="/ignou-assignment-front-page-format">front page format</a> and <a href="/guides">all free study guides</a>. For official IGNOU notices, dates and rules, check the official IGNOU website or your study centre.</p>
</section>`);
  let related = 0;
  let relatedFailed = 0;
  for (const f of fs.readdirSync(ROOT)) {
    if (!f.endsWith('.html')) continue;
    if (/^[a-z]{2,6}-?\d{2,3}.*-assignment(-english)?\.html$/i.test(f) || /^(ignou-|assignment-)[a-z0-9-]+\.html$/i.test(f)) {
      try { related += edit(f, 'data-shc-related-free', RELATED_FREE, true); }
      catch (e) { relatedFailed++; console.warn('guides: related failed on ' + f + ': ' + (e && e.message)); }
    }
  }
  console.log('guides: editorial blocks on ' + editorial + ' page(s), related free guides on ' + related + ' page(s) (' + relatedFailed + ' failed), ' + DISCOVERED_FREE.length + ' free guides discovered');
} catch (e) {
  console.warn('guides: editorial injection failed: ' + (e && e.message));
}

console.log('guides: ' + LIST.length + ' guide page(s), header link on ' + headerLinked + ' page(s) (' + noHeader + ' without a header), footer link on ' + linked + ' page(s) (' + noFooter + ' without a footer), ' + written + ' bytes written');
