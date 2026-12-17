import { h } from '../core/dom/dom';
import type { PanokitPlugin } from '../core/viewer/viewer-state';
import { yawDelta } from '../core/view/view-math';
import { orientationView } from './orientation';

type PermissionApi = { requestPermission?: () => Promise<string> };

/**
 * `panokit/gyro`: look around by turning the phone. Off until the user taps the gyro
 * button; on iOS that tap asks for permission. A drag adds an offset on top. The button
 * stays hidden on devices without the sensor, and goes away if permission is denied.
 */
export function gyro(): PanokitPlugin {
  return {
    name: 'gyro',
    setup(ctx) {
      const { viewer, t } = ctx;
      const Ev = (typeof DeviceOrientationEvent !== 'undefined' &&
        DeviceOrientationEvent) as unknown as PermissionApi | false;
      if (!Ev) return;
      ctx.addStrings({
        en: { gyro: 'Look around by moving your phone' },
        fr: { gyro: 'Regarder autour en bougeant le téléphone' },
      });
      const b = h(
        'button',
        {
          class: 'pk-ui',
          type: 'button',
          'aria-label': t('gyro'),
          'aria-pressed': 'false',
          hidden: true,
        },
        '⟲',
      );
      ctx.addControl(b, 'top-start');
      let on = false;
      let held = 0;
      const raw = { yaw: 0, pitch: 0 };
      const now = { yaw: NaN, pitch: 0 };
      const last = { yaw: NaN, pitch: 0 };

      const onOrient = (e: DeviceOrientationEvent): void => {
        if (e.beta === null || e.gamma === null) return;
        b.hidden = false;
        if (!on) return;
        orientationView(e.alpha || 0, e.beta, e.gamma, raw);
        // A light low-pass filter against sensor noise.
        if (isNaN(now.yaw)) Object.assign(now, raw);
        now.yaw += yawDelta(now.yaw, raw.yaw) * 0.5;
        now.pitch += (raw.pitch - now.pitch) * 0.5;
        if (!held && !isNaN(last.yaw)) {
          const v = viewer.getView();
          viewer.setView({
            yaw: v.yaw + yawDelta(last.yaw, now.yaw),
            pitch: v.pitch + now.pitch - last.pitch,
          });
        }
        Object.assign(last, now);
      };
      addEventListener('deviceorientation', onOrient);
      // A drag pauses the sensor; when it ends, the turn so far stays as an offset.
      ctx.on('interactionstart', () => held++);
      ctx.on('interactionend', () => {
        held = Math.max(0, held - 1);
        last.yaw = NaN;
      });

      const set = (v: boolean) => {
        on = v;
        last.yaw = now.yaw = NaN;
        b.setAttribute('aria-pressed', String(v));
      };
      // iOS has the sensor but sends nothing until permission is given in a tap. Desktop
      // browsers may have requestPermission too, so it also takes a touch screen.
      if (Ev.requestPermission && matchMedia('(pointer:coarse)').matches) b.hidden = false;
      b.onclick = async () => {
        if (on) return set(false);
        try {
          if (Ev.requestPermission && (await Ev.requestPermission()) !== 'granted') {
            b.remove();
            return;
          }
          set(true);
        } catch {
          b.remove();
        }
      };
      return () => {
        removeEventListener('deviceorientation', onOrient);
        b.remove();
      };
    },
  };
}

export default gyro;
