/**
 * A 5 × 7 pixel font, so fixtures look the same on every machine without system fonts.
 * Each glyph is 7 rows of 5 bits, written as 14 hex digits, top row first.
 */
const GLYPHS: Record<string, string> = {
  ' ': '00000000000000',
  '-': '0000001F000000',
  '+': '0004041F040400',
  '.': '00000000000C0C',
  ',': '000000000C0408',
  '/': '00010204081000',
  '°': '0C12120C000000',
  '^': '040E1504040404', // an arrow pointing up
  '0': '0E11131519110E',
  '1': '040C040404040E',
  '2': '0E11010204081F',
  '3': '1F02040201110E',
  '4': '02060A121F0202',
  '5': '1F101E0101110E',
  '6': '0608101E11110E',
  '7': '1F010204080808',
  '8': '0E11110E11110E',
  '9': '0E11110F01020C',
  A: '0E1111111F1111',
  B: '1E11111E11111E',
  C: '0E11101010110E',
  D: '1C12111111121C',
  E: '1F10101E10101F',
  F: '1F10101E101010',
  G: '0E11101711110F',
  H: '1111111F111111',
  I: '0E04040404040E',
  J: '0702020202120C',
  K: '11121418141211',
  L: '1010101010101F',
  M: '111B1515111111',
  N: '11111915131111',
  O: '0E11111111110E',
  P: '1E11111E101010',
  Q: '0E11111115120D',
  R: '1E11111E141211',
  S: '0F10100E01011E',
  T: '1F040404040404',
  U: '1111111111110E',
  V: '11111111110A04',
  W: '1111111515150A',
  X: '11110A040A1111',
  Y: '1111110A040404',
  Z: '1F01020408101F',
};

export const GLYPH_W = 5;
export const GLYPH_H = 7;

/** Width in pixels of `text` drawn at `scale`, with one empty column between glyphs. */
export function textWidth(text: string, scale: number): number {
  return text.length ? (text.length * (GLYPH_W + 1) - 1) * scale : 0;
}

export interface TextOptions {
  x: number;
  y: number;
  scale: number;
  color: readonly [number, number, number];
}

/** Draws upper-case `text` into an RGB image of `width` pixels per row. */
export function drawText(
  data: Uint8Array,
  width: number,
  text: string,
  { x, y, scale, color }: TextOptions,
): void {
  const height = data.length / 3 / width;
  for (let k = 0; k < text.length; k++) {
    const g = GLYPHS[text[k].toUpperCase()] ?? GLYPHS[' '];
    const gx = x + k * (GLYPH_W + 1) * scale;
    for (let row = 0; row < GLYPH_H; row++) {
      const bits = parseInt(g.slice(row * 2, row * 2 + 2), 16);
      for (let col = 0; col < GLYPH_W; col++) {
        if (!(bits & (1 << (GLYPH_W - 1 - col)))) continue;
        for (let sy = 0; sy < scale; sy++)
          for (let sx = 0; sx < scale; sx++) {
            const px = gx + col * scale + sx;
            const py = y + row * scale + sy;
            if (px < 0 || py < 0 || px >= width || py >= height) continue;
            data.set(color, (py * width + px) * 3);
          }
      }
    }
  }
}
