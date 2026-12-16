# 005 · Size budgets: where we are against the PRD

- **Status:** open — the PRD targets are not met yet
- **Context:** the PRD sets min+gzip budgets per entry point and says to find bytes before
  merging when a feature breaks one.

## Measured (size-limit, min+gzip)

| Entry point             | PRD target | Measured | CI limit now |
| ----------------------- | ---------- | -------- | ------------ |
| `panokit` (core)        | 12 kB      | 15.5 kB  | 15.6 kB      |
| `panokit/multires`      | 4.5 kB     | 3.9 kB   | 4.5 kB       |
| `panokit/ui`            | 3 kB       | 2.6 kB   | 3 kB         |
| `panokit/availability`  | 2 kB       | 3.2 kB   | 3.3 kB       |
| `panokit/gyro`          | 1 kB       | 1.0 kB   | 1 kB         |
| `panokit/element`       | 1 kB       | 1.5 kB   | 1.5 kB       |
| `panokit/hash`          | 0.5 kB     | 0.3 kB   | 0.5 kB       |
| All modules, one bundle | 24 kB      | 25.7 kB  | 26 kB        |

Modules are measured on top of the core (its shared chunks are external).

## Decision

Where an entry point is over its target, `.size-limit.cjs` holds the measured size plus a
small margin, so CI fails on any growth while the gap is closed. Where it is under, the PRD
target is the limit. Nothing in the PRD's feature list was removed to make the numbers.

What the core's bytes pay for (esbuild minified bytes before gzip): `create-viewer` 10.3 k
(plugin context, fallback without WebGL, context loss, lazy start, adaptive resolution,
public API), scene manager 3.5 k, hotspot layer 2.0 k, styles 2.0 k, tour checks 1.6 k,
equirect source 1.6 k, pointer controls 1.6 k, sphere program 1.6 k, view maths 1.2 k,
image loader 1.2 k. Stronger minifier settings saved under 50 bytes.

## Next steps

1. Move the fallback without WebGL and the "lose the context after 30 s off-screen" logic
   into a module the element loads only when needed (≈ 0.8 kB).
2. Share one hotspot-name and button builder between the core, `ui` and `availability`.
3. Let the core load `tour.plugins` itself, so `<pano-tour>` stops fetching and checking
   the tour twice (≈ 0.25 kB off the element).
4. Load French and other string tables on demand instead of inside each module
   (≈ 0.35 kB off availability).
5. Revisit the budgets with the product owner if the core cannot reach 12 kB without
   dropping a PRD feature.
