export interface Point {
  x: number;
  z: number;
}

export interface Pixel {
  px: number;
  py: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Calibration {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  flipX: boolean;
  flipZ: boolean;
  swapAxes: boolean;
}

const fraction = (value: number, min: number, max: number, flip: boolean) => {
  const t = (value - min) / (max - min);
  return flip ? 1 - t : t;
};

const unfraction = (t: number, min: number, max: number, flip: boolean) => min + (flip ? 1 - t : t) * (max - min);

export function worldToPixel(point: Point, c: Calibration, size: Size): Pixel {
  const fx = fraction(point.x, c.minX, c.maxX, c.flipX);
  const fz = fraction(point.z, c.minZ, c.maxZ, c.flipZ);
  return c.swapAxes ? { px: fz * size.width, py: fx * size.height } : { px: fx * size.width, py: fz * size.height };
}

export function pixelToWorld(pixel: Pixel, c: Calibration, size: Size): Point {
  const h = pixel.px / size.width;
  const v = pixel.py / size.height;
  return {
    x: unfraction(c.swapAxes ? v : h, c.minX, c.maxX, c.flipX),
    z: unfraction(c.swapAxes ? h : v, c.minZ, c.maxZ, c.flipZ),
  };
}

export interface Reference {
  pixel: Pixel;
  world: Point;
}

export function calibrateFromPoints(a: Reference, b: Reference, swapAxes: boolean, size: Size): Calibration | null {
  const solve = (fa: number, fb: number, wa: number, wb: number) => {
    const df = fb - fa;
    if (Math.abs(df) < 0.02 || wa === wb) return null;
    const perImage = (wb - wa) / df;
    const start = wa - fa * perImage;
    const end = start + perImage;
    return { min: Math.round(Math.min(start, end)), max: Math.round(Math.max(start, end)), flip: perImage < 0 };
  };
  const h = (r: Reference) => r.pixel.px / size.width;
  const v = (r: Reference) => r.pixel.py / size.height;
  const x = solve((swapAxes ? v : h)(a), (swapAxes ? v : h)(b), a.world.x, b.world.x);
  const z = solve((swapAxes ? h : v)(a), (swapAxes ? h : v)(b), a.world.z, b.world.z);
  if (!x || !z) return null;
  return { minX: x.min, maxX: x.max, flipX: x.flip, minZ: z.min, maxZ: z.max, flipZ: z.flip, swapAxes };
}
