#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { basename, dirname, extname, join } from 'node:path';
import { tileCommand } from './commands/tile.ts';
import { previewCommand } from './commands/preview.ts';
import { validateCommand } from './commands/validate.ts';
import { makeFixtures } from './fixtures/make-fixtures.ts';
import type { Format } from './adapters/sharp-adapter.ts';
import { bytes } from './util.ts';

const HELP = `Usage: panokit <command> [options]

Commands:
  tile <image> [faces...]   Turn a 360° photo (or 6 cube faces: front right back left up down)
                            into multires tiles, previews and a tour.json scene
      --out <dir>           Output folder (default tiles/<id>)
      --id <id>             Scene id (default: the file name)
      --tour <tour.json>    Add or update the scene in this tour
      --tile <px>           Tile size (default 512)
      --max-face <px>       Largest face size (default: power of 2 nearest width / π, ≤ 8192)
      --formats <list>      jpg, webp, avif, png (default webp,jpg)
      --quality <1-100>     Default 80
      --inline-preview      Put the preview in tour.json as a data URI
      --workers <n>         Worker threads (default: one per CPU, at most 6)

  preview <image> [faces...]  Write a 512×256 JPEG preview and print a ≤ 4 kB data URI
      --out <file>          Default <name>-preview.jpg

  validate <tour.json>      Check a tour and that its files exist. Exits with 1 on errors.

  fixture [--out <dir>]     Write the procedural test panoramas (default fixtures)
      --size <px>           Cube face size (default 1024)
`;

function int(v: string | undefined, name: string): number | undefined {
  if (v === undefined) return;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new Error(`${name} must be a whole number`);
  return n;
}

export async function main(argv: string[]): Promise<number> {
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      id: { type: 'string' },
      tour: { type: 'string' },
      tile: { type: 'string' },
      'max-face': { type: 'string' },
      formats: { type: 'string' },
      quality: { type: 'string' },
      'inline-preview': { type: 'boolean' },
      workers: { type: 'string' },
      size: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [cmd, ...args] = positionals;
  if (v.help || !cmd) {
    process.stdout.write(HELP);
    return cmd || v.help ? 0 : 1;
  }
  const log = (msg: string) => process.stderr.write(msg + '\n');

  switch (cmd) {
    case 'tile': {
      if (!args.length) throw new Error('tile: give an image');
      const t0 = performance.now();
      const r = await tileCommand({
        inputs: args,
        out: v.out,
        id: v.id,
        tour: v.tour,
        tileSize: int(v.tile, '--tile'),
        maxFace: int(v['max-face'], '--max-face'),
        formats: v.formats?.split(',').map((s) => s.trim()) as Format[] | undefined,
        quality: int(v.quality, '--quality'),
        inlinePreview: v['inline-preview'],
        workers: int(v.workers, '--workers'),
        log,
      });
      for (const [f, s] of Object.entries(r.report.formats))
        log(`${f}: ${s.tiles} tiles, ${bytes(s.bytes)}`);
      log(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s: ${r.out}`);
      if (v.tour) log(`Scene "${r.id}" written to ${v.tour}`);
      process.stdout.write(JSON.stringify({ [r.id]: r.scene }, null, 2) + '\n');
      return 0;
    }
    case 'preview': {
      if (!args.length) throw new Error('preview: give an image');
      const out =
        v.out ?? join(dirname(args[0]), basename(args[0], extname(args[0])) + '-preview.jpg');
      const p = await previewCommand({ inputs: args, out });
      log(`Wrote ${out} (${bytes(p.jpeg.length)}), data URI ${bytes(p.dataUri.length)}`);
      process.stdout.write(p.dataUri + '\n');
      return 0;
    }
    case 'validate': {
      if (args.length !== 1) throw new Error('validate: give one tour.json');
      const r = await validateCommand(args[0]);
      for (const e of r.errors) process.stderr.write(`error ${e}\n`);
      log(
        r.errors.length
          ? `${r.errors.length} error(s) in ${args[0]}`
          : `${args[0]} is valid (${r.checked} files checked)`,
      );
      return r.errors.length ? 1 : 0;
    }
    case 'fixture':
    case 'fixtures': {
      await makeFixtures({
        out: v.out ?? 'fixtures',
        size: int(v.size, '--size'),
        workers: int(v.workers, '--workers'),
        log,
      });
      return 0;
    }
    default:
      throw new Error(`Unknown command "${cmd}". Run panokit --help.`);
  }
}

// Run when started as a program, not when imported by tests.
const self = process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]));
if (self)
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (err: Error) => {
      process.stderr.write(`panokit: ${err.message}\n`);
      process.exitCode = 2;
    },
  );
