import type { PanokitPlugin } from '../core/viewer/viewer-state';

/**
 * `panokit/hash`: keeps the current scene in the URL hash (`#scene-id`), so the browser's
 * Back button returns to the previous scene and a link can open a given scene. Use it for
 * one viewer per page.
 */
export function hash(): PanokitPlugin {
  return {
    name: 'hash',
    setup(ctx) {
      const { viewer } = ctx;
      const id = () => decodeURIComponent(location.hash.slice(1));
      ctx.on('tourload', ({ tour }) => {
        // The scene in the link wins over the tour's first scene.
        if (tour.scenes[id()]) tour.firstScene = id();
      });
      ctx.on('scenechange', ({ from, to }) => {
        if (id() === to) return;
        const url = '#' + encodeURIComponent(to);
        // The first scene replaces the entry; later scenes add one, for Back.
        if (from === null) history.replaceState(history.state, '', url);
        else location.hash = url;
      });
      const onHash = () => {
        const s = id();
        if (viewer.getTour()?.scenes[s] && s !== viewer.getScene()) void viewer.loadScene(s);
      };
      addEventListener('hashchange', onHash);
      return () => removeEventListener('hashchange', onHash);
    },
  };
}

export default hash;
