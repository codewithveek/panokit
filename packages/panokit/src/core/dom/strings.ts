/** Built-in strings of the core. `{0}`, `{1}` are replaced by arguments. */
const en = {
  viewer: '360° viewer',
  keys: 'Drag or use the arrow keys to look around. Plus and minus zoom. Home returns to the start view.',
  goto: 'Go to {0}',
  about: 'About {0}',
  newtab: '{0} (opens in a new tab)',
  scene: '{0}, {1} hotspots',
  close: 'Close',
  retry: 'Retry',
  failed: 'The tour could not be loaded.',
  invalid: 'This tour file is not valid.',
  image: 'An image could not be loaded.',
  nogl: 'This browser cannot show the 360° view. Scroll the image sideways to look around.',
  wheel: 'Use Ctrl + scroll to zoom',
  copied: 'Copied',
};

export type Strings = typeof en;
export type StringKey = keyof Strings;

/** A string formatter: looks up a key and fills in `{0}`, `{1}`… */
export type Translate<K extends string = StringKey> = (
  key: K,
  ...args: (string | number)[]
) => string;

/** String tables by language, such as `{ en: {…}, fr: {…} }`. */
export type StringTables = Record<string, Record<string, string>>;

/** Site overrides for built-in strings, the core's and the modules'. */
export type StringOverrides = Partial<Strings> & Record<string, string | undefined>;

export interface Translator extends Translate {
  /** Adds string tables, such as a module's own strings or more languages. */
  add(tables: StringTables): void;
}

/**
 * Builds the viewer's formatter for `lang`. For each table added, the language (or its base
 * language, such as `fr` for `fr-CA`) wins over English, and `overrides` win over both.
 * The core has English only; `panokit/ui` adds French.
 */
export function translator(lang: string | undefined, overrides?: StringOverrides): Translator {
  const l = (lang || 'en').toLowerCase();
  const table: Record<string, string | undefined> = {};
  const t = ((key: string, ...args: (string | number)[]) =>
    String(table[key] ?? key).replace(/\{(\d)\}/g, (_, i: string) =>
      String(args[+i] ?? ''),
    )) as Translator;
  t.add = (tables) =>
    void Object.assign(table, tables.en, tables[l.split('-')[0]], tables[l], overrides);
  t.add({ en });
  return t;
}
