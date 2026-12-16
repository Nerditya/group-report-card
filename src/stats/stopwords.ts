/** Words dropped from "the group's words". Hinglish + common English. Keep this the only list. */
export const STOPWORDS = new Set([
  'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'se', 'me', 'mein', 'nahi', 'na', 'kya', 'toh', 'to', 'bhi',
  'aur', 'ho', 'tha', 'thi', 'ye', 'yeh', 'wo', 'woh', 'haan', 'ha', 'bhai', 'kar', 'raha', 'rahi',
  'hoga', 'the', 'and', 'you', 'for', 'are', 'this', 'that',
  // Added after the first real chat: common Hinglish spellings and filler.
  'rha', 'rhe', 'rhi', 'rahe', 'nhi', 'nahin', 'hua', 'hui', 'hue', 'gya', 'gaya', 'gayi', 'diya', 'liya',
  'kuch', 'koi', 'abhi', 'sab', 'bas', 'kab', 'kyu', 'kyun', 'kaise', 'kaha', 'kahan', 'yaha', 'yahan', 'waha',
  'mai', 'main', 'mera', 'meri', 'mere', 'mujhe', 'tum', 'tu', 'tera', 'teri', 'aap', 'apna', 'apni', 'hum', 'unka',
  'karo', 'kro', 'karna', 'krna', 'kiya', 'krke', 'karke', 'wala', 'wali', 'wale', 'bhi', 'par', 'pe', 'tak', 'lekin',
  'hai', 'haa', 'han', 'hmm', 'hmmm', 'acha', 'accha', 'achha', 'theek', 'thik', 'yaar', 'yar', 'ek', 'agar', 'phir', 'fir',
  'with', 'have', 'not', 'but', 'its', 'all', 'was', 'will', 'can', 'just', 'your', 'what', 'from', 'out', 'get', 'how',
  'okay', 'yes', 'also', 'now', 'there', 'then', 'they', 'them', 'him', 'her', 'his', 'she', 'our', 'who', 'why',
]);
