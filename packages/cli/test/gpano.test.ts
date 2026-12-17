import { describe, expect, it } from 'vitest';
import { readGPano, writeGPano } from '../src/gpano.ts';

describe('Photo Sphere XMP', () => {
  it('reads attributes', () => {
    const xmp = `<rdf:Description GPano:FullPanoWidthPixels="8000" GPano:FullPanoHeightPixels="4000"
      GPano:CroppedAreaImageWidthPixels="4000" GPano:CroppedAreaImageHeightPixels="1000"
      GPano:CroppedAreaLeftPixels="2000" GPano:CroppedAreaTopPixels="1000"/>`;
    expect(readGPano(xmp)).toEqual({ haov: 180, vaov: 45, vOffset: 22.5 });
  });

  it('reads elements', () => {
    const xmp = `<GPano:FullPanoWidthPixels>6000</GPano:FullPanoWidthPixels>
      <GPano:FullPanoHeightPixels>3000</GPano:FullPanoHeightPixels>
      <GPano:CroppedAreaImageWidthPixels>6000</GPano:CroppedAreaImageWidthPixels>
      <GPano:CroppedAreaImageHeightPixels>2000</GPano:CroppedAreaImageHeightPixels>`;
    // No top offset: centred.
    expect(readGPano(xmp)).toEqual({ haov: 360, vaov: 120, vOffset: 0 });
  });

  it('ignores missing or incomplete data', () => {
    expect(readGPano(undefined)).toBeUndefined();
    expect(readGPano('<x:xmpmeta/>')).toBeUndefined();
    expect(readGPano('GPano:FullPanoWidthPixels="100"')).toBeUndefined();
  });

  it('round-trips', () => {
    const g = { haov: 200, vaov: 100, vOffset: 10 };
    expect(readGPano(writeGPano(2000, 1000, g))).toEqual(g);
  });
});
