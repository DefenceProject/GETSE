const axios = require('axios');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { Resvg } = require('@resvg/resvg-js');

const COVER_WIDTH = 512;
const COVER_HEIGHT = 720;

// Rate-limit state for keyless public endpoints
let pollinationsCooldownUntil = 0;
let hfZeroGpuCooldownUntil = 0;

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hashText(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const COVER_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'book', 'cover',
  'page', 'image', 'story', 'novel', 'tale', 'want', 'should', 'would', 'could', 'please',
  'make', 'create', 'design', 'generate', 'look', 'like', 'have', 'has', 'had', 'are',
  'was', 'were', 'will', 'can', 'their', 'they', 'them', 'through', 'between', 'after',
  'before', 'under', 'over', 'where', 'when', 'while', 'which', 'what', 'your', 'with',
  'background', 'foreground', 'scene', 'style', 'mood', 'color', 'colors', 'showing',
]);

const MOTIF_RULES = [
  {
    key: 'cosmos',
    label: 'Celestial & Starlight',
    keywords: ['star', 'stars', 'night', 'moon', 'crescent', 'sky', 'galaxy', 'cosmos', 'universe', 'space', 'planet', 'dream', 'midnight', 'comet', 'astronomy', 'ኮከብ', 'ሌሊት', 'ጨረቃ', 'ሰማይ', 'ህልም'],
    palettes: [
      { name: 'Midnight Indigo & Starlight', bg1: '#0B1026', bg2: '#1E1B4B', accent: '#FBBF24', soft: '#A5B4FC', text: '#F8FAFC', sub: '#C7D2FE' },
      { name: 'Abyssal Teal & Moonlight', bg1: '#042F2E', bg2: '#0F172A', accent: '#38BDF8', soft: '#E2E8F0', text: '#FFFFFF', sub: '#BAE6FD' },
      { name: 'Obsidian Violet & Comet Gold', bg1: '#2E1065', bg2: '#090D16', accent: '#FDE047', soft: '#F472B6', text: '#FAF5FF', sub: '#DDD6FE' },
    ],
  },
  {
    key: 'water',
    label: 'Rivers, Sea & Rain',
    keywords: ['river', 'nile', 'abay', 'abbay', 'lake', 'tana', 'ocean', 'sea', 'rain', 'storm', 'wave', 'waves', 'water', 'waterfall', 'boat', 'ship', 'island', 'coast', 'flood', 'ወንዝ', 'አባይ', 'ባህር', 'ዝናብ', 'ጣና', 'ውሃ'],
    palettes: [
      { name: 'Blue Nile & Sunset Amber', bg1: '#0C4A6E', bg2: '#082F49', accent: '#F59E0B', soft: '#38BDF8', text: '#F0F9FF', sub: '#BAE6FD' },
      { name: 'Stormy Slate & Seafoam', bg1: '#1E293B', bg2: '#0F766E', accent: '#99F6E4', soft: '#60A5FA', text: '#FFFFFF', sub: '#CCFBF1' },
      { name: 'Mist Ivory & Deep Azure', bg1: '#F0F9FF', bg2: '#E0F2FE', accent: '#0369A1', soft: '#0EA5E9', text: '#0C4A6E', sub: '#334155', light: true },
    ],
  },
  {
    key: 'romance',
    label: 'Love, Heart & Roses',
    keywords: ['love', 'romance', 'romantic', 'heart', 'hearts', 'kiss', 'wedding', 'marriage', 'passion', 'bride', 'lover', 'rose', 'flower', 'flowers', 'soul', 'ፍቅር', 'ልብ', 'ትዳር', 'ጽጌረዳ'],
    palettes: [
      { name: 'Velvet Rose & Warm Gold', bg1: '#6B0F2B', bg2: '#2D0614', accent: '#FBBF24', soft: '#FB7185', text: '#FFF1F2', sub: '#FECDD3' },
      { name: 'Blush Parchment & Crimson', bg1: '#FFF1F2', bg2: '#FFE4E6', accent: '#BE123C', soft: '#FB7185', text: '#4C0519', sub: '#881337', light: true },
      { name: 'Dusk Plum & Champagne', bg1: '#4A044E', bg2: '#1F122B', accent: '#FDBA74', soft: '#F472B6', text: '#FDF4FF', sub: '#F5D0FE' },
    ],
  },
  {
    key: 'mountain',
    label: 'Highlands, Sun & Nature',
    keywords: ['mountain', 'mountains', 'highland', 'highlands', 'hill', 'valley', 'peak', 'cliff', 'simien', 'bale', 'forest', 'tree', 'trees', 'nature', 'earth', 'sun', 'sunrise', 'sunset', 'dawn', 'horizon', 'village', 'garden', 'lion', 'ተራራ', 'ደን', 'ዛፍ', 'ፀሐይ', 'ንጋት', 'አንበሳ'],
    palettes: [
      { name: 'Simien Emerald & Dawn Gold', bg1: '#064E3B', bg2: '#022C22', accent: '#FBBF24', soft: '#34D399', text: '#ECFDF5', sub: '#A7F3D0' },
      { name: 'Terracotta Highlands & Sun', bg1: '#7C2D12', bg2: '#431407', accent: '#FDE047', soft: '#FB923C', text: '#FFF7ED', sub: '#FED7AA' },
      { name: 'Natural Linen & Pine', bg1: '#F7FEE7', bg2: '#ECFCCB', accent: '#15803D', soft: '#D97706', text: '#14532D', sub: '#3F6212', light: true },
    ],
  },
  {
    key: 'tech',
    label: 'Science, Future & Cyber',
    keywords: ['ai', 'tech', 'technology', 'cyber', 'cyberpunk', 'code', 'software', 'computer', 'future', 'futuristic', 'robot', 'digital', 'data', 'science', 'quantum', 'network', 'algorithm', 'virtual', 'ሳይንስ', 'ቴክኖሎጂ', 'ኮምፒውተር'],
    palettes: [
      { name: 'Cyber Matrix & Electric Cyan', bg1: '#090D16', bg2: '#111827', accent: '#22D3EE', soft: '#818CF8', text: '#ECFEFF', sub: '#A5F3FC' },
      { name: 'Quantum Cobalt & Neon Mint', bg1: '#172554', bg2: '#0F172A', accent: '#34D399', soft: '#60A5FA', text: '#EFF6FF', sub: '#93C5FD' },
      { name: 'Clean Lab White & Cobalt', bg1: '#F8FAFC', bg2: '#E2E8F0', accent: '#2563EB', soft: '#06B6D4', text: '#0F172A', sub: '#475569', light: true },
    ],
  },
  {
    key: 'heritage',
    label: 'Ethiopian Heritage & Crown',
    keywords: ['history', 'historical', 'ancient', 'birana', 'parchment', 'king', 'queen', 'empire', 'emperor', 'axum', 'lalibela', 'gondar', 'castle', 'palace', 'crown', 'war', 'battle', 'hero', 'freedom', 'adwa', 'sword', 'ታሪክ', 'ብራና', 'ንጉስ', 'ላሊበላ', 'አክሱም', 'ጎንደር', 'ዘውድ'],
    palettes: [
      { name: 'Birana Crimson & Imperial Gold', bg1: '#7F1D1D', bg2: '#270A0A', accent: '#FBBF24', soft: '#F87171', text: '#FFFBEB', sub: '#FDE68A' },
      { name: 'Aged Parchment & Axum Umber', bg1: '#FEF3C7', bg2: '#FDE68A', accent: '#78350F', soft: '#B45309', text: '#451A03', sub: '#78350F', light: true },
      { name: 'Royal Onyx & Gold Leaf', bg1: '#1C1917', bg2: '#0C0A09', accent: '#EAB308', soft: '#DC2626', text: '#FAFAF9', sub: '#FDE047' },
    ],
  },
  {
    key: 'faith',
    label: 'Sacred & Spiritual Light',
    keywords: ['god', 'faith', 'church', 'cross', 'prayer', 'angel', 'spirit', 'spiritual', 'sacred', 'monastery', 'heaven', 'grace', 'hope', 'miracle', 'soul', 'መንፈሳዊ', 'ቤተክርስቲያን', 'መስቀል', 'ጸሎት', 'እምነት', 'ተስፋ'],
    palettes: [
      { name: 'Sanctuary Gold & Ivory', bg1: '#FFFBEB', bg2: '#FEF3C7', accent: '#B45309', soft: '#047857', text: '#451A03', sub: '#92400E', light: true },
      { name: 'Monastery Deep Violet & Gold', bg1: '#3B0764', bg2: '#1E1B4B', accent: '#FDE047', soft: '#C084FC', text: '#FAF5FF', sub: '#E9D5FF' },
      { name: 'Cathedral Emerald & Light', bg1: '#064E3B', bg2: '#0F172A', accent: '#FCD34D', soft: '#6EE7B7', text: '#FFFFFF', sub: '#D1FAE5' },
    ],
  },
  {
    key: 'city',
    label: 'Urban, Mystery & Noir',
    keywords: ['city', 'addis', 'street', 'streets', 'neon', 'urban', 'building', 'tower', 'detective', 'crime', 'mystery', 'noir', 'secret', 'spy', 'shadow', 'thriller', 'murder', 'window', 'ከተማ', 'አዲስ', 'ሚስጥር', 'ወንጀል'],
    palettes: [
      { name: 'Noir Charcoal & Amber Streetlight', bg1: '#18181B', bg2: '#09090B', accent: '#F59E0B', soft: '#EF4444', text: '#FAFAFA', sub: '#D4D4D8' },
      { name: 'Addis Dusk & Neon Rose', bg1: '#1E1B4B', bg2: '#312E81', accent: '#F43F5E', soft: '#38BDF8', text: '#F8FAFC', sub: '#C7D2FE' },
      { name: 'Foggy Concrete & Crimson Clue', bg1: '#E2E8F0', bg2: '#CBD5E1', accent: '#B91C1C', soft: '#1E293B', text: '#0F172A', sub: '#334155', light: true },
    ],
  },
  {
    key: 'music',
    label: 'Poetry, Melody & Arts',
    keywords: ['music', 'song', 'poetry', 'poem', 'poems', 'lyric', 'dance', 'art', 'paint', 'flute', 'krar', 'melody', 'rhythm', 'stage', 'violin', 'ሙዚቃ', 'ግጥም', 'ዜማ', 'ክራር'],
    palettes: [
      { name: 'Stage Plum & Golden Krar', bg1: '#581C87', bg2: '#1E1B4B', accent: '#FBBF24', soft: '#F472B6', text: '#FAF5FF', sub: '#E9D5FF' },
      { name: 'Warm Ochre & Espresso', bg1: '#451A03', bg2: '#1C1917', accent: '#FB923C', soft: '#FDE047', text: '#FFF7ED', sub: '#FED7AA' },
      { name: 'Gallery Ivory & Vermilion', bg1: '#FFF7ED', bg2: '#FFEDD5', accent: '#EA580C', soft: '#7C2D12', text: '#431407', sub: '#9A3412', light: true },
    ],
  },
  {
    key: 'wisdom',
    label: 'Knowledge, Law & Leadership',
    keywords: ['study', 'school', 'education', 'university', 'business', 'money', 'finance', 'startup', 'law', 'constitution', 'philosophy', 'truth', 'wisdom', 'teacher', 'guide', 'leadership', 'success', 'library', 'coffee', 'jebena', 'ትምህርት', 'እውቀት', 'ፍልስፍና', 'ንግድ', 'ህግ', 'ጀበና'],
    palettes: [
      { name: 'Academic Forest & Brass', bg1: '#064E3B', bg2: '#0F172A', accent: '#FBBF24', soft: '#34D399', text: '#FFFFFF', sub: '#D1FAE5' },
      { name: 'Scholarly Navy & Parchment Gold', bg1: '#0F172A', bg2: '#1E3A8A', accent: '#F59E0B', soft: '#93C5FD', text: '#F8FAFC', sub: '#BFDBFE' },
      { name: 'Editorial Cream & Emerald', bg1: '#F8FAF8', bg2: '#ECFDF5', accent: '#047857', soft: '#D97706', text: '#064E3B', sub: '#374151', light: true },
    ],
  },
];

const COLOR_CUE_MAP = [
  { rx: /\b(midnight\s+blue|dark\s+blue|navy)\b/, name: 'navy', bg1: '#0B1736', bg2: '#04091A', fill: '#1E3A8A', shade: '#172554', highlight: '#60A5FA', lightBg: false },
  { rx: /\b(black|obsidian|ebony|charcoal)\b|ጥቁር/, name: 'black', bg1: '#141418', bg2: '#070709', fill: '#18181B', shade: '#09090B', highlight: '#A1A1AA', lightBg: false },
  { rx: /\b(cream|ivory|parchment|beige|linen)\b/, name: 'cream', bg1: '#FEF9EC', bg2: '#F5E8C7', fill: '#D97706', shade: '#92400E', highlight: '#FEF3C7', lightBg: true },
  { rx: /\b(white|snowy)\b|ነጭ/, name: 'white', bg1: '#F8FAFC', bg2: '#E2E8F0', fill: '#F8FAFC', shade: '#CBD5E1', highlight: '#FFFFFF', lightBg: true },
  { rx: /\b(crimson|red|blood|scarlet|burgundy|maroon)\b|ቀይ/, name: 'red', bg1: '#690D1F', bg2: '#23040A', fill: '#DC2626', shade: '#7F1D1D', highlight: '#FCA5A5', lightBg: false },
  { rx: /\b(gold|golden|amber|yellow)\b|ወርቅ|ቢጫ/, name: 'gold', bg1: '#452403', bg2: '#1C0D02', fill: '#F59E0B', shade: '#B45309', highlight: '#FDE047', lightBg: false },
  { rx: /\b(blue|azure|cobalt|sapphire|sky\s*blue)\b|ሰማያዊ/, name: 'blue', bg1: '#0C366B', bg2: '#061A38', fill: '#2563EB', shade: '#1E3A8A', highlight: '#93C5FD', lightBg: false },
  { rx: /\b(emerald|green|forest|jade|pine|olive)\b|አረንጓዴ/, name: 'green', bg1: '#053B2D', bg2: '#021E17', fill: '#16A34A', shade: '#064E3B', highlight: '#86EFAC', lightBg: false },
  { rx: /\b(purple|violet|plum|lavender)\b|ሐምራዊ/, name: 'purple', bg1: '#3B0764', bg2: '#19052B', fill: '#9333EA', shade: '#581C87', highlight: '#D8B4FE', lightBg: false },
  { rx: /\b(pink|blush|magenta)\b/, name: 'pink', bg1: '#6B0F3B', bg2: '#2D0619', fill: '#EC4899', shade: '#9D174D', highlight: '#FBCFE8', lightBg: false },
  { rx: /\b(orange|sunset|terracotta|rust|copper)\b/, name: 'orange', bg1: '#7C2D12', bg2: '#3B1106', fill: '#EA580C', shade: '#9A3412', highlight: '#FDBA74', lightBg: false },
  { rx: /\b(teal|cyan|turquoise)\b/, name: 'teal', bg1: '#083344', bg2: '#041C26', fill: '#06B6D4', shade: '#0E7490', highlight: '#67E8F9', lightBg: false },
  { rx: /\b(silver|grey|gray)\b/, name: 'silver', bg1: '#334155', bg2: '#0F172A', fill: '#94A3B8', shade: '#475569', highlight: '#E2E8F0', lightBg: false },
  { rx: /\b(brown|sepia|mahogany|bronze)\b/, name: 'brown', bg1: '#451A03', bg2: '#1C0D02', fill: '#92400E', shade: '#451A03', highlight: '#FCD34D', lightBg: false },
];

const STYLE_PATTERNS = [
  { key: 'oil_painting', label: 'Oil Painting', rx: /\b(oil\s*paint(?:ing)?|painterly|brushstroke|impasto|canvas)\b/i, prompt: 'rich expressive oil painting with visible brushwork and chiaroscuro lighting' },
  { key: 'watercolor', label: 'Watercolor', rx: /\b(watercolor|watercolour|aquarelle|ink\s*wash)\b/i, prompt: 'delicate watercolor and ink wash book illustration with soft bleeding edges and textured paper' },
  { key: 'minimalist', label: 'Minimalist', rx: /\b(minimal|minimalist|clean|simple|modern\s*graphic|flat)\b/i, prompt: 'clean minimalist graphic book cover design with bold negative space and iconic focal composition' },
  { key: 'photorealistic', label: 'Photorealistic', rx: /\b(photorealistic|realistic|photo|photography|cinematic\s*photo|hyperrealistic)\b/i, prompt: 'cinematic photorealistic editorial photography with dramatic depth of field and rich natural lighting' },
  { key: 'vintage', label: 'Vintage / Heritage', rx: /\b(vintage|retro|antique|classic|woodcut|etching|engraving|parchment|birana)\b/i, prompt: 'vintage classic literary book cover illustration with intricate fine engraving and aged archival texture' },
  { key: 'digital_fantasy', label: 'Fantasy Illustration', rx: /\b(fantasy|digital\s*art|concept\s*art|epic|magical|ethereal)\b/i, prompt: 'highly detailed fantasy concept-art book cover illustration with luminous atmospheric depth' },
  { key: 'line_art', label: 'Ink & Sketch', rx: /\b(sketch|pencil|charcoal|line\s*art|ink\s*drawing)\b/i, prompt: 'refined editorial ink and charcoal line-art illustration on textured fine paper' },
  { key: 'anime', label: 'Anime / Stylized', rx: /\b(anime|manga|ghibli|cel\s*shaded)\b/i, prompt: 'lush hand-painted anime film still aesthetic with expressive lighting and vivid atmosphere' },
  { key: '3d_render', label: '3D Sculpted Art', rx: /\b(3d|render|sculpted|isometric|cgi)\b/i, prompt: 'stylized 3D studio-lit editorial artwork with tactile materials and dramatic shadows' },
];

const SUBJECT_PATTERNS = [
  { key: 'lion', rx: /\b(lion|lions|lioness)\b|አንበሳ/ },
  { key: 'cat', rx: /\b(cat|cats|kitten|panther|tiger)\b|ድመት/ },
  { key: 'wolf', rx: /\b(wolf|wolves|fox|dog)\b|ተኩላ/ },
  { key: 'horse', rx: /\b(horse|horses|stallion|steed)\b|ፈረስ/ },
  { key: 'bird', rx: /\b(bird|birds|owl|eagle|dove|raven|crow|phoenix|hawk|falcon)\b|ወፍ|ርግብ/ },
  { key: 'butterfly', rx: /\b(butterfly|butterflies|moth)\b|ቢራቢሮ/ },
  { key: 'rose', rx: /\b(rose|roses|flower|flowers|blossom|lotus|petal|petals)\b|ጽጌረዳ|አበባ/ },
  { key: 'tree', rx: /\b(tree|trees|forest|woods|oak|acacia|branch|branches)\b|ዛፍ|ደን/ },
  { key: 'mountain', rx: /\b(mountain|mountains|peak|peaks|cliff|highland|highlands|hill|valley)\b|ተራራ|ሰሜን/ },
  { key: 'water', rx: /\b(river|lake|ocean|sea|wave|waves|waterfall|water)\b|ወንዝ|ባህር|ጣና|ውሃ/ },
  { key: 'boat', rx: /\b(boat|ship|sailboat|canoe|vessel|ankwa|tankwa)\b|ጀልባ|መርከብ/ },
  { key: 'rain', rx: /\b(rain|rainy|raindrop|raindrops|storm|thunder|lightning)\b|ዝናብ/ },
  { key: 'moon', rx: /\b(moon|moonlight|crescent|lunar|blood\s*moon|red\s*moon|full\s*moon)\b|ጨረቃ/ },
  { key: 'sun', rx: /\b(sun|sunrise|sunset|sunlight|dawn|sunbeams)\b|ፀሐይ|ንጋት/ },
  { key: 'stars', rx: /\b(star|stars|starry|galaxy|constellation|night\s*sky|cosmos)\b|ኮከብ|ሰማይ/ },
  { key: 'church', rx: /\b(church|cathedral|monastery|temple|mosque|lalibela|shrine)\b|ቤተክርስቲያን|ላሊበላ/ },
  { key: 'castle', rx: /\b(castle|palace|fortress|gondar|citadel|ruins|tower|obelisk|axum)\b|ግንብ|ጎንደር|አክሱም/ },
  { key: 'city', rx: /\b(city|skyline|street|streets|buildings|addis|urban|alley)\b|ከተማ/ },
  { key: 'gate', rx: /\b(gate|door|doorway|arch|window|bridge)\b|በር|መስኮት/ },
  { key: 'candle', rx: /\b(candle|candles|lantern|lanterns|lamp|torch|flame|fire)\b|ሻማ|ፋኖስ|እሳት/ },
  { key: 'book', rx: /\b(book|books|scroll|manuscript|pages|library|quill|pen)\b|መጽሐፍ|ብራና/ },
  { key: 'clock', rx: /\b(clock|watch|hourglass|pendulum|time)\b|ሰዓት/ },
  { key: 'sword', rx: /\b(sword|blade|dagger|knife|spear|shield)\b|ሰይፍ/ },
  { key: 'crown', rx: /\b(crown|throne|tiara)\b|ዘውድ/ },
  { key: 'cross', rx: /\b(cross|crucifix)\b|መስቀል/ },
  { key: 'key', rx: /\b(key|keys|lock|padlock)\b|ቁልፍ/ },
  { key: 'eye', rx: /\b(eye|eyes|gaze)\b|ዓይን/ },
  { key: 'skull', rx: /\b(skull|skeleton)\b/ },
  { key: 'hand', rx: /\b(hand|hands|palm|fingers|hold|holding|held)\b|እጅ/ },
  { key: 'jebena', rx: /\b(jebena|coffee|buna|cup|espresso|tea)\b|ጀበና|ቡና/ },
  { key: 'music', rx: /\b(krar|violin|guitar|flute|harp|music|musical|notes)\b|ክራር|ሙዚቃ/ },
  { key: 'traveler', rx: /\b(traveler|traveller|person|woman|man|girl|boy|figure|silhouette|warrior|queen|king|child|monk)\b|ሰው|ተጓዥ|ንጉስ/ },
];

function extractInspirationKeywords(descriptionText, customTitle) {
  const combined = `${descriptionText || ''} ${customTitle || ''}`;
  const rawTokens = combined.match(/[\p{L}\p{N}]+/gu) || [];
  const unique = [];
  const seen = new Set();
  for (const token of rawTokens) {
    const clean = token.trim();
    const lower = clean.toLowerCase();
    if (clean.length < 3 || COVER_STOPWORDS.has(lower)) continue;
    if (!seen.has(lower)) {
      seen.add(lower);
      unique.push(clean);
    }
    if (unique.length >= 8) break;
  }
  return unique;
}

function extractNegativeConstraints(rawEnglish) {
  const negatives = [];
  const regex = /\b(?:no|without|avoid|exclude|excluding|never\s+show)\s+([a-z][a-z\s-]{1,28}?)(?=[.,;!?\n]|\band\b|\bwith\b|\bstyle\b|$)/gi;
  let m;
  while ((m = regex.exec(rawEnglish)) !== null) {
    const phrase = m[1].trim();
    if (phrase && phrase.length >= 2 && phrase.length <= 32) {
      negatives.push(phrase);
    }
  }
  return Array.from(new Set(negatives)).slice(0, 6);
}

function extractColorCues(rawLower) {
  const matches = [];
  for (const c of COLOR_CUE_MAP) {
    if (c.rx.test(rawLower)) {
      matches.push(c);
    }
  }
  return matches;
}

function detectRequestedStyle(rawEnglish, explicitStyleOption = '') {
  const chosen = String(explicitStyleOption || '').trim().toLowerCase();
  if (chosen && chosen !== 'auto') {
    const match = STYLE_PATTERNS.find((s) => s.key === chosen || s.label.toLowerCase() === chosen);
    if (match) return match;
  }
  for (const s of STYLE_PATTERNS) {
    if (s.rx.test(rawEnglish)) return s;
  }
  return null;
}

function detectLiteralSubjects(rawLower, negatives = []) {
  const negText = negatives.join(' ').toLowerCase();
  const denyPeople = /\b(people|person|human|humans|face|faces|woman|man|figure|figures|character|characters)\b/.test(negText);
  const subjects = [];
  for (const item of SUBJECT_PATTERNS) {
    if (item.key === 'traveler' && denyPeople) continue;
    if (item.rx.test(rawLower)) {
      subjects.push(item.key);
    }
  }
  return subjects;
}

async function normalizeDescriptionToEnglish(descriptionText, translateFn) {
  let text = String(descriptionText || '').trim();
  if (!text) return '';
  // Translate if Ethiopic or non-ASCII script is present
  if (/[\u1200-\u137F]/.test(text) || /[^\x00-\x7F]/.test(text)) {
    if (typeof translateFn === 'function') {
      try {
        const translated = await translateFn(text, 'auto', 'en');
        if (translated && translated.trim()) {
          return translated.trim();
        }
      } catch (_) {}
    }
  }
  return text;
}

async function parseCoverSpecifications(descriptionText, customTitle, customGenre, options = {}) {
  const englishDesc = await normalizeDescriptionToEnglish(descriptionText, options.translateFn);
  const rawCombined = `${englishDesc} ${descriptionText || ''} ${customGenre || ''}`.toLowerCase();

  const scored = MOTIF_RULES.map((rule) => {
    let score = 0;
    const matched = [];
    for (const kw of rule.keywords) {
      if (rawCombined.includes(kw)) {
        score += kw.length > 5 ? 3 : 2;
        matched.push(kw);
      }
    }
    return { rule, score, matched };
  }).sort((a, b) => b.score - a.score);

  const genreMap = {
    romance: 'romance',
    history: 'heritage',
    philosophy: 'wisdom',
    education: 'wisdom',
    science: 'tech',
    fiction: 'cosmos',
  };
  const fallbackKey = genreMap[String(customGenre || '').toLowerCase()] || 'mountain';
  const fallbackRule = MOTIF_RULES.find((r) => r.key === fallbackKey) || MOTIF_RULES[3];

  const primary = scored[0].score > 0 ? scored[0].rule : fallbackRule;
  const secondary =
    scored[1] && scored[1].score > 0 && scored[1].rule.key !== primary.key
      ? scored[1].rule
      : MOTIF_RULES[(MOTIF_RULES.findIndex((r) => r.key === primary.key) + 3) % MOTIF_RULES.length];

  const negatives = extractNegativeConstraints(englishDesc);
  const colorCues = extractColorCues(rawCombined);
  const requestedStyle = detectRequestedStyle(englishDesc, options.style);
  const literalObjects = detectLiteralSubjects(rawCombined, negatives);
  const keywords = extractInspirationKeywords(englishDesc || descriptionText, customTitle);
  const seed = hashText(`${customTitle || ''}|${customGenre || ''}|${descriptionText || ''}`);

  let mood = 'Evocative & Atmospheric';
  if (/dark|mystery|murder|crime|noir|shadow|night|war|storm|secret|blood|ሚስጥር|ሌሊት/.test(rawCombined)) {
    mood = 'Mysterious & Dramatic';
  } else if (/love|heart|hope|sun|dawn|dream|joy|peace|flower|warm|cozy|ፍቅር|ተስፋ|ብርሃን/.test(rawCombined)) {
    mood = 'Warm, Hopeful & Lyrical';
  } else if (/future|ai|cyber|science|space|data|code|tech|quantum|ሳይንስ/.test(rawCombined)) {
    mood = 'Visionary & Futuristic';
  } else if (/ancient|history|king|queen|birana|church|sacred|royal|ታሪክ|ብራና/.test(rawCombined)) {
    mood = 'Timeless & Heritage';
  }

  const matchedTerms = Array.from(
    new Set([
      ...literalObjects,
      ...colorCues.map((c) => c.name),
      ...(requestedStyle ? [requestedStyle.label.toLowerCase()] : []),
      ...(scored[0].matched || []),
      ...keywords,
    ])
  ).slice(0, 7);

  return {
    englishDesc: englishDesc.replace(/\s+/g, ' ').trim(),
    primary,
    secondary,
    keywords,
    matchedTerms,
    literalObjects,
    colorCues,
    colorCue: colorCues[0] || null,
    requestedStyle,
    negatives,
    mood,
    seed,
  };
}

function buildConceptDirections(descriptionText, customTitle, customGenre, analysis, aiDirections = null) {
  const cleanSpec = analysis.englishDesc.slice(0, 880);
  const genreCtx = customGenre ? `${customGenre} book cover artwork` : 'book cover artwork';
  const negativeSuffix = analysis.negatives.length
    ? ` Strictly avoid: ${analysis.negatives.join(', ')}.`
    : '';
  const negPromptText = [
    'text', 'words', 'letters', 'typography', 'title', 'watermark', 'signature', 'logo', 'badge',
    'blurry', 'low quality', 'deformed', 'cropped', 'collage', 'split frame',
    ...analysis.negatives,
  ].join(', ');

  const defaultAngles = analysis.requestedStyle
    ? [
        {
          styleLabel: `${analysis.requestedStyle.label} — Balanced Composition`,
          artPrompt: `${cleanSpec}. ${analysis.requestedStyle.prompt}, ${genreCtx}, balanced centered vertical composition, ${analysis.mood} atmosphere.${negativeSuffix} Pure borderless cover illustration, no text, no letters, no watermark.`,
        },
        {
          styleLabel: `${analysis.requestedStyle.label} — Atmospheric Depth`,
          artPrompt: `${cleanSpec}. ${analysis.requestedStyle.prompt}, ${genreCtx}, dramatic atmospheric lighting and wide depth of field, ${analysis.mood} mood.${negativeSuffix} Pure borderless cover illustration, no text, no letters, no watermark.`,
        },
        {
          styleLabel: `${analysis.requestedStyle.label} — Bold Contrast`,
          artPrompt: `${cleanSpec}. ${analysis.requestedStyle.prompt}, ${genreCtx}, striking focal silhouette and rich color contrast, ${analysis.mood} mood.${negativeSuffix} Pure borderless cover illustration, no text, no letters, no watermark.`,
        },
      ]
    : [
        {
          styleLabel: 'Cinematic Scene Illustration',
          artPrompt: `${cleanSpec}. Highly detailed cinematic ${genreCtx}, rich atmospheric depth and dramatic lighting, faithfully depicting every specified element.${negativeSuffix} Vertical portrait composition, pure artwork, no text, no letters, no watermark.`,
        },
        {
          styleLabel: 'Painterly Fine-Art Edition',
          artPrompt: `${cleanSpec}. Expressive fine-art oil painting ${genreCtx}, textured brushwork, museum-grade color harmony, ${analysis.mood} mood.${negativeSuffix} Vertical portrait composition, pure artwork, no text, no letters, no watermark.`,
        },
        {
          styleLabel: 'Symbolic Editorial Art',
          artPrompt: `${cleanSpec}. Striking symbolic literary ${genreCtx}, bold focal composition, refined minimalist lighting and contrast, ${analysis.mood} mood.${negativeSuffix} Vertical portrait composition, pure artwork, no text, no letters, no watermark.`,
        },
      ];

  const p1 = analysis.primary;
  const p2 = analysis.secondary;

  return [0, 1, 2].map((idx) => {
    const dir = Array.isArray(aiDirections?.concepts) ? aiDirections.concepts[idx] : null;
    const basePal = idx < 2 ? p1.palettes[(analysis.seed + idx) % p1.palettes.length] : p2.palettes[analysis.seed % p2.palettes.length];
    const paletteObj = buildAuthorAwarePalette(basePal, analysis.colorCues, idx);
    const hexOk = (v) => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v.trim());
    const mergedPalette = {
      ...paletteObj,
      ...(hexOk(dir?.bg_start) ? { bg1: dir.bg_start.trim() } : {}),
      ...(hexOk(dir?.bg_end) ? { bg2: dir.bg_end.trim() } : {}),
      ...(hexOk(dir?.accent_color) ? { accent: dir.accent_color.trim() } : {}),
      ...(hexOk(dir?.text_color) ? { text: dir.text_color.trim() } : {}),
    };

    const artPrompt = dir?.art_prompt
      ? `${dir.art_prompt}. ${cleanSpec.slice(0, 220)}.${negativeSuffix} Vertical book cover artwork, no text, no letters, no watermark.`
      : defaultAngles[idx].artPrompt;

    return {
      idx,
      label: dir?.style_name ? `Design ${idx + 1} — ${dir.style_name}` : `Design ${idx + 1} — ${defaultAngles[idx].styleLabel}`,
      motif: dir?.motif_label || (idx === 2 ? p2.label : p1.label),
      motif_key: MOTIF_RULES.some((m) => m.key === dir?.motif_key) ? dir.motif_key : (idx === 2 ? p2.key : p1.key),
      mood: aiDirections?.detected_mood || analysis.mood,
      concept_summary: dir?.concept_summary || `${defaultAngles[idx].styleLabel} matching "${String(descriptionText).trim().slice(0, 88)}${String(descriptionText).trim().length > 88 ? '...' : ''}"`,
      keywords: analysis.matchedTerms,
      paletteObj: mergedPalette,
      palette: `${mergedPalette.bg1} • ${mergedPalette.accent} • ${mergedPalette.bg2}`,
      palette_colors: [mergedPalette.bg1, mergedPalette.bg2, mergedPalette.accent, mergedPalette.text],
      art_prompt: artPrompt,
      negative_prompt: negPromptText,
    };
  });
}

function buildAuthorAwarePalette(basePal, colorCues, variantIdx) {
  if (!colorCues || colorCues.length === 0) return { ...basePal };
  const primaryColor = colorCues[0];
  const secondaryColor = colorCues[1] || null;
  const tertiaryColor = colorCues[2] || null;

  if (variantIdx === 0) {
    return {
      ...basePal,
      bg1: primaryColor.bg1,
      bg2: primaryColor.bg2,
      accent: secondaryColor ? secondaryColor.highlight : primaryColor.highlight,
      soft: tertiaryColor ? tertiaryColor.fill : (secondaryColor ? secondaryColor.fill : basePal.soft),
      text: primaryColor.lightBg ? '#0F172A' : '#F8FAFC',
      sub: primaryColor.lightBg ? '#334155' : '#E2E8F0',
      light: primaryColor.lightBg,
    };
  }
  if (variantIdx === 1 && secondaryColor) {
    return {
      ...basePal,
      bg1: secondaryColor.bg1,
      bg2: primaryColor.bg2,
      accent: primaryColor.highlight,
      soft: secondaryColor.highlight,
      text: secondaryColor.lightBg ? '#0F172A' : '#F8FAFC',
      sub: secondaryColor.lightBg ? '#334155' : '#E2E8F0',
      light: secondaryColor.lightBg,
    };
  }
  return {
    ...basePal,
    bg1: primaryColor.bg2,
    bg2: secondaryColor ? secondaryColor.bg2 : basePal.bg2,
    accent: secondaryColor ? secondaryColor.highlight : primaryColor.highlight,
    soft: primaryColor.fill,
    text: primaryColor.lightBg ? '#0F172A' : '#F8FAFC',
    sub: primaryColor.lightBg ? '#334155' : '#CBD5E1',
    light: primaryColor.lightBg,
  };
}

// =========================================================================
// Rich Specification-Driven SVG Scene Composer -> Rasterized PNG Fallback
// =========================================================================
function renderEnvironmentLayer(subjects, analysis, palette, variantIdx) {
  const { bg1, bg2, accent, soft, light } = palette;
  const has = (k) => subjects.includes(k);
  const layers = [];

  // Stars / cosmic backdrop
  if (has('stars') || has('moon') || analysis.primary.key === 'cosmos') {
    const starColor = light ? accent : '#FEF9C3';
    const coords = [[54,96],[112,72],[178,108],[242,64],[318,92],[374,134],[448,82],[86,164],[410,192],[144,198],[346,162]];
    layers.push(
      coords.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${(i % 3) + 1.2}" fill="${starColor}" fill-opacity="${0.45 + (i % 4) * 0.14}"/>`).join('')
    );
  }

  // Sun or Moon celestial body
  if (has('moon')) {
    const moonCue = analysis.colorCues.find((c) => ['red', 'gold', 'orange', 'white', 'silver'].includes(c.name));
    const moonFill = moonCue?.name === 'red' ? '#EF4444' : moonCue ? moonCue.highlight : '#FEF08A';
    const moonGlow = moonCue?.name === 'red' ? '#DC2626' : moonFill;
    const mx = variantIdx === 1 ? 356 : 256;
    const my = 186;
    const isCrescent = /\bcrescent\b/.test(analysis.englishDesc.toLowerCase());
    layers.push(`
      <circle cx="${mx}" cy="${my}" r="112" fill="${moonGlow}" fill-opacity="0.16"/>
      <circle cx="${mx}" cy="${my}" r="74" fill="${moonFill}" fill-opacity="0.92"/>
      ${isCrescent ? `<circle cx="${mx + 26}" cy="${my - 10}" r="64" fill="${bg1}"/>` : `<circle cx="${mx - 18}" cy="${my - 14}" r="14" fill="${moonGlow}" fill-opacity="0.18"/><circle cx="${mx + 22}" cy="${my + 18}" r="20" fill="${moonGlow}" fill-opacity="0.14"/>`}
    `);
  } else if (has('sun')) {
    const sx = variantIdx === 2 ? 256 : 256;
    const sy = has('mountain') || has('water') ? 275 : 220;
    layers.push(`
      <circle cx="${sx}" cy="${sy}" r="126" fill="#F59E0B" fill-opacity="0.18"/>
      <circle cx="${sx}" cy="${sy}" r="72" fill="#FBBF24" fill-opacity="0.92"/>
    `);
  }

  // Rain streaks / lightning
  if (has('rain')) {
    const drops = Array.from({ length: 18 }, (_, i) => {
      const x = 36 + (i * 27) % 450;
      const y = 70 + (i * 53) % 340;
      return `<line x1="${x}" y1="${y}" x2="${x - 10}" y2="${y + 28}" stroke="#93C5FD" stroke-width="1.6" stroke-opacity="0.45" stroke-linecap="round"/>`;
    }).join('');
    layers.push(drops);
    if (/\b(lightning|storm|thunder)\b/.test(analysis.englishDesc.toLowerCase())) {
      layers.push(`<polyline points="348,40 318,146 346,146 306,246" fill="none" stroke="#FDE047" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
  }

  // Mountains / Cliffs horizon
  if (has('mountain') || (subjects.length === 0 && analysis.primary.key === 'mountain')) {
    const snowCap = /\b(snow|snowy|winter|ice)\b/.test(analysis.englishDesc.toLowerCase());
    layers.push(`
      <path d="M0,490 L98,340 L182,420 L282,294 L394,418 L512,336 L512,560 L0,560 Z" fill="${soft}" fill-opacity="0.28"/>
      <path d="M0,530 L124,376 L218,448 L342,324 L452,438 L512,390 L512,720 L0,720 Z" fill="${bg2}" stroke="${accent}" stroke-width="1.6" stroke-opacity="0.5"/>
      ${snowCap ? `<polygon points="282,294 316,336 286,326 254,338" fill="#F8FAFC" fill-opacity="0.88"/><polygon points="342,324 374,362 344,352 316,362" fill="#F8FAFC" fill-opacity="0.82"/>` : ''}
    `);
  }

  // Forest / Trees backdrop
  if (has('tree')) {
    const treeFill = analysis.colorCues.find((c) => c.name === 'green')?.fill || soft;
    const pinePositions = [68, 128, 386, 444];
    layers.push(
      pinePositions.map((tx, idx) => {
        const h = idx % 2 === 0 ? 150 : 124;
        const baseY = 540;
        return `
          <rect x="${tx - 7}" y="${baseY - 40}" width="14" height="44" fill="#451A03" fill-opacity="0.75"/>
          <polygon points="${tx},${baseY - h} ${tx - 38},${baseY - 34} ${tx + 38},${baseY - 34}" fill="${treeFill}" fill-opacity="0.72" stroke="${accent}" stroke-width="1.2"/>
          <polygon points="${tx},${baseY - h - 32} ${tx - 28},${baseY - 76} ${tx + 28},${baseY - 76}" fill="${treeFill}" fill-opacity="0.85"/>
        `;
      }).join('')
    );
  }

  // City skyline
  if (has('city')) {
    const bldgs = [
      [30, 390, 56, 210], [96, 330, 62, 270], [170, 290, 74, 310],
      [256, 345, 60, 255], [326, 305, 70, 295], [408, 370, 72, 230],
    ];
    layers.push(bldgs.map(([x, y, w, h], i) => `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${bg2}" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.7"/>
      <rect x="${x + 12}" y="${y + 22}" width="10" height="12" fill="${accent}" fill-opacity="${i % 2 === 0 ? 0.85 : 0.4}"/>
      <rect x="${x + 32}" y="${y + 22}" width="10" height="12" fill="${accent}" fill-opacity="0.65"/>
      <rect x="${x + 12}" y="${y + 52}" width="10" height="12" fill="${soft}" fill-opacity="0.5"/>
    `).join(''));
  }

  // Church / Lalibela / Castle
  if (has('church')) {
    layers.push(`
      <g>
        <rect x="176" y="348" width="160" height="156" rx="4" fill="${bg2}" stroke="${accent}" stroke-width="2.4"/>
        <polygon points="164,348 256,282 348,348" fill="${soft}" fill-opacity="0.35" stroke="${accent}" stroke-width="2.2"/>
        <rect x="247" y="246" width="18" height="44" rx="2" fill="${accent}"/>
        <rect x="234" y="258" width="44" height="14" rx="2" fill="${accent}"/>
        <path d="M232,504 L232,438 Q256,412 280,438 L280,504 Z" fill="${accent}" fill-opacity="0.75"/>
        <rect x="196" y="380" width="22" height="32" rx="11" fill="${accent}" fill-opacity="0.5"/>
        <rect x="294" y="380" width="22" height="32" rx="11" fill="${accent}" fill-opacity="0.5"/>
      </g>
    `);
  } else if (has('castle')) {
    layers.push(`
      <g>
        <rect x="148" y="352" width="216" height="154" fill="${bg2}" stroke="${accent}" stroke-width="2.2"/>
        <rect x="128" y="302" width="46" height="204" fill="${bg2}" stroke="${accent}" stroke-width="2"/>
        <rect x="338" y="302" width="46" height="204" fill="${bg2}" stroke="${accent}" stroke-width="2"/>
        <rect x="224" y="264" width="64" height="242" fill="${bg2}" stroke="${accent}" stroke-width="2.2"/>
        <polygon points="122,302 151,254 180,302" fill="${accent}" fill-opacity="0.82"/>
        <polygon points="218,264 256,204 294,264" fill="${accent}" fill-opacity="0.9"/>
        <polygon points="332,302 361,254 390,302" fill="${accent}" fill-opacity="0.82"/>
        <path d="M234,506 L234,444 Q256,422 278,444 L278,506 Z" fill="${accent}" fill-opacity="0.72"/>
      </g>
    `);
  }

  // Water / Sea / River waves at lower band
  if (has('water') || has('boat')) {
    layers.push(`
      <rect x="0" y="476" width="512" height="244" fill="${bg2}" fill-opacity="0.78"/>
      <path d="M0,492 Q86,466 172,492 T344,492 T512,492" fill="none" stroke="${soft}" stroke-width="4.5" stroke-linecap="round"/>
      <path d="M0,534 Q96,506 192,534 T384,534 T512,534" fill="none" stroke="${accent}" stroke-width="3.2" stroke-opacity="0.8" stroke-linecap="round"/>
      <path d="M0,576 Q86,552 172,576 T344,576 T512,576" fill="none" stroke="${soft}" stroke-width="2.8" stroke-opacity="0.65" stroke-linecap="round"/>
    `);
  }

  return layers.join('\n');
}

function renderSubjectLayer(subject, colorCues, palette, hasHand, slotOffset = { dx: 0, dy: 0, scale: 1 }) {
  const { accent, soft, bg1, bg2, light } = palette;
  const primaryCue = colorCues[0] || null;
  const objFill = primaryCue ? primaryCue.fill : soft;
  const objShade = primaryCue ? primaryCue.shade : accent;
  const objHi = primaryCue ? primaryCue.highlight : accent;
  const strokeMain = primaryCue?.name === 'black' ? '#D4D4D8' : accent;

  let inner = '';

  switch (subject) {
    case 'lion':
      inner = `
        <g>
          <circle cx="256" cy="366" r="108" fill="${objHi}" fill-opacity="0.12"/>
          <!-- Lion Mane -->
          <path d="M256,238 L280,256 L310,248 L318,278 L346,292 L334,322 L350,350 L324,370 L326,400 L296,406 L280,432 L256,418 L232,432 L216,406 L186,400 L188,370 L162,350 L178,322 L166,292 L194,278 L202,248 L232,256 Z" fill="#92400E" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>
          <!-- Lion Face -->
          <ellipse cx="256" cy="340" rx="54" ry="58" fill="#F59E0B" stroke="#FDE68A" stroke-width="2"/>
          <ellipse cx="256" cy="368" rx="28" ry="22" fill="#FDE68A"/>
          <circle cx="234" cy="326" r="6" fill="#1C1917"/><circle cx="278" cy="326" r="6" fill="#1C1917"/>
          <polygon points="246,356 266,356 256,370" fill="#451A03"/>
          <path d="M242,380 Q256,390 270,380" fill="none" stroke="#451A03" stroke-width="2.6" stroke-linecap="round"/>
          <circle cx="212" cy="296" r="12" fill="#D97706"/><circle cx="300" cy="296" r="12" fill="#D97706"/>
        </g>
      `;
      break;

    case 'cat':
      inner = `
        <g>
          <path d="M196,444 C192,384 214,344 256,344 C298,344 320,384 316,444 Z" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.4"/>
          <path d="M312,434 Q376,416 364,346" fill="none" stroke="${objFill}" stroke-width="14" stroke-linecap="round"/>
          <circle cx="256" cy="300" r="46" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.4"/>
          <polygon points="214,274 222,224 248,258" fill="${objFill}" stroke="${strokeMain}" stroke-width="2"/>
          <polygon points="298,274 290,224 264,258" fill="${objFill}" stroke="${strokeMain}" stroke-width="2"/>
          <ellipse cx="238" cy="298" rx="7" ry="9" fill="#FDE047"/><ellipse cx="274" cy="298" rx="7" ry="9" fill="#FDE047"/>
          <ellipse cx="238" cy="298" rx="2.5" ry="7" fill="#090D16"/><ellipse cx="274" cy="298" rx="2.5" ry="7" fill="#090D16"/>
        </g>
      `;
      break;

    case 'wolf':
      inner = `
        <g>
          <polygon points="186,446 218,324 212,248 242,292 270,292 300,248 294,324 326,446" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.4" stroke-linejoin="round"/>
          <polygon points="242,354 270,354 256,374" fill="#090D16"/>
          <circle cx="236" cy="328" r="6" fill="#FDE047"/><circle cx="276" cy="328" r="6" fill="#FDE047"/>
        </g>
      `;
      break;

    case 'bird':
      inner = `
        <g>
          <path d="M256,346 C206,274 128,248 92,286 C132,306 168,334 210,362 C188,392 178,424 192,448 C222,424 242,398 256,386 C270,398 290,424 320,448 C334,424 324,392 302,362 C344,334 380,306 420,286 C384,248 306,274 256,346 Z" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.4" stroke-linejoin="round"/>
          <circle cx="256" cy="306" r="24" fill="${objHi}" stroke="${strokeMain}" stroke-width="2"/>
          <polygon points="250,312 262,312 256,326" fill="${accent}"/>
          <circle cx="246" cy="302" r="4" fill="#090D16"/><circle cx="266" cy="302" r="4" fill="#090D16"/>
        </g>
      `;
      break;

    case 'boat':
      inner = `
        <g>
          <path d="M158,452 L354,452 L324,492 L188,492 Z" fill="#78350F" stroke="${accent}" stroke-width="2.4"/>
          <line x1="256" y1="274" x2="256" y2="452" stroke="${accent}" stroke-width="5"/>
          <path d="M260,282 Q338,342 332,438 L260,438 Z" fill="#F8FAFC" fill-opacity="0.92" stroke="${accent}" stroke-width="2"/>
          <path d="M250,310 Q192,362 196,432 L250,432 Z" fill="${soft}" fill-opacity="0.82"/>
        </g>
      `;
      break;

    case 'rose': {
      const dy = hasHand ? -36 : 0;
      inner = `
        <g transform="translate(56, ${30 + dy})">
          <circle cx="200" cy="272" r="92" fill="${objHi}" fill-opacity="0.14"/>
          <path d="M200 302 C202 340 197 380 200 426" fill="none" stroke="#15803D" stroke-width="6" stroke-linecap="round"/>
          <path d="M200 358 C172 342 162 356 170 372 C180 374 194 368 200 358 Z" fill="#166534" stroke="#22C55E" stroke-width="1.2"/>
          <path d="M200 338 C228 322 238 336 230 352 C220 354 206 348 200 338 Z" fill="#166534" stroke="#22C55E" stroke-width="1.2"/>
          <path d="M200 218 C164 218 148 250 158 282 C168 308 184 316 200 316 C216 316 232 308 242 282 C252 250 236 218 200 218 Z" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.2"/>
          <path d="M166 254 C156 284 176 314 200 314 C194 290 182 270 166 254 Z" fill="${objShade}" stroke="${strokeMain}" stroke-width="1.4"/>
          <path d="M234 254 C244 284 224 314 200 314 C206 290 218 270 234 254 Z" fill="${objShade}" stroke="${strokeMain}" stroke-width="1.4"/>
          <path d="M178 244 C188 228 212 228 222 244 C226 264 214 282 200 282 C186 282 174 264 178 244 Z" fill="${objFill}" stroke="${objHi}" stroke-width="1.8"/>
        </g>
      `;
      break;
    }

    case 'hand':
      inner = `
        <g transform="translate(56, 36)">
          <path d="M170 434 L176 382 C154 368 144 348 142 328 C140 316 148 310 158 318 L174 344 L174 326 C174 316 184 314 188 324 L190 342 C196 348 210 348 218 340 L228 318 C234 310 244 314 242 326 L236 352 C244 344 256 330 260 338 C264 346 252 368 232 382 L226 434 Z" fill="#E5B89B" stroke="#B67B5B" stroke-width="2.2" stroke-linejoin="round"/>
        </g>
      `;
      break;

    case 'book':
      inner = `
        <g>
          <path d="M124,352 Q190,328 256,358 Q322,328 388,352 L388,478 Q322,454 256,484 Q190,454 124,478 Z" fill="${light ? '#FFFBEB' : '#FEF3C7'}" fill-opacity="0.95" stroke="${accent}" stroke-width="3"/>
          <line x1="256" y1="358" x2="256" y2="484" stroke="${accent}" stroke-width="3"/>
          <line x1="150" y1="382" x2="232" y2="392" stroke="${objShade}" stroke-width="2" stroke-opacity="0.5"/>
          <line x1="150" y1="408" x2="232" y2="418" stroke="${objShade}" stroke-width="2" stroke-opacity="0.5"/>
          <line x1="280" y1="392" x2="362" y2="382" stroke="${objShade}" stroke-width="2" stroke-opacity="0.5"/>
          <line x1="280" y1="418" x2="362" y2="408" stroke="${objShade}" stroke-width="2" stroke-opacity="0.5"/>
        </g>
      `;
      break;

    case 'clock':
      inner = `
        <g>
          <!-- Hourglass & Clock Emblem -->
          <rect x="192" y="254" width="128" height="14" rx="5" fill="${accent}"/>
          <rect x="192" y="454" width="128" height="14" rx="5" fill="${accent}"/>
          <path d="M206,268 L306,268 L266,358 L306,454 L206,454 L246,358 Z" fill="${objFill}" fill-opacity="0.28" stroke="${accent}" stroke-width="3" stroke-linejoin="round"/>
          <polygon points="222,448 290,448 256,396" fill="#FBBF24"/>
          <line x1="256" y1="358" x2="256" y2="402" stroke="#FDE047" stroke-width="3"/>
        </g>
      `;
      break;

    case 'candle':
      inner = `
        <g>
          <circle cx="256" cy="276" r="78" fill="#FBBF24" fill-opacity="0.22"/>
          <path d="M256 230 C278 262 276 290 256 296 C236 290 234 262 256 230 Z" fill="#F59E0B"/>
          <path d="M256 250 C266 268 264 284 256 286 C248 284 246 268 256 250 Z" fill="#FEF08A"/>
          <line x1="256" y1="296" x2="256" y2="310" stroke="#1F2937" stroke-width="3"/>
          <rect x="224" y="310" width="64" height="144" rx="8" fill="#FEF3C7" stroke="${accent}" stroke-width="2.4"/>
        </g>
      `;
      break;

    case 'sword':
      inner = `
        <g>
          <polygon points="256,204 270,242 266,396 246,396 242,242" fill="#E2E8F0" stroke="${accent}" stroke-width="2"/>
          <line x1="256" y1="220" x2="256" y2="394" stroke="#64748B" stroke-width="2.5"/>
          <rect x="206" y="396" width="100" height="14" rx="6" fill="${accent}"/>
          <rect x="246" y="410" width="20" height="46" rx="4" fill="${objFill}"/>
          <circle cx="256" cy="464" r="12" fill="${accent}"/>
        </g>
      `;
      break;

    case 'crown':
      inner = `
        <g>
          <path d="M168 398 L184 294 L224 338 L256 268 L288 338 L328 294 L344 398 Z" fill="${objFill}" stroke="${accent}" stroke-width="3" stroke-linejoin="round"/>
          <rect x="168" y="398" width="176" height="22" rx="5" fill="${accent}"/>
          <circle cx="184" cy="288" r="8" fill="#FDE047"/><circle cx="256" cy="262" r="10" fill="#FDE047"/><circle cx="328" cy="288" r="8" fill="#FDE047"/>
        </g>
      `;
      break;

    case 'cross':
      inner = `
        <g>
          <circle cx="256" cy="340" r="96" fill="${accent}" fill-opacity="0.12" stroke="${accent}" stroke-width="2.2"/>
          <rect x="242" y="256" width="28" height="168" rx="4" fill="${accent}"/>
          <rect x="184" y="314" width="144" height="28" rx="4" fill="${accent}"/>
        </g>
      `;
      break;

    case 'jebena':
      inner = `
        <g>
          <circle cx="256" cy="396" r="64" fill="${objFill}" stroke="${accent}" stroke-width="3"/>
          <rect x="240" y="276" width="32" height="66" rx="6" fill="${objFill}" stroke="${accent}" stroke-width="2.4"/>
          <path d="M230 276 L282 276 L268 256 L244 256 Z" fill="${accent}"/>
          <path d="M284 332 Q334 352 316 404" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/>
          <line x1="218" y1="354" x2="180" y2="306" stroke="${accent}" stroke-width="9" stroke-linecap="round"/>
        </g>
      `;
      break;

    case 'key':
      inner = `
        <g>
          <circle cx="206" cy="312" r="44" fill="none" stroke="${objHi}" stroke-width="10"/>
          <circle cx="206" cy="312" r="22" fill="none" stroke="${accent}" stroke-width="3"/>
          <line x1="238" y1="342" x2="342" y2="446" stroke="${objHi}" stroke-width="11" stroke-linecap="round"/>
          <line x1="308" y1="412" x2="330" y2="390" stroke="${objHi}" stroke-width="9" stroke-linecap="round"/>
          <line x1="326" y1="430" x2="348" y2="408" stroke="${objHi}" stroke-width="9" stroke-linecap="round"/>
        </g>
      `;
      break;

    case 'butterfly':
      inner = `
        <g>
          <path d="M254 348 C192 278 134 274 142 336 C148 374 198 380 252 362 C198 382 162 418 184 446 C206 466 238 426 254 378 Z" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.4"/>
          <path d="M258 348 C320 278 378 274 370 336 C364 374 314 380 260 362 C314 382 350 418 328 446 C306 466 274 426 258 378 Z" fill="${objFill}" stroke="${strokeMain}" stroke-width="2.4"/>
          <rect x="252" y="302" width="8" height="100" rx="4" fill="${objHi}"/>
        </g>
      `;
      break;

    case 'eye':
      inner = `
        <g>
          <path d="M126 356 Q256 262 386 356 Q256 450 126 356 Z" fill="#FFFFFF" stroke="${accent}" stroke-width="4"/>
          <circle cx="256" cy="356" r="48" fill="${objFill}" stroke="${objShade}" stroke-width="3"/>
          <circle cx="256" cy="356" r="22" fill="#090D16"/>
          <circle cx="242" cy="342" r="7" fill="#FFFFFF"/>
        </g>
      `;
      break;

    case 'skull':
      inner = `
        <g>
          <circle cx="256" cy="332" r="64" fill="#F8FAFC" stroke="${accent}" stroke-width="3"/>
          <rect x="218" y="376" width="76" height="44" rx="10" fill="#F8FAFC" stroke="${accent}" stroke-width="3"/>
          <circle cx="232" cy="334" r="16" fill="#0F172A"/><circle cx="280" cy="334" r="16" fill="#0F172A"/>
          <polygon points="256,350 246,370 266,370" fill="#0F172A"/>
          <line x1="234" y1="398" x2="234" y2="420" stroke="#0F172A" stroke-width="3"/>
          <line x1="256" y1="398" x2="256" y2="420" stroke="#0F172A" stroke-width="3"/>
          <line x1="278" y1="398" x2="278" y2="420" stroke="#0F172A" stroke-width="3"/>
        </g>
      `;
      break;

    case 'music':
      inner = `
        <g>
          <path d="M188 268 Q256 232 324 268 L302 414 Q256 454 210 414 Z" fill="none" stroke="${accent}" stroke-width="5"/>
          <line x1="234" y1="258" x2="234" y2="426" stroke="${soft}" stroke-width="2.2"/>
          <line x1="256" y1="252" x2="256" y2="432" stroke="${accent}" stroke-width="2.6"/>
          <line x1="278" y1="258" x2="278" y2="426" stroke="${soft}" stroke-width="2.2"/>
        </g>
      `;
      break;

    case 'traveler':
      inner = `
        <g>
          <circle cx="256" cy="356" r="18" fill="${bg1}" stroke="${accent}" stroke-width="2"/>
          <path d="M226,482 L242,382 L270,382 L286,482 Z" fill="${bg1}" stroke="${accent}" stroke-width="2"/>
          ${hasHand || /\blantern\b/.test(subject) ? '' : `<circle cx="298" cy="404" r="14" fill="#FBBF24" fill-opacity="0.35"/><circle cx="298" cy="404" r="6" fill="#FEF08A"/>`}
        </g>
      `;
      break;

    default:
      return '';
  }

  return `<g transform="translate(${slotOffset.dx}, ${slotOffset.dy}) scale(${slotOffset.scale})">${inner}</g>`;
}

function buildFallbackSceneSvg(concept, analysis, customTitle, customGenre, includeTitleOverlay) {
  const { bg1, bg2, accent, soft, text } = concept.paletteObj;
  const gradId = `bg_${concept.idx}_${analysis.seed % 997}`;
  const subjects = analysis.literalObjects || [];

  const envLayer = renderEnvironmentLayer(subjects, analysis, concept.paletteObj, concept.idx);

  const focalSubjects = subjects.filter((s) =>
    !['stars', 'moon', 'sun', 'rain', 'mountain', 'tree', 'city', 'church', 'castle', 'water'].includes(s)
  );
  const hasHand = focalSubjects.includes('hand');
  const ordered = focalSubjects.filter((s) => s !== 'hand');
  if (hasHand) ordered.push('hand');

  const slotTransforms = [
    { dx: 0, dy: 42, scale: 1 },
    { dx: -30, dy: 58, scale: 0.92 },
    { dx: 46, dy: 72, scale: 0.84 },
  ];

  let subjectMarkup = ordered
    .slice(0, 3)
    .map((subj) => renderSubjectLayer(subj, analysis.colorCues, concept.paletteObj, hasHand, slotTransforms[concept.idx]))
    .join('\n');

  if (!envLayer.trim() && !subjectMarkup.trim()) {
    // Fallback emblem matching motif key
    const fallbackSubjectMap = {
      cosmos: 'moon',
      water: 'boat',
      romance: 'rose',
      mountain: 'mountain',
      tech: 'eye',
      heritage: 'crown',
      faith: 'cross',
      city: 'city',
      music: 'music',
      wisdom: 'book',
    };
    const key = fallbackSubjectMap[concept.motif_key] || 'book';
    subjectMarkup = renderSubjectLayer(key, analysis.colorCues, concept.paletteObj, false, slotTransforms[concept.idx]);
  }

  const frameMarkup = concept.idx === 0
    ? `<rect x="20" y="20" width="472" height="680" rx="12" fill="none" stroke="${accent}" stroke-width="2.5" stroke-opacity="0.75"/>`
    : concept.idx === 1
      ? `<rect x="0" y="0" width="512" height="16" fill="${accent}"/><rect x="0" y="704" width="512" height="16" fill="${soft}"/>`
      : `<polygon points="0,0 512,0 512,210 0,280" fill="${soft}" fill-opacity="0.1"/><rect x="24" y="24" width="464" height="672" fill="none" stroke="${accent}" stroke-width="1.8" stroke-opacity="0.55"/>`;

  const titleMarkup = (includeTitleOverlay && customTitle)
    ? buildTitleOverlaySvgFragment(customTitle, customGenre, text, accent)
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COVER_WIDTH} ${COVER_HEIGHT}" width="${COVER_WIDTH}" height="${COVER_HEIGHT}">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="${concept.idx === 2 ? '1' : '0'}" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="${COVER_WIDTH}" height="${COVER_HEIGHT}" fill="url(#${gradId})"/>
    ${envLayer}
    ${subjectMarkup}
    ${frameMarkup}
    ${titleMarkup}
  </svg>`;
}

function wrapTitleLines(title, maxChars = 18) {
  const words = String(title || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
    }
    if (lines.length >= 3) break;
  }
  if (current && lines.length < 3) lines.push(current);
  return lines;
}

function buildTitleOverlaySvgFragment(customTitle, customGenre, textColor = '#FFFFFF', accentColor = '#FBBF24') {
  const titleLines = wrapTitleLines(customTitle, 17).map(escapeXml);
  if (titleLines.length === 0) return '';
  const genreLine = customGenre ? escapeXml(String(customGenre).toUpperCase()) : '';
  const linesSvg = titleLines
    .map((line, i) => `<text x="256" y="${108 + i * 38}" text-anchor="middle" font-family="Georgia, 'Noto Sans Ethiopic', serif" font-size="30" font-weight="bold" fill="${textColor}">${line}</text>`)
    .join('');
  const fadeHeight = 165 + titleLines.length * 40;
  return `
    <defs>
      <linearGradient id="titleTopVignette" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.72"/>
        <stop offset="68%" stop-color="#000000" stop-opacity="0.42"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="${COVER_WIDTH}" height="${fadeHeight}" fill="url(#titleTopVignette)"/>
    ${genreLine ? `<text x="256" y="54" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="bold" letter-spacing="3" fill="${accentColor}">${genreLine}</text>` : ''}
    ${linesSvg}
  `;
}

async function renderSvgToPngBuffer(svgString) {
  const resvg = new Resvg(svgString, {
    fitTo: { mode: 'width', value: COVER_WIDTH },
    font: { loadSystemFonts: true },
  });
  return resvg.render().asPng();
}

async function finalizeCoverBuffer(rawBuffer, ext, options = {}) {
  let pipeline = sharp(rawBuffer).resize(COVER_WIDTH, COVER_HEIGHT, { fit: 'cover', position: 'center' });

  if (options.includeTitleOverlay && options.title) {
    const overlaySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${COVER_WIDTH}" height="${COVER_HEIGHT}" viewBox="0 0 ${COVER_WIDTH} ${COVER_HEIGHT}">
      ${buildTitleOverlaySvgFragment(options.title, options.genre, '#FFFFFF', '#FBBF24')}
    </svg>`;
    const overlayPng = await renderSvgToPngBuffer(overlaySvg);
    pipeline = pipeline.composite([{ input: overlayPng, top: 0, left: 0 }]);
  }

  const outBuf = await pipeline.png({ compressionLevel: 8 }).toBuffer();
  return { buffer: outBuf, ext: 'png' };
}

// =========================================================================
// External AI Image Generation Providers
// =========================================================================
async function tryGeminiImageGeneration(prompt, geminiKey) {
  if (!geminiKey) return null;
  const models = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview'];
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const resp = await axios.post(
        url,
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ['IMAGE'] },
        },
        {
          headers: { 'x-goog-api-key': geminiKey, 'Content-Type': 'application/json' },
          timeout: 25000,
        }
      );
      const parts = resp.data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || 'image/png';
        const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
        return { buffer: Buffer.from(imgPart.inlineData.data, 'base64'), ext, source: model };
      }
    } catch (err) {
      console.warn(`Gemini image model (${model}) skipped:`, err.response?.status || err.message);
    }
  }
  return null;
}

async function tryCloudflareImage(prompt) {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!accountId || !apiToken) return null;

  const models = ['@cf/black-forest-labs/flux-1-schnell', '@cf/stabilityai/stable-diffusion-xl-base-1.0'];
  for (const model of models) {
    try {
      const resp = await axios.post(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
        { prompt, width: COVER_WIDTH, height: COVER_HEIGHT },
        {
          responseType: 'arraybuffer',
          timeout: 30000,
          headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
        }
      );
      const ct = String(resp.headers['content-type'] || '').toLowerCase();
      if (ct.includes('json')) {
        const parsed = JSON.parse(Buffer.from(resp.data).toString('utf8'));
        if (parsed?.result?.image) {
          return { buffer: Buffer.from(parsed.result.image, 'base64'), ext: 'png', source: 'cloudflare-flux' };
        }
      } else if (ct.startsWith('image/') && resp.data.byteLength > 4000) {
        return { buffer: Buffer.from(resp.data), ext: 'png', source: 'cloudflare-ai' };
      }
    } catch (err) {
      console.warn(`Cloudflare (${model}) skipped:`, err.response?.status || err.message);
    }
  }
  return null;
}

async function tryHuggingFaceImage(prompt) {
  const hfToken = (process.env.HF_TOKEN || process.env.HUGGINGFACE_API_KEY || '').trim();
  if (!hfToken) return null;
  const models = ['black-forest-labs/FLUX.1-schnell', 'stabilityai/stable-diffusion-xl-base-1.0'];
  for (const model of models) {
    try {
      const resp = await axios.post(
        `https://router.huggingface.co/hf-inference/models/${model}`,
        { inputs: prompt },
        {
          responseType: 'arraybuffer',
          timeout: 30000,
          headers: { Authorization: `Bearer ${hfToken}`, Accept: 'image/png' },
        }
      );
      const buf = Buffer.from(resp.data);
      const ct = String(resp.headers['content-type'] || '').toLowerCase();
      if (ct.startsWith('image/') && buf.length > 4000) {
        const ext = ct.includes('jpeg') ? 'jpg' : ct.includes('webp') ? 'webp' : 'png';
        return { buffer: buf, ext, source: 'hf-flux' };
      }
    } catch (err) {
      console.warn(`HuggingFace (${model}) skipped:`, err.response?.status || err.message);
    }
  }
  return null;
}

async function tryPollinationsImage(prompt, seed, options = {}) {
  const pollinationsKey = (process.env.POLLINATIONS_API_KEY || '').trim();
  if (!pollinationsKey && !options.ignoreCooldown && Date.now() < pollinationsCooldownUntil) {
    return null;
  }

  const encoded = encodeURIComponent(prompt);
  const keyParam = pollinationsKey ? `&key=${encodeURIComponent(pollinationsKey)}` : '';
  const headers = {
    'User-Agent': 'GETSE-BookStudio/1.0',
    ...(pollinationsKey ? { Authorization: `Bearer ${pollinationsKey}` } : {}),
  };

  // Request slightly taller anonymous canvas (756px) so we can crop the small bottom-right watermark bar cleanly to 512x720
  const reqHeight = pollinationsKey ? COVER_HEIGHT : COVER_HEIGHT + 36;
  const candidateUrls = pollinationsKey
    ? [
        `https://gen.pollinations.ai/image/${encoded}?width=${COVER_WIDTH}&height=${reqHeight}&nologo=true&seed=${seed}&model=flux${keyParam}`,
        `https://image.pollinations.ai/prompt/${encoded}?width=${COVER_WIDTH}&height=${reqHeight}&nologo=true&seed=${seed}${keyParam}`,
      ]
    : [
        `https://image.pollinations.ai/prompt/${encoded}?width=${COVER_WIDTH}&height=${reqHeight}&nologo=true&seed=${seed}`,
      ];

  for (const url of candidateUrls) {
    try {
      const resp = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 24000,
        maxRedirects: 5,
        headers,
      });
      const contentType = String(resp.headers['content-type'] || '').toLowerCase();
      let buf = Buffer.from(resp.data);
      if (contentType.startsWith('image/') && !contentType.includes('svg') && buf.length > 4000) {
        if (!pollinationsKey) {
          pollinationsCooldownUntil = Date.now() + 46000;
          // Trim bottom ~36px where anonymous Pollinations badge appears
          try {
            const meta = await sharp(buf).metadata();
            if ((meta.height || 0) >= COVER_HEIGHT + 24 && (meta.width || 0) >= COVER_WIDTH) {
              buf = await sharp(buf)
                .extract({ left: 0, top: 0, width: COVER_WIDTH, height: COVER_HEIGHT })
                .png()
                .toBuffer();
              return { buffer: buf, ext: 'png', source: 'pollinations' };
            }
          } catch (_) {}
        }
        const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
        return { buffer: buf, ext, source: 'pollinations' };
      }
    } catch (err) {
      if (err.response?.status === 402 || err.response?.status === 429) {
        const retryAfterSec = parseInt(err.response?.headers?.['retry-after'] || '45', 10);
        pollinationsCooldownUntil = Date.now() + Math.max(10, Math.min(retryAfterSec, 60)) * 1000;
      }
      console.warn('Pollinations cover attempt skipped:', err.response?.status || err.message);
    }
  }
  return null;
}

async function tryGradioSpaceImage(prompt, negativePrompt, seed, spaceIndex = 0) {
  if (Date.now() < hfZeroGpuCooldownUntil) return null;

  const spaces = [
    {
      name: 'hf-flux-schnell',
      base: 'https://black-forest-labs-flux-1-schnell.hf.space',
      ep: '/infer',
      payload: () => [prompt, seed, false, COVER_WIDTH, COVER_HEIGHT, 4],
    },
    {
      name: 'hf-flux-dev',
      base: 'https://black-forest-labs-flux-1-dev.hf.space',
      ep: '/infer',
      payload: () => [prompt, seed, false, COVER_WIDTH, COVER_HEIGHT, 3.5, 20],
    },
    {
      name: 'hf-sdxl-flash',
      base: 'https://kingnish-sdxl-flash.hf.space',
      ep: '/run',
      payload: () => [prompt, negativePrompt, true, seed, COVER_WIDTH, COVER_HEIGHT, 3, 8, false],
    },
  ];

  const orderedSpaces = [spaces[spaceIndex % spaces.length], ...spaces.filter((_, i) => i !== spaceIndex % spaces.length)];

  for (const sp of orderedSpaces) {
    try {
      const call = await axios.post(
        `${sp.base}/gradio_api/call${sp.ep}`,
        { data: sp.payload() },
        { timeout: 10000 }
      );
      const eventId = call.data?.event_id;
      if (!eventId) continue;

      const stream = await axios.get(`${sp.base}/gradio_api/call${sp.ep}/${eventId}`, {
        timeout: 28000,
        responseType: 'text',
      });
      const raw = String(stream.data || '');
      if (raw.includes('event: error')) {
        console.warn(`HF Space (${sp.name}) returned event: error`);
        continue;
      }
      const urlMatch = raw.match(/https:\/\/[^"'\s]+\.(webp|png|jpg|jpeg)/i);
      if (!urlMatch) continue;

      const dl = await axios.get(urlMatch[0], { responseType: 'arraybuffer', timeout: 15000 });
      const buf = Buffer.from(dl.data);
      if (buf.length > 4000) {
        return { buffer: buf, ext: urlMatch[1].toLowerCase(), source: sp.name };
      }
    } catch (err) {
      console.warn(`HF Space (${sp.name}) skipped:`, err.response?.status || err.message);
    }
  }

  // Brief cooldown so subsequent parallel/back-to-back calls don't stall on exhausted ZeroGPU IP quota
  hfZeroGpuCooldownUntil = Date.now() + 30000;
  return null;
}

async function tryAiHordeImages(prompt, negativePrompt, count = 1) {
  const apiKey = (process.env.AI_HORDE_API_KEY || '').trim();
  // Anonymous AI Horde queue averages 25-45 min wait; only run when a user/project API key is configured
  if (!apiKey || apiKey === '0000000000') return [];

  try {
    const fullPrompt = negativePrompt ? `${prompt} ### ${negativePrompt}` : prompt;
    const submitResp = await axios.post(
      'https://stablehorde.net/api/v2/generate/async',
      {
        prompt: fullPrompt,
        params: { steps: 20, n: count, width: COVER_WIDTH, height: COVER_HEIGHT, cfg_scale: 7.5, sampler_name: 'k_euler_a' },
        nsfw: false,
        censor_nsfw: true,
        r2: true,
      },
      {
        headers: { apikey: apiKey, 'Content-Type': 'application/json', 'Client-Agent': 'GETSE:1.0:getse136@gmail.com' },
        timeout: 10000,
      }
    );

    const jobId = submitResp.data?.id;
    if (!jobId) return [];

    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((r) => setTimeout(r, 2000));
      const checkResp = await axios.get(`https://stablehorde.net/api/v2/generate/check/${jobId}`, { timeout: 8000 });
      if (checkResp.data?.faulted) return [];
      if (attempt === 1 && (checkResp.data?.wait_time || 0) > 60) return [];
      if (checkResp.data?.done) break;
    }

    const statusResp = await axios.get(`https://stablehorde.net/api/v2/generate/status/${jobId}`, { timeout: 10000 });
    const gens = Array.isArray(statusResp.data?.generations) ? statusResp.data.generations : [];
    const results = [];
    for (const g of gens) {
      if (!g?.img) continue;
      if (String(g.img).startsWith('http')) {
        const dl = await axios.get(g.img, { responseType: 'arraybuffer', timeout: 12000 });
        results.push({ buffer: Buffer.from(dl.data), ext: 'webp', source: 'ai-horde' });
      } else {
        results.push({ buffer: Buffer.from(g.img, 'base64'), ext: 'webp', source: 'ai-horde' });
      }
    }
    return results;
  } catch (err) {
    console.warn('AI Horde generation skipped:', err.response?.status || err.message);
    return [];
  }
}

async function generateSlotWithKeyedProviders(concept, seed, geminiKey) {
  let generated = await tryGeminiImageGeneration(concept.art_prompt, geminiKey);
  if (!generated) generated = await tryCloudflareImage(concept.art_prompt);
  if (!generated) generated = await tryHuggingFaceImage(concept.art_prompt);
  if (!generated && process.env.POLLINATIONS_API_KEY) {
    generated = await tryPollinationsImage(concept.art_prompt, seed);
  }
  return generated;
}

async function generateCoversFromDescription({
  descriptionText,
  customTitle = '',
  customGenre = '',
  baseUrl,
  geminiKey = '',
  aiDirections = null,
  style = 'auto',
  includeTitleOverlay = false,
  slotIndex = null,
  translateFn = null,
}) {
  const analysis = await parseCoverSpecifications(descriptionText, customTitle, customGenre, { style, translateFn });
  const concepts = buildConceptDirections(descriptionText, customTitle, customGenre, analysis, aiDirections);

  const imgDir = path.join(__dirname, '..', 'uploads', 'images');
  if (!fs.existsSync(imgDir)) fs.mkdirSync(imgDir, { recursive: true });

  const uniqueBatch = Date.now();
  const hasAnyKey = Boolean(
    geminiKey ||
      process.env.CLOUDFLARE_API_TOKEN ||
      process.env.HF_TOKEN ||
      process.env.HUGGINGFACE_API_KEY ||
      process.env.POLLINATIONS_API_KEY
  );

  const targetIndices =
    slotIndex !== null && slotIndex !== undefined && [0, 1, 2].includes(Number(slotIndex))
      ? [Number(slotIndex)]
      : [0, 1, 2];

  const slotGenerated = new Map();

  if (hasAnyKey) {
    await Promise.all(
      targetIndices.map(async (idx) => {
        const seed = (analysis.seed + idx * 137 + (uniqueBatch % 10000)) % 999999;
        const gen = await generateSlotWithKeyedProviders(concepts[idx], seed, geminiKey);
        if (gen) slotGenerated.set(idx, gen);
      })
    );
  } else {
    // Keyless mode: distribute providers intelligently so slots don't collide on the same IP limit!
    if (targetIndices.length === 1) {
      const idx = targetIndices[0];
      const seed = (analysis.seed + idx * 173 + (uniqueBatch % 10000)) % 999999;
      let gen = await tryPollinationsImage(concepts[idx].art_prompt, seed);
      if (!gen) gen = await tryGradioSpaceImage(concepts[idx].art_prompt, concepts[idx].negative_prompt, seed, idx);
      if (gen) slotGenerated.set(idx, gen);
    } else {
      // Run Pollinations on slot 1 and HF Gradio Space on slot 0 in parallel (distinct providers, zero collision)
      const seed0 = (analysis.seed + 137 + (uniqueBatch % 10000)) % 999999;
      const seed1 = (analysis.seed + 274 + (uniqueBatch % 10000)) % 999999;
      const seed2 = (analysis.seed + 411 + (uniqueBatch % 10000)) % 999999;

      const [gen0, gen1] = await Promise.all([
        tryGradioSpaceImage(concepts[0].art_prompt, concepts[0].negative_prompt, seed0, 0),
        tryPollinationsImage(concepts[1].art_prompt, seed1),
      ]);
      if (gen0) slotGenerated.set(0, gen0);
      if (gen1) slotGenerated.set(1, gen1);

      // Slot 2: try an alternate HF space if ZeroGPU isn't in cooldown, or Pollinations if slot 1 skipped it
      let gen2 = null;
      if (!gen1 && Date.now() >= pollinationsCooldownUntil) {
        gen2 = await tryPollinationsImage(concepts[2].art_prompt, seed2);
      }
      if (!gen2 && gen0) {
        // Slot 0 succeeded quickly; try a lightweight secondary Gradio space for slot 2
        gen2 = await tryGradioSpaceImage(concepts[2].art_prompt, concepts[2].negative_prompt, seed2, 2);
      }
      if (gen2) slotGenerated.set(2, gen2);
    }
  }

  // Optional AI Horde fallback only when user configured AI_HORDE_API_KEY and slots are still missing
  const missingIndices = targetIndices.filter((idx) => !slotGenerated.has(idx));
  if (missingIndices.length > 0 && process.env.AI_HORDE_API_KEY && process.env.AI_HORDE_API_KEY !== '0000000000') {
    const hordeImgs = await tryAiHordeImages(concepts[missingIndices[0]].art_prompt, concepts[missingIndices[0]].negative_prompt, missingIndices.length);
    missingIndices.forEach((idx, i) => {
      if (hordeImgs[i]) slotGenerated.set(idx, hordeImgs[i]);
    });
  }

  const finalConcepts = await Promise.all(
    concepts.map(async (concept, idx) => {
      if (!targetIndices.includes(idx)) return null;

      let rawGen = slotGenerated.get(idx) || null;
      let source = rawGen ? rawGen.source : 'spec-raster';

      if (!rawGen) {
        const fallbackSvg = buildFallbackSceneSvg(concept, analysis, customTitle, customGenre, includeTitleOverlay);
        const pngBuf = await renderSvgToPngBuffer(fallbackSvg);
        rawGen = { buffer: pngBuf, ext: 'png', source: 'spec-raster' };
      } else {
        rawGen = await finalizeCoverBuffer(rawGen.buffer, rawGen.ext, {
          includeTitleOverlay,
          title: customTitle,
          genre: customGenre,
        });
      }

      const filename = `ai-cover-${uniqueBatch}-${idx}.png`;
      fs.writeFileSync(path.join(imgDir, filename), rawGen.buffer);
      const imageUrl = `${baseUrl}/uploads/images/${filename}`;

      return {
        label: concept.label,
        motif: concept.motif,
        motif_key: concept.motif_key,
        mood: concept.mood,
        concept_summary: concept.concept_summary,
        keywords: concept.keywords,
        palette: concept.palette,
        palette_colors: concept.palette_colors,
        imageUrl,
        source,
        art_prompt: concept.art_prompt,
      };
    })
  );

  const selectedConcepts = finalConcepts.filter(Boolean);
  const aiCount = selectedConcepts.filter((c) => c.source !== 'spec-raster').length;
  const cooldownSeconds = Math.max(0, Math.ceil((pollinationsCooldownUntil - Date.now()) / 1000));

  return {
    concepts: selectedConcepts,
    analysis,
    aiCount,
    visualCore: concepts[0]?.art_prompt || analysis.englishDesc,
    cooldownSeconds,
  };
}

module.exports = {
  parseCoverSpecifications,
  buildConceptDirections,
  generateCoversFromDescription,
};
