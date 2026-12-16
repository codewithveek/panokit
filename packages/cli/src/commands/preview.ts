import { readImage, encode, resize, raster } from '../adapters/sharp-adapter.ts';
import { FACES, FACE_NAMES, type Face } from '../reproject/cube-math.ts';
import { renderEquirect, type Raster, type Source } from '../reproject/project.ts';
import { readGPano } from '../gpano.ts';
import { write } from '../util.ts';

export const PREVIEW_W = 512;
export const PREVIEW_H = 256;
/** Largest data URI for an inline preview, in characters. */
export const DATA_URI_MAX = 4096;

export interface Previews {
  /** The 512 × 256 JPEG. */
  jpeg: Buffer;
  /** A 128 × 64 JPEG data URI of at most 4 kB. */
  dataUri: string;
}

/** An equirect image of a source, at about `width` pixels wide, for previews. */
export async function equirectOf(src: Source, width: number): Promise<Raster> {
  if (src.kind === 'equirect') return src.img;
  // Shrink the faces first so each preview pixel averages the face pixels it covers.
  const size = Math.max(16, Math.round(width / 4));
  const faces = {} as Record<Face, Raster>;
  for (const f of FACES) faces[f] = await resize(src.faces[f], size, size);
  const out = raster(width, width / 2);
  out.data.set(renderEquirect({ kind: 'cube', faces }, width, width / 2));
  return out;
}

/** Makes both previews of an equirect image (full or partial: the preview keeps its angles). */
export async function makePreviews(img: Raster): Promise<Previews> {
  const big = await resize(img, PREVIEW_W, PREVIEW_H);
  const jpeg = await encode(big, { format: 'jpg', quality: 80 });
  const small = await resize(big, 128, 64);
  let dataUri = '';
  for (let q = 70; q >= 10; q -= 10) {
    const b = await encode(small, { format: 'jpg', quality: q });
    dataUri = 'data:image/jpeg;base64,' + b.toString('base64');
    if (dataUri.length <= DATA_URI_MAX) break;
  }
  return { jpeg, dataUri };
}

/** Reads one equirect or six cube faces (front, right, back, left, up, down). */
export async function readSource(inputs: string[]): Promise<Source> {
  if (inputs.length === 1) {
    const img = await readImage(inputs[0]);
    // Without Photo Sphere XMP, a wider than 2:1 image is taken as a full circle, cropped at
    // the top and bottom.
    const geo = readGPano(img.xmp) ?? {
      haov: 360,
      vaov: Math.min(180, Math.round(((360 * img.height) / img.width) * 1000) / 1000),
      vOffset: 0,
    };
    return { kind: 'equirect', img, ...geo };
  }
  if (inputs.length !== 6)
    throw new Error('Give one equirect image, or six cube faces: front right back left up down');
  const faces = {} as Record<Face, Raster>;
  const imgs = await Promise.all(inputs.map(readImage));
  FACES.forEach((f, i) => {
    const img = imgs[i];
    if (img.width !== img.height || img.width !== imgs[0].width)
      throw new Error(`Cube face ${FACE_NAMES[f]} must be square and the same size as the others`);
    faces[f] = img;
  });
  return { kind: 'cube', faces };
}

export interface PreviewOptions {
  inputs: string[];
  /** Where to write the JPEG. Default: next to the input, as `<name>-preview.jpg`. */
  out: string;
}

/** `panokit preview`: writes the JPEG preview and returns the data URI. */
export async function previewCommand({ inputs, out }: PreviewOptions): Promise<Previews> {
  const src = await readSource(inputs);
  const p = await makePreviews(await equirectOf(src, PREVIEW_W * 2));
  await write(out, p.jpeg);
  return p;
}
