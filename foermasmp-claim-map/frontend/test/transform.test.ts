import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calibrateFromPoints, pixelToWorld, worldToPixel, type Calibration } from '../src/lib/transform';

const size = { width: 1642, height: 1642 };
const base: Calibration = { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000, flipX: false, flipZ: false, swapAxes: false };

test('Standard: Ecken und Mittelpunkt', () => {
  assert.deepEqual(worldToPixel({ x: -2000, z: -2000 }, base, size), { px: 0, py: 0 });
  assert.deepEqual(worldToPixel({ x: 2000, z: 2000 }, base, size), { px: 1642, py: 1642 });
  assert.deepEqual(worldToPixel({ x: 0, z: 0 }, base, size), { px: 821, py: 821 });
});

test('Hin- und Rückrechnung für alle Richtungsvarianten', () => {
  for (const flipX of [false, true])
    for (const flipZ of [false, true])
      for (const swapAxes of [false, true]) {
        const c = { ...base, minX: -500, maxX: 3500, flipX, flipZ, swapAxes };
        const image = { width: 1600, height: 900 };
        const p = { x: 1234, z: -777 };
        const back = pixelToWorld(worldToPixel(p, c, image), c, image);
        assert.ok(Math.abs(back.x - p.x) < 1e-9 && Math.abs(back.z - p.z) < 1e-9);
      }
});

test('Zwei-Punkte-Kalibrierung stellt die Parameter wieder her', () => {
  for (const flipX of [false, true])
    for (const flipZ of [false, true])
      for (const swapAxes of [false, true]) {
        const expected = { minX: -1000, maxX: 3000, minZ: -2500, maxZ: 1500, flipX, flipZ, swapAxes };
        const ref = (x: number, z: number) => ({ world: { x, z }, pixel: worldToPixel({ x, z }, expected, size) });
        assert.deepEqual(calibrateFromPoints(ref(-300, -900), ref(1800, 700), swapAxes, size), expected);
      }
  const same = { pixel: { px: 1, py: 1 }, world: { x: 0, z: 0 } };
  assert.equal(calibrateFromPoints(same, same, false, size), null);
});
