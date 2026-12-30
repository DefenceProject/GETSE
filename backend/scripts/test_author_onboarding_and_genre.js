/**
 * Integration Test: Author Onboarding, Payment Gating & Book Genre
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const axios = require('axios');
const db = require('../config/db');

const API_BASE = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting Author Onboarding & Book Genre Tests...\n');

  try {
    // 1. Register a fresh new author
    const randomSuffix = Math.floor(Math.random() * 10000);
    const newAuthorEmail = `newauthor${randomSuffix}@getse.com`;
    console.log(`1️⃣  Registering a new author (${newAuthorEmail})...`);

    const regRes = await axios.post(`${API_BASE}/auth/register`, {
      username: `author_${randomSuffix}`,
      email: newAuthorEmail,
      password: 'password123',
      role: 'AUTHOR',
    });
    const token = regRes.data.token;
    const authorHeaders = { Authorization: `Bearer ${token}` };
    console.log('   ✅ New author registered. is_profile_completed:', regRes.data.is_profile_completed);

    // 2. Attempt to publish a book WITHOUT payment details set -> MUST FAIL (403)
    console.log('\n2️⃣  Testing Publish Gate: Attempting to publish WITHOUT payment accounts configured...');
    try {
      await axios.post(
        `${API_BASE}/books`,
        {
          title: 'Unpublished Draft',
          description: 'A test book draft',
          price: 99.00,
          language: 'Amharic',
          genre: 'Fiction',
          file_url: 'https://example.com/draft.pdf',
          patent_url: 'https://example.com/patent.pdf',
        },
        { headers: authorHeaders }
      );
      throw new Error('❌ FAILURE: Book publishing should have been blocked without payment accounts!');
    } catch (err) {
      if (err.response?.status === 403) {
        console.log('   ✅ Blocked as expected with 403 Forbidden:');
        console.log('      Message:', err.response.data.message);
      } else {
        throw err;
      }
    }

    // 3. Complete Author Profile (Add Avatar, Bio, CBE Account & Telebirr phone)
    console.log('\n3️⃣  Completing Author Profile (Photo, Bio, CBE & Telebirr)...');
    const updateRes = await axios.put(
      `${API_BASE}/author/profile`,
      {
        avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        bio: 'Award-winning Ethiopian novelist and essayist based in Addis Ababa.',
        cbe_account: '1000528841817',
        telebirr_phone: '0960595758',
      },
      { headers: authorHeaders }
    );
    console.log('   ✅ Profile updated successfully:', updateRes.data.message);
    console.log('      CBE Account:', updateRes.data.profile.cbe_account);
    console.log('      Telebirr Phone:', updateRes.data.profile.telebirr_phone);
    console.log('      has_payout_configured:', updateRes.data.profile.has_payout_configured);

    // 4. Attempt to publish book WITHOUT genre -> MUST FAIL (400)
    console.log('\n4️⃣  Testing Genre Gate: Attempting to publish without genre...');
    try {
      await axios.post(
        `${API_BASE}/books`,
        {
          title: 'Book Without Genre',
          description: 'Testing genre requirement',
          price: 120.00,
          language: 'Amharic',
          genre: '', // Empty genre
          file_url: 'https://example.com/nogenre.pdf',
          patent_url: 'https://example.com/patent.pdf',
        },
        { headers: authorHeaders }
      );
      throw new Error('❌ FAILURE: Book publishing should have been blocked without genre!');
    } catch (err) {
      if (err.response?.status === 400) {
        console.log('   ✅ Blocked as expected with 400 Bad Request:');
        console.log('      Message:', err.response.data.message);
      } else {
        throw err;
      }
    }

    // 5. Successfully publish book WITH genre and payment accounts active
    console.log('\n5️⃣  Publishing book WITH mandatory genre and verified payment accounts...');
    const publishRes = await axios.post(
      `${API_BASE}/books`,
      {
        title: `The Mountain Echoes ${randomSuffix}`,
        description: 'An inspiring journey through the highlands of Ethiopia.',
        price: 150.00,
        language: 'Amharic',
        genre: 'Historical Fiction',
        file_url: `https://example.com/mountain_${randomSuffix}.pdf`,
        patent_url: `https://example.com/eipa_cert_${randomSuffix}.pdf`,
        eipa_reg_number: `EIPA/ET/${randomSuffix}`,
      },
      { headers: authorHeaders }
    );

    console.log('   ✅ Book published successfully!');
    console.log('      Book ID:', publishRes.data.id);
    console.log('      Title:', publishRes.data.title);
    console.log('      Genre:', publishRes.data.genre);
    console.log('      Copyright Status:', publishRes.data.copyright_status);

    // 6. Verify Book in Catalog with Genre filter
    console.log('\n6️⃣  Verifying Book in Catalog query with genre filter...');
    const catRes = await axios.get(`${API_BASE}/books`, {
      params: { search: `Mountain Echoes ${randomSuffix}`, include_pending: true },
    });
    const foundBook = catRes.data.find(b => b.id === publishRes.data.id);
    if (foundBook && foundBook.genre === 'Historical Fiction') {
      console.log(`   ✅ Book found in catalog with genre: "${foundBook.genre}"`);
    } else {
      throw new Error('Book not found with expected genre');
    }

    console.log('\n🎉 ALL ONBOARDING, PAYMENT GATING, AND GENRE TESTS PASSED SUCCESSFULLY! 🚀\n');
  } catch (err) {
    console.error('❌ Test failed:', err.response?.data || err.message);
  } finally {
    process.exit(0);
  }
}

runTests();
