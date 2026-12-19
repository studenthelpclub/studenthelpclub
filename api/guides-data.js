// Question bank guides, the one place the site's guide pages are written from.
// These are not assignments: a guide has its own code (the subject code plus -QB), its own
// price and its own file, and it never appears in the assignment grid. A guide carries no
// session: an assignment changes every year, a guide stays the same.
// fileId is deliberately not kept here: the till reads the file from the guide's own record in
// pdf_store, so the code, the price and the file a buyer is charged for stay in one place.
module.exports = [
  {
    code: 'BEVAE-181-QB',
    subject: 'BEVAE-181',
    title: 'BEVAE-181 Question Bank Guide',
    subjectName: 'Environmental Studies',
    medium: 'Hindi',
    price: 50,
    slug: 'bevae-181-hindi',
    // Nothing can be bought until the guide has its own record in pdf_store and a live file.
    // Flipped to true only after the four activation checks have been run against the live till.
    onSale: false,
    inside: [
      'Every chapter of the BEVAE-181 syllabus, in order',
      'eGyanKosh questions gathered per chapter',
      'Previous-year papers mapped to the chapter they came from',
      'Hindi medium, PDF, works offline'
    ]
  }
];
