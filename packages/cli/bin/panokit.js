#!/usr/bin/env node
// The `panokit` command. It is a file of its own, not the built entry, so that it exists
// before the build (pnpm links workspace commands when it installs) and so that it runs
// however it is started: npm links commands with symlinks, so the entry cannot recognise
// itself by its file name.
import { main } from '../dist/cli.js';

main(process.argv.slice(2)).then(
  (code) => (process.exitCode = code),
  (err) => {
    process.stderr.write(`panokit: ${err.message}\n`);
    process.exitCode = 2;
  },
);
