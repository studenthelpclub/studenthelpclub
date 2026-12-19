// Question bank guides, the one place the site's guide pages are written from.
// These are not assignments: a guide has its own code (the subject code plus -QB), its own
// price and its own file, and it never appears in the assignment grid. A guide carries no
// session: an assignment changes every year, a guide stays the same.
// Every fact below comes from the book itself, as read from the PDF. Nothing here is added from
// eGyanKosh or from general knowledge of the course.
// fileId is deliberately not kept here: the till reads the file from the guide's own record in
// pdf_store, so the code, the price and the file a buyer is charged for stay in one place.
module.exports = [
  {
    code: 'BEVAE-181-QB',
    subject: 'BEVAE-181',
    title: 'BEVAE-181 Question Bank Guide',
    subjectName: 'Environmental Studies',
    medium: 'Hindi',
    price: 60,
    slug: 'bevae-181-hindi',
    // On sale because the guide has its own record in pdf_store with its own file, and the
    // activation checks were run against the live till before this was flipped.
    onSale: true,
    pageCount: 93,
    bookTitle: 'BEVAE-181 Paryavaran Adhyayan (Environmental Studies)',
    programme: 'AECC course in BAG, BCOMG and BSCG',
    questionCount: 485,
    sessions: ['Dec 2021', 'Jun 2022', 'Dec 2022', 'Jun 2023', 'Dec 2023', 'Jun 2024', 'Dec 2024', 'Jun 2025', 'Dec 2025', 'Jun 2026'],
    exam: [
      ['Mode', 'Objective paper, answered on the OMR sheet'],
      ['Duration', '2 hours'],
      ['Total marks', '50'],
      ['Questions', '50 questions, 1 mark each, four options each'],
      ['Compulsory', 'All 50, no choice']
    ],
    chapters: [
      ['हमारा पर्यावरण', 'Our Environment', 28],
      ['परिस्थितिकी तंत्र', 'Ecosystems', 41],
      ['प्रमुख परिस्थितिकी तंत्र', 'Major Ecosystems', 41],
      ['भूमि और जल संसाधन', 'Land and Water Resources', 36],
      ['वन संसाधन', 'Forest Resources', 30],
      ['जैव विविधता: मूल्य और सेवाएँ', 'Biodiversity: Values and Services', 42],
      ['ऊर्जा संसाधन', 'Energy Resources', 35],
      ['जैव विविधता: खतरे और संरक्षण', 'Biodiversity: Threats and Conservation', 36],
      ['पर्यावरण प्रदूषण और जोखिम', 'Environmental Pollution and Hazards', 45],
      ['अपशिष्ट प्रबंधन', 'Waste Management', 35],
      ['वैश्विक पर्यावरणीय मुद्दे', 'Global Environmental Issues', 32],
      ['पर्यावरण विधान', 'Environmental Legislation', 25],
      ['मानव समुदाय और पर्यावरण', 'Human Communities and Environment', 32],
      ['पर्यावरण नीतिशास्त्र', 'Environmental Ethics', 27]
    ],
    keywords: [
      'BEVAE-181 question bank',
      'BEVAE-181 previous year question paper',
      'BEVAE-181 objective questions',
      'BEVAE-181 MCQ',
      'BEVAE-181 hindi medium',
      'BEVAE-181 Environmental Studies',
      'BEVAE-181 Paryavaran Adhyayan',
      'पर्यावरण अध्ययन question bank',
      'IGNOU BEVAE-181 question paper'
    ],
    faqs: [
      ['Is this the same as the Rs 25 solved assignment?', 'No. The Rs 25 PDF is the TMA answer set for the current session, and it changes every session. This is a question bank for the objective exam: unit summaries, key points and MCQs taken from past question papers. It contains no TMA answers.'],
      ['Are the answers official IGNOU answers?', 'No. IGNOU does not publish official answers to these questions. The answers here are Student Help Club model answers written from the unit text, and each one points to the paragraph of the unit it comes from. Questions whose answer could not be pinned to the unit text were removed rather than guessed.'],
      ['Which sessions are the questions from?', 'Ten sessions: Dec 2021, Jun 2022, Dec 2022, Jun 2023, Dec 2023, Jun 2024, Dec 2024, Jun 2025, Dec 2025 and Jun 2026. 485 questions were counted across them. A question that repeats across sessions appears once, with all its sessions listed, so the book holds fewer questions than that count.'],
      ['Does it cover all 14 units?', 'Yes. One chapter per IGNOU unit, units 1 to 14, each with a summary of the unit, the key points to revise, and MCQs for that unit.'],
      ['Does it contain the old question papers in full?', 'No. It contains questions taken from those papers, not the papers themselves, and it does not replace the self-study material.'],
      ['Which programme is it for?', 'BEVAE-181 is the AECC course in BAG, BCOMG and BSCG. This edition is the Hindi medium book.']
    ]
  }
];
