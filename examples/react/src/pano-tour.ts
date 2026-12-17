// Types `<pano-tour>` in JSX: its attributes, and its events as `on<event>` props.
// React 19 adds a listener for each `on<event>` function on a custom element. Copy this file.
import type { DetailedHTMLProps, HTMLAttributes } from 'react';
import type { ViewerEvents } from 'panokit';
import type { PanoTour, PanoTourAttributes, PanoTourEvent } from 'panokit/element';

type PanoTourHandlers = {
  [K in keyof ViewerEvents as `on${K}`]?: (event: PanoTourEvent<K>) => void;
};

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'pano-tour': DetailedHTMLProps<HTMLAttributes<PanoTour>, PanoTour> &
        PanoTourAttributes &
        PanoTourHandlers;
    }
  }
}
