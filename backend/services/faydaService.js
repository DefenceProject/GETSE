const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const DEFAULT_CERT_DIR = path.join(__dirname, '..', 'certs', 'fayda');

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeJwtPayload(token) {
  const str = String(token || '').trim();
  const parts = str.split('.');
  if (parts.length !== 3) return null;
  const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
}

function loadPrivateSigningKey() {
  const envJwkRaw = (process.env.FAYDA_PRIVATE_JWK || '').trim();
  if (envJwkRaw) {
    const parsed = envJwkRaw.startsWith('{')
      ? JSON.parse(envJwkRaw)
      : JSON.parse(Buffer.from(envJwkRaw, 'base64').toString('utf8'));
    return {
      keyObject: crypto.createPrivateKey({ key: parsed, format: 'jwk' }),
      kid: parsed.kid || process.env.FAYDA_KEY_ID || 'getse-fayda-key',
    };
  }

  const keyPath = (process.env.FAYDA_PRIVATE_KEY_PATH || '').trim() || path.join(DEFAULT_CERT_DIR, 'partner_leaf_private.pem');
  if (fs.existsSync(keyPath)) {
    const pem = fs.readFileSync(keyPath, 'utf8');
    const keyObject = crypto.createPrivateKey(pem);
    let kid = process.env.FAYDA_KEY_ID || '';
    const pubJwkPath = path.join(DEFAULT_CERT_DIR, 'partner_public_jwk.json');
    if (!kid && fs.existsSync(pubJwkPath)) {
      try {
        kid = JSON.parse(fs.readFileSync(pubJwkPath, 'utf8')).kid || '';
      } catch (_) {}
    }
    return { keyObject, kid: kid || 'getse-fayda-key' };
  }

  return null;
}

function getPublicJwkMeta() {
  try {
    const pubJwkPath = path.join(DEFAULT_CERT_DIR, 'partner_public_jwk.json');
    if (fs.existsSync(pubJwkPath)) {
      return JSON.parse(fs.readFileSync(pubJwkPath, 'utf8'));
    }
  } catch (_) {}
  return null;
}

function getFaydaConfig(originFallback = 'http://localhost:5000') {
  const explicitMode = (process.env.FAYDA_MODE || '').trim().toUpperCase();
  const clientId = (process.env.FAYDA_CLIENT_ID || '').trim();
  const authEndpoint = (process.env.FAYDA_AUTHORIZATION_ENDPOINT || 'https://esignet.ida.fayda.et/authorize').trim();
  const tokenEndpoint = (process.env.FAYDA_TOKEN_ENDPOINT || 'https://esignet.ida.fayda.et/v1/esignet/oauth/v2/token').trim();
  const userInfoEndpoint = (process.env.FAYDA_USERINFO_ENDPOINT || 'https://esignet.ida.fayda.et/v1/esignet/oidc/userinfo').trim();
  const redirectUri = (process.env.FAYDA_REDIRECT_URI || `${originFallback.replace(/\/$/, '')}/api/fayda/callback`).trim();
  const scope = (process.env.FAYDA_SCOPE || 'openid profile').trim();
  const acrValues = (process.env.FAYDA_ACR_VALUES || 'mosip:idp:acr:generated-code').trim();
  const signingKey = loadPrivateSigningKey();

  const hasLiveCredentials = Boolean(clientId && signingKey);
  const mode =
    explicitMode === 'TEST' || !hasLiveCredentials
      ? 'TEST'
      : explicitMode === 'PRODUCTION'
        ? 'PRODUCTION'
        : 'SANDBOX';

  return {
    mode,
    hasLiveCredentials,
    clientId,
    redirectUri,
    authEndpoint,
    tokenEndpoint,
    userInfoEndpoint,
    scope,
    acrValues,
    signingKey,
    publicJwk: getPublicJwkMeta(),
  };
}

function createPkcePair() {
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
  return { codeVerifier, codeChallenge };
}

function createClientAssertion({ clientId, audience, signingKey }) {
  if (!signingKey?.keyObject) {
    throw new Error('Fayda private signing key is not configured.');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    kid: signingKey.kid,
  };
  const payload = {
    iss: clientId,
    sub: clientId,
    aud: audience,
    iat: now,
    exp: now + 300,
    jti: crypto.randomUUID ? crypto.randomUUID() : base64UrlEncode(crypto.randomBytes(16)),
  };

  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), signingKey.keyObject);
  return `${signingInput}.${base64UrlEncode(signature)}`;
}

function maskFaydaNumber(rawFan) {
  const digits = String(rawFan || '').replace(/\D/g, '');
  if (digits.length < 4) return '****-****-****';
  return `****-****-${digits.slice(-4)}`;
}

function buildAuthorizeUrl(config, { state, nonce, codeChallenge, origin }) {
  if (config.mode === 'TEST') {
    const cleanOrigin = String(origin || 'http://localhost:5000').replace(/\/$/, '');
    const params = new URLSearchParams({
      state,
      redirect_uri: config.redirectUri,
    });
    return `${cleanOrigin}/api/fayda/test-authorize?${params.toString()}`;
  }

  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: config.scope,
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    acr_values: config.acrValues,
    claims: JSON.stringify({
      userinfo: {
        name: { essential: true },
        phone_number: { essential: false },
      },
    }),
  });
  return `${config.authEndpoint}?${params.toString()}`;
}

async function exchangeOidcCodeForProfile(config, { code, codeVerifier }) {
  const assertion = createClientAssertion({
    clientId: config.clientId,
    audience: config.tokenEndpoint,
    signingKey: config.signingKey,
  });

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: assertion,
    code_verifier: codeVerifier,
  });

  const tokenResp = await axios.post(config.tokenEndpoint, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000,
  });

  const accessToken = tokenResp.data?.access_token;
  if (!accessToken) {
    throw new Error('Fayda eSignet token exchange did not return an access token.');
  }

  const userInfoResp = await axios.get(config.userInfoEndpoint, {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 15000,
  });

  let claims = userInfoResp.data;
  if (typeof claims === 'string') {
    claims = decodeJwtPayload(claims);
  }
  if (!claims || typeof claims !== 'object') {
    throw new Error('Could not decode Fayda userinfo claims.');
  }

  return {
    sub: String(claims.sub || claims.individual_id || '').trim(),
    name: String(claims.name || claims.fullName || claims.given_name || '').trim(),
    phone: String(claims.phone_number || claims.phone || '').trim(),
    fanMasked: claims.individual_id ? maskFaydaNumber(claims.individual_id) : 'FAYDA-OIDC',
  };
}

module.exports = {
  getFaydaConfig,
  createPkcePair,
  createClientAssertion,
  buildAuthorizeUrl,
  exchangeOidcCodeForProfile,
  maskFaydaNumber,
  decodeJwtPayload,
};
