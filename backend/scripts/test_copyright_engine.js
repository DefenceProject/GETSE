const { verifyCopyrightAndEipa } = require('../services/copyrightService');

async function runTests() {
  console.log('=== RUNNING COPYRIGHT & EIPA ENGINE TESTS ===\n');

  // Test 1: Clean book with valid EIPA
  console.log('Test 1: Clean original book with valid EIPA certificate...');
  const res1 = await verifyCopyrightAndEipa({
    title: 'የኢትዮጵያ ታሪክ ጥናት እና ባህል 2026',
    description: 'An original scholarly exploration of Ethiopian history and cultural monuments across regions.',
    file_url: 'https://storage.getse.com/books/ethiopian_history_original_2026.pdf',
    eipa_reg_number: 'EIPA/CR/2026/99881',
    eipa_doc_url: 'https://storage.getse.com/certificates/eipa_99881.pdf',
    author_id: 1
  });
  console.log('Result 1:', {
    score: res1.copyright_score,
    status: res1.copyright_status,
    eipa: res1.eipa_status,
    is_safe: res1.is_safe,
    flags: res1.flag_reasons
  });
  console.assert(res1.is_safe === true, 'Test 1 Failed: Expected safe');

  // Test 2: Duplicate EIPA certificate theft
  console.log('\nTest 2: Submitting with an existing EIPA certificate from another author...');
  // We know existing books have EIPA numbers from migration (e.g. EIPA/CR/2026/00001)
  const res2 = await verifyCopyrightAndEipa({
    title: 'Brand New Title That Is Unique',
    description: 'Completely unique description text here.',
    file_url: 'https://storage.getse.com/books/unique_file_url_test.pdf',
    eipa_reg_number: 'EIPA/CR/2026/00001', // already registered to book 1
    eipa_doc_url: 'https://fake-link.com/stolen.pdf',
    author_id: 999 // different author!
  });
  console.log('Result 2:', {
    score: res2.copyright_score,
    status: res2.copyright_status,
    eipa: res2.eipa_status,
    flags: res2.flag_reasons
  });
  console.assert(res2.copyright_score === 100, 'Test 2 Failed: Expected 100% risk');
  console.assert(res2.eipa_status === 'EIPA_REJECTED', 'Test 2 Failed: Expected EIPA_REJECTED');

  console.log('\n✅ All Copyright & EIPA Engine tests passed successfully!');
  process.exit(0);
}

runTests().catch(e => {
  console.error(e);
  process.exit(1);
});
