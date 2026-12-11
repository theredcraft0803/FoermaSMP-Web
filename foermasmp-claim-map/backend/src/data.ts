import { type Db, getSetting } from './db.js';
import { DEFAULT_CALIBRATION, type Calibration, type Point } from './validation.js';

export interface MapFile {
  file: string;
  width: number;
  height: number;
}

export function readAll(db: Db) {
  const teams = db.prepare('SELECT id, name, color, description FROM teams ORDER BY name').all();
  const claims = (
    db.prepare('SELECT id, team_id AS teamId, description, points FROM claims ORDER BY id').all() as {
      id: number;
      teamId: number;
      description: string;
      points: string;
    }[]
  ).map((c) => ({ ...c, points: JSON.parse(c.points) as Point[] }));
  const map = getSetting<MapFile>(db, 'map');
  return {
    teams,
    claims,
    map: map ? { url: `/api/map-image?v=${encodeURIComponent(map.file)}`, width: map.width, height: map.height } : null,
    calibration: getSetting<Calibration>(db, 'calibration') ?? DEFAULT_CALIBRATION,
  };
}
