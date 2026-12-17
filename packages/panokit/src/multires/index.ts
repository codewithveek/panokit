import type { PanokitModule } from '../core/viewer/viewer-state';
import { multiresSource } from './multires-source';

/**
 * `panokit/multires`: tiled cube panoramas (`"type": "multires"` sources).
 *
 * ```ts
 * import { createViewer } from 'panokit';
 * import { multires } from 'panokit/multires';
 * createViewer(el, { tour: 'tour.json', modules: [multires()] });
 * ```
 */
export function multires(): PanokitModule {
  return {
    name: 'multires',
    setup(ctx) {
      ctx.registerSource('multires', multiresSource());
    },
  };
}

export default multires;
