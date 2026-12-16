import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { editorHandler } from './api.ts';

const HELP = `Usage: panokit-editor [folder] [options]

Opens the Panokit hotspot editor for the tour in [folder] (default: this folder).
The editor runs on this computer only and uploads nothing.

Options:
  --port <n>    Port (default 5175; 0 picks a free one)
  --no-open     Do not open the browser
  -h, --help    Show this help
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '5175' },
    'no-open': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  process.stdout.write(HELP);
  process.exit(0);
}

const folder = resolve(positionals[0] || '.');
if (!existsSync(folder) || !statSync(folder).isDirectory()) {
  process.stderr.write(`Not a folder: ${folder}\n`);
  process.exit(1);
}

const appDir = fileURLToPath(new URL('./app/', import.meta.url));
const { handler } = editorHandler({
  folder,
  appDir,
  log: (m) => process.stdout.write(m + '\n'),
});
const server = createServer((req, res) => void handler(req, res));

function open(url: string): void {
  const cmd =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true })
      .on('error', () => {})
      .unref();
  } catch {}
}

let port = Number(values.port);
server.on('error', (err: NodeJS.ErrnoException) => {
  // The default port is taken: try the next few.
  if (err.code === 'EADDRINUSE' && port && port < Number(values.port) + 10)
    return void server.listen(++port, '127.0.0.1');
  process.stderr.write(err.message + '\n');
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : port}/`;
  process.stdout.write(`Panokit editor: ${url}\nTour folder: ${folder}\n`);
  if (!values['no-open'] && !process.env.CI) open(url);
});
