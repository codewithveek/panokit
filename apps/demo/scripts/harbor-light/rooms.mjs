// The Harbor Light hotel: five rooms, their hotspots and their room types.
import { WALLS } from './paint.mjs';

const R2D = 180 / Math.PI;
const round = (x) => Math.round(x * 10) / 10;

/** Yaw and pitch of a point seen from the room's eye. */
export function anglesTo(room, x, y, z) {
  const [ex, ey, ez] = room.eye;
  return {
    yaw: round(Math.atan2(x - ex, -(z - ez)) * R2D),
    pitch: round(Math.atan2(y - ey, Math.hypot(x - ex, z - ez)) * R2D),
  };
}

/** Yaw and pitch of a point on a wall, `u` metres from its left edge and `v` up. */
export function anglesOnWall(room, wall, u, v) {
  const [W, , D] = room.size;
  const w = WALLS[wall];
  const x = w === 0 ? u - W / 2 : w === 1 ? W / 2 : w === 2 ? W / 2 - u : -W / 2;
  const z = w === 0 ? -D / 2 : w === 1 ? u - D / 2 : w === 2 ? D / 2 : D / 2 - u;
  return anglesTo(room, x, v, z);
}

const box = (min, max, color, more) => ({ min, max, color, ...more });
const pillow = (x0, z0, z1, y = 0.62) =>
  box([x0, y, z0], [x0 + 0.36, y + 0.16, z1], [250, 250, 248]);
const lamp = (x, z, y) =>
  box([x - 0.1, y, z - 0.1], [x + 0.1, y + 0.32, z + 0.1], [255, 236, 190], { glow: true });
const plant = (x, z) => [
  box([x - 0.3, 0, z - 0.3], [x + 0.3, 0.5, z + 0.3], [204, 194, 176]),
  box([x - 0.45, 0.5, z - 0.45], [x + 0.45, 1.6, z + 0.45], [52, 112, 66], { top: [70, 140, 84] }),
];
const WHITE = [244, 244, 240];

export const rooms = {
  lobby: {
    title: 'Lobby',
    description:
      'A high lobby with tall windows over the harbour and the reception desk on the left.',
    width: 8192,
    size: [16, 5, 12],
    eye: [0.3, 1.6, 1.5],
    floor: { kind: 'tile', color: [226, 220, 208], size: 1 },
    walls: [
      [236, 230, 218],
      [214, 196, 170],
      [236, 230, 218],
      [214, 196, 170],
    ],
    wainscot: 1.1,
    wainscotColor: [120, 86, 60],
    ceiling: [244, 242, 236],
    lights: 2.5,
    openings: [
      { wall: 'n', kind: 'glass', u: [6.9, 9.1], v: [0, 2.8], bars: 2 },
      { wall: 'n', kind: 'glass', u: [1.5, 14.5], v: [0.3, 4.4], bars: 6 },
      { wall: 'e', kind: 'door', u: [3, 4.2], v: [0, 2.4], color: [104, 72, 50] },
      { wall: 'e', kind: 'door', u: [8, 9.2], v: [0, 2.4], color: [104, 72, 50] },
      { wall: 'w', kind: 'door', u: [5.4, 6.6], v: [0, 2.4], color: [104, 72, 50] },
      { wall: 's', kind: 'tinted', u: [6.5, 9.5], v: [0, 3] },
    ],
    pictures: [
      {
        wall: 'e',
        u: [5.1, 7.3],
        v: [1.6, 3],
        colors: [
          [250, 200, 150],
          [90, 130, 190],
        ],
      },
    ],
    rugs: [{ min: [-4.5, -5], max: [4.5, -0.6], color: [150, 60, 52], border: [210, 180, 120] }],
    boxes: [
      box([-7.2, 0, 1.5], [-5.6, 1.1, 5], [92, 64, 46], { top: [230, 226, 214], stripes: 0.25 }),
      box([-3.2, 0, -2.2], [-0.4, 0.45, -1.4], [44, 72, 96]),
      box([-3.2, 0, -1.4], [-0.4, 0.88, -1.12], [40, 66, 90]),
      box([0.4, 0, -2.2], [3.2, 0.45, -1.4], [44, 72, 96]),
      box([0.4, 0, -1.4], [3.2, 0.88, -1.12], [40, 66, 90]),
      box([-1.6, 0, -4.2], [1.6, 0.42, -3.2], [70, 50, 38], { top: [180, 150, 110] }),
      ...plant(6.8, -5.1),
      ...plant(-6.8, -5.1),
      ...plant(6.8, 4.9),
    ],
  },

  'deluxe-king': {
    title: 'Deluxe king room',
    description: 'A king bed against a blue wall, a desk, and a window over the harbour.',
    roomType: 'deluxe-king',
    size: [5, 3, 6],
    eye: [0.3, 1.5, 0.8],
    floor: { kind: 'wood', color: [150, 104, 70] },
    walls: [
      [228, 216, 198],
      [228, 216, 198],
      [228, 216, 198],
      [92, 110, 128],
    ],
    ceiling: [246, 244, 240],
    lights: 2,
    openings: [
      { wall: 'n', kind: 'glass', u: [1, 4], v: [0.8, 2.4], bars: 2 },
      { wall: 's', kind: 'door', u: [3.6, 4.5], v: [0, 2.2], color: [116, 80, 56] },
    ],
    pictures: [
      {
        wall: 'w',
        u: [2.3, 3.7],
        v: [1.5, 2.3],
        colors: [
          [250, 214, 170],
          [110, 150, 200],
        ],
      },
    ],
    rugs: [{ min: [-0.3, -0.9], max: [1.2, 0.9], color: [176, 164, 140], border: [120, 100, 80] }],
    boxes: [
      box([-2.5, 0, -1.1], [-2.38, 1.3, 1.1], [64, 52, 46]),
      box([-2.38, 0, -1], [-0.3, 0.42, 1], [210, 204, 194]),
      box([-2.38, 0.42, -1], [-0.3, 0.62, 1], WHITE, { top: [248, 248, 246] }),
      box([-1, 0.43, -1.02], [-0.5, 0.64, 1.02], [150, 60, 52]),
      pillow(-2.36, -0.9, -0.1),
      pillow(-2.36, 0.1, 0.9),
      box([-2.5, 0, -1.7], [-2, 0.55, -1.2], [110, 80, 58]),
      box([-2.5, 0, 1.2], [-2, 0.55, 1.7], [110, 80, 58]),
      lamp(-2.25, -1.45, 0.55),
      lamp(-2.25, 1.45, 0.55),
      box([2, 0, -1.2], [2.5, 0.76, 0.4], [110, 80, 58], { top: [140, 104, 76] }),
      box([1.3, 0, -0.7], [1.8, 0.48, -0.2], [60, 60, 64]),
      box([1.25, 0.48, -0.7], [1.33, 0.95, -0.2], [60, 60, 64]),
      box([2.46, 1.2, -1], [2.5, 1.75, 0], [20, 20, 24]),
      box([-2.5, 0, 2.2], [-1.7, 2.3, 3], [190, 170, 140], { stripes: 0.6 }),
    ],
  },

  'ocean-suite': {
    title: 'Ocean suite',
    description: 'Floor-to-ceiling windows over the bay, a sitting area and a king bed.',
    roomType: 'ocean-suite',
    size: [7, 3.2, 8],
    eye: [0, 1.55, 1.5],
    floor: { kind: 'carpet', color: [130, 140, 150] },
    walls: [[232, 230, 224]],
    ceiling: [246, 246, 242],
    lights: 2,
    openings: [
      { wall: 'n', kind: 'glass', u: [0.2, 6.8], v: [0.05, 3.1], bars: 4 },
      { wall: 's', kind: 'door', u: [5.6, 6.5], v: [0, 2.2], color: [116, 80, 56] },
    ],
    pictures: [
      {
        wall: 'w',
        u: [3.2, 5.2],
        v: [1.4, 2.4],
        colors: [
          [255, 220, 180],
          [70, 120, 180],
        ],
      },
    ],
    rugs: [{ min: [-3, -3], max: [0, -0.1], color: [220, 212, 196], border: [160, 140, 110] }],
    boxes: [
      box([3.38, 0, 1], [3.5, 1.4, 3.2], [64, 52, 46]),
      box([1.3, 0, 1.1], [3.38, 0.45, 3.1], [210, 204, 194]),
      box([1.3, 0.45, 1.1], [3.38, 0.66, 3.1], WHITE, { top: [248, 248, 246] }),
      box([1.8, 0.46, 1.08], [2.3, 0.68, 3.12], [60, 90, 120]),
      box([3.0, 0.66, 1.2], [3.36, 0.82, 2], [250, 250, 248]),
      box([3.0, 0.66, 2.2], [3.36, 0.82, 3], [250, 250, 248]),
      box([-2.8, 0, -1], [-0.6, 0.42, -0.2], [196, 160, 110]),
      box([-2.8, 0, -0.2], [-0.6, 0.85, 0.05], [186, 150, 100]),
      box([-2.2, 0, -2.4], [-1.2, 0.4, -1.6], [60, 46, 36], { top: [210, 200, 180] }),
      ...plant(-3, -3.4),
      ...plant(3, -3.4),
    ],
  },

  'twin-room': {
    title: 'Twin room',
    description: 'Two single beds, a desk and a window onto the quiet side of the harbour.',
    roomType: 'twin',
    size: [4.5, 2.9, 5.5],
    eye: [0.6, 1.5, 0.9],
    floor: { kind: 'wood', color: [170, 130, 92] },
    walls: [[214, 224, 210]],
    ceiling: [246, 246, 242],
    lights: 2,
    openings: [
      { wall: 'n', kind: 'glass', u: [1.2, 3.3], v: [0.9, 2.2], bars: 2 },
      { wall: 's', kind: 'door', u: [3.4, 4.2], v: [0, 2.2], color: [116, 80, 56] },
    ],
    boxes: [
      box([-2.25, 0, -2], [-2.15, 1.1, 1], [92, 70, 54]),
      box([-2.15, 0, -1.9], [-0.35, 0.45, -1], [210, 204, 194]),
      box([-2.15, 0.45, -1.9], [-0.35, 0.62, -1], [200, 220, 206], { top: [210, 230, 216] }),
      pillow(-2.13, -1.8, -1.1),
      box([-2.15, 0, 0], [-0.35, 0.45, 0.9], [210, 204, 194]),
      box([-2.15, 0.45, 0], [-0.35, 0.62, 0.9], [200, 220, 206], { top: [210, 230, 216] }),
      pillow(-2.13, 0.1, 0.8),
      box([-2.15, 0, -0.75], [-1.7, 0.55, -0.25], [110, 80, 58]),
      lamp(-1.92, -0.5, 0.55),
      box([1.8, 0, -1.5], [2.25, 0.76, 0.2], [110, 80, 58], { top: [140, 104, 76] }),
      box([1.2, 0, -1], [1.6, 0.46, -0.5], [60, 60, 64]),
    ],
  },

  terrace: {
    title: 'Terrace',
    description: 'The roof terrace at sunset, with the lighthouse across the bay.',
    open: true,
    rails: ['n', 'e', 'w'],
    size: [12, 3.4, 9],
    eye: [0, 1.6, 2.5],
    floor: { kind: 'wood', color: [160, 120, 84] },
    walls: [[236, 228, 214]],
    openings: [
      { wall: 's', kind: 'door', u: [5, 7], v: [0, 2.6], color: [70, 84, 96] },
      { wall: 's', kind: 'tinted', u: [1, 4], v: [0.8, 2.6] },
      { wall: 's', kind: 'tinted', u: [8, 11], v: [0.8, 2.6] },
    ],
    boxes: [
      box([-4.5, 0, -2.5], [-3.8, 0.35, -0.5], [240, 236, 228]),
      box([-4.5, 0.35, -2.5], [-3.8, 0.8, -2.1], [240, 236, 228]),
      box([-3.2, 0, -2.5], [-2.5, 0.35, -0.5], [240, 236, 228]),
      box([-3.2, 0.35, -2.5], [-2.5, 0.8, -2.1], [240, 236, 228]),
      box([2.5, 0, -1.5], [3.7, 0.74, -0.3], [90, 70, 50], { top: [200, 180, 150] }),
      box([2, 2.3, -2.1], [4.2, 2.4, 0.3], [196, 80, 64]),
      box([3.05, 0, -0.95], [3.15, 2.3, -0.85], [220, 220, 210]),
      ...plant(-5.5, -4),
      ...plant(5.5, -4),
    ],
  },
};

/** Default hotspots, made once when tour.json is created. The editor can change them later. */
export function hotspots(id) {
  const r = rooms[id];
  const door = (wall, u, scene, label) => ({
    id: 'to-' + scene,
    type: 'scene',
    ...anglesOnWall(r, wall, u, 1.5),
    label,
    scene,
    ...(rooms[scene].roomType && { data: { roomType: rooms[scene].roomType } }),
  });
  const about = (x, y, z, label, text) => ({
    id: 'about',
    type: 'info',
    ...anglesTo(r, x, y, z),
    label,
    text,
    ...(r.roomType && { data: { roomType: r.roomType } }),
  });
  switch (id) {
    case 'lobby':
      return [
        door('e', 3.6, 'deluxe-king', 'Deluxe king room'),
        door('e', 8.6, 'twin-room', 'Twin room'),
        door('w', 6, 'ocean-suite', 'Ocean suite'),
        door('n', 8, 'terrace', 'Terrace'),
        {
          id: 'front-desk',
          type: 'info',
          ...anglesTo(r, -6.4, 1.3, 3.2),
          label: 'Front desk',
          text: 'Open day and night. Ask us about boat trips to the lighthouse.',
        },
        {
          id: 'website',
          type: 'link',
          ...anglesOnWall(r, 's', 8, 2),
          label: 'Harbor Light website',
          url: 'https://example.com/harbor-light',
        },
      ];
    case 'deluxe-king':
      return [
        door('s', 4.05, 'lobby', 'Lobby'),
        about(
          -1.3,
          0.9,
          0,
          'Deluxe king room',
          'A king bed, a desk and a view of the harbour. 32 m².',
        ),
      ];
    case 'ocean-suite':
      return [
        door('s', 6.05, 'lobby', 'Lobby'),
        about(
          2.3,
          0.9,
          2.1,
          'Ocean suite',
          'Floor-to-ceiling windows over the bay, a sitting area and a king bed. 48 m².',
        ),
      ];
    case 'twin-room':
      return [
        door('s', 3.8, 'lobby', 'Lobby'),
        about(
          -1.2,
          0.9,
          -0.5,
          'Twin room',
          'Two single beds and a quiet view of the harbour. 24 m².',
        ),
      ];
    case 'terrace':
      return [
        door('s', 6, 'lobby', 'Lobby'),
        {
          id: 'lighthouse',
          type: 'info',
          yaw: round(-0.42 * R2D),
          pitch: 5,
          label: 'The lighthouse',
          text: 'The light at the end of the point gave the hotel its name.',
        },
      ];
  }
  return [];
}
