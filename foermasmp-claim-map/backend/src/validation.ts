import { z } from 'zod';

const COORD_LIMIT = 30_000_000;
const coordinate = z.number().finite().min(-COORD_LIMIT).max(COORD_LIMIT);
const text = (max: number) => z.string().trim().max(max);

export const loginSchema = z.object({ password: z.string().min(1).max(200) });

export const teamSchema = z.object({
  name: text(48).min(1, 'Teamname fehlt'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Farbe muss das Format #rrggbb haben'),
  description: text(500).default(''),
});

export type Point = { x: number; z: number };

function collinear(points: Point[]): boolean {
  const [a, b] = points;
  return points.every((p) => (b.x - a.x) * (p.z - a.z) === (b.z - a.z) * (p.x - a.x));
}

const pointsSchema = z
  .array(z.object({ x: coordinate, z: coordinate }))
  .max(5000)
  .transform((points) => {
    const result: Point[] = [];
    for (const p of points) {
      const point = { x: Math.round(p.x), z: Math.round(p.z) };
      const prev = result.at(-1);
      if (!prev || prev.x !== point.x || prev.z !== point.z) result.push(point);
    }
    const first = result[0];
    const last = result.at(-1);
    if (result.length > 1 && first.x === last!.x && first.z === last!.z) result.pop();
    return result;
  })
  .refine((p) => p.length >= 3, 'Ein Claim braucht mindestens 3 verschiedene Punkte')
  .refine((p) => p.length < 3 || !collinear(p), 'Die Punkte ergeben keine Fläche');

export const claimSchema = z.object({
  teamId: z.number().int().positive(),
  description: text(1000).default(''),
  points: pointsSchema,
});

export const calibrationSchema = z
  .object({
    minX: coordinate,
    maxX: coordinate,
    minZ: coordinate,
    maxZ: coordinate,
    flipX: z.boolean(),
    flipZ: z.boolean(),
    swapAxes: z.boolean(),
  })
  .refine((c) => c.maxX - c.minX >= 1, 'X-Maximum muss größer als X-Minimum sein')
  .refine((c) => c.maxZ - c.minZ >= 1, 'Z-Maximum muss größer als Z-Minimum sein');

export type Calibration = z.infer<typeof calibrationSchema>;

export const DEFAULT_CALIBRATION: Calibration = {
  minX: -2000,
  maxX: 2000,
  minZ: -2000,
  maxZ: 2000,
  flipX: false,
  flipZ: false,
  swapAxes: false,
};
