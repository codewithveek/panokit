/** What a URL is used for. Images may also be `blob:` or `data:image/*`. */
export type UrlKind = 'image' | 'link';

/**
 * Resolves `url` against `base` and checks its scheme.
 * Allowed: `https:`, `http:` and relative URLs, plus `blob:` and `data:image/*` for images.
 * Returns null for any other scheme, such as `javascript:`.
 */
export function safeUrl(url: unknown, base: string, kind: UrlKind = 'image'): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  let u: URL;
  try {
    u = new URL(url.trim(), base);
  } catch {
    return null;
  }
  const p = u.protocol;
  if (p === 'https:' || p === 'http:') return u.href;
  if (kind === 'image') {
    if (p === 'blob:') return u.href;
    if (p === 'data:' && /^data:image\/[\w.+-]+[;,]/i.test(u.href)) return u.href;
  }
  return null;
}

/** True if `url` is on another origin than `origin`. */
export function isCrossOrigin(url: string, origin: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin !== origin;
  } catch {
    return false;
  }
}
