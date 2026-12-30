const crypto = require('crypto');
const axios = require('axios');

const getChapaSecretKey = () => (process.env.CHAPA_SECRET_KEY || '').trim();

const isExplicitTestMode = () =>
  String(process.env.CHAPA_MODE || '').trim().toUpperCase() === 'TEST';

const isV2Config = () => {
  const baseUrl = (process.env.CHAPA_BASE_URL || '').trim().toLowerCase();
  const key = getChapaSecretKey();
  if (baseUrl.includes('/v2') || baseUrl.includes('chapa.global')) return true;
  if (baseUrl.includes('/v1') || baseUrl.includes('api.chapa.co')) return false;
  return key.startsWith('CHAPA_');
};

const getChapaBaseUrl = () => {
  const configured = (process.env.CHAPA_BASE_URL || '').trim();
  if (configured) return configured.replace(/\/$/, '');
  return getChapaSecretKey().startsWith('CHAPA_')
    ? 'https://api.chapa.global/v2'
    : 'https://api.chapa.co/v1';
};

const hasLiveChapaKey = () => {
  if (isExplicitTestMode()) return false;
  const key = getChapaSecretKey();
  if (!key || key.toLowerCase().includes('your_')) return false;
  return key.startsWith('CHASECK_') || key.startsWith('CHAPA_');
};

const isPublicHttpsUrl = (url) => {
  if (!url) return false;
  return /^https:\/\/(?!localhost\b|127\.0\.0\.1\b|10\.0\.2\.2\b)/i.test(String(url).trim());
};

const normalizeEthiopianPhone = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^0[79]\d{8}$/.test(digits)) return digits;
  if (/^251[79]\d{8}$/.test(digits)) return `0${digits.slice(3)}`;
  return '0911223344';
};

const toV2Phone = (raw) => {
  const local = normalizeEthiopianPhone(raw);
  return local.startsWith('0') ? `251${local.slice(1)}` : local;
};

/**
 * Initialize a Chapa hosted checkout session (supports Chapa API v2 and v1).
 */
async function initializeChapaPayment({
  amount,
  email,
  firstName,
  lastName,
  phoneNumber,
  txRef,
  callbackUrl,
  returnUrl,
  title,
  description,
}) {
  const key = getChapaSecretKey();
  if (!key) {
    throw new Error('CHAPA_SECRET_KEY is not configured in backend environment.');
  }

  const baseUrl = getChapaBaseUrl();
  const v2 = isV2Config();
  const numericAmount = Number(amount);

  if (v2) {
    const payload = {
      amount: Math.round(numericAmount * 100), // Chapa v2 expects integer cents
      currency: 'ETB',
      merchant_reference: txRef,
      customer: {
        first_name: firstName || 'GETSE',
        last_name: lastName || 'Reader',
        email: email || 'reader@getse.et',
        phone_number: toV2Phone(phoneNumber),
      },
      meta: {
        title: title || 'GETSE Tokens',
        description: description || 'GETSE Token Deposit',
      },
    };
    if (isPublicHttpsUrl(callbackUrl)) payload.callback_url = callbackUrl.trim();
    if (isPublicHttpsUrl(returnUrl)) payload.return_url = returnUrl.trim();

    const response = await axios.post(`${baseUrl}/payments/hosted`, payload, {
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': txRef,
      },
      timeout: 15000,
    });

    return {
      version: 'v2',
      checkoutUrl: response.data?.data?.checkout_url || null,
      raw: response.data,
    };
  }

  // Chapa v1 fallback
  const payload = {
    amount: numericAmount.toFixed(2),
    currency: 'ETB',
    email: email || 'reader@getse.et',
    first_name: firstName || 'GETSE',
    last_name: lastName || 'Reader',
    phone_number: normalizeEthiopianPhone(phoneNumber),
    tx_ref: txRef,
    customization: {
      title: title || 'GETSE Tokens',
      description: (description || 'GETSE Token Deposit').slice(0, 80),
    },
  };
  if (isPublicHttpsUrl(callbackUrl)) payload.callback_url = callbackUrl.trim();
  if (isPublicHttpsUrl(returnUrl)) payload.return_url = returnUrl.trim();

  const response = await axios.post(`${baseUrl}/transaction/initialize`, payload, {
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    timeout: 15000,
  });

  return {
    version: 'v1',
    checkoutUrl: response.data?.data?.checkout_url || null,
    raw: response.data,
  };
}

/**
 * Verify a Chapa transaction server-side and validate status, currency, and amount.
 */
async function verifyChapaPayment(txRef, expectedAmountEtb = null) {
  const key = getChapaSecretKey();
  if (!key) {
    throw new Error('CHAPA_SECRET_KEY is not configured in backend environment.');
  }

  const baseUrl = getChapaBaseUrl();
  const v2 = isV2Config();
  const verifyUrl = v2
    ? `${baseUrl}/payments/${encodeURIComponent(txRef)}/verify`
    : `${baseUrl}/transaction/verify/${encodeURIComponent(txRef)}`;

  const response = await axios.get(verifyUrl, {
    headers: { Authorization: `Bearer ${key}` },
    timeout: 15000,
  });

  const data = response.data?.data || {};
  const txStatus = String(data.status || (!v2 ? response.data?.status : '') || '').trim();
  const isSuccess = v2
    ? txStatus.toUpperCase() === 'SUCCESS'
    : txStatus.toLowerCase() === 'success';

  if (!isSuccess) {
    return {
      verified: false,
      status: txStatus || 'PENDING',
      data,
    };
  }

  if (data.currency && String(data.currency).toUpperCase() !== 'ETB') {
    throw new Error(`Unexpected Chapa payment currency: ${data.currency}`);
  }

  if (expectedAmountEtb !== null && data.amount !== undefined && data.amount !== null) {
    const paidAmount = Number(data.amount);
    const expected = v2 ? Math.round(Number(expectedAmountEtb) * 100) : Number(expectedAmountEtb);
    if (!Number.isFinite(paidAmount) || paidAmount + 0.01 < expected) {
      throw new Error('Verified Chapa amount does not match the deposit amount.');
    }
  }

  return {
    verified: true,
    status: txStatus,
    data,
  };
}

/**
 * Initiate an outgoing payout/transfer via Chapa (v2 /payouts or v1 /transfers).
 */
async function initiateChapaPayout({
  amount,
  channel,
  accountNumber,
  accountName,
  txRef,
  reason,
}) {
  const key = getChapaSecretKey();
  if (!key) {
    throw new Error('CHAPA_SECRET_KEY is not configured in backend environment.');
  }

  const baseUrl = getChapaBaseUrl();
  const v2 = isV2Config();
  const numericAmount = Number(amount);
  const normalizedChannel = String(channel || '').toUpperCase();

  if (v2) {
    const bankSlug = normalizedChannel.includes('TELE') ? 'telebirr' : 'cbe_bank';
    const formattedAccount = normalizedChannel.includes('TELE')
      ? toV2Phone(accountNumber)
      : String(accountNumber || '').trim();

    const payload = {
      amount: Math.round(numericAmount * 100), // integer cents
      currency: 'ETB',
      merchant_reference: txRef,
      account: {
        account_number: formattedAccount,
        account_name: accountName || 'GETSE Author',
        bank_slug: bankSlug,
      },
      reason: reason || 'GETSE Author Royalty Payout',
    };

    const response = await axios.post(`${baseUrl}/payouts`, payload, {
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': txRef,
      },
      timeout: 15000,
    });

    return {
      version: 'v2',
      status: response.data?.data?.status || response.data?.status || 'PENDING',
      chapaReference:
        response.data?.data?.chapa_reference ||
        response.data?.data?.reference ||
        response.data?.data?.id ||
        null,
      raw: response.data,
    };
  }

  // Chapa v1 transfer fallback
  const bankCode = normalizedChannel.includes('TELE') ? 855 : 946;
  const payload = {
    account_name: accountName || 'GETSE Author',
    account_number: normalizedChannel.includes('TELE')
      ? normalizeEthiopianPhone(accountNumber)
      : String(accountNumber || '').trim(),
    amount: numericAmount.toFixed(2),
    currency: 'ETB',
    reference: txRef,
    bank_code: bankCode,
  };

  const response = await axios.post(`${baseUrl}/transfers`, payload, {
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    timeout: 15000,
  });

  return {
    version: 'v1',
    status: response.data?.status || 'PENDING',
    chapaReference: response.data?.data || null,
    raw: response.data,
  };
}

/**
 * Validate Chapa webhook HMAC-SHA256 signature against the raw request buffer.
 */
function verifyWebhookSignature(rawBody, signatureHeader) {
  const webhookSecret = (process.env.CHAPA_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) {
    return { configured: false, valid: true };
  }
  const sig = String(signatureHeader || '').trim();
  if (!sig) {
    return { configured: true, valid: false };
  }

  const payloadBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}));

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(payloadBuffer)
    .digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  const valid = sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);

  return { configured: true, valid };
}

module.exports = {
  getChapaBaseUrl,
  isExplicitTestMode,
  isV2Config,
  hasLiveChapaKey,
  isPublicHttpsUrl,
  normalizeEthiopianPhone,
  initializeChapaPayment,
  verifyChapaPayment,
  initiateChapaPayout,
  verifyWebhookSignature,
};
