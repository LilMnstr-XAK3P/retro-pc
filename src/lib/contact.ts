/**
 * Contact obfuscation helpers.
 *
 * The owner's email and office phone are stored BASE64-ENCODED in
 * `profile.ts` (fields `addressEnc` / `phoneEnc`) so the raw values never
 * appear as plain text in the page source, the built JS bundle, or the public
 * repo — defeating casual scraping by email-harvesting bots.
 *
 * The real value is only ever reconstructed at runtime, inside a click
 * handler (see `MailButton`), so it is never present in server-rendered /
 * static markup. A visitor's mail or phone app will of course show the value
 * once they act on it — that is the accepted tradeoff of a static site with no
 * server-side relay.
 */

/** Decode a base64-encoded contact string in the browser (and jsdom tests). */
export function decode(encoded: string): string {
  if (typeof atob === 'function') return atob(encoded);
  // Fallback for any non-browser environment.
  return Buffer.from(encoded, 'base64').toString('utf8');
}

/** Build a `mailto:` href from an encoded address, with optional subject. */
export function mailtoHref(addressEnc: string, subject?: string): string {
  const address = decode(addressEnc);
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return `mailto:${address}${query}`;
}

/** Build a `tel:` href (US, digits only) from an encoded phone string. */
export function telHref(phoneEnc: string): string {
  const digits = decode(phoneEnc).replace(/\D/g, '');
  return `tel:+1${digits}`;
}

/** The human-readable phone, decoded (for aria labels / visible-on-tap use). */
export function decodePhone(phoneEnc: string): string {
  return decode(phoneEnc);
}
