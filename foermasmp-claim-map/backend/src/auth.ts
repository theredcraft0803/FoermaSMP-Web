import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Config } from './config.js';
import { type Db, getSetting, setSetting } from './db.js';
import { HttpError, noContent, parse } from './http.js';
import { loginSchema } from './validation.js';

const COOKIE = 'claimmap_session';
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function syncAdminPassword(db: Db, password: string): void {
  const hash = getSetting<string>(db, 'adminPasswordHash');
  if (hash && bcrypt.compareSync(password, hash)) return;
  setSetting(db, 'adminPasswordHash', bcrypt.hashSync(password, 12));
  db.prepare('DELETE FROM sessions').run();
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function findSession(db: Db, req: Request) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const row = db
    .prepare('SELECT token_hash, csrf_token FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .get(sha256(token), Date.now()) as { token_hash: string; csrf_token: string } | undefined;
  return row ?? null;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function requireAdmin(db: Db): RequestHandler {
  return (req, res, next) => {
    const session = findSession(db, req);
    if (!session) return next(new HttpError(401, 'Nicht angemeldet'));
    if (!['GET', 'HEAD'].includes(req.method) && !safeEqual(req.get('x-csrf-token') ?? '', session.csrf_token)) {
      return next(new HttpError(403, 'CSRF-Token ungültig'));
    }
    res.locals.session = session;
    next();
  };
}

export function authRouter(db: Db, config: Config): Router {
  const router = Router();
  const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: config.cookieSecure, path: '/' };

  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' },
  });

  router.post('/login', loginLimiter, async (req, res) => {
    if (req.get('x-requested-with') !== 'claimmap') throw new HttpError(403, 'Anfrage abgelehnt');
    const { password } = parse(loginSchema, req.body);
    const hash = getSetting<string>(db, 'adminPasswordHash');
    if (!hash || Buffer.byteLength(password) > 72 || !(await bcrypt.compare(password, hash))) {
      throw new HttpError(401, 'Falsches Passwort');
    }
    const token = randomBytes(32).toString('base64url');
    const csrfToken = randomBytes(32).toString('base64url');
    const old = findSession(db, req);
    if (old) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(old.token_hash);
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions (token_hash, csrf_token, expires_at) VALUES (?, ?, ?)').run(
      sha256(token),
      csrfToken,
      Date.now() + config.sessionTtlMs,
    );
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: config.sessionTtlMs });
    res.json({ authenticated: true, csrfToken });
  });

  router.get('/session', (req, res) => {
    const session = findSession(db, req);
    res.json(session ? { authenticated: true, csrfToken: session.csrf_token } : { authenticated: false });
  });

  router.post('/logout', requireAdmin(db), (_req, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(res.locals.session.token_hash);
    res.clearCookie(COOKIE, cookieOptions);
    noContent(res);
  });

  return router;
}
