import { params, release } from '../render/texture-pool';
import type { SphereProgram } from '../render/sphere-program';
import type { CubeSource } from '../tour/tour-types';
import type { SourceType } from '../viewer/viewer-state';
import { scaleTo, texSource } from './equirect-source';

/**
 * Cube faces in GL target order (+X, -X, +Y, -Y, +Z, -Z). The shader samples with
 * (x, y, -z), so the front face (-Z in world space) lands on +Z, and no face is rotated.
 */
export const CUBE_ORDER = ['right', 'left', 'up', 'down', 'front', 'back'] as const;

/** The built-in `cube` source type: six face images in one cube map. */
export function cubeSource(sphere: SphereProgram): SourceType {
  return {
    create: (raw, ctx) =>
      texSource(sphere, ctx, async () => {
        const def = raw as unknown as CubeSource;
        const gl = ctx.gl;
        const faces = await Promise.all(
          CUBE_ORDER.map((k) => ctx.load(def[k], { priority: 'high', signal: ctx.signal })),
        );
        if (ctx.signal.aborted) return faces.forEach(release);
        const max: number = gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE);
        const size = Math.min(max, faces[0].width);
        if (size < faces[0].width)
          ctx.error('TEXTURE_DOWNSCALED', `Cube faces scaled down to ${size}px`, def.front);
        const t = ctx.textures.create();
        const T = gl.TEXTURE_CUBE_MAP;
        gl.bindTexture(T, t);
        faces.forEach((img, i) => {
          const src = img.width === size && img.height === size ? img : scaleTo(img, size, size);
          gl.texImage2D(
            gl.TEXTURE_CUBE_MAP_POSITIVE_X + i,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            src,
          );
          release(img);
        });
        params(gl, T, true);
        return { cube: true, tex: [t], geo: new Float32Array(4), bg: new Float32Array(4), blur: 0 };
      }),
  };
}
