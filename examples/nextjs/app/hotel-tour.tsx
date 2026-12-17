'use client';

import { useState } from 'react';
import type { Tour } from 'panokit';
// Importing panokit never touches `window` or `document`, so this is safe during server
// rendering: no `dynamic(…, { ssr: false })` is needed. The element is defined in the browser.
import 'panokit/element';

export function HotelTour({ src }: { src: string }) {
  const [tour, setTour] = useState<Tour | null>(null);
  const [scene, setScene] = useState('');
  const title = tour?.scenes[scene]?.title ?? scene;

  return (
    <>
      <pano-tour
        src={src}
        ui="default"
        style={{ display: 'block', height: '70vh', borderRadius: 12, overflow: 'hidden' }}
        ontourload={(e) => setTour(e.detail.tour)}
        onscenechange={(e) => setScene(e.detail.to)}
      />
      <p aria-live="polite">{title && `Now showing ${title}.`}</p>
    </>
  );
}
