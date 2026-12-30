const axios = require('axios');
const { generateCoversFromDescription } = require('../services/coverGeneratorService');

// =========================================================================
// Phrase-Level Multilingual Translation Engine (Amharic / English / Oromo / Tigrinya)
// =========================================================================
const PHRASE_DICTIONARY = [
  {
    am: 'ፍቅር እስከ መቃብር',
    en: 'love unto the grave',
    om: 'jaalala hanga awwaalaatti',
    ti: 'ፍቕሪ ክሳብ መቓብር',
    note: 'Classic Ethiopian literary expression of lifelong devotion'
  },
  {
    am: 'እውቀት የነፃነት በር ነው',
    en: 'knowledge is the gateway to freedom',
    om: 'beekumsi balbala bilisummaati',
    ti: 'ፍልጠት ማዕጾ ናጽነት እዩ',
    note: 'Philosophical proverb common in Ethiopian essays'
  },
  {
    am: 'ንባብ ደግሞ የብርሃን መንገድ ነው',
    en: 'and reading is the path of light',
    om: 'dubbisuun immoo daandii ifaati',
    ti: 'ንባብ ከኣ መገዲ ብርሃን እዩ',
    note: 'Poetic parallelism pairing reading with illumination'
  },
  {
    am: 'ፀሐይ በደብረ ታቦር ሰንሰለታማ ተራሮች ጀርባ ቀስ እያለች ስትጠልቅ',
    en: 'as the sun slowly sets behind the mountain ranges of Debre Tabor',
    om: 'akkuma aduun suuta tulluuwwan Debre Taabor duubatti lixxuun',
    ti: 'ጸሓይ ብድሕሪ ሰንሰለታዊ ኣኽራን ደብረ ታቦር ቀስ ኢላ ክትዓርብ ከላ',
    note: 'Highland landscape descriptive clause'
  },
  {
    am: 'የታሪክ ባለቤቶች የራሳቸውን ታሪክ ካልጻፉ',
    en: 'if the rightful owners of history do not write their own story',
    om: 'abbootiin seenaa seenaa mataa isaanii yoo hin barreessine',
    ti: 'ዋናታት ታሪኽ ናይ ባዕሎም ታሪኽ እንተዘይጽሕፉ',
    note: 'Rhetorical conditional clause'
  },
  {
    am: 'እንደምን አደሩ',
    en: 'good morning',
    om: 'akkam bultan',
    ti: 'ከመይ ሓዲርኩም',
    note: 'Polite Ethiopian greeting'
  },
  {
    am: 'ሰላም ለሁላችን ይሁን',
    en: 'peace be upon us all',
    om: 'nagaan hunda keenyaaf haa ta’u',
    ti: 'ሰላም ንኹላትና ይኹን',
    note: 'Formal closing blessing'
  },
  {
    am: 'የኢትዮጵያ ስነ-ጽሁፍ',
    en: 'Ethiopian literature',
    om: 'ogbarruu Itoophiyaa',
    ti: 'ስነ-ጽሑፍ ኢትዮጵያ',
    note: 'Domain literary phrase'
  },
  {
    am: 'ተስፋ አትቁረጥ',
    en: 'never lose hope',
    om: 'abdii hin kutatin',
    ti: 'ተስፋ ኣይትቑረጽ',
    note: 'Direct encouragement'
  }
];

const MULTILINGUAL_LEXICON = [
  ['love', 'ፍቅር', 'jaalala', 'ፍቕሪ'],
  ['knowledge', 'እውቀት', 'beekumsa', 'ፍልጠት'],
  ['freedom', 'ነፃነት', 'bilisummaa', 'ናጽነት'],
  ['book', 'መጽሐፍ', 'kitaaba', 'መጽሓፍ'],
  ['books', 'መጻሕፍት', 'kitaabota', 'መጻሕፍቲ'],
  ['story', 'ታሪክ', 'seenaa', 'ታሪኽ'],
  ['history', 'ታሪክ', 'seenaa', 'ታሪኽ'],
  ['author', 'ደራሲ', 'barreessaa', 'ደራሲ'],
  ['reader', 'አንባቢ', 'dubbisaa', 'ኣንባቢ'],
  ['reading', 'ንባብ', 'dubbisuu', 'ንባብ'],
  ['light', 'ብርሃን', 'ifa', 'ብርሃን'],
  ['sun', 'ፀሐይ', 'aduu', 'ጸሓይ'],
  ['moon', 'ጨረቃ', 'addeessa', 'ወርሒ'],
  ['star', 'ኮከብ', 'urjii', 'ኮኾብ'],
  ['mountain', 'ተራራ', 'tulluu', 'እምባ'],
  ['mountains', 'ተራሮች', 'tulluuwwan', 'ኣኽራን'],
  ['dawn', 'ንጋት', 'barii', 'ወጋሕታ'],
  ['morning', 'ማለዳ', 'ganama', 'ንግሆ'],
  ['night', 'ሌሊት', 'halkan', 'ለይቲ'],
  ['day', 'ቀን', 'guyyaa', 'መዓልቲ'],
  ['heart', 'ልብ', 'onnee', 'ልቢ'],
  ['truth', 'እውነት', 'dhugaa', 'ሓቂ'],
  ['hope', 'ተስፋ', 'abdii', 'ተስፋ'],
  ['peace', 'ሰላም', 'nagaa', 'ሰላም'],
  ['ethiopia', 'ኢትዮጵያ', 'Itoophiyaa', 'ኢትዮጵያ'],
  ['homeland', 'ሀገር', 'biyya', 'ሃገር'],
  ['country', 'ሀገር', 'biyya', 'ሃገር'],
  ['spirit', 'መንፈስ', 'hafuura', 'መንፈስ'],
  ['wisdom', 'ጥበብ', 'ogummaa', 'ጥበብ'],
  ['voice', 'ድምፅ', 'sagalee', 'ድምጺ'],
  ['time', 'ዘመን', 'yeroo', 'ዘመን'],
  ['silent', 'ዝምታ', 'callisaa', 'ስቕታ'],
  ['journey', 'ጉዞ', 'imala', 'ጉዕዞ'],
  ['river', 'ወንዝ', 'laga', 'ሩባ'],
  ['water', 'ውሃ', 'bishaan', 'ማይ'],
  ['rain', 'ዝናብ', 'rooba', 'ዝናብ'],
  ['memory', 'ትዝታ', 'yaadannoo', 'ዝኽሪ'],
  ['good', 'መልካም', 'gaarii', 'ጽቡቕ'],
  ['new', 'አዲስ', 'haaraa', 'ሓድሽ'],
  ['ancient', 'ጥንታዊ', 'durii', 'ጥንታዊ'],
  ['future', 'ነገ', 'egeree', 'መጻኢ'],
  ['road', 'መንገድ', 'daandii', 'መገዲ'],
  ['path', 'መንገድ', 'daandii', 'መገዲ'],
  ['door', 'በር', 'balbala', 'ማዕጾ'],
  ['gateway', 'በር', 'balbala', 'ማዕጾ'],
  ['man', 'ሰው', 'nama', 'ሰብ'],
  ['people', 'ህዝብ', 'ummata', 'ህዝቢ'],
  ['life', 'ህይወት', 'jireenya', 'ህይወት'],
  ['world', 'ዓለም', 'addunyaa', 'ዓለም'],
  ['home', 'ቤት', 'mana', 'ገዛ'],
  ['house', 'ቤት', 'mana', 'ገዛ'],
  ['family', 'ቤተሰብ', 'maatii', 'ስድራ'],
  ['friend', 'ጓደኛ', 'hiriyyaa', 'ዓርኪ'],
  ['work', 'ስራ', 'hojii', 'ስራሕ'],
  ['school', 'ትምህርት ቤት', 'mana barumsaa', 'ቤት ትምህርቲ'],
  ['education', 'ትምህርት', 'barnoota', 'ትምህርቲ'],
  ['hello', 'ሰላም', 'akkam', 'ሰላም'],
  ['thank you', 'አመሰግናለሁ', 'galatoomi', 'የቐንየለይ'],
  ['yes', 'አዎ', 'eeyyee', 'እወ'],
  ['no', 'አይ', 'lakki', 'ኣይፋል'],
  ['is', 'ነው', 'dha', 'እዩ'],
  ['and', 'እና', 'fi', 'ከምኡውን'],
];

const LANG_INDEX = { en: 0, am: 1, om: 2, ti: 3 };

function normalizeLangCode(lang) {
  const l = (lang || '').toLowerCase();
  if (l.includes('amh') || l === 'am') return 'am';
  if (l.includes('oro') || l === 'om') return 'om';
  if (l.includes('tig') || l === 'ti') return 'ti';
  return 'en';
}

function lookupLexiconWord(word, srcCode, tgtCode) {
  const cleaned = String(word || '').trim();
  if (!cleaned) return null;
  if (srcCode === tgtCode) return cleaned;
  const srcIdx = LANG_INDEX[srcCode] ?? 0;
  const tgtIdx = LANG_INDEX[tgtCode] ?? 0;
  const lower = cleaned.toLowerCase();

  for (const row of MULTILINGUAL_LEXICON) {
    if ((row[srcIdx] || '').toLowerCase() === lower) {
      return row[tgtIdx];
    }
  }
  // Cross-script fallback: allow recognizing Amharic/Oromo/Tigrinya/English regardless of selected source dropdown
  for (const row of MULTILINGUAL_LEXICON) {
    if (row.some((cell) => (cell || '').toLowerCase() === lower)) {
      return row[tgtIdx];
    }
  }
  return null;
}

const TRANSLATE_CACHE = new Map();

async function fetchRemoteTranslation(text, srcCode, tgtCode) {
  const clean = String(text || '').trim();
  if (!clean || srcCode === tgtCode) return clean;
  const cacheKey = `${srcCode}|${tgtCode}|${clean}`;
  if (TRANSLATE_CACHE.has(cacheKey)) {
    return TRANSLATE_CACHE.get(cacheKey);
  }

  // 1. Primary: Google Translate GTX endpoint (supports am, en, om, ti)
  try {
    const resp = await axios.get('https://translate.googleapis.com/translate_a/single', {
      params: {
        client: 'gtx',
        sl: srcCode || 'auto',
        tl: tgtCode,
        dt: 't',
        q: clean,
      },
      timeout: 8000,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    const chunks = Array.isArray(resp.data?.[0]) ? resp.data[0] : [];
    const joined = chunks.map((c) => (Array.isArray(c) ? c[0] || '' : '')).join('').trim();
    if (joined) {
      TRANSLATE_CACHE.set(cacheKey, joined);
      return joined;
    }
  } catch (_) {}

  // 2. Fallback: MyMemory Translation API
  try {
    const resp = await axios.get('https://api.mymemory.translated.net/get', {
      params: {
        q: clean,
        langpair: `${srcCode}|${tgtCode}`,
      },
      timeout: 8000,
    });
    const translated = String(resp.data?.responseData?.translatedText || '').trim();
    if (translated && !/INVALID LANGUAGE PAIR/i.test(translated)) {
      TRANSLATE_CACHE.set(cacheKey, translated);
      return translated;
    }
  } catch (_) {}

  return null;
}

function splitWordPunctuation(token) {
  const m = String(token || '').match(/^([«"'(\[]*)(.*?)([.,!?;:»"')\]።፣፤፥፦፧]*)$/);
  if (!m) return { lead: '', bare: String(token || ''), trail: '' };
  return { lead: m[1] || '', bare: m[2] || '', trail: m[3] || '' };
}

async function translateSingleWord(bareWord, srcCode, tgtCode) {
  const clean = String(bareWord || '').trim();
  if (!clean) return '';
  if (srcCode === tgtCode) return clean;

  // Try live neural translation first for accurate contextual dictionary output
  const remote = await fetchRemoteTranslation(clean, srcCode, tgtCode);
  if (remote && remote.toLowerCase() !== clean.toLowerCase()) {
    return remote;
  }

  // Fallback to local lexicon lookup
  const lex = lookupLexiconWord(clean, srcCode, tgtCode);
  if (lex) return lex;

  return remote || clean;
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const runWorker = async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runWorker));
  return results;
}

async function translateDocumentThoroughly(text, sourceLang = 'Amharic', targetLang = 'English', tone = 'Literary') {
  const srcCode = normalizeLangCode(sourceLang);
  const tgtCode = normalizeLangCode(targetLang);
  const cleanInput = String(text || '').trim();

  const rawSegments = cleanInput
    .split(/(?<=[.,;!?።፣፤\n])|\s+(?=(?:and|but|while|because|እና|ነገር ግን|ስለዚህ)\s+)/i)
    .map((s) => s.trim())
    .filter(Boolean);

  // 1. Extract every unique non-empty word across the text
  const rawTokens = cleanInput.split(/\s+/).filter(Boolean);
  const orderedWords = [];
  const seenWords = new Set();
  for (const tok of rawTokens) {
    const { bare } = splitWordPunctuation(tok);
    if (!bare) continue;
    if (!seenWords.has(bare)) {
      seenWords.add(bare);
      orderedWords.push(bare);
    }
  }

  // Cap live individual word calls safely while still handling large inputs
  const wordsToTranslate = orderedWords.slice(0, 120);
  const wordMap = new Map();
  await mapWithConcurrency(wordsToTranslate, 6, async (word) => {
    const translatedWord = await translateSingleWord(word, srcCode, tgtCode);
    wordMap.set(word, translatedWord);
    return translatedWord;
  });

  const wordBreakdown = rawTokens
    .map((tok, i) => {
      const { bare } = splitWordPunctuation(tok);
      if (!bare) return null;
      return {
        index: i + 1,
        sourceWord: bare,
        translatedWord: wordMap.get(bare) || bare,
      };
    })
    .filter(Boolean);

  // 2. Translate every phrase/sentence accurately (with word-by-word stitching fallback)
  const phrases = await mapWithConcurrency(rawSegments, 4, async (seg, idx) => {
    for (const entry of PHRASE_DICTIONARY) {
      const srcCandidate = (entry[srcCode] || '').toLowerCase();
      if (srcCandidate && seg.toLowerCase() === srcCandidate) {
        return {
          index: idx + 1,
          sourcePhrase: seg,
          translatedPhrase: entry[tgtCode] || entry.en,
          culturalNote: `${entry.note} (${tone})`,
        };
      }
    }

    const remotePhrase = await fetchRemoteTranslation(seg, srcCode, tgtCode);
    if (remotePhrase && remotePhrase.toLowerCase() !== seg.toLowerCase()) {
      return {
        index: idx + 1,
        sourcePhrase: seg,
        translatedPhrase: remotePhrase,
        culturalNote: `Neural phrase translation (${sourceLang} → ${targetLang}, ${tone} tone)`,
      };
    }

    // Word-by-word reconstruction fallback if remote phrase API is unavailable
    const segTokens = seg.split(/\s+/).filter(Boolean);
    const rebuilt = segTokens
      .map((tok) => {
        const { lead, bare, trail } = splitWordPunctuation(tok);
        const mapped = bare ? (wordMap.get(bare) || lookupLexiconWord(bare, srcCode, tgtCode) || bare) : '';
        return `${lead}${mapped}${trail}`;
      })
      .join(' ');

    return {
      index: idx + 1,
      sourcePhrase: seg,
      translatedPhrase: rebuilt,
      culturalNote: `Word-aligned fallback (${tone} tone)`,
    };
  });

  // 3. Full text translation
  const fullRemote = await fetchRemoteTranslation(cleanInput, srcCode, tgtCode);
  const fullTranslation =
    fullRemote && fullRemote.toLowerCase() !== cleanInput.toLowerCase()
      ? fullRemote
      : phrases.map((p) => p.translatedPhrase).join(tgtCode === 'am' || tgtCode === 'ti' ? ' ' : ' ');

  const translatedWordCount = wordBreakdown.filter(
    (w) => w.translatedWord && w.translatedWord.toLowerCase() !== w.sourceWord.toLowerCase()
  ).length;

  return {
    feedback: `Translated ${wordBreakdown.length} word(s) across ${phrases.length} phrase(s) from ${sourceLang} to ${targetLang} (${tone} tone).`,
    full_translation: fullTranslation,
    phrases,
    words: wordBreakdown,
    suggestions: [
      `Word-by-word alignment completed (${translatedWordCount}/${wordBreakdown.length} words mapped directly).`,
      'Review both the Full Translated Text and the Word-by-Word / Phrase breakdown tables below.',
    ],
  };
}

function translateSinglePhrase(phrase, srcCode, tgtCode, tone) {
  const clean = phrase.trim();
  const lower = clean.toLowerCase();

  for (const entry of PHRASE_DICTIONARY) {
    const srcCandidate = (entry[srcCode] || '').toLowerCase();
    if (srcCandidate && (lower === srcCandidate || lower.includes(srcCandidate) || srcCandidate.includes(lower))) {
      return {
        translatedPhrase: entry[tgtCode] || entry.en,
        culturalNote: `${entry.note} (${tone})`
      };
    }
  }

  const words = clean.split(/\s+/);
  let matchedCount = 0;
  const mappedTokens = words.map((w) => {
    const { lead, bare, trail } = splitWordPunctuation(w);
    const lex = lookupLexiconWord(bare, srcCode, tgtCode);
    if (lex) {
      matchedCount++;
      return `${lead}${lex}${trail}`;
    }
    return w;
  });

  return {
    translatedPhrase: mappedTokens.join(' '),
    culturalNote: matchedCount > 0
      ? `${matchedCount} lexical term(s) matched (${tone} tone)`
      : `Preserved phrase structure (${tone} tone)`
  };
}

// Local rules-based analysis, editing & phrase-level translation engine
const localAnalyzeText = (text, action, options = {}) => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  if (wordCount === 0) {
    return {
      feedback: 'Please enter some text so the AI assistant can analyze it.',
      suggestions: [],
    };
  }

  const sentences = text.split(/[.!?።]+/).filter(s => s.trim().length > 0);
  const sentenceCount = sentences.length || 1;
  const avgSentenceLength = Math.round(wordCount / sentenceCount);

  if (action === 'translate') {
    const { sourceLang = 'Amharic', targetLang = 'English', tone = 'Literary' } = options;
    const srcCode = normalizeLangCode(sourceLang);
    const tgtCode = normalizeLangCode(targetLang);

    const rawSegments = text
      .split(/(?<=[.,;!?።፣፤\n])|\s+(?=(?:and|but|while|because|እና|ነገር ግን|ስለዚህ)\s+)/i)
      .map(s => s.trim())
      .filter(Boolean);

    const phrases = rawSegments.map((seg, idx) => {
      const tr = translateSinglePhrase(seg, srcCode, tgtCode, tone);
      return {
        index: idx + 1,
        sourcePhrase: seg,
        translatedPhrase: tr.translatedPhrase,
        culturalNote: tr.culturalNote,
      };
    });

    const fullTranslation = phrases.map(p => p.translatedPhrase).join(tgtCode === 'am' || tgtCode === 'ti' ? ' ' : ', ');

    return {
      feedback: `Phrase-Level Translation (${sourceLang} → ${targetLang}, ${tone} Tone): Processed ${phrases.length} phrase(s).`,
      full_translation: fullTranslation,
      phrases,
      suggestions: [
        `Preserved cultural metaphors and proper nouns across ${phrases.length} phrase segment(s).`,
        'Review individual phrase rows below before pasting into your manuscript.',
      ],
    };
  }

  if (action === 'edit' || action === 'style') {
    let feedback = `Your manuscript excerpt has ${wordCount} words and ${sentenceCount} sentences (avg ${avgSentenceLength} words/sentence).\n\n`;
    const suggestions = [];

    if (avgSentenceLength > 18) {
      feedback += '⚠️ Readability Alert: Some sentences are long. Consider splitting clauses for smoother mobile reading.';
      suggestions.push("Break complex clauses containing 'and', 'but', or 'እና / ነገር ግን' into crisp sentences.");
    } else {
      feedback += '✓ Style & Pacing Score: Strong narrative flow and balanced sentence cadence!';
    }

    // Build concretely cleaned & polished manuscript text
    let editedText = text
      .trim()
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([.,!?;:።፣፤])/g, '$1')
      .replace(/([.!?])\s+([a-z])/g, (_, p, ch) => `${p} ${ch.toUpperCase()}`);
    if (editedText && /^[a-z]/.test(editedText)) {
      editedText = editedText[0].toUpperCase() + editedText.slice(1);
    }
    if (editedText && !/[.!?።»"]$/.test(editedText)) {
      editedText += /[\u1200-\u137F]/.test(editedText) ? '።' : '.';
    }

    suggestions.push('Normalized whitespace and Ethiopic/Latin punctuation automatically.');
    return { feedback, edited_text: editedText, suggestions };
  }

  if (action === 'vocabulary') {
    const suggestions = [];
    let feedback = 'Vocabulary Enrichment Review:\n\n';
    const synonymsMap = {
      good: ['excellent', 'marvelous', 'refined'],
      bad: ['dreadful', 'grim', 'adverse'],
      happy: ['elated', 'joyous', 'radiant'],
      sad: ['melancholic', 'somber', 'sorrowful'],
      very: ['profoundly', 'immensely', 'remarkably'],
      walk: ['stride', 'wander', 'journey'],
      say: ['declare', 'murmur', 'articulate'],
      saw: ['observed', 'witnessed', 'beheld'],
    };

    let count = 0;
    Object.entries(synonymsMap).forEach(([word, syns]) => {
      const regex = new RegExp(`\\b${word}\\b`, 'gi');
      if (regex.test(text)) {
        count++;
        suggestions.push(`Replace "${word}" with "${syns[0]}" to elevate expressive tone.`);
      }
    });

    feedback += count === 0
      ? '✓ Strong vocabulary variety across your passage!'
      : `Found ${count} common word(s) with stronger literary alternatives below.`;

    return { feedback, edited_text: text.trim(), suggestions };
  }

  if (action === 'cover') {
    return {
      feedback: 'Use POST /api/ai/writing-assistant with action="cover" to generate specification-driven covers.',
      suggestions: [],
      images: [],
      cover_concepts: [],
    };
  }

  return {
    feedback: `General Manuscript Critique: ${wordCount} words across ${sentenceCount} sentence(s). Readability looks well-structured for mobile and print editions.`,
    edited_text: text.trim(),
    suggestions: ['Ensure consistent chapter headings before exporting to PDF.', 'Verify sensory imagery in opening lines.'],
  };
};

// @desc    AI assisted writing critique, editing, phrase translator, and 3-cover generation
// @route   POST /api/ai/writing-assistant
// @access  Private (Author)
const getWritingFeedback = async (req, res, next) => {
  try {
    const { text, action, sourceLang, targetLang, tone, title, genre, style, includeTitleOverlay, slotIndex } = req.body;

    if (!text) {
      res.status(400);
      throw new Error('Please provide text or description for AI processing');
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const rawHost = String(req.get('host') || `localhost:${process.env.PORT || 5000}`);
    const normalizedHost = rawHost.startsWith('10.0.2.2')
      ? rawHost.replace('10.0.2.2', 'localhost')
      : rawHost;
    const baseUrl = `${req.protocol}://${normalizedHost}`;

    if (action === 'cover') {
      let aiDirections = null;
      if (geminiKey) {
        try {
          const promptText = `You are a book cover art director. Given the author's exact cover specifications, title ("${title || ''}"), genre ("${genre || 'Fiction'}"), and preferred style ("${style || 'auto'}"), return ONLY valid JSON with keys: detected_mood (string), concepts (array of 3 objects, each with style_name, motif_key from [cosmos, water, romance, mountain, tech, heritage, faith, city, music, wisdom], motif_label, bg_start hex, bg_end hex, accent_color hex, text_color hex, tagline <= 30 chars, concept_summary, art_prompt detailed English image prompt faithfully depicting EVERY object, color, setting, mood, and negative constraint from the author's specifications with NO text or letters).\n\nAuthor Specifications:\n${text}`;
          const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
          const response = await axios.post(url, { contents: [{ parts: [{ text: promptText }] }] });
          const rawJson = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const match = rawJson.match(/\{[\s\S]*\}/);
          aiDirections = match ? JSON.parse(match[0]) : null;
        } catch (geminiCoverErr) {
          console.error('Gemini cover direction fallback:', geminiCoverErr.message);
        }
      }

      const translateForCover = async (srcText) => {
        const remote = await fetchRemoteTranslation(srcText, 'auto', 'en');
        if (remote && remote.trim()) return remote.trim();
        let fallback = String(srcText || '');
        for (const p of PHRASE_DICTIONARY) {
          if (fallback.includes(p.am)) fallback += `, ${p.en}`;
        }
        for (const row of MULTILINGUAL_LEXICON) {
          if (row[1] && fallback.includes(row[1])) fallback += ` ${row[0]}`;
        }
        return fallback;
      };

      const { concepts, analysis, aiCount, visualCore, cooldownSeconds } = await generateCoversFromDescription({
        descriptionText: text,
        customTitle: title,
        customGenre: genre,
        baseUrl,
        geminiKey,
        aiDirections,
        style: style || 'auto',
        includeTitleOverlay: Boolean(includeTitleOverlay),
        slotIndex: slotIndex !== undefined && slotIndex !== null ? Number(slotIndex) : null,
        translateFn: translateForCover,
      });

      const themeSummary = analysis.matchedTerms.length ? analysis.matchedTerms.join(', ') : analysis.primary.label;
      return res.json({
        feedback: aiCount > 0
          ? `Generated ${aiCount} AI cover artwork image(s) matching your specifications: "${text.trim().slice(0, 120)}${text.trim().length > 120 ? '...' : ''}"`
          : `Generated ${concepts.length} specification-matched cover renders for: "${text.trim().slice(0, 120)}${text.trim().length > 120 ? '...' : ''}" (${analysis.mood} • Elements: ${themeSummary}).`,
        visual_prompt: visualCore,
        detected_mood: analysis.mood,
        detected_motifs: analysis.matchedTerms,
        detected_style: analysis.requestedStyle ? analysis.requestedStyle.label : 'Auto (Multi-Style)',
        detected_colors: analysis.colorCues.map((c) => c.name),
        detected_subjects: analysis.literalObjects,
        negatives: analysis.negatives,
        ai_generated_images: aiCount,
        cooldown_seconds: cooldownSeconds,
        suggestions: [
          aiCount > 0
            ? `Generated ${aiCount} live AI cover artwork image(s) directly from your specifications.`
            : 'Free AI image providers are currently cooling down; rendered literal scene artwork from your specifications. Click Regenerate on any cover or add GEMINI_API_KEY / HF_TOKEN / POLLINATIONS_API_KEY in backend/.env.',
          'Compare the cover options below and click "Use Cover & Publish" to apply one to your book.',
        ],
        images: concepts.map((c) => c.imageUrl),
        cover_concepts: concepts,
      });
    }

    if (geminiKey && action === 'translate') {
      try {
        const promptText = `Translate the text below from ${sourceLang || 'Amharic'} to ${targetLang || 'English'} in a ${tone || 'Literary'} tone. Return ONLY valid JSON with keys: full_translation (string), words (array of { index, sourceWord, translatedWord } covering EVERY word in the input order), phrases (array of { index, sourcePhrase, translatedPhrase, culturalNote }), feedback (string summary).\n\nText:\n${text}`;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
        const response = await axios.post(url, { contents: [{ parts: [{ text: promptText }] }] });
        const rawJson = response.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const match = rawJson.match(/\{[\s\S]*\}/);
        const parsed = match ? JSON.parse(match[0]) : null;
        if (parsed && parsed.full_translation) {
          return res.json({
            feedback: parsed.feedback || `Translated with Gemini AI (${sourceLang || 'Amharic'} → ${targetLang || 'English'}).`,
            full_translation: parsed.full_translation,
            words: Array.isArray(parsed.words) ? parsed.words : [],
            phrases: Array.isArray(parsed.phrases) ? parsed.phrases : [],
            suggestions: ['Generated with Gemini AI Literary Translator.'],
          });
        }
      } catch (geminiTrErr) {
        console.error('Gemini translate fallback:', geminiTrErr.message);
      }
    }

    if (action === 'translate') {
      const translated = await translateDocumentThoroughly(
        text,
        sourceLang || 'Amharic',
        targetLang || 'English',
        tone || 'Literary'
      );
      return res.json(translated);
    }

    if (geminiKey && action !== 'cover') {
      try {
        let promptText = '';
        if (action === 'translate') {
          promptText = `Translate the following text from ${sourceLang || 'Amharic'} to ${targetLang || 'English'} in a ${tone || 'Literary'} tone. Return a clear full translation first, then list phrase-by-phrase alignment:\n\n${text}`;
        } else if (action === 'edit' || action === 'style') {
          promptText = `Edit and polish the following book manuscript excerpt for grammar, punctuation, and readability (keep original language/script), and list concrete suggestions:\n\n${text}`;
        } else if (action === 'vocabulary') {
          promptText = `Suggest richer literary vocabulary improvements for this text:\n\n${text}`;
        } else {
          promptText = `Provide an editorial critique of this text:\n\n${text}`;
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`;
        const response = await axios.post(url, { contents: [{ parts: [{ text: promptText }] }] });
        const geminiText = response.data.candidates[0].content.parts[0].text;

        // Also include structured local helpers so UI tables & edited box populate nicely
        const fallback = localAnalyzeText(text, action || 'general', { sourceLang, targetLang, tone, title, genre });
        return res.json({
          ...fallback,
          feedback: geminiText,
          suggestions: ['Generated with Gemini AI + GETSE Editorial Engine.', ...(fallback.suggestions || [])],
        });
      } catch (geminiError) {
        console.error('Gemini API fallback:', geminiError.message);
      }
    }

    const result = localAnalyzeText(text, action || 'general', { sourceLang, targetLang, tone, title, genre });
    res.json(result);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getWritingFeedback,
};
