# 003 · Tile layout and texture coordinates

- **Status:** accepted
- **Context:** the PRD fixes the URL pattern and a 1-pixel overlap but not where the overlap
  sits in a tile or how levels are numbered.

## Decision

- URL: `{base}/{level}/{face}/{y}_{x}.{ext}?v={version}`; faces `f r b l u d`; level 0 is
  one tile per face (`tileSize`), and each level doubles up to `faceSize`.
- Each tile file is `(T + 2)²` pixels: the tile's `T²` pixels plus one pixel of its
  neighbours on every side. At a face edge the extra pixel comes from the next face: the CLI
  renders each face with a border before cutting tiles. The viewer samples the interior,
  `[1/(T+2), (T+1)/(T+2)]`, so bilinear filtering never shows a seam.
- Face orientation is the viewer's cube-face table (`FACE_BASIS` in `tile-visibility.ts`);
  the CLI's `cube-math.ts` uses the same axes, and the multires e2e test checks the tiles
  against the cube and equirect fixtures.
- For partial panoramas the CLI writes `haov`, `vaov` and `vOffset` into the scene, as for
  an equirect source. The tile pyramid still covers the whole cube.
