import { readFile } from 'node:fs/promises';
import { write } from '../util.ts';

type Json = Record<string, unknown>;

/**
 * Adds a scene to a tour.json, or replaces the source of an existing scene and keeps its
 * title, hotspots and other settings. Creates the file if it does not exist.
 */
export async function upsertScene(
  file: string,
  id: string,
  scene: { title: string; source: object },
): Promise<void> {
  let tour: Json;
  try {
    tour = JSON.parse(await readFile(file, 'utf8')) as Json;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    tour = { $schema: 'https://unpkg.com/panokit/schema/tour.schema.json', version: 1, scenes: {} };
  }
  const scenes = (tour.scenes ?? {}) as Record<string, Json>;
  const old = scenes[id];
  scenes[id] = old ? { ...old, source: scene.source } : { ...scene, hotspots: [] };
  tour.scenes = scenes;
  if (!tour.firstScene) tour.firstScene = id;
  await write(file, JSON.stringify(tour, null, 2) + '\n');
}
