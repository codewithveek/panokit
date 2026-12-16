# React 19 example

React 19 supports custom elements, so `<pano-tour>` needs no wrapper component: set its
attributes as props and listen to its events with `on<event>` props, such as `onscenechange`.

```tsx
import 'panokit/element';

<pano-tour src="/tour/tour.json" scene={scene} onscenechange={(e) => setScene(e.detail.to)} />;
```

For TypeScript, copy [`src/pano-tour.ts`](src/pano-tour.ts) into your app. It types the
attributes and each event's `detail`.

For full control from code, use `createViewer` from `panokit` in a `useEffect` and call
`viewer.destroy()` in its cleanup.

## Run it

```sh
pnpm install && pnpm build && pnpm fixtures
pnpm --filter @panokit/example-react dev
```

The tour comes from [`../tour`](../tour), which Vite serves as the public folder.
