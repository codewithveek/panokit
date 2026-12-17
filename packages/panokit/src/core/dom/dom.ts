type Attrs = Record<string, string | number | boolean | undefined>;

/**
 * Creates an element. String children become text nodes, so text is never parsed as HTML.
 * `class` sets the class name; `false` and `undefined` attributes are skipped.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: (Node | string | null | undefined | false)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs)
    for (const k in attrs) {
      const v = attrs[k];
      if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : String(v));
    }
  for (const c of children) if (c) el.append(c);
  return el;
}

/** Adds CSS to a shadow root, with constructable style sheets when the browser has them. */
export function addStyles(root: ShadowRoot, css: string): void {
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } catch {
    root.prepend(h('style', null, css));
  }
}

/** Matches the media query, or false outside a browser. */
export function media(q: string): boolean {
  return typeof matchMedia === 'function' && matchMedia(q).matches;
}

/** True when the user asks for reduced motion. */
export function reducedMotion(): boolean {
  return media('(prefers-reduced-motion: reduce)');
}
