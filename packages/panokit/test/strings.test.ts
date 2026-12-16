import { describe, expect, it } from 'vitest';
import { translator } from '../src/core/dom/strings';
import { uiStrings } from '../src/ui/ui-strings';

describe('strings', () => {
  it('fills in arguments and falls back to the key', () => {
    const t = translator(undefined);
    expect(t('goto', 'Lobby')).toBe('Go to Lobby');
    expect(t('scene', 'Lobby', 3)).toBe('Lobby, 3 hotspots');
    expect((t as (k: string) => string)('nope')).toBe('nope');
  });

  it('has English only until a module adds a language', () => {
    const t = translator('fr');
    expect(t('close')).toBe('Close');
    t.add(uiStrings);
    expect(t('close')).toBe('Fermer');
    expect((t as (k: string) => string)('zoomIn')).toBe('Zoom avant');
  });

  it('uses the base language for a regional tag, and the exact tag first', () => {
    const t = translator('fr-CA');
    t.add({ en: { hi: 'Hello' }, fr: { hi: 'Bonjour' }, 'fr-ca': { hi: 'Allô' } });
    expect((t as (k: string) => string)('hi')).toBe('Allô');
    const u = translator('fr-BE');
    u.add({ en: { hi: 'Hello' }, fr: { hi: 'Bonjour' } });
    expect((u as (k: string) => string)('hi')).toBe('Bonjour');
  });

  it('keeps site overrides over every table', () => {
    const t = translator('fr', { close: 'Done', zoomIn: 'Closer' });
    t.add(uiStrings);
    expect(t('close')).toBe('Done');
    expect((t as (k: string) => string)('zoomIn')).toBe('Closer');
    expect(t('retry')).toBe('Réessayer');
  });

  it('has every core string in French', () => {
    const en = translator('en');
    const keys = ['viewer', 'keys', 'goto', 'about', 'newtab', 'scene', 'close', 'retry'] as const;
    for (const k of keys) expect(uiStrings.fr[k]).toBeTruthy();
    expect(Object.keys(uiStrings.fr).length).toBeGreaterThan(keys.length);
    expect(en('viewer')).toBe('360° viewer');
  });
});
