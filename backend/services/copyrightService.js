const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const axios = require('axios');
const { PDFParse } = require('pdf-parse');
const db = require('../config/db');

/**
 * Normalizes text for comparison (supports Amharic and Latin scripts)
 */
function normalizeText(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .toLowerCase()
    .replace(/[\u1361-\u1368]/g, ' ') // Replace Ethiopic punctuation with space
    .replace(/[^\w\s\u1200-\u137F]/g, ' ') // Keep alphanumeric, spaces, and Ethiopic characters
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes Levenshtein distance between two strings
 */
function levenshteinDistance(s1, s2) {
  const m = s1.length;
  const n = s2.length;
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + cost
      );
    }
  }
  return d[m][n];
}

/**
 * Computes fuzzy string similarity ratio between 0.0 and 1.0
 */
function stringSimilarity(s1, s2) {
  const n1 = normalizeText(s1);
  const n2 = normalizeText(s2);
  if (!n1 && !n2) return 1.0;
  if (!n1 || !n2) return 0.0;
  if (n1 === n2) return 1.0;

  const maxLen = Math.max(n1.length, n2.length);
  if (maxLen === 0) return 1.0;
  const dist = levenshteinDistance(n1, n2);
  return Math.max(0, 1.0 - dist / maxLen);
}

/**
 * Generates character n-grams
 */
function getNgrams(text, n = 3) {
  const norm = normalizeText(text);
  const ngrams = new Set();
  if (norm.length < n) {
    if (norm.length > 0) ngrams.add(norm);
    return ngrams;
  }
  for (let i = 0; i <= norm.length - n; i++) {
    ngrams.add(norm.substring(i, i + n));
  }
  return ngrams;
}

/**
 * Computes Jaccard Similarity using N-gram shingling
 */
function jaccardSimilarity(text1, text2, n = 3) {
  const set1 = getNgrams(text1, n);
  const set2 = getNgrams(text2, n);
  if (set1.size === 0 && set2.size === 0) return 1.0;
  if (set1.size === 0 || set2.size === 0) return 0.0;

  let intersection = 0;
  for (const item of set1) {
    if (set2.has(item)) intersection++;
  }
  const union = set1.size + set2.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Computes SHA-256 hash for content or URL
 */
function computeContentHash(content) {
  if (!content) return null;
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Builds a deterministic bottom-k MinHash fingerprint (240 8-hex-char hashes) from word 5-grams
 */
function buildTextFingerprint(text, maxHashes = 240) {
  const norm = normalizeText(text);
  if (!norm) return [];
  const words = norm.split(' ').filter(Boolean);
  const hashes = new Set();

  if (words.length >= 5) {
    for (let i = 0; i <= words.length - 5; i++) {
      const shingle = `${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]} ${words[i + 4]}`;
      const digest = crypto.createHash('sha1').update(shingle).digest('hex').slice(0, 10);
      hashes.add(digest);
    }
  } else {
    for (let i = 0; i <= Math.max(0, norm.length - 4); i++) {
      const sub = norm.slice(i, i + 4);
      if (sub.length >= 2) {
        hashes.add(crypto.createHash('sha1').update(sub).digest('hex').slice(0, 10));
      }
    }
  }

  return Array.from(hashes).sort().slice(0, maxHashes);
}

/**
 * Computes containment/Jaccard similarity between two bottom-k fingerprint arrays (0.0 to 1.0)
 */
function compareFingerprints(fpA, fpB) {
  if (!Array.isArray(fpA) || !Array.isArray(fpB) || fpA.length === 0 || fpB.length === 0) {
    return 0.0;
  }
  const setA = new Set(fpA);
  const setB = new Set(fpB);
  let shared = 0;
  for (const h of setA) {
    if (setB.has(h)) shared++;
  }
  const union = setA.size + setB.size - shared;
  const jaccard = union > 0 ? shared / union : 0;
  const containment = shared / Math.min(setA.size, setB.size);
  return Math.max(jaccard, containment * 0.85);
}

/**
 * Validates EIPA Certificate Number Format
 */
function validateEipaFormat(regNumber) {
  if (!regNumber || typeof regNumber !== 'string') {
    return { valid: false, reason: 'EIPA Certificate Number is missing' };
  }
  const cleaned = regNumber.trim();
  if (cleaned.length < 5) {
    return { valid: false, reason: 'EIPA Certificate Number is too short (min 5 characters)' };
  }
  const standardPattern = /^EIPA[-/][A-Z0-9]+[-/][0-9]{4}[-/][0-9A-Z]+$/i;
  const genericPattern = /^[A-Z0-9/-]{5,40}$/i;

  if (standardPattern.test(cleaned) || genericPattern.test(cleaned)) {
    return { valid: true, formatted: cleaned.toUpperCase() };
  }
  return { valid: false, reason: 'Invalid EIPA registration format. Expected format like EIPA/CR/YYYY/NNNNN' };
}

/**
 * Resolves a local /uploads/... URL to its disk path safely
 */
function resolveLocalUploadPath(fileUrl) {
  try {
    if (!fileUrl || !fileUrl.includes('/uploads/')) return null;
    const match = fileUrl.match(/\/uploads\/([a-z0-9_-]+)\/([^?#]+)/i);
    if (!match) return null;
    const folder = match[1];
    const filename = path.basename(decodeURIComponent(match[2]));
    return path.join(__dirname, '..', 'uploads', folder, filename);
  } catch (_) {
    return null;
  }
}

/**
 * Computes SHA-256 hash of actual file bytes when local, falling back to URL string hash
 */
function computeFileHash(fileUrl) {
  if (!fileUrl) return null;
  const localPath = resolveLocalUploadPath(fileUrl);
  if (localPath && fs.existsSync(localPath)) {
    try {
      return crypto.createHash('sha256').update(fs.readFileSync(localPath)).digest('hex');
    } catch (_) {}
  }
  return computeContentHash(fileUrl);
}

/**
 * Legacy/lightweight PDF text & metadata extractor (fallback when pdf-parse cannot parse)
 */
function extractPdfSignals(fileUrl) {
  try {
    const pdfPath = resolveLocalUploadPath(fileUrl);
    if (!pdfPath || !fs.existsSync(pdfPath)) return '';

    const buf = fs.readFileSync(pdfPath);
    const slice = buf.subarray(0, Math.min(buf.length, 2 * 1024 * 1024));
    const raw = slice.toString('latin1');
    const chunks = [];

    const metaMatches = raw.match(/\/(?:Title|Author|Creator|Producer|Subject|Keywords)\s*\(([^()\\]{2,300})\)/g) || [];
    for (const m of metaMatches) chunks.push(m);

    const textMatches = raw.match(/\(([^()\\]{3,200})\)/g) || [];
    for (const m of textMatches.slice(0, 300)) chunks.push(m.slice(1, -1));

    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    let inflatedCount = 0;
    while ((match = streamRegex.exec(raw)) !== null && inflatedCount < 15) {
      const streamBytes = Buffer.from(match[1], 'latin1');
      if (streamBytes.length < 10 || streamBytes.length > 512 * 1024) continue;
      try {
        const inflated = zlib.inflateSync(streamBytes).toString('utf8');
        chunks.push(inflated.slice(0, 20000));
        inflatedCount++;
      } catch (_) {}
    }

    return chunks.join(' ');
  } catch (_) {
    return '';
  }
}

/**
 * Full manuscript text & PDF metadata extractor using pdf-parse v2 (with zlib fallback)
 */
async function extractManuscriptContent(fileUrl) {
  const localPath = resolveLocalUploadPath(fileUrl);
  if (!localPath || !fs.existsSync(localPath)) {
    return { extracted: false, text: '', info: {}, numPages: 0 };
  }

  try {
    const buf = fs.readFileSync(localPath);
    const head = buf.subarray(0, 8).toString('latin1');

    if (head.startsWith('%PDF-')) {
      let parser = null;
      try {
        parser = new PDFParse({ data: buf });
        const textRes = await parser.getText();
        let infoRes = {};
        try {
          infoRes = await parser.getInfo();
        } catch (_) {}
        const rawText = String(textRes?.text || '')
          .replace(/--\s*\d+\s+of\s+\d+\s*--/gi, ' ')
          .slice(0, 250000);
        const numPages = textRes?.total || infoRes?.total || 0;
        if (rawText.trim().length > 0) {
          return {
            extracted: true,
            text: rawText,
            info: infoRes?.info || {},
            numPages,
          };
        }
      } catch (_) {
        // Fall through to legacy extractor
      } finally {
        if (parser && typeof parser.destroy === 'function') {
          try { await parser.destroy(); } catch (_) {}
        }
      }

      const fallbackText = extractPdfSignals(fileUrl);
      return {
        extracted: fallbackText.trim().length > 0,
        text: fallbackText.slice(0, 250000),
        info: {},
        numPages: 0,
      };
    }

    // Plain text / markdown manuscript fallback
    if (/\.(txt|md|csv|html?)$/i.test(localPath)) {
      const txt = buf.toString('utf8').slice(0, 250000);
      return { extracted: txt.trim().length > 0, text: txt, info: {}, numPages: 1 };
    }
  } catch (_) {}

  return { extracted: false, text: '', info: {}, numPages: 0 };
}

/**
 * Inspects uploaded copyright / EIPA proof file on disk
 */
async function inspectCopyrightDocument({ eipa_doc_url, eipa_reg_number, title, bookFileHash }) {
  const rawUrl = String(eipa_doc_url || '').trim();
  if (!rawUrl) {
    return {
      inspected: false,
      validDoc: false,
      hasCopyrightSignals: false,
      riskDelta: 45,
      reasons: ['⚠️ Copyright certificate document is missing — requires Admin inspection.'],
    };
  }

  const localPath = resolveLocalUploadPath(rawUrl);
  if (localPath) {
    if (!fs.existsSync(localPath)) {
      return {
        inspected: true,
        validDoc: false,
        hasCopyrightSignals: false,
        riskDelta: 65,
        reasons: ['🚨 Uploaded copyright document file could not be found on the server.'],
      };
    }

    const buf = fs.readFileSync(localPath);
    if (buf.length < 256) {
      return {
        inspected: true,
        validDoc: false,
        hasCopyrightSignals: false,
        riskDelta: 65,
        reasons: ['🚨 Uploaded copyright document is empty or too small to be a valid certificate.'],
      };
    }

    const docHash = crypto.createHash('sha256').update(buf).digest('hex');
    if (bookFileHash && docHash === bookFileHash) {
      return {
        inspected: true,
        validDoc: false,
        hasCopyrightSignals: false,
        riskDelta: 85,
        reasons: ['🚨 Invalid Copyright Proof: The manuscript book file itself was uploaded instead of a separate copyright/EIPA certificate.'],
      };
    }

    const headAscii = buf.subarray(0, 8).toString('latin1');
    const isPdf = headAscii.startsWith('%PDF-');
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isWebp = headAscii.startsWith('RIFF');

    if (!isPdf && !isPng && !isJpeg && !isWebp) {
      return {
        inspected: true,
        validDoc: false,
        hasCopyrightSignals: false,
        riskDelta: 65,
        reasons: ['🚨 Unsupported copyright file format. Upload a valid PDF or certificate image (PNG/JPG).'],
      };
    }

    if (isPdf) {
      const extracted = await extractManuscriptContent(rawUrl);
      const docText = extracted.text || extractPdfSignals(rawUrl);
      const reasons = [];
      let riskDelta = 0;
      const copyrightSignalRx = /(copyright|eipa|intellectual\s+property|certificate|registration|registered|ownership|rights\s+reserved|license|author|patent|ethiopian\s+intellectual|የቅጂ\s*መብት|የባለቤትነት|ምስክር\s*ወረቀት|ፈቃድ)/i;
      const hasSignals = copyrightSignalRx.test(docText);

      const normTitleWords = normalizeText(title).split(' ').filter((w) => w.length >= 4);
      const docNorm = normalizeText(docText);
      const titleMatchedInDoc = normTitleWords.some((w) => docNorm.includes(w));
      const regMatchedInDoc = eipa_reg_number && docText.toLowerCase().includes(eipa_reg_number.trim().toLowerCase());

      if (docText.length >= 40 && !hasSignals && !titleMatchedInDoc && !regMatchedInDoc) {
        riskDelta += 40;
        reasons.push('⚠️ Uploaded copyright PDF text does not mention copyright/EIPA ownership terms or this book title.');
      } else if (hasSignals || regMatchedInDoc || titleMatchedInDoc) {
        reasons.push('✓ Copyright PDF content verified for ownership/registration indicators.');
      } else {
        riskDelta += 25;
        reasons.push('ℹ️ Scanned image-only copyright PDF uploaded — queued for Admin visual review.');
      }

      return {
        inspected: true,
        validDoc: true,
        hasCopyrightSignals: Boolean(hasSignals || regMatchedInDoc || titleMatchedInDoc),
        riskDelta,
        reasons,
      };
    }

    return {
      inspected: true,
      validDoc: true,
      hasCopyrightSignals: false,
      riskDelta: 20,
      reasons: ['ℹ️ Image-based copyright certificate uploaded — queued for Admin visual inspection.'],
    };
  }

  if (/^https?:\/\/.+/i.test(rawUrl)) {
    return {
      inspected: false,
      validDoc: true,
      hasCopyrightSignals: false,
      riskDelta: 25,
      reasons: ['⚠️ External copyright URL provided — requires Admin verification before publishing live.'],
    };
  }

  return {
    inspected: false,
    validDoc: false,
    hasCopyrightSignals: false,
    riskDelta: 65,
    reasons: ['🚨 Invalid copyright document reference.'],
  };
}

// ── Automated Content Check Helpers ──────────────────────────────────────────

const GENERIC_AUTHOR_TOKENS = new Set([
  'user', 'admin', 'administrator', 'owner', 'author', 'unknown', 'default', 'pc',
  'laptop', 'desktop', 'microsoft', 'office', 'word', 'powerpoint', 'adobe', 'pdf',
  'hp', 'dell', 'lenovo', 'acer', 'asus', 'apple', 'mac', 'windows', 'google',
  'student', 'guest', 'test', 'getse',
]);

function nameMatchesUploader(detectedName, uploaderUsername, uploaderEmail, uploaderVerifiedName = '') {
  const normDetected = normalizeText(detectedName);
  if (!normDetected) return true;
  const detectedTokens = normDetected.split(' ').filter((t) => t.length >= 2);
  if (detectedTokens.length === 0) return true;
  if (detectedTokens.every((t) => GENERIC_AUTHOR_TOKENS.has(t))) return true;

  const emailLocal = String(uploaderEmail || '').split('@')[0];
  const uploaderNorm = normalizeText(`${uploaderUsername || ''} ${emailLocal} ${uploaderVerifiedName || ''}`);
  const uploaderTokens = uploaderNorm.split(' ').filter((t) => t.length >= 2);

  return detectedTokens.some((dt) =>
    uploaderTokens.some((ut) => ut.includes(dt) || dt.includes(ut))
  );
}

function scanThirdPartyCopyrightNotices(text, uploaderUsername, uploaderEmail, uploaderVerifiedName = '') {
  const findings = [];
  if (!text) return findings;

  const headAndTail = `${text.slice(0, 6000)}\n${text.slice(-4000)}`;
  const publisherRx = /\b(penguin\s+random\s+house|penguin\s+books|harpercollins|simon\s*&\s*schuster|macmillan\s+publishers|hachette|oxford\s+university\s+press|cambridge\s+university\s+press|mcgraw[-\s]?hill|pearson\s+education|elsevier|wiley|springer|mega\s+publishing|kuraz\s+publishing|shama\s+books|aster\s+nega)\b/gi;
  const pubMatches = Array.from(new Set((headAndTail.match(publisherRx) || []).map((m) => m.trim())));
  if (pubMatches.length > 0) {
    findings.push(`Third-party publisher imprint detected in manuscript: ${pubMatches.slice(0, 3).join(', ')}.`);
  }

  const copyrightLineRx = /(?:copyright\s*(?:©|\(c\))?|(?:©|\(c\)))\s*(?:19\d{2}|20\d{2})(?:\s*[-–]\s*(?:19\d{2}|20\d{2}))?\s*(?:by\s+)?([A-Z\u1200-\u137F][A-Za-z0-9\u1200-\u137F.,&\s'-]{2,48})/g;
  let m;
  while ((m = copyrightLineRx.exec(headAndTail)) !== null) {
    const claimant = (m[1] || '').split(/[\n\r.;]|all\s+rights/i)[0].trim();
    if (claimant.length >= 3 && !nameMatchesUploader(claimant, uploaderUsername, uploaderEmail, uploaderVerifiedName)) {
      findings.push(`Manuscript contains copyright notice attributed to "${claimant}" (does not match uploading author).`);
      break;
    }
  }

  return findings;
}

function scanAuthorAttribution(text, pdfInfo, uploaderUsername, uploaderEmail, uploaderVerifiedName = '') {
  const issues = [];
  const pdfAuthor = String(pdfInfo?.Author || '').trim();
  if (pdfAuthor && /[a-zA-Z\u1200-\u137F]{2,}/.test(pdfAuthor)) {
    if (!nameMatchesUploader(pdfAuthor, uploaderUsername, uploaderEmail, uploaderVerifiedName)) {
      issues.push(`PDF metadata Author ("${pdfAuthor}") differs from uploading account${uploaderVerifiedName ? ` / Fayda ID ("${uploaderVerifiedName}")` : ` (@${uploaderUsername || 'author'})`}.`);
    }
  }

  if (text) {
    const frontMatter = text.slice(0, 3000);
    const byLineRx = /(?:^|\n)\s*(?:written\s+by|authored\s+by|author\s*[:\-]|by|ደራሲ\s*[:፡\-])\s+([A-Z\u1200-\u137F][A-Za-z\u1200-\u137F.\s'-]{2,42})(?=\n|\r|$|,|\()/gm;
    let m;
    while ((m = byLineRx.exec(frontMatter)) !== null) {
      const candidate = (m[1] || '').trim();
      if (candidate.split(/\s+/).length <= 5 && !nameMatchesUploader(candidate, uploaderUsername, uploaderEmail, uploaderVerifiedName)) {
        issues.push(`Title page / front-matter attributes authorship to "${candidate}" instead of${uploaderVerifiedName ? ` Fayda-verified author "${uploaderVerifiedName}"` : ` @${uploaderUsername || 'author'}`}.`);
        break;
      }
    }
  }

  return { issues, pdfAuthor };
}

function detectInternalRepetition(text) {
  const norm = normalizeText(text);
  if (!norm) return { flagged: false, repeatedPct: 0, lexicalDiversity: 1, reason: null };

  const words = norm.split(' ').filter(Boolean);
  if (words.length < 60) {
    return { flagged: false, repeatedPct: 0, lexicalDiversity: 1, reason: null };
  }

  const uniqueCount = new Set(words).size;
  const lexicalDiversity = Number((uniqueCount / words.length).toFixed(3));

  const chunkSize = 25;
  const step = 12;
  const seen = new Map();
  let totalChunks = 0;
  let repeatedChunks = 0;

  for (let i = 0; i <= words.length - chunkSize; i += step) {
    const chunk = words.slice(i, i + chunkSize).join(' ');
    const h = crypto.createHash('sha1').update(chunk).digest('hex').slice(0, 12);
    totalChunks++;
    const prevIdx = seen.get(h);
    if (prevIdx !== undefined && totalChunks - prevIdx >= 3) {
      repeatedChunks++;
    } else if (prevIdx === undefined) {
      seen.set(h, totalChunks);
    }
  }

  const repeatedPct = totalChunks > 0 ? Math.round((repeatedChunks / totalChunks) * 100) : 0;

  if (repeatedChunks >= 5 || (repeatedChunks >= 3 && repeatedPct >= 10)) {
    return {
      flagged: true,
      repeatedPct,
      lexicalDiversity,
      reason: `Internal repetition detected: ${repeatedPct}% of manuscript sections (${repeatedChunks} blocks) are duplicated/recycled within the file.`,
    };
  }

  if (words.length >= 150 && lexicalDiversity < 0.16) {
    return {
      flagged: true,
      repeatedPct,
      lexicalDiversity,
      reason: `Abnormally repetitive text detected (only ${Math.round(lexicalDiversity * 100)}% unique vocabulary across ${words.length} words).`,
    };
  }

  return { flagged: false, repeatedPct, lexicalDiversity, reason: null };
}

const FREE_ONLINE_PATTERNS = [
  { label: 'Project Gutenberg', rx: /\b(project\s+gutenberg|gutenberg\.org)\b/i },
  { label: 'Internet Archive', rx: /\b(internet\s+archive|archive\.org\/details)\b/i },
  { label: 'Digitized by Google Books', rx: /\b(digitized\s+by\s+google|books\.google\.com)\b/i },
  { label: 'Open Library', rx: /\b(openlibrary\.org|open\s+library\s+edition)\b/i },
  { label: 'LibriVox / Wikisource', rx: /\b(librivox|wikisource|from\s+wikipedia,\s+the\s+free\s+encyclopedia)\b/i },
  { label: 'Pirate / Free PDF Mirror Watermark', rx: /\b(pdfdrive|z-?library|library\s+genesis|libgen\.|oceanofpdf|scribd\.com|docplayer)\b/i },
  { label: 'Preprint / Open Repository Watermark', rx: /\b(arxiv:\d{4}\.\d+|researchgate\.net\/publication|academia\.edu\/)\b/i },
];

async function checkFreelyAvailableOnline(title, manuscriptText, skipOnlineCheck = false) {
  const findings = [];
  const sampleText = `${title || ''}\n${(manuscriptText || '').slice(0, 12000)}\n${(manuscriptText || '').slice(-4000)}`;

  for (const pat of FREE_ONLINE_PATTERNS) {
    const m = sampleText.match(pat.rx);
    if (m) {
      findings.push(`Free online source watermark/marker detected (${pat.label}: "${m[0]}").`);
    }
  }

  // Fast non-blocking check against OpenLibrary & Wikipedia when online
  if (!skipOnlineCheck && title && title.trim().length >= 5) {
    const cleanTitle = title.trim();
    const normCandidate = normalizeText(cleanTitle);

    try {
      const olResp = await axios.get('https://openlibrary.org/search.json', {
        params: { title: cleanTitle, limit: 3 },
        timeout: 2500,
      });
      const docs = Array.isArray(olResp.data?.docs) ? olResp.data.docs : [];
      const freeMatch = docs.find((d) => {
        const sim = stringSimilarity(cleanTitle, d.title || '');
        const hasFreeAccess = d.public_scan_b === true || d.ebook_access === 'public' || d.ebook_access === 'borrowable';
        return sim >= 0.88 && hasFreeAccess;
      });
      if (freeMatch) {
        findings.push(`Title "${freeMatch.title}" matches a freely readable/public-domain work on OpenLibrary.`);
      }
    } catch (_) {}

    if (manuscriptText && manuscriptText.length >= 200) {
      // Pick a clean middle sentence (> 55 chars) to probe Wikipedia
      const sentences = manuscriptText
        .slice(500, 6000)
        .split(/[.!?]\s+/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => s.length >= 55 && s.length <= 140 && /^[A-Za-z0-9]/.test(s));
      if (sentences.length > 0) {
        try {
          const probe = sentences[0].slice(0, 100);
          const wpResp = await axios.get('https://en.wikipedia.org/w/api.php', {
            params: { action: 'query', list: 'search', srsearch: `"${probe}"`, format: 'json', srlimit: 2 },
            headers: { 'User-Agent': 'GETSE-ContentGuard/1.0' },
            timeout: 2500,
          });
          const hits = wpResp.data?.query?.search || [];
          if (hits.length > 0 && normCandidate.length > 0) {
            findings.push(`Manuscript passage matches freely available online Wikipedia article ("${hits[0].title}").`);
          }
        } catch (_) {}
      }
    }
  }

  return Array.from(new Set(findings));
}

const CONTENT_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'book', 'story',
  'novel', 'tale', 'your', 'our', 'their', 'they', 'them', 'have', 'has', 'had', 'are',
  'was', 'were', 'will', 'can', 'could', 'would', 'should', 'what', 'when', 'where',
  'which', 'while', 'through', 'between', 'after', 'before', 'under', 'over', 'some',
  'more', 'most', 'very', 'also', 'just', 'like', 'into', 'onto', 'upon', 'than',
  'then', 'only', 'such', 'each', 'other', 'many', 'much', 'been', 'being', 'both',
  'written', 'author', 'edition', 'volume', 'chapter', 'part', 'introduction', 'guide',
  'ነው', 'ናቸው', 'እና', 'ወይም', 'ግን', 'ስለ', 'ላይ', 'ውስጥ', 'ከ', 'ለ', 'በ', 'የ',
]);

function extractContentKeywords(text) {
  const norm = normalizeText(text);
  if (!norm) return [];
  const words = norm.split(' ').filter((w) => w.length >= 3 && !CONTENT_STOPWORDS.has(w));
  return Array.from(new Set(words));
}

function tokenMatchesCorpus(token, corpusWords, corpusNorm) {
  if (corpusWords.has(token)) return true;
  if (token.length >= 5) {
    const stem = token.slice(0, Math.min(token.length - 1, 6));
    if (corpusNorm.includes(stem)) return true;
  }
  return false;
}

function verifyTitleDescriptionContentMatch({ title = '', description = '', manuscriptText = '', pdfInfo = {}, file_url = '' }) {
  const titleKeywords = extractContentKeywords(title);
  const descKeywords = extractContentKeywords(description);
  const normManuscript = normalizeText(`${manuscriptText || ''} ${pdfInfo?.Title || ''} ${pdfInfo?.Subject || ''}`);
  const manuscriptWords = normManuscript ? normManuscript.split(' ').filter(Boolean) : [];
  const corpusSet = new Set(manuscriptWords);

  if (manuscriptWords.length < 25) {
    const isAudioOnly = /\.(mp3|m4a|wav|aac|ogg|webm)(\?|#|$)/i.test(String(file_url || ''));
    return {
      status: 'FLAGGED',
      titleMatchPct: 0,
      descMatchPct: 0,
      titleDescOverlapPct: 0,
      findings: [
        isAudioOnly
          ? '🎧 Audiobook submission has no PDF manuscript text to verify Title, Description & Audio Content automatically — requires Admin inspection.'
          : '⚠️ Manuscript has insufficient selectable text (< 25 words) to verify that Title, Description, and Book Content match — requires Admin inspection.',
      ],
    };
  }

  let titleHits = 0;
  for (const tk of titleKeywords) {
    if (tokenMatchesCorpus(tk, corpusSet, normManuscript)) titleHits++;
  }
  const titleMatchPct = titleKeywords.length > 0 ? Math.round((titleHits / titleKeywords.length) * 100) : 100;

  let descHits = 0;
  for (const dk of descKeywords) {
    if (tokenMatchesCorpus(dk, corpusSet, normManuscript)) descHits++;
  }
  const descMatchPct = descKeywords.length > 0 ? Math.round((descHits / descKeywords.length) * 100) : 100;

  // Check overlap between Title and Description keywords as an extra signal
  const descSet = new Set(descKeywords);
  const titleDescShared = titleKeywords.filter((tk) => tokenMatchesCorpus(tk, descSet, normalizeText(description))).length;
  const titleDescOverlapPct = titleKeywords.length > 0 ? Math.round((titleDescShared / titleKeywords.length) * 100) : 100;

  const findings = [];
  if (titleKeywords.length > 0 && titleHits === 0) {
    findings.push(`🚨 Title mismatch: None of the title keywords (${titleKeywords.slice(0, 4).join(', ')}) appear in the uploaded manuscript content.`);
  } else if (titleKeywords.length >= 3 && titleMatchPct < 34) {
    findings.push(`⚠️ Weak title-to-content match: Only ${titleMatchPct}% of title keywords appear in the uploaded manuscript.`);
  }

  if (descKeywords.length >= 3 && descMatchPct < 20) {
    findings.push(`🚨 Description mismatch: Only ${descMatchPct}% of description keywords (${descHits}/${descKeywords.length}) appear in the uploaded manuscript content.`);
  } else if (descKeywords.length >= 4 && descMatchPct < 30) {
    findings.push(`⚠️ Low description-to-content match (${descMatchPct}% keyword coverage in manuscript).`);
  }

  return {
    status: findings.length > 0 ? 'FLAGGED' : 'PASS',
    titleMatchPct,
    descMatchPct,
    titleDescOverlapPct,
    findings,
  };
}

/**
 * Runs complete Amazon-style Automated Content Checking + EIPA verification pipeline
 * Checks:
 *  1. Copyright infringement
 *  2. Unauthorized use of another author's work
 *  3. Repeated or recycled content
 *  4. Content freely available online without permission
 *  5. Substantial similarity to books already published
 */
async function verifyCopyrightAndEipa(candidateBook) {
  const {
    title = '',
    description = '',
    file_url = '',
    eipa_reg_number = '',
    eipa_doc_url = '',
    author_id,
    currentBookId = null,
    is_free = true,
    skipOnlineCheck = false,
  } = candidateBook;

  const isPaidBook = !Boolean(is_free);
  const contentHash = computeFileHash(file_url);
  const flagReasons = [];
  let riskScore = 0.0;

  // Fetch submitting author info (including Fayda verified legal name)
  let uploaderUsername = '';
  let uploaderEmail = '';
  let uploaderFaydaVerified = false;
  let uploaderFaydaName = '';
  if (author_id) {
    try {
      const { rows: uRows } = await db.query(
        'SELECT username, email, COALESCE(fayda_verified, FALSE) AS fayda_verified, fayda_verified_name FROM users WHERE id = $1',
        [author_id]
      );
      if (uRows[0]) {
        uploaderUsername = uRows[0].username || '';
        uploaderEmail = uRows[0].email || '';
        uploaderFaydaVerified = Boolean(uRows[0].fayda_verified);
        uploaderFaydaName = uRows[0].fayda_verified_name || '';
      }
    } catch (_) {}
  }

  // Extract manuscript text & metadata
  const manuscript = await extractManuscriptContent(file_url);
  const manuscriptText = manuscript.text || '';
  const normManuscript = normalizeText(manuscriptText);
  const manuscriptWordCount = normManuscript ? normManuscript.split(' ').filter(Boolean).length : 0;
  const manuscriptTextHash = normManuscript ? computeContentHash(normManuscript) : null;
  const manuscriptFingerprint = buildTextFingerprint(manuscriptText);

  // Fetch existing books for comparison
  let query = `
    SELECT b.id, b.title, b.description, b.file_url, b.content_hash,
           b.manuscript_text_hash, b.manuscript_fingerprint,
           b.eipa_reg_number, b.eipa_status, b.copyright_status, b.author_id, u.username as author_name
    FROM books b
    JOIN users u ON b.author_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (currentBookId) {
    params.push(currentBookId);
    query += ` AND b.id != $${params.length}`;
  }
  const { rows: existingBooks } = await db.query(query, params);

  // Lazy-populate fingerprints for local books missing them so manuscript similarity always works
  for (const b of existingBooks) {
    if ((!Array.isArray(b.manuscript_fingerprint) || b.manuscript_fingerprint.length === 0) && b.file_url) {
      const localExisting = resolveLocalUploadPath(b.file_url);
      if (localExisting && fs.existsSync(localExisting)) {
        try {
          const ex = await extractManuscriptContent(b.file_url);
          if (ex.text) {
            const exNorm = normalizeText(ex.text);
            b.manuscript_text_hash = computeContentHash(exNorm);
            b.manuscript_fingerprint = buildTextFingerprint(ex.text);
            db.query(
              'UPDATE books SET manuscript_text_hash = $1, manuscript_fingerprint = $2 WHERE id = $3',
              [b.manuscript_text_hash, JSON.stringify(b.manuscript_fingerprint), b.id]
            ).catch(() => {});
          }
        } catch (_) {}
      }
    }
  }

  // Initialize 6-check breakdown
  const checks = {
    copyright_infringement: { label: 'Copyright Infringement', status: 'PASS', findings: [] },
    unauthorized_author_use: { label: "Unauthorized Use of Another Author's Work", status: 'PASS', findings: [] },
    repeated_recycled_content: { label: 'Repeated or Recycled Content', status: 'PASS', findings: [] },
    freely_available_online: { label: 'Content Freely Available Online Without Permission', status: 'PASS', findings: [] },
    substantial_similarity: { label: 'Substantially Similar to Published Books', status: 'PASS', findings: [] },
    title_description_content_match: { label: 'Title, Description & Content Match', status: 'PASS', findings: [] },
  };

  let maxTitleSimilarity = 0.0;
  let maxDescSimilarity = 0.0;
  let maxManuscriptSimilarity = 0.0;
  let matchedBook = null;
  let matchedTitleBook = null;
  let matchedContentBook = null;

  // ── CHECK 1: Copyright Infringement & Certificate Validation ─────────────────
  if (file_url) {
    const identicalFile = existingBooks.find(
      (b) =>
        (b.content_hash && b.content_hash === contentHash) ||
        (b.file_url && b.file_url.trim().toLowerCase() === file_url.trim().toLowerCase())
    );
    if (identicalFile) {
      riskScore += 90;
      const isOtherAuthor = parseInt(identicalFile.author_id, 10) !== parseInt(author_id, 10);
      const msg = `🚨 Exact duplicate manuscript file detected — identical to "${identicalFile.title}" (ID #${identicalFile.id}, by @${identicalFile.author_name}).`;
      flagReasons.push(msg);
      checks.copyright_infringement.status = 'FLAGGED';
      checks.copyright_infringement.findings.push(msg);
      if (isOtherAuthor) {
        checks.unauthorized_author_use.status = 'FLAGGED';
        checks.unauthorized_author_use.findings.push(msg);
      } else {
        checks.repeated_recycled_content.status = 'FLAGGED';
        checks.repeated_recycled_content.findings.push(msg);
      }
      matchedBook = { id: identicalFile.id, title: identicalFile.title, author: identicalFile.author_name, similarity_pct: 100 };
    }
  }

  const thirdPartyNotices = scanThirdPartyCopyrightNotices(manuscriptText, uploaderUsername, uploaderEmail, uploaderFaydaName);
  if (thirdPartyNotices.length > 0) {
    riskScore += 45;
    checks.copyright_infringement.status = 'FLAGGED';
    for (const n of thirdPartyNotices) {
      checks.copyright_infringement.findings.push(`🚨 ${n}`);
      flagReasons.push(`🚨 ${n}`);
    }
  }

  const docInspection = await inspectCopyrightDocument({
    eipa_doc_url,
    eipa_reg_number,
    title,
    bookFileHash: contentHash,
  });
  if (docInspection.reasons.length > 0) {
    flagReasons.push(...docInspection.reasons);
    if (!docInspection.validDoc) {
      checks.copyright_infringement.status = 'FLAGGED';
      checks.copyright_infringement.findings.push(...docInspection.reasons);
    }
  }
  riskScore += docInspection.riskDelta;

  let eipaValidation = { valid: false, reason: 'No EIPA certificate registered' };
  let eipaStatus = 'EIPA_PENDING';

  if (eipa_reg_number && eipa_reg_number.trim()) {
    eipaValidation = validateEipaFormat(eipa_reg_number);
    if (!eipaValidation.valid) {
      const msg = `⚠️ EIPA Format Warning: ${eipaValidation.reason}`;
      flagReasons.push(msg);
      riskScore += isPaidBook ? 30 : 15;
      checks.copyright_infringement.status = 'FLAGGED';
      checks.copyright_infringement.findings.push(msg);
    } else {
      const duplicateEipaBook = existingBooks.find(
        (b) =>
          b.eipa_reg_number &&
          b.eipa_reg_number.trim().toUpperCase() === eipaValidation.formatted &&
          parseInt(b.author_id, 10) !== parseInt(author_id, 10)
      );

      if (duplicateEipaBook) {
        riskScore = Math.max(riskScore, 95);
        eipaStatus = 'EIPA_REJECTED';
        const msg = `🚨 CRITICAL EIPA FRAUD: EIPA Certificate "${eipa_reg_number}" is already registered to "${duplicateEipaBook.title}" by @${duplicateEipaBook.author_name}.`;
        flagReasons.push(msg);
        checks.copyright_infringement.status = 'FLAGGED';
        checks.copyright_infringement.findings.push(msg);
        matchedBook = matchedBook || { id: duplicateEipaBook.id, title: duplicateEipaBook.title, author: duplicateEipaBook.author_name };
      } else if (docInspection.validDoc && docInspection.hasCopyrightSignals) {
        eipaStatus = 'EIPA_VERIFIED';
        riskScore = Math.max(0, riskScore - 10);
      }
    }
  } else {
    eipaStatus = 'EIPA_PENDING';
    riskScore += isPaidBook ? 25 : 10;
    flagReasons.push(
      isPaidBook
        ? '⚠️ Paid submission has no EIPA Registration Number — requires Admin review.'
        : 'ℹ️ No EIPA Registration Number provided.'
    );
  }

  // ── CHECK 2: Unauthorized Use of Another Author's Work ───────────────────────
  const authScan = scanAuthorAttribution(manuscriptText, manuscript.info, uploaderUsername, uploaderEmail, uploaderFaydaName);
  if (authScan.issues.length > 0) {
    riskScore += 40;
    checks.unauthorized_author_use.status = 'FLAGGED';
    for (const issue of authScan.issues) {
      checks.unauthorized_author_use.findings.push(`🚨 ${issue}`);
      flagReasons.push(`🚨 ${issue}`);
    }
  }

  // ── CHECK 3: Repeated or Recycled Content ────────────────────────────────────
  const internalRep = detectInternalRepetition(manuscriptText);
  if (internalRep.flagged && internalRep.reason) {
    riskScore += 45;
    checks.repeated_recycled_content.status = 'FLAGGED';
    checks.repeated_recycled_content.findings.push(`🚨 ${internalRep.reason}`);
    flagReasons.push(`🚨 ${internalRep.reason}`);
  }

  // ── CHECK 4: Freely Available Online Without Permission ──────────────────────
  const onlineFindings = await checkFreelyAvailableOnline(title, manuscriptText, skipOnlineCheck);
  if (onlineFindings.length > 0) {
    riskScore += 45;
    checks.freely_available_online.status = 'FLAGGED';
    for (const f of onlineFindings) {
      checks.freely_available_online.findings.push(`🚨 ${f}`);
      flagReasons.push(`🚨 ${f}`);
    }
  }

  // ── CHECK 5: Substantial Similarity (Manuscript + Title + Description) ───────
  for (const book of existingBooks) {
    if (title) {
      const titleSim = stringSimilarity(title, book.title);
      if (titleSim > maxTitleSimilarity) {
        maxTitleSimilarity = titleSim;
        matchedTitleBook = { id: book.id, title: book.title, author: book.author_name, author_id: book.author_id };
      }
    }

    if (description && book.description) {
      const descSim = jaccardSimilarity(description, book.description, 3);
      if (descSim > maxDescSimilarity) {
        maxDescSimilarity = descSim;
      }
    }

    if (manuscriptTextHash && book.manuscript_text_hash && manuscriptTextHash === book.manuscript_text_hash) {
      maxManuscriptSimilarity = 1.0;
      matchedContentBook = { id: book.id, title: book.title, author: book.author_name, author_id: book.author_id };
    } else if (manuscriptFingerprint.length > 0 && Array.isArray(book.manuscript_fingerprint) && book.manuscript_fingerprint.length > 0) {
      const msSim = compareFingerprints(manuscriptFingerprint, book.manuscript_fingerprint);
      if (msSim > maxManuscriptSimilarity) {
        maxManuscriptSimilarity = msSim;
        matchedContentBook = { id: book.id, title: book.title, author: book.author_name, author_id: book.author_id };
      }
    }
  }

  const titlePercent = Math.round(maxTitleSimilarity * 100);
  const descPercent = Math.round(maxDescSimilarity * 100);
  const manuscriptPercent = Math.round(maxManuscriptSimilarity * 100);

  if (manuscriptPercent >= 30 && matchedContentBook) {
    riskScore += manuscriptPercent >= 65 ? 70 : 45;
    const isOtherAuthor = parseInt(matchedContentBook.author_id, 10) !== parseInt(author_id, 10);
    const msg = `🚨 Manuscript content is ${manuscriptPercent}% substantially similar to "${matchedContentBook.title}" (by @${matchedContentBook.author}).`;
    checks.substantial_similarity.status = 'FLAGGED';
    checks.substantial_similarity.findings.push(msg);
    flagReasons.push(msg);
    if (isOtherAuthor) {
      checks.unauthorized_author_use.status = 'FLAGGED';
      checks.unauthorized_author_use.findings.push(`🚨 High manuscript overlap (${manuscriptPercent}%) with another author's work ("${matchedContentBook.title}").`);
    } else {
      checks.repeated_recycled_content.status = 'FLAGGED';
      checks.repeated_recycled_content.findings.push(`⚠️ Recycled manuscript content (${manuscriptPercent}% overlap with your earlier book "${matchedContentBook.title}").`);
    }
    matchedBook = matchedBook || { ...matchedContentBook, similarity_pct: manuscriptPercent };
  }

  if (titlePercent >= 75 && matchedTitleBook) {
    riskScore += titlePercent >= 90 ? 45 : 30;
    const msg = `⚠️ Title is ${titlePercent}% similar to existing book "${matchedTitleBook.title}" (by @${matchedTitleBook.author}).`;
    checks.substantial_similarity.status = 'FLAGGED';
    checks.substantial_similarity.findings.push(msg);
    flagReasons.push(msg);
    matchedBook = matchedBook || { ...matchedTitleBook, similarity_pct: titlePercent };
  }

  if (descPercent >= 50) {
    riskScore += descPercent >= 75 ? 40 : 25;
    const msg = `⚠️ Description has ${descPercent}% text overlap with an existing published book.`;
    checks.substantial_similarity.status = 'FLAGGED';
    checks.substantial_similarity.findings.push(msg);
    flagReasons.push(msg);
  }

  // ── CHECK 6: Title, Description & Manuscript Content Consistency ─────────────
  const consistency = verifyTitleDescriptionContentMatch({
    title,
    description,
    manuscriptText,
    pdfInfo: manuscript.info,
    file_url,
  });
  if (consistency.status === 'FLAGGED') {
    riskScore += (consistency.titleMatchPct === 0 || consistency.descMatchPct < 20) ? 45 : 25;
    checks.title_description_content_match.status = 'FLAGGED';
    checks.title_description_content_match.findings.push(...consistency.findings);
    flagReasons.push(...consistency.findings);
  }

  riskScore = Math.min(100.0, Math.max(0.0, Math.round(riskScore * 100) / 100));

  const anyCheckFlagged = Object.values(checks).some((c) => c.status === 'FLAGGED');
  const isFlagged = anyCheckFlagged || riskScore >= 30.0 || !docInspection.validDoc || (isPaidBook && eipaStatus !== 'EIPA_VERIFIED');
  const copyrightStatus = isFlagged ? 'FLAGGED' : 'PENDING';

  if (copyrightStatus === 'FLAGGED' && eipaStatus === 'EIPA_VERIFIED') {
    eipaStatus = 'EIPA_PENDING';
  }

  return {
    copyright_status: copyrightStatus,
    copyright_score: riskScore,
    eipa_status: eipaStatus,
    eipa_reg_number: eipaValidation.formatted || eipa_reg_number,
    content_hash: contentHash,
    manuscript_text_hash: manuscriptTextHash,
    manuscript_fingerprint: manuscriptFingerprint,
    manuscript_word_count: manuscriptWordCount,
    manuscript_pages: manuscript.numPages || 0,
    pdf_author_meta: authScan.pdfAuthor || null,
    author_fayda_verified: uploaderFaydaVerified,
    author_fayda_name: uploaderFaydaVerified ? uploaderFaydaName : null,
    document_inspected: docInspection.inspected,
    document_valid: docInspection.validDoc,
    title_similarity_pct: titlePercent,
    description_similarity_pct: descPercent,
    manuscript_similarity_pct: manuscriptPercent,
    title_content_match_pct: consistency.titleMatchPct,
    description_content_match_pct: consistency.descMatchPct,
    matched_book: matchedBook,
    checks,
    flag_reasons: Array.from(new Set(flagReasons)),
    is_flagged: copyrightStatus === 'FLAGGED',
    is_safe: copyrightStatus === 'PENDING',
  };
}

const STRONG_GOV_PATTERNS = [
  /ministry\s+of\s+[a-z\s]{3,40}/i,
  /federal\s+democratic\s+republic\s+of\s+ethiopia/i,
  /\bfdre\b/i,
  /government\s+of\s+ethiopia/i,
  /federal\s+negarit\s+gazet/i,
  /negarit\s+gazet/i,
  /house\s+of\s+peoples['’]?\s+representatives/i,
  /council\s+of\s+ministers/i,
  /ethiopian\s+constitution/i,
  /national\s+curriculum/i,
  /regional\s+education\s+bureau/i,
  /education\s+bureau/i,
  /national\s+bank\s+of\s+ethiopia/i,
  /ministry\s+of\s+education/i,
  /\bm\.?o\.?e\.?\b/i,
  /ትምህርት\s*ሚኒስቴር/,
  /የኢትዮጵያ\s*ፌዴራላዊ\s*ዲሞክራሲያዊ\s*ሪፐብሊክ/,
  /ኢፌዴሪ/,
  /ነጋሪት\s*ጋዜጣ/,
  /የሕዝብ\s*ተወካዮች\s*ምክር\s*ቤት/,
  /የሚኒስትሮች\s*ምክር\s*ቤት/,
  /ሕገ\s*መንግሥት/,
  /ሥርዓተ\s*ትምህርት/,
  /የትምህርት\s*ቢሮ/,
];

const SUPPORTING_GOV_PATTERNS = [
  /\bproclamation\b/i,
  /\bdirective\b/i,
  /\bregulation\b/i,
  /\bconstitution\b/i,
  /\btextbook\b/i,
  /\bstudent\s+textbook\b/i,
  /\bteacher['’]?s\s+guide\b/i,
  /\bcurriculum\b/i,
  /\bgovernment\b/i,
  /\bnational\b/i,
  /\bpublic\s+domain\b/i,
  /\bfederal\b/i,
  /\bauthority\b/i,
  /\bagency\b/i,
  /\bcommission\b/i,
  /\binstitute\b/i,
  /መንግሥት/,
  /ሚኒስቴር/,
  /ብሔራዊ/,
  /አዋጅ/,
  /ደንብ/,
  /መመሪያ/,
  /የተማሪ\s*መጽሐፍ/,
  /ባለስልጣን/,
  /ኮሚሽን/,
];

/**
 * Verifies whether a submitted book is genuinely prepared by a government / national institution.
 */
async function verifyGovernmentBook({ title = '', description = '', file_url = '', gov_institution = '' }) {
  const manuscript = await extractManuscriptContent(file_url);
  const pdfText = manuscript.text || extractPdfSignals(file_url);
  const contentHash = computeFileHash(file_url);
  const normText = normalizeText(pdfText);
  const manuscriptTextHash = normText ? computeContentHash(normText) : null;
  const manuscriptFingerprint = buildTextFingerprint(pdfText);
  const combinedText = `${title}\n${description}\n${gov_institution}\n${pdfText}`;

  const matchedMarkers = [];
  let strongMatches = 0;
  let supportingMatches = 0;

  for (const rx of STRONG_GOV_PATTERNS) {
    const m = combinedText.match(rx);
    if (m) {
      strongMatches++;
      matchedMarkers.push(m[0].trim());
    }
  }

  for (const rx of SUPPORTING_GOV_PATTERNS) {
    const m = combinedText.match(rx);
    if (m) {
      supportingMatches++;
      if (!matchedMarkers.includes(m[0].trim())) {
        matchedMarkers.push(m[0].trim());
      }
    }
  }

  const pdfMatches = pdfText
    ? [...STRONG_GOV_PATTERNS, ...SUPPORTING_GOV_PATTERNS].some((rx) => rx.test(pdfText))
    : false;

  const cleanInstitution = String(gov_institution || '').trim();
  const institutionHasGovTerm =
    STRONG_GOV_PATTERNS.some((rx) => rx.test(cleanInstitution)) ||
    SUPPORTING_GOV_PATTERNS.some((rx) => rx.test(cleanInstitution));

  if (file_url) {
    const { rows: dupRows } = await db.query(
      `SELECT id, title FROM books WHERE content_hash = $1 OR LOWER(file_url) = LOWER($2) LIMIT 1`,
      [contentHash, file_url.trim()]
    );
    if (dupRows.length > 0) {
      return {
        verified: false,
        institution: cleanInstitution || null,
        matched_markers: matchedMarkers.slice(0, 6),
        content_hash: contentHash,
        manuscript_text_hash: manuscriptTextHash,
        manuscript_fingerprint: manuscriptFingerprint,
        reason: `Duplicate File Detected: This PDF is already submitted as "${dupRows[0].title}".`,
      };
    }
  }

  const verified =
    strongMatches >= 1 ||
    (pdfMatches && supportingMatches >= 1) ||
    (institutionHasGovTerm && supportingMatches >= 2);

  const detectedInstitution =
    cleanInstitution ||
    matchedMarkers.find((m) => /ministry|fdre|negarit|bureau|bank|council|house|ሚኒስቴር|ኢፌዴሪ|ነጋሪት|ቢሮ/i.test(m)) ||
    'Federal Government / National Publication';

  if (!verified) {
    return {
      verified: false,
      institution: cleanInstitution || null,
      matched_markers: matchedMarkers.slice(0, 6),
      content_hash: contentHash,
      manuscript_text_hash: manuscriptTextHash,
      manuscript_fingerprint: manuscriptFingerprint,
      reason:
        'Government Verification Failed: Include the official government institution (e.g. Ministry of Education, FDRE, Negarit Gazeta) in the institution field, title/description, or PDF document.',
    };
  }

  const consistency = verifyTitleDescriptionContentMatch({
    title,
    description,
    manuscriptText: pdfText,
    pdfInfo: manuscript.info,
    file_url,
  });

  if (consistency.status === 'FLAGGED') {
    return {
      verified: false,
      institution: detectedInstitution,
      matched_markers: matchedMarkers.slice(0, 6),
      content_hash: contentHash,
      manuscript_text_hash: manuscriptTextHash,
      manuscript_fingerprint: manuscriptFingerprint,
      title_content_match_pct: consistency.titleMatchPct,
      description_content_match_pct: consistency.descMatchPct,
      reason: consistency.findings.join(' '),
    };
  }

  return {
    verified: true,
    institution: detectedInstitution,
    matched_markers: matchedMarkers.slice(0, 6),
    content_hash: contentHash,
    manuscript_text_hash: manuscriptTextHash,
    manuscript_fingerprint: manuscriptFingerprint,
    title_content_match_pct: consistency.titleMatchPct,
    description_content_match_pct: consistency.descMatchPct,
    reason: `Verified as an official government/national publication (${detectedInstitution}). Title, description, and manuscript content match. Queued for Admin final approval.`,
  };
}

module.exports = {
  verifyCopyrightAndEipa,
  verifyGovernmentBook,
  validateEipaFormat,
  stringSimilarity,
  jaccardSimilarity,
  computeContentHash,
  extractManuscriptContent,
  buildTextFingerprint,
  compareFingerprints,
};
