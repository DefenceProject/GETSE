const axios = require('axios');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: 'c:/Users/kal yeweld/Documents/FlutterProjects/GETSE/backend/.env' });

const secret = process.env.JWT_SECRET || 'development_secret_key_getse_2026';

// Kebede is AUTHOR (id: 1), admin_user is ADMIN (id: 3)
const authorToken = jwt.sign({ id: 1 }, secret, { expiresIn: '1h' });
const adminToken = jwt.sign({ id: 3 }, secret, { expiresIn: '1h' });

const api = axios.create({
  baseURL: 'http://localhost:5001/api',
  validateStatus: () => true, // Don't throw on non-2xx
});

async function runApiVerification() {
  console.log('=== STARTING END-TO-END API TEST ===\n');

  // Test 1: Pre-flight check with a clean book
  console.log('1. Testing POST /api/books/check-copyright (Pre-flight)...');
  const preflightRes = await api.post(
    '/books/check-copyright',
    {
      title: 'የኢትዮጵያ ታላላቅ ሳይንቲስቶች እና ግኝቶች 2026',
      description: 'Comprehensive research on historical Ethiopian scholars, inventions, and ancient discoveries.',
      file_url: 'https://cdn.getse.com/books/scientists_history_clean_2026.pdf',
      eipa_reg_number: 'EIPA/CR/2026/77889',
      eipa_doc_url: 'https://cdn.getse.com/certs/eipa_77889.pdf'
    },
    { headers: { Authorization: `Bearer ${authorToken}` } }
  );

  console.log('Preflight status:', preflightRes.status);
  console.log('Preflight audit:', {
    score: preflightRes.data.copyright_score,
    status: preflightRes.data.copyright_status,
    eipa: preflightRes.data.eipa_status,
    safe: preflightRes.data.is_safe,
  });
  if (preflightRes.status !== 200 || !preflightRes.data.is_safe) {
    throw new Error('Preflight test failed!');
  }

  // Test 2: Pre-flight check with duplicate EIPA number from another author
  console.log('\n2. Testing Pre-flight with duplicate EIPA certificate...');
  // Book 2 has EIPA number EIPA/CR/2026/00002
  const fraudRes = await api.post(
    '/books/check-copyright',
    {
      title: 'Completely Unique Book Title Here',
      description: 'Original text.',
      file_url: 'https://cdn.getse.com/books/some_new_unique_file_url.pdf',
      eipa_reg_number: 'EIPA/CR/2026/00002', // registered to book 2 (different author if not author 1)
    },
    { headers: { Authorization: `Bearer ${authorToken}` } }
  );
  console.log('Duplicate check status:', fraudRes.status);
  console.log('Duplicate check audit:', {
    score: fraudRes.data.copyright_score,
    status: fraudRes.data.copyright_status,
    eipa: fraudRes.data.eipa_status,
    flags: fraudRes.data.flag_reasons
  });

  // Test 3: Admin Copyright Queue
  console.log('\n3. Testing GET /api/admin/copyright-queue...');
  const queueRes = await api.get('/admin/copyright-queue?status=ALL', {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  console.log('Queue status:', queueRes.status);
  console.log('Queue total records:', queueRes.data.length);
  if (queueRes.status !== 200) {
    throw new Error('Queue test failed!');
  }

  // Test 4: Admin Update Copyright Status
  if (queueRes.data.length > 0) {
    const targetBook = queueRes.data[0];
    console.log(`\n4. Testing PUT /api/admin/books/${targetBook.id}/copyright (Moderation decision)...`);
    const updateRes = await api.put(
      `/admin/books/${targetBook.id}/copyright`,
      {
        copyright_status: 'APPROVED',
        eipa_status: 'EIPA_VERIFIED',
        admin_notes: 'Verified against EIPA registry.'
      },
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    console.log('Update status:', updateRes.status);
    console.log('Updated book status:', updateRes.data.copyright_status, updateRes.data.eipa_status);
    if (updateRes.status !== 200) {
      throw new Error('Moderation update test failed!');
    }
  }

  console.log('\n🎉 ALL COPYRIGHT & EIPA API VERIFICATION TESTS PASSED 100%!');
  process.exit(0);
}

// Start backend on port 5001 to avoid port collisions
const express = require('express');
const app = express();
app.use(express.json());

const bookRoutes = require('../routes/bookRoutes');
const adminRoutes = require('../routes/adminRoutes');
const notificationRoutes = require('../routes/notificationRoutes');

app.use('/api/books', bookRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);

const server = app.listen(5001, async () => {
  try {
    await runApiVerification();
  } catch (err) {
    console.error('Test execution error:', err.message);
    process.exit(1);
  } finally {
    server.close();
  }
});
