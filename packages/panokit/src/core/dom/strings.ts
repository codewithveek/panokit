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

const fr: Strings = {
  viewer: 'visionneuse 360°',
  keys: 'Faites glisser ou utilisez les flèches pour regarder autour. Plus et moins pour zoomer. Début revient à la vue de départ.',
  goto: 'Aller à {0}',
  about: 'À propos de {0}',
  newtab: '{0} (s’ouvre dans un nouvel onglet)',
  scene: '{0}, {1} points d’intérêt',
  close: 'Fermer',
  retry: 'Réessayer',
  failed: 'La visite n’a pas pu être chargée.',
  invalid: 'Ce fichier de visite n’est pas valide.',
  image: 'Une image n’a pas pu être chargée.',
  nogl: 'Ce navigateur ne peut pas afficher la vue 360°. Faites défiler l’image pour regarder autour.',
  wheel: 'Utilisez Ctrl + molette pour zoomer',
  copied: 'Copié',
};

/** A string formatter: looks up a key and fills in `{0}`, `{1}`… */
export type Translate<K extends string = StringKey> = (
  key: K,
  ...args: (string | number)[]
) => string;

/**
 * Builds a formatter from per-language tables. Picks the table for `lang` (or its base
 * language, such as `fr` for `fr-CA`), falls back to English, then applies `overrides`.
 */
export function translator<T extends Record<string, string>>(
  tables: Record<string, T>,
  lang: string | undefined,
  overrides?: Partial<T>,
): Translate<Extract<keyof T, string>> {
  const l = (lang || 'en').toLowerCase();
  const table = { ...tables.en, ...(tables[l] || tables[l.split('-')[0]]), ...overrides };
  return (key, ...args) =>
    String(table[key] ?? key).replace(/\{(\d)\}/g, (_, i: string) => String(args[+i] ?? ''));
}

/** The core's string tables. */
export const coreStrings: Record<string, Strings> = { en, fr };
