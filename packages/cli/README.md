# @panokit/cli

Turns 360° photos into what [Panokit](https://github.com/codewithveek/panokit) shows: tiles,
previews and `tour.json` scenes. Pure Node with [sharp](https://sharp.pixelplumbing.com/): no
Python, no Hugin. Runs on Linux, macOS and Windows with Node 20 or later.

```sh
npx @panokit/cli tile lobby.jpg --tour tour.json
```

## `panokit tile <image> [faces...]`

Builds a multi-resolution cube tile pyramid from one equirectangular image, or from six cube
faces in the order `front right back left up down`.

```sh
panokit tile photos/lobby.jpg --out tours/hotel/tiles/lobby --tour tours/hotel/tour.json
```

| Option             | Default                                    | What it does                                                                                                                             |
| ------------------ | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `--out <dir>`      | `tiles/<id>`                               | Output folder                                                                                                                            |
| `--id <id>`        | the file name                              | Scene id                                                                                                                                 |
| `--tour <file>`    | —                                          | Adds the scene to this `tour.json`, or replaces the source of the scene with that id and keeps its hotspots. Creates the file if needed. |
| `--tile <px>`      | 512                                        | Tile size                                                                                                                                |
| `--max-face <px>`  | power of 2 nearest image width ÷ π, ≤ 8192 | Largest face size                                                                                                                        |
| `--formats <list>` | `webp,jpg`                                 | Any of `avif`, `webp`, `jpg`, `png`, best first                                                                                          |
| `--quality <n>`    | 80                                         | 1–100                                                                                                                                    |
| `--inline-preview` | off                                        | Puts the preview in `tour.json` as a data URI                                                                                            |
| `--workers <n>`    | one per CPU, at most 6                     | Worker threads for the reprojection                                                                                                      |

It writes:

- `{out}/{level}/{face}/{y}_{x}.{ext}`: tiles with a 1-pixel overlap, so there are no seams.
- `{out}/preview.jpg`: a small equirect preview that the viewer shows at once.
- `{out}/size-report.json`: tiles and bytes for each level and format.
- The `multires` scene block, printed and (with `--tour`) saved, with a content hash in
  `version` so browsers fetch new tiles after a change.

Partial panoramas work: the angles come from the photo's Photo Sphere XMP (`GPano`) data, or
from its shape, and are written as `haov`, `vaov` and `vOffset`.

## `panokit preview <image> [faces...]`

Writes a 512 × 256 JPEG preview next to the image (`--out <file>` to choose) and prints a data
URI of 4 kB or less, for scenes that use the full image instead of tiles.

## `panokit validate <tour.json>`

Runs the viewer's own checks with every development check on, then checks that every local
file the tour links to exists, tiles included. Prints each error with its path, such as
`scenes.lobby.hotspots[2].scene: no scene "pool"`, and exits with 1 if there is any.

## `panokit fixture [--out <dir>] [--size <px>]`

Writes the procedural test panoramas used by Panokit's own tests: a cube grid with labelled
faces, an equirect version and a partial panorama.

## From code

```ts
import { tile, preview, validateTour } from '@panokit/cli';

const { scene, report } = await tile({ inputs: ['lobby.jpg'], out: 'tiles/lobby' });
const { errors } = await validateTour(JSON.parse(json), 'tours/hotel');
```
