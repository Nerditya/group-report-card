/** A member "name" that is really a phone number, e.g. "+91 98765 44417". */
export function isPhoneName(name: string): boolean {
  if (!/^\+?[\d\s\-()]+$/.test(name)) return false;
  const digits = name.replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
}

/** "+91 98765 44417" → "+91 ••••• 4417". Non-phone names are returned unchanged. */
export function maskPhone(name: string): string {
  if (!isPhoneName(name)) return name;
  const digits = name.replace(/\D/g, '');
  const last4 = digits.slice(-4);
  const trimmed = name.trim();
  if (trimmed.startsWith('+')) {
    // Country code = first group after "+", if the number is spaced; otherwise guess +91 / 1–3 digits.
    const firstGroup = /^\+(\d{1,3})[\s\-(]/.exec(trimmed)?.[1];
    // Unspaced "+919876544417": assume a 10-digit national number.
    const cc = firstGroup ?? (digits.length > 10 ? digits.slice(0, digits.length - 10) : '');
    return cc ? `+${cc} ••••• ${last4}` : `+••••• ${last4}`;
  }
  return `••••• ${last4}`;
}

/** Display name for cards: masks phone numbers; names with no letters or digits (e.g. ".") get a stand-in. */
export function displayName(name: string): string {
  if (!/[\p{L}\p{N}]/u.test(name)) return 'Mystery member';
  return maskPhone(name);
}
