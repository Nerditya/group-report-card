import { STOPWORDS } from './stopwords';

// Laugh tokens: haha/hahaha/hahah, hehe, lol/lolll, lmao/lmfao, rofl, 😂, 🤣, and 💀/😭 (how Gen Z laughs).
const LAUGH_TOKEN_RE = /\b(?:a?ha(?:ha)+h*|hah+a+h*|he(?:he)+h*|lo+l+|lmf?a+o+|rofl)\b|😂|🤣|💀|😭/giu;
const MAX_LAUGH_WORDS = 3;

/**
 * A laugh reaction: mostly laughing ("hahaha", "😂😂"), or a short reply with a laugh in it
 * ("bhai 😂", "lol sahi hai"). Real chats laugh mid-sentence far more than in pure "haha" messages.
 */
export function isLaugh(text: string): boolean {
  const t = text.trim();
  if (t === '' || t.length > 60) return false;
  const tokens = t.match(LAUGH_TOKEN_RE);
  if (!tokens) return false;
  const otherWords = t.replace(LAUGH_TOKEN_RE, ' ').match(/[\p{L}\p{N}]+/gu) ?? [];
  if (otherWords.length <= MAX_LAUGH_WORDS) return true;
  // What's left after removing laughs, spaces, punctuation and other emoji.
  const rest = t
    .replace(LAUGH_TOKEN_RE, '')
    .replace(/[\s\p{P}\p{Extended_Pictographic}‍️]/gu, '');
  return rest.length <= Math.max(2, t.length * 0.3);
}

const GM_RE = /\b(?:good|gud|gd)\s*(?:morning|mrng|mng)\b|\bgm+\b|\bsuprabhat\b|सुप्रभात|शुभ प्रभात/iu;
export const isGoodMorning = (text: string) => GM_RE.test(text);

const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/giu;
// A word: letters plus combining marks (Devanagari vowel signs are marks).
const WORD_RE = /[\p{L}][\p{L}\p{M}]*/gu;

export function words(text: string): string[] {
  const out: string[] = [];
  for (const w of text.replace(URL_RE, ' ').toLowerCase().match(WORD_RE) ?? []) {
    if (w.length < 3 && !/\p{Script=Devanagari}/u.test(w)) continue;
    if (STOPWORDS.has(w)) continue;
    out.push(w);
  }
  return out;
}

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const PICTO_RE = /\p{Extended_Pictographic}/u;
const EMOJI_QUICK_RE = /[\p{Extended_Pictographic}]/u;

/** Emoji in a message, one entry per emoji (ZWJ sequences and skin tones kept whole, variation selector dropped). */
export function emojis(text: string): string[] {
  if (!EMOJI_QUICK_RE.test(text)) return [];
  const out: string[] = [];
  if (segmenter) {
    for (const { segment } of segmenter.segment(text)) {
      if (PICTO_RE.test(segment) && !/^[\d#*©®™]/u.test(segment)) out.push(segment.replace(/️/g, ''));
    }
  } else {
    for (const ch of text) if (PICTO_RE.test(ch)) out.push(ch);
  }
  return out;
}
