import { test } from '@playwright/test';
import { expect, openViewer, settle } from '../helpers';

/** Six fixed views of each fixture. They cross face edges, the equirect seam and the poles. */
const FULL = {
  front: { yaw: 0, pitch: 0, fov: 90 },
  right: { yaw: 90, pitch: 0, fov: 90 },
  seam: { yaw: 180, pitch: 10, fov: 70 },
  corner: { yaw: -135, pitch: 30, fov: 110 },
  zenith: { yaw: 20, pitch: 90, fov: 90 },
  nadir: { yaw: -60, pitch: -90, fov: 100 },
};

const PARTIAL = {
  centre: { yaw: 0, pitch: 22.5, fov: 60 },
  left: { yaw: -60, pitch: 22.5, fov: 50 },
  right: { yaw: 60, pitch: 30, fov: 40 },
  top: { yaw: 10, pitch: 60, fov: 40 },
  bottom: { yaw: -20, pitch: -15, fov: 45 },
  wide: { yaw: 0, pitch: 22.5, fov: 110 },
};

const cases = [
  { scene: 'equirect', views: FULL },
  { scene: 'cube', views: FULL },
  { scene: 'partial', views: PARTIAL },
];

for (const { scene, views } of cases)
  test.describe(scene, () => {
    for (const [name, v] of Object.entries(views))
      test(name, async ({ page }) => {
        await openViewer(page, { tour: 'tours/visual.json', scene });
        await page.evaluate((v) => window.pk.viewer.setView(v), v);
        await settle(page);
        await expect(page.locator('#viewer canvas')).toHaveScreenshot(`${scene}-${name}.png`);
      });
  });
