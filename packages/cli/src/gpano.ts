/**
 * Photo Sphere XMP (`GPano`) metadata, written by most 360° cameras and stitchers.
 * https://developers.google.com/streetview/spherical-metadata
 */
import type { EquirectGeometry } from './reproject/project.ts';

const FIELDS = [
  'FullPanoWidthPixels',
  'FullPanoHeightPixels',
  'CroppedAreaImageWidthPixels',
  'CroppedAreaImageHeightPixels',
  'CroppedAreaLeftPixels',
  'CroppedAreaTopPixels',
] as const;

type Field = (typeof FIELDS)[number];

/** Reads a GPano field, written either as an attribute or as an element. */
function field(xmp: string, name: Field): number | undefined {
  const m =
    new RegExp(`GPano:${name}\\s*=\\s*["']([^"']*)["']`).exec(xmp) ||
    new RegExp(`<GPano:${name}>([^<]*)</GPano:${name}>`).exec(xmp);
  const v = m ? Number(m[1].trim()) : NaN;
  return Number.isFinite(v) ? v : undefined;
}

/**
 * The angles of view of a panorama from its XMP packet. Returns `undefined` when the packet
 * has no usable GPano crop data, so the image is taken as a full 360° × 180° panorama.
 */
export function readGPano(xmp: string | undefined): EquirectGeometry | undefined {
  if (!xmp || !xmp.includes('GPano')) return;
  const v = {} as Record<Field, number | undefined>;
  for (const f of FIELDS) v[f] = field(xmp, f);
  const fullW = v.FullPanoWidthPixels;
  const fullH = v.FullPanoHeightPixels;
  const w = v.CroppedAreaImageWidthPixels;
  const h = v.CroppedAreaImageHeightPixels;
  if (!fullW || !fullH || !w || !h) return;
  const top = v.CroppedAreaTopPixels ?? (fullH - h) / 2;
  const round = (x: number) => Math.round(x * 1000) / 1000;
  return {
    haov: round(Math.min(360, (360 * w) / fullW)),
    vaov: round(Math.min(180, (180 * h) / fullH)),
    vOffset: round(90 - (180 * (top + h / 2)) / fullH),
  };
}

const BOM = '\uFEFF';

/** Writes a GPano XMP packet for an image of `width` × `height` with the given angles. */
export function writeGPano(width: number, height: number, g: EquirectGeometry): string {
  const fullW = Math.round((width * 360) / g.haov);
  const fullH = Math.round((height * 180) / g.vaov);
  const top = Math.round(fullH * ((90 - g.vOffset) / 180) - height / 2);
  const left = Math.round((fullW - width) / 2);
  const attrs: Record<string, string | number> = {
    UsePanoramaViewer: 'True',
    ProjectionType: 'equirectangular',
    FullPanoWidthPixels: fullW,
    FullPanoHeightPixels: fullH,
    CroppedAreaImageWidthPixels: width,
    CroppedAreaImageHeightPixels: height,
    CroppedAreaLeftPixels: left,
    CroppedAreaTopPixels: top,
  };
  const body = Object.entries(attrs)
    .map(([k, val]) => `   GPano:${k}="${val}"`)
    .join('\n');
  return `<?xpacket begin="${BOM}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:GPano="http://ns.google.com/photos/1.0/panorama/"
${body}/>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}
