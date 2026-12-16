# Next.js example

`<pano-tour>` in an App Router page. The page is a server component; the tour is a small client
component ([`app/hotel-tour.tsx`](app/hotel-tour.tsx)) because it listens to events.

```tsx
'use client';
import 'panokit/element';

export function HotelTour({ src }: { src: string }) {
  return <pano-tour src={src} style={{ display: 'block', height: '70vh' }} />;
}
```

Importing `panokit` and `panokit/element` is safe during server rendering, so there is no need
for `next/dynamic` with `ssr: false`. The server sends the `<pano-tour>` tag, and the browser
starts the viewer when the element is defined.

Put your tour in `public/`, such as `public/tour/tour.json` with its photos beside it. For
TypeScript, copy [`app/pano-tour.ts`](app/pano-tour.ts).

## Run it

```sh
pnpm install && pnpm build && pnpm fixtures
pnpm --filter @panokit/example-nextjs dev
```

`dev` and `build` copy [`../tour`](../tour) to `public/tour` first.
