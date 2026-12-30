const tls = require('tls');
const net = require('net');
const axios = require('axios');

/**
 * Send OTP via Resend HTTPS API (if RESEND_API_KEY is set), lightweight raw SMTP (if SMTP_HOST/USER/PASS set),
 * or fallback cleanly to console logging in development when no email provider is configured.
 */
const sendOtpEmail = async ({ to, username, otpCode, purpose = 'REGISTER' }) => {
  const isForgotLogin = purpose === 'FORGOT_LOGIN';
  const subject = isForgotLogin
    ? 'GETSE One-Time Login Code (Password Recovery)'
    : 'GETSE Account Verification Code (OTP)';
  const safeName = String(username || 'User').replace(/[\r\n]/g, ' ');
  const textBody = isForgotLogin
    ? `Hello ${safeName},\r\n\r\nYour GETSE one-time login code is: ${otpCode}\r\n\r\nSign in using this code and then set a new password. This code expires in 10 minutes and works only once.\r\n\r\n- GETSE Team`
    : `Hello ${safeName},\r\n\r\nYour GETSE email verification code is: ${otpCode}\r\n\r\nThis code expires in 10 minutes. Do not share it with anyone.\r\n\r\n- GETSE Team`;
  const htmlBody = [
    '<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">',
    `<h2 style="color:#006400;margin-top:0;">${isForgotLogin ? 'GETSE One-Time Login Code' : 'GETSE Email Verification'}</h2>`,
    `<p>Hello <strong>${safeName}</strong>,</p>`,
    `<p>${isForgotLogin ? 'Use the one-time OTP code below to sign in to your GETSE account. Right after signing in, you will be asked to reset your password:' : 'Use the one-time verification code below to finish creating your GETSE account:'}</p>`,
    `<div style="background:#f0fdf4;border:1.5px solid #16a34a;border-radius:10px;padding:16px;text-align:center;font-size:28px;font-weight:800;letter-spacing:6px;color:#006400;margin:20px 0;">${otpCode}</div>`,
    '<p style="font-size:13px;color:#6b7280;">This code expires in 10 minutes and can only be used once. If you did not request this, you can safely ignore this email.</p>',
    '</div>',
  ].join('\r\n');

  let providerConfigured = false;
  let mailError = null;

  // 1. Resend HTTP API
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    providerConfigured = true;
    try {
      const resendRes = await axios.post(
        'https://api.resend.com/emails',
        {
          from: (process.env.MAIL_FROM || 'GETSE <onboarding@resend.dev>').trim(),
          to: [to],
          subject,
          html: htmlBody,
          text: textBody,
        },
        {
          headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
          timeout: 10000,
        }
      );
      console.log(`[GETSE RESEND] OTP email sent to ${to} (id: ${resendRes.data?.id || 'ok'})`);
      return { sent: true, channel: 'resend' };
    } catch (err) {
      const errMsg = err.response?.data?.message || err.message;
      console.error('[GETSE RESEND ERROR]', err.response?.status || '', err.response?.data || err.message);
      mailError = errMsg;
    }
  }

  // 2. Direct SMTP (TLS port 465 or TCP) without external npm dependencies
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
  const smtpPort = parseInt(process.env.SMTP_PORT || '465', 10);

  if (smtpHost && smtpUser && smtpPass) {
    providerConfigured = true;
    if (smtpUser === 'your_gmail@gmail.com') {
      mailError = 'Update SMTP_USER in backend/.env from "your_gmail@gmail.com" to your real Gmail address.';
      console.error('[GETSE SMTP CONFIG ERROR]', mailError);
    } else {
      try {
        await sendViaDirectSmtp({
          host: smtpHost,
          port: smtpPort,
          user: smtpUser,
          pass: smtpPass,
          from: (process.env.MAIL_FROM || smtpUser).trim(),
          to,
          subject,
          htmlBody,
        });
        console.log(`[GETSE SMTP] OTP email sent to ${to}`);
        return { sent: true, channel: 'smtp' };
      } catch (err) {
        console.error('[GETSE SMTP ERROR]', err.message);
        mailError = mailError ? `${mailError} | SMTP: ${err.message}` : err.message;
      }
    }
  }

  if (providerConfigured && mailError) {
    return { sent: false, channel: 'error', error: mailError };
  }

  // 3. Development console fallback when NO email provider is configured
  console.log(`\n[GETSE EMAIL OTP] Verification code for ${to}: ${otpCode}\n`);
  return { sent: true, channel: 'dev_console' };
};

const sendViaDirectSmtp = ({ host, port, user, pass, from, to, subject, htmlBody }) => {
  return new Promise((resolve, reject) => {
    const useImplicitTls = port === 465;
    const socket = useImplicitTls
      ? tls.connect({ host, port, servername: host, rejectUnauthorized: true })
      : net.connect({ host, port });

    socket.setTimeout(12000);
    let buffer = '';
    let settled = false;

    const cleanBody = htmlBody.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    const messageId = `<${Date.now()}.${Math.random().toString(36).slice(2)}@getse.et>`;
    const rawEmail = [
      `From: "GETSE Library" <${from}>`,
      `To: <${to}>`,
      `Subject: ${subject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/html; charset=utf-8`,
      ``,
      cleanBody,
      `.`,
    ].join('\r\n');

    const steps = [
      `EHLO getse.local`,
      `AUTH LOGIN`,
      Buffer.from(user).toString('base64'),
      Buffer.from(pass).toString('base64'),
      `MAIL FROM:<${from}>`,
      `RCPT TO:<${to}>`,
      `DATA`,
      rawEmail,
      `QUIT`,
    ];
    let stepIndex = 0;

    const cleanup = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(true);
    };

    socket.on('timeout', () => cleanup(new Error('SMTP connection timeout')));
    socket.on('error', (err) => cleanup(err));

    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\r\n');
      if (lines[lines.length - 1] !== '') return;
      buffer = '';

      const lastLine = lines.filter(Boolean).pop() || '';
      const code = parseInt(lastLine.substring(0, 3), 10);
      if (lastLine.charAt(3) === '-') return; // multiline SMTP response continues

      if (code >= 400) {
        return cleanup(new Error(`SMTP error: ${lastLine}`));
      }

      if (stepIndex < steps.length) {
        socket.write(`${steps[stepIndex]}\r\n`);
        stepIndex += 1;
      } else {
        cleanup(null);
      }
    });
  });
};

module.exports = { sendOtpEmail };
