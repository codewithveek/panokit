import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { checkHotspot, checkTour } from '../src/core/tour/validate-tour';
import { isCrossOrigin, safeUrl } from '../src/core/tour/resolve-urls';

const DIR = join(__dirname, 'fixtures/tours');
const BASE = 'https://hotel.example/tours/harbor/tour.json';
const read = (f: string): unknown => JSON.parse(readFileSync(join(DIR, f), 'utf8'));
const files = (d: string) => readdirSync(join(DIR, d)).filter((f) => f !== 'expected.json');

const schema = read('../../../schema/tour.schema.json') as object;
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);

const expected = read('bad/expected.json') as Record<string, { check: string[]; schema: boolean }>;

describe('good tours', () => {
  for (const f of files('good'))
    it(f, () => {
      const input = read('good/' + f);
      const { tour, errors } = checkTour(input, BASE);
      expect(errors).toEqual([]);
      expect(tour).not.toBeNull();
      expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
    });

  it('resolves URLs against the tour URL and leaves the input alone', () => {
    const input = read('good/harbor-light.json') as {
      scenes: { lobby: { source: { base: string } } };
    };
    const { tour } = checkTour(input, BASE);
    const lobby = tour!.scenes.lobby;
    expect(lobby.source).toMatchObject({
      base: 'https://hotel.example/tours/harbor/tiles/lobby',
      preview: 'https://hotel.example/tours/harbor/tiles/lobby/preview.jpg',
    });
    expect(lobby.hotspots![1]).toMatchObject({
      image: 'https://hotel.example/tours/harbor/img/desk.jpg',
      link: 'https://example.com/desk',
    });
    expect(input.scenes.lobby.source.base).toBe('tiles/lobby');
  });

  it('keeps data, blob and parent-folder URLs', () => {
    const { tour } = checkTour(read('good/sources.json'), BASE);
    expect(tour!.scenes.cube.source.preview).toMatch(/^data:image\/jpeg;base64,/);
    expect((tour!.scenes.blob.source as { url: string }).url).toMatch(/^blob:/);
    expect((tour!.scenes.tiles.source as { base: string }).base).toBe(
      'https://hotel.example/tours/shared/tiles',
    );
  });
});

describe('bad tours', () => {
  it('has an expectation for every file', () => {
    expect(Object.keys(expected).sort()).toEqual(
      files('bad')
        .map((f) => f.replace('.json', ''))
        .sort(),
    );
  });

  for (const f of files('bad')) {
    const name = f.replace('.json', '');
    it(name, () => {
      const input = read('bad/' + f);
      const { tour, errors } = checkTour(input, BASE);
      expect(tour).toBeNull();
      for (const e of expected[name].check) expect(errors).toContain(e);
      // Rules the schema can express are in the schema too.
      if (expected[name].schema) expect(validate(input)).toBe(false);
      else expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
    });
  }

  it('rejects a tour that is not an object or has no scenes', () => {
    expect(checkTour(null, BASE).errors).toEqual(['tour: expected an object']);
    expect(checkTour({ version: 1 }, BASE).errors).toEqual(['scenes: expected at least one scene']);
  });

  it('reports bad objects', () => {
    const { errors } = checkTour(
      {
        version: 1,
        title: 3,
        defaults: { autorotate: 'yes', view: [] },
        plugins: 5,
        scenes: {
          a: 'nope',
          b: {
            source: { type: 'equirect', url: 'a.jpg', haov: 400 },
            hotspots: [
              null,
              {
                id: 'x',
                type: 'scene',
                scene: 'a',
                yaw: 'left',
                pitch: 0,
                label: 'A',
                targetView: { yaw: 'same', fov: 500 },
                data: 1,
                render: 'x',
              },
            ],
            data: [],
            view: { yaw: 0 },
          },
          c: { source: { type: 'video', url: 'v.mp4' } },
        },
      },
      BASE,
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        'tour.title: expected a string',
        'tour.plugins: expected an object',
        'defaults.autorotate: expected an object',
        'defaults.view: expected an object',
        'scenes.a: expected an object',
        'scenes.b.source.haov: expected a number from 1 to 360',
        'scenes.b.hotspots[0]: expected an object',
        'scenes.b.hotspots[1].yaw: expected a number',
        'scenes.b.hotspots[1].targetView.fov: expected a number from 1 to 179',
        'scenes.b.hotspots[1].data: expected an object',
        'scenes.b.hotspots[1].render: expected a function',
        'scenes.b.data: expected an object',
        'scenes.c.source.type: unknown source type "video"',
      ]),
    );
  });
});

describe('checkHotspot', () => {
  it('checks one hotspot against the scene ids', () => {
    const errors: string[] = [];
    const h = checkHotspot(
      { id: 'h', type: 'scene', scene: 'pool', yaw: 10, pitch: 0, label: 'Pool' },
      'hotspot',
      BASE,
      errors,
      ['lobby', 'pool'],
    );
    expect(errors).toEqual([]);
    expect(h).toMatchObject({ scene: 'pool' });
    expect(
      checkHotspot(
        { id: 'h', type: 'scene', scene: 'spa', yaw: 0, pitch: 0, label: 'Spa' },
        'h',
        BASE,
        errors,
        ['lobby'],
      ),
    ).toBeNull();
    expect(errors).toEqual(['h.scene: no scene "spa"']);
  });

  it('allows a render function from code', () => {
    const render = () => document.createElement('div');
    const errors: string[] = [];
    expect(
      checkHotspot(
        { id: 'c', type: 'custom', yaw: 0, pitch: 0, label: 'C', render },
        'h',
        BASE,
        errors,
      ),
    ).toMatchObject({ render });
    expect(errors).toEqual([]);
  });
});

describe('safeUrl', () => {
  it.each([
    ['pano.jpg', 'https://hotel.example/tours/harbor/pano.jpg'],
    ['../x.jpg', 'https://hotel.example/tours/x.jpg'],
    ['/abs.jpg', 'https://hotel.example/abs.jpg'],
    ['  spaced.jpg  ', 'https://hotel.example/tours/harbor/spaced.jpg'],
    ['http://cdn.example/a.jpg', 'http://cdn.example/a.jpg'],
    ['//cdn.example/a.jpg', 'https://cdn.example/a.jpg'],
    ['blob:https://hotel.example/123', 'blob:https://hotel.example/123'],
    ['data:image/webp;base64,AAAA', 'data:image/webp;base64,AAAA'],
    ['data:image/svg+xml,<svg/>', 'data:image/svg+xml,<svg/>'],
  ])('allows %s as an image', (url, want) => {
    expect(safeUrl(url, BASE)).toBe(want);
  });

  it.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'data:text/html,<script>',
    'vbscript:x',
    'file:///etc/passwd',
    'ftp://example.com/a.jpg',
    '',
    '   ',
    'http://[bad',
  ])('rejects %s', (url) => {
    expect(safeUrl(url, BASE)).toBeNull();
  });

  it('rejects data and blob URLs for links', () => {
    expect(safeUrl('data:image/png;base64,AAAA', BASE, 'link')).toBeNull();
    expect(safeUrl('blob:https://hotel.example/1', BASE, 'link')).toBeNull();
    expect(safeUrl('https://example.com', BASE, 'link')).toBe('https://example.com/');
  });

  it('rejects values that are not strings', () => {
    expect(safeUrl(undefined, BASE)).toBeNull();
    expect(safeUrl(42, BASE)).toBeNull();
  });
});

describe('isCrossOrigin', () => {
  const origin = 'https://hotel.example';
  it('compares origins of http(s) URLs only', () => {
    expect(isCrossOrigin('https://hotel.example/a.jpg', origin)).toBe(false);
    expect(isCrossOrigin('https://cdn.example/a.jpg', origin)).toBe(true);
    expect(isCrossOrigin('http://hotel.example/a.jpg', origin)).toBe(true);
    expect(isCrossOrigin('data:image/png;base64,AA', origin)).toBe(false);
    expect(isCrossOrigin('not a url', origin)).toBe(false);
  });
});
