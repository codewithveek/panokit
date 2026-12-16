import { RAD } from '../view/view-math';
import { release, upload2D, type Decoded } from '../render/texture-pool';
import type { SphereProgram, SphereTex } from '../render/sphere-program';
import type { EquirectSource } from '../tour/tour-types';
import type { SourceContext, SourceInstance, SourceType } from '../viewer/viewer-state';

/** Fade-in time of a sharp image over its preview, in ms. */
export const FADE = 200;

/** Parses `#rgb` or `#rrggbb` into RGBA floats. Anything else is black. */
export function parseColor(c: string | undefined): Float32Array {
  const m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(c || '');
  let hex = m ? m[1] : '000';
  if (hex.length === 3) hex = hex.replace(/./g, '$&$&');
  const n = parseInt(hex, 16);
  return new Float32Array([(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1]);
}

/** Geometry uniform for a full or partial equirect. */
export function geometry(def: Partial<EquirectSource> = {}): Float32Array {
  return new Float32Array([
    (def.haov ?? 360) * RAD,
    (def.vaov ?? 180) * RAD,
    (def.vOffset ?? 0) * RAD,
    0,
  ]);
}

/** Downscales an image to fit `w` × `h` with a canvas. */
export function scaleTo(img: Decoded, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  return c;
}

/**
 * Uploads an equirect image. Splits it into left and right textures when it is wider than
 * MAX_TEXTURE_SIZE, and scales it down (with a TEXTURE_DOWNSCALED warning) if it is still too big.
 */
export async function equirectTex(
  ctx: Pick<SourceContext, 'gl' | 'textures' | 'error'>,
  img: Decoded,
  geo: Float32Array,
  blur: boolean,
  url = '',
): Promise<SphereTex> {
  const gl = ctx.gl;
  const max: number = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let src: Decoded = img;
  let { width: w, height: h } = img;
  if (w > 2 * max || h > max) {
    const s = Math.min((2 * max) / w, max / h);
    w = Math.floor(w * s);
    h = Math.floor(h * s);
    src = scaleTo(img, w, h);
    release(img);
    ctx.error('TEXTURE_DOWNSCALED', `Image scaled down to ${w}×${h}. Use multires tiles.`, url);
  }
  const parts: TexImageSource[] =
    w > max
      ? await Promise.all([
          createImageBitmap(src, 0, 0, w / 2, h),
          createImageBitmap(src, w / 2, 0, w - w / 2, h),
        ])
      : [src];
  const full = geo[0] > 6.28;
  const tex = parts.map((p) => {
    const t = ctx.textures.create();
    upload2D(gl, t, p, true, full && parts.length < 2);
    release(p as Decoded);
    return t;
  });
  release(src);
  geo[3] = tex.length - 1;
  return { cube: false, tex, geo, bg: new Float32Array(4), blur: blur ? 1.5 / w : 0 };
}

/**
 * A source that makes one sphere texture and fades it in over the preview.
 * `make` resolves with the texture, or nothing if the scene went away.
 */
export function texSource(
  sphere: SphereProgram,
  ctx: SourceContext,
  make: () => Promise<SphereTex | void>,
): SourceInstance {
  let tex: SphereTex | null = null;
  let t0 = 0;
  const ready = make().then((t) => {
    if (!t) return;
    if (ctx.signal.aborted) return t.tex.forEach(ctx.textures.remove);
    tex = t;
    t0 = performance.now();
    ctx.request();
  });
  return {
    ready,
    draw(f, alpha) {
      if (!tex) return false;
      const k = Math.min(1, Math.max(0, (f.now - t0) / FADE));
      sphere.draw(tex, f, alpha * k);
      return k < 1;
    },
    sharp: () => !!tex && performance.now() - t0 >= FADE,
    destroy() {
      tex?.tex.forEach(ctx.textures.remove);
    },
  };
}

/** The built-in `equirect` source type. */
export function equirectSource(sphere: SphereProgram): SourceType {
  return {
    create: (raw, ctx) =>
      texSource(sphere, ctx, async () => {
        const def = raw as unknown as EquirectSource;
        const img = await ctx.load(def.url, { priority: 'high', signal: ctx.signal });
        if (ctx.signal.aborted) return release(img);
        const t = await equirectTex(ctx, img, geometry(def), false, def.url);
        t.bg = parseColor(def.background);
        return t;
      }),
  };
}
