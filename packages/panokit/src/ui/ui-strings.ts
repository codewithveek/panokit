import type { Strings, StringTables } from '../core/dom/strings';

/** French for the core's strings. The core itself has English only, to stay small. */
const coreFr: Strings = {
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

/** Strings of `panokit/ui`, and French for the core. */
export const uiStrings: StringTables = {
  en: {
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    full: 'Full screen',
    scenes: 'Scenes',
    more: 'Learn more',
  },
  fr: {
    ...coreFr,
    zoomIn: 'Zoom avant',
    zoomOut: 'Zoom arrière',
    full: 'Plein écran',
    scenes: 'Scènes',
    more: 'En savoir plus',
  },
};
