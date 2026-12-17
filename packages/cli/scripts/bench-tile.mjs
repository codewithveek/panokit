// Times `panokit tile` on a 12,000 × 6,000 panorama (PRD target: 60 s or less on 4 cores).
// Usage: pnpm --filter @panokit/cli bench   (needs a build first)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const dir = mkdtempSync(join(tmpdir(), 'panokit-bench-'));
try {
  const input = join(dir, 'big.jpg');
  const fixtures = join(dir, 'fx');
  execFileSync(
    process.execPath,
    ['bin/panokit.js', 'fixture', '--out', fixtures, '--size', '2048'],
    {
      stdio: 'inherit',
    },
  );
  await sharp(join(fixtures, 'equirect.jpg'), { limitInputPixels: false })
    .resize(12000, 6000, { kernel: 'lanczos3' })
    .jpeg({ quality: 90 })
    .toFile(input);
  if (!existsSync(input)) throw new Error('no input');
  const t0 = performance.now();
  execFileSync(process.execPath, ['bin/panokit.js', 'tile', input, '--out', join(dir, 'tiles')], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const s = (performance.now() - t0) / 1000;
  console.log(`12000 × 6000 tiled in ${s.toFixed(1)} s`);
  if (s > 60) process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
