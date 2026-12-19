// Question bank guides, the one place the site's guide pages are written from.
// These are not assignments: a guide has its own code (the subject code plus -QB), its own
// price and its own file, and it never appears in the assignment grid.
// fileId is deliberately not kept here: the till reads the file from the guide's own record in
// pdf_store, so the code, the price and the file a buyer is charged for stay in one place.
module.exports = [
  {
    code: 'BEVAE-181-QB',
    subject: 'BEVAE-181',
    title: 'BEVAE-181 Question Bank Guide',
    subjectName: 'Environmental Studies',
    medium: 'Hindi',
    session: '2026-27',
    price: 50,
    slug: 'bevae-181-hindi',
    assignmentHref: '/bevae-181-assignment-english',
    inside: [
      'Every chapter of the BEVAE-181 syllabus, in order',
      'eGyanKosh questions gathered per chapter',
      'Previous-year papers mapped to the chapter they came from',
      'Hindi medium, PDF, works offline'
    ]
  }
];
