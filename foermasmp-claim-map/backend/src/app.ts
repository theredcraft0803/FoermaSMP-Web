import path from 'node:path';
import express, { type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { adminRouter } from './admin.js';
import { authRouter, requireAdmin, syncAdminPassword } from './auth.js';
import type { Config } from './config.js';
import { type MapFile, readAll } from './data.js';
import { type Db, getSetting } from './db.js';
import { HttpError } from './http.js';

export function createApp(db: Db, config: Config) {
  syncAdminPassword(db, config.adminPassword);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ status: 'ok' });
  });

  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false }));

  app.get('/api/data', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(readAll(db));
  });

  app.get('/api/map-image', (_req, res, next) => {
    const map = getSetting<MapFile>(db, 'map');
    if (!map) return next(new HttpError(404, 'Noch keine Karte hochgeladen'));
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.basename(map.file), { root: path.resolve(config.dataDir, 'uploads'), cacheControl: false }, (error) => {
      if (error && !res.headersSent) next(new HttpError(404, 'Kartendatei fehlt'));
    });
  });

  const json = express.json({ limit: '512kb' });
  app.use('/api/auth', (_req, res, next) => (res.set('Cache-Control', 'no-store'), next()), json, authRouter(db, config));
  app.use('/api/admin', requireAdmin(db), json, adminRouter(db, config));

  app.use((_req, _res, next) => next(new HttpError(404, 'Nicht gefunden')));

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Datei ist zu groß (maximal 25 MB)' : 'Ungültiger Upload' });
      return;
    }
    const status = error instanceof HttpError ? error.status : Number(error?.status) || 500;
    if (status >= 500) console.error(error);
    const message = error instanceof HttpError ? error.message : status >= 500 ? 'Interner Fehler' : 'Ungültige Anfrage';
    res.status(status).json({ error: message });
  };
  app.use(onError);
  return app;
}
