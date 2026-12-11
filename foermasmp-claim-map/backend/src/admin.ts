import { randomUUID } from 'node:crypto';
import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import type { Config } from './config.js';
import type { MapFile } from './data.js';
import { type Db, getSetting, setSetting } from './db.js';
import { HttpError, noContent, parse, parseId } from './http.js';
import { calibrationSchema, claimSchema, teamSchema } from './validation.js';

const MAX_SIDE = 12_000;
const FORMATS: Record<string, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };

function uniqueName<T>(action: () => T): T {
  try {
    return action();
  } catch (error) {
    if (String((error as Error).message).includes('UNIQUE')) throw new HttpError(409, 'Teamname ist bereits vergeben');
    throw error;
  }
}

export function adminRouter(db: Db, config: Config): Router {
  const router = Router();
  const teamExists = (id: number) => Boolean(db.prepare('SELECT 1 FROM teams WHERE id = ?').get(id));

  router.post('/teams', (req, res) => {
    const t = parse(teamSchema, req.body);
    const result = uniqueName(() =>
      db.prepare('INSERT INTO teams (name, color, description) VALUES (?, ?, ?)').run(t.name, t.color, t.description),
    );
    res.status(201).json({ id: Number(result.lastInsertRowid), ...t });
  });

  router.put('/teams/:id', (req, res) => {
    const id = parseId(req.params.id);
    const t = parse(teamSchema, req.body);
    const result = uniqueName(() =>
      db.prepare('UPDATE teams SET name = ?, color = ?, description = ? WHERE id = ?').run(t.name, t.color, t.description, id),
    );
    if (!result.changes) throw new HttpError(404, 'Team nicht gefunden');
    res.json({ id, ...t });
  });

  router.delete('/teams/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!teamExists(id)) throw new HttpError(404, 'Team nicht gefunden');
    const { count } = db.prepare('SELECT COUNT(*) AS count FROM claims WHERE team_id = ?').get(id) as { count: number };
    const moveTo = req.query.moveTo === undefined ? null : parseId(req.query.moveTo);
    if (moveTo !== null && (moveTo === id || !teamExists(moveTo))) throw new HttpError(400, 'Zielteam ungültig');
    if (count > 0 && moveTo === null && req.query.deleteClaims !== 'true') {
      throw new HttpError(409, `Das Team besitzt noch ${count} Claim(s)`);
    }
    db.exec('BEGIN');
    try {
      if (moveTo !== null) db.prepare('UPDATE claims SET team_id = ? WHERE team_id = ?').run(moveTo, id);
      db.prepare('DELETE FROM teams WHERE id = ?').run(id);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    noContent(res);
  });

  router.post('/claims', (req, res) => {
    const c = parse(claimSchema, req.body);
    if (!teamExists(c.teamId)) throw new HttpError(400, 'Team nicht gefunden');
    const result = db
      .prepare('INSERT INTO claims (team_id, description, points) VALUES (?, ?, ?)')
      .run(c.teamId, c.description, JSON.stringify(c.points));
    res.status(201).json({ id: Number(result.lastInsertRowid), ...c });
  });

  router.put('/claims/:id', (req, res) => {
    const id = parseId(req.params.id);
    const c = parse(claimSchema, req.body);
    if (!teamExists(c.teamId)) throw new HttpError(400, 'Team nicht gefunden');
    const result = db
      .prepare('UPDATE claims SET team_id = ?, description = ?, points = ? WHERE id = ?')
      .run(c.teamId, c.description, JSON.stringify(c.points), id);
    if (!result.changes) throw new HttpError(404, 'Claim nicht gefunden');
    res.json({ id, ...c });
  });

  router.delete('/claims/:id', (req, res) => {
    const result = db.prepare('DELETE FROM claims WHERE id = ?').run(parseId(req.params.id));
    if (!result.changes) throw new HttpError(404, 'Claim nicht gefunden');
    noContent(res);
  });

  router.put('/calibration', (req, res) => {
    const calibration = parse(calibrationSchema, req.body);
    setSetting(db, 'calibration', calibration);
    res.json(calibration);
  });

  const upload = multer({
    dest: path.join(config.dataDir, 'tmp'),
    limits: { fileSize: config.maxUploadBytes, files: 1, fields: 0, parts: 1 },
  });

  router.post('/map', upload.single('map'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Keine Datei empfangen');
    const temp = req.file.path;
    try {
      let map: MapFile;
      try {
        const image = sharp(temp, { limitInputPixels: MAX_SIDE * MAX_SIDE, failOn: 'error' });
        const meta = await image.metadata();
        const extension = FORMATS[meta.format ?? ''];
        if (!extension || !meta.width || !meta.height || meta.width > MAX_SIDE || meta.height > MAX_SIDE) {
          throw new Error('unsupported');
        }
        await image.stats();
        const rotated = (meta.orientation ?? 1) >= 5;
        map = {
          file: `${randomUUID()}.${extension}`,
          width: rotated ? meta.height : meta.width,
          height: rotated ? meta.width : meta.height,
        };
      } catch {
        throw new HttpError(400, `Ungültiges Bild. Erlaubt: PNG, JPG, WEBP bis ${MAX_SIDE} × ${MAX_SIDE} Pixel`);
      }
      const uploads = path.join(config.dataDir, 'uploads');
      const previous = getSetting<MapFile>(db, 'map');
      await rename(temp, path.join(uploads, map.file));
      setSetting(db, 'map', map);
      if (previous) await rm(path.join(uploads, path.basename(previous.file)), { force: true });
      res.status(201).json({ width: map.width, height: map.height });
    } finally {
      await rm(temp, { force: true });
    }
  });

  return router;
}
