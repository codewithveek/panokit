import { describe, expect, it } from 'vitest';
import type { Tour } from 'panokit';
import { round1, screenToView } from '../src/app/pick.ts';
import {
  removeScene,
  renameScene,
  retype,
  roundView,
  setData,
  slug,
  unique,
} from '../src/app/tour-edit.ts';

const tour = (): Tour => ({
  version: 1,
  firstScene: 'lobby',
  scenes: {
    lobby: {
      source: { type: 'equirect', url: 'a.jpg' },
      hotspots: [
        { id: 'to-room', type: 'scene', yaw: 10, pitch: 0, label: 'Room', scene: 'room' },
        { id: 'desk', type: 'info', yaw: 20, pitch: 0, label: 'Desk' },
      ],
    },
    room: {
      source: { type: 'equirect', url: 'b.jpg' },
      hotspots: [{ id: 'back', type: 'scene', yaw: 0, pitch: 0, label: 'Lobby', scene: 'lobby' }],
    },
  },
});

describe('screenToView', () => {
  const size = { width: 800, height: 600 };
  it('gives the view direction at the centre', () => {
    expect(screenToView({ yaw: 30, pitch: -10, fov: 90 }, size, 400, 300)).toEqual({
      yaw: 30,
      pitch: -10,
    });
  });
  it('is to the right of and above the centre for points there', () => {
    // fov is across the shorter side: 300 px from the centre is 45°.
    expect(screenToView({ yaw: 0, pitch: 0, fov: 90 }, size, 700, 300)).toEqual({
      yaw: 45,
      pitch: 0,
    });
    expect(screenToView({ yaw: 0, pitch: 0, fov: 90 }, size, 400, 0)).toEqual({
      yaw: 0,
      pitch: 45,
    });
  });
  it('wraps the yaw to (-180, 180]', () => {
    expect(screenToView({ yaw: 179, pitch: 0, fov: 90 }, size, 700, 300).yaw).toBeCloseTo(-136, 0);
  });
});

describe('tour edits', () => {
  it('makes ids from file names', () => {
    expect(slug('Lobby Main.JPG')).toBe('lobby-main');
    expect(slug('Suite à la mer (2).jpeg')).toBe('suite-a-la-mer-2');
    expect(slug('…')).toBe('scene');
    expect(unique('lobby', ['lobby', 'lobby-2'])).toBe('lobby-3');
    expect(unique('terrace', ['lobby'])).toBe('terrace');
  });

  it('rounds views to 0.1°', () => {
    expect(roundView({ yaw: 12.345, pitch: -0.04, fov: 80.06 })).toEqual({
      yaw: 12.3,
      pitch: 0,
      fov: 80.1,
    });
    expect(Object.is(round1(-0.01), 0)).toBe(true);
  });

  it('changes a hotspot type and keeps what the types share', () => {
    const info = {
      id: 'a',
      type: 'info',
      yaw: 1,
      pitch: 2,
      label: 'A',
      text: 'T',
      data: { roomType: 'k' },
    } as const;
    const scene = retype(info, 'scene', ['room']);
    expect(scene).toEqual({
      id: 'a',
      type: 'scene',
      yaw: 1,
      pitch: 2,
      label: 'A',
      scene: 'room',
      data: { roomType: 'k' },
    });
    expect(retype(scene, 'link', [])).toMatchObject({ type: 'link', url: 'https://' });
    expect(retype(scene, 'info', [])).not.toHaveProperty('scene');
  });

  it('sets and clears plugin data', () => {
    const t = tour();
    const s = t.scenes.room;
    setData(s, 'roomType', 'suite');
    expect(s.data).toEqual({ roomType: 'suite' });
    setData(s, 'roomType', '');
    expect(s).not.toHaveProperty('data');
  });

  it('removes a scene and the hotspots that lead to it', () => {
    const t = tour();
    expect(removeScene(t, 'room')).toBe(1);
    expect(Object.keys(t.scenes)).toEqual(['lobby']);
    expect(t.scenes.lobby.hotspots!.map((h) => h.id)).toEqual(['desk']);
    expect(removeScene(t, 'lobby')).toBe(0);
    expect(t).not.toHaveProperty('firstScene');
  });

  it('renames a scene everywhere, keeping the order', () => {
    const t = tour();
    renameScene(t, 'lobby', 'hall');
    expect(Object.keys(t.scenes)).toEqual(['hall', 'room']);
    expect(t.firstScene).toBe('hall');
    expect(t.scenes.room.hotspots![0]).toMatchObject({ scene: 'hall' });
  });
});
