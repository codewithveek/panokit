/**
 * The only place that talks to `sharp`. Everything else works on raw RGB rasters,
 * so the image library can be swapped without touching the tiler.
 */
import sharp from 'sharp';
import type { Raster } from '../reproject/project.ts';

export type Format = 'jpg' | 'webp' | 'avif' | 'png';
export const FORMATS: readonly Format[] = ['jpg', 'webp', 'avif', 'png'];

export interface ImageInfo extends Raster {
  /** The XMP packet of the file, if any. */
  xmp?: string;
}

// Big panoramas are larger than sharp's default pixel limit.
const OPEN = { limitInputPixels: 1 << 30, failOn: 'error' } as const;

/** Allocates a raster, in shared memory so worker threads can read it without copies. */
export function raster(width: number, height: number): Raster {
  return { data: new Uint8Array(new SharedArrayBuffer(width * height * 3)), width, height };
}

/** Reads an image file as raw RGB, with its XMP metadata. */
export async function readImage(file: string): Promise<ImageInfo> {
  const img = sharp(file, OPEN).rotate();
  const meta = await img.metadata();
  const { data, info } = await img
    .removeAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = raster(info.width, info.height);
  out.data.set(data);
  return { ...out, xmp: meta.xmp?.toString('utf8') };
}

function fromRaw(r: Raster) {
  return sharp(r.data, { raw: { width: r.width, height: r.height, channels: 3 }, ...OPEN });
}

/** Resizes with Lanczos filtering. */
export async function resize(r: Raster, width: number, height: number): Promise<Raster> {
  if (r.width === width && r.height === height) return r;
  const { data, info } = await fromRaw(r)
    .resize(width, height, { kernel: 'lanczos3', fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = raster(info.width, info.height);
  out.data.set(data);
  return out;
}

export interface EncodeOptions {
  format: Format;
  /** 1–100. */
  quality: number;
  /** XMP packet to embed (JPEG, WebP and PNG only). */
  xmp?: string;
}

/** Encodes a raster. The same pixels and options always give the same bytes. */
export function encode(r: Raster, { format, quality, xmp }: EncodeOptions): Promise<Buffer> {
  let img = fromRaw(r);
  if (xmp) img = img.withXmp(xmp);
  switch (format) {
    case 'jpg':
      return img.jpeg({ quality, mozjpeg: true, chromaSubsampling: '4:2:0' }).toBuffer();
    case 'webp':
      return img.webp({ quality, effort: 4 }).toBuffer();
    case 'avif':
      // AVIF needs a lower quality number for the same look.
      return img.avif({ quality: Math.round(quality * 0.75), effort: 4 }).toBuffer();
    case 'png':
      return img.png({ compressionLevel: 9 }).toBuffer();
  }
}
