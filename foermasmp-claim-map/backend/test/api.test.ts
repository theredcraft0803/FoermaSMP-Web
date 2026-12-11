import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';

const dir = mkdtempSync(path.join(tmpdir(), 'claimmap-'));
const password = 'test-passwort-123';
const config = loadConfig({ DATA_DIR: dir, ADMIN_PASSWORD: password });

function start() {
  const db = openDatabase(dir);
  const server = createApp(db, config).listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const stop = () => {
    server.closeAllConnections();
    server.close();
    db.close();
  };
  return { base, stop };
}

let app = start();
let cookie = '';
let csrf = '';
after(() => {
  app.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const form = body instanceof FormData;
  const res = await fetch(app.base + url, {
    method,
    headers: {
      cookie,
      'x-csrf-token': csrf,
      ...(body && !form ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  const isJson = res.headers.get('content-type')?.includes('json');
  return { status: res.status, headers: res.headers, body: isJson ? await res.json() : null };
}

const xhr = { 'x-requested-with': 'claimmap' };
const square = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 100 }, { x: 0, z: 100 }];
let teamId = 0;

test('ohne Anmeldung ist kein Schreibzugriff möglich', async () => {
  for (const [method, url] of [
    ['POST', '/api/admin/teams'],
    ['PUT', '/api/admin/teams/1'],
    ['DELETE', '/api/admin/teams/1'],
    ['POST', '/api/admin/claims'],
    ['PUT', '/api/admin/claims/1'],
    ['DELETE', '/api/admin/claims/1'],
    ['PUT', '/api/admin/calibration'],
    ['POST', '/api/admin/map'],
    ['POST', '/api/auth/logout'],
  ]) {
    assert.equal((await call(method, url)).status, 401, `${method} ${url}`);
  }
  assert.equal((await call('POST', '/api/claims', {})).status, 404);
  assert.equal((await call('GET', '/api/data')).status, 200);
});

test('Login setzt ein HttpOnly-Cookie', async () => {
  assert.equal((await call('POST', '/api/auth/login', { password })).status, 403);
  assert.equal((await call('POST', '/api/auth/login', { password: 'falsch' }, xhr)).status, 401);
  const res = await call('POST', '/api/auth/login', { password }, xhr);
  assert.equal(res.status, 200);
  const header = res.headers.get('set-cookie')!;
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Strict/);
  cookie = header.split(';')[0];
  csrf = res.body.csrfToken;
});

test('CSRF-Token ist Pflicht', async () => {
  const res = await call('POST', '/api/admin/teams', { name: 'X', color: '#ff0000' }, { 'x-csrf-token': 'falsch' });
  assert.equal(res.status, 403);
});

test('Teams und Claims: Validierung und CRUD', async () => {
  const team = await call('POST', '/api/admin/teams', { name: "Rot'); DROP TABLE teams;--", color: '#ff0000' });
  assert.equal(team.status, 201);
  teamId = team.body.id;
  assert.equal((await call('POST', '/api/admin/teams', { name: 'B', color: 'rot' })).status, 400);
  assert.equal((await call('POST', '/api/admin/teams', { name: team.body.name, color: '#00ff00' })).status, 409);

  assert.equal((await call('POST', '/api/admin/claims', { teamId, points: square.slice(0, 2) })).status, 400);
  const line = [{ x: 0, z: 0 }, { x: 1, z: 1 }, { x: 2, z: 2 }];
  assert.equal((await call('POST', '/api/admin/claims', { teamId, points: line })).status, 400);
  assert.equal((await call('POST', '/api/admin/claims', { teamId: 999, points: square })).status, 400);

  const claim = await call('POST', '/api/admin/claims', { teamId, description: 'Basis', points: [...square, square[0]] });
  assert.equal(claim.status, 201);
  assert.deepEqual(claim.body.points, square);
  const moved = [{ x: -50.4, z: 0 }, ...square.slice(1)];
  const updated = await call('PUT', `/api/admin/claims/${claim.body.id}`, { teamId, points: moved });
  assert.equal(updated.body.points[0].x, -50);
  assert.equal((await call('DELETE', `/api/admin/teams/${teamId}`)).status, 409);
});

test('Upload prüft den Inhalt und lässt Claims unberührt', async () => {
  const fake = new FormData();
  fake.set('map', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'x.png');
  assert.equal((await call('POST', '/api/admin/map', fake)).status, 400);

  for (const format of ['png', 'jpeg', 'webp'] as const) {
    const image = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#123456' } })[format]().toBuffer();
    const form = new FormData();
    form.set('map', new Blob([new Uint8Array(image)]), `karte.${format}`);
    const res = await call('POST', '/api/admin/map', form);
    assert.deepEqual([res.status, res.body], [201, { width: 40, height: 30 }]);
  }
  const huge = new FormData();
  huge.set('map', new Blob([new Uint8Array(config.maxUploadBytes + 1)]), 'gross.png');
  assert.equal((await call('POST', '/api/admin/map', huge)).status, 413);

  const calibration = { minX: -1000, maxX: 3000, minZ: -2000, maxZ: 2000, flipX: false, flipZ: true, swapAxes: false };
  assert.equal((await call('PUT', '/api/admin/calibration', { ...calibration, maxX: -5000 })).status, 400);
  assert.equal((await call('PUT', '/api/admin/calibration', calibration)).status, 200);
  const data = (await call('GET', '/api/data')).body;
  assert.equal(data.claims.length, 1);
  assert.deepEqual(data.calibration, calibration);
});

test('Daten und Sitzung überleben einen Neustart', async () => {
  const before = (await call('GET', '/api/data')).body;
  app.stop();
  app = start();
  assert.deepEqual((await call('GET', '/api/data')).body, before);
  assert.equal((await call('GET', '/api/map-image')).status, 200);
  assert.equal((await call('GET', '/api/auth/session')).body.authenticated, true);
});

test('Team löschen inklusive Claims, danach Logout', async () => {
  assert.equal((await call('DELETE', `/api/admin/teams/${teamId}?deleteClaims=true`)).status, 204);
  assert.equal((await call('GET', '/api/data')).body.claims.length, 0);
  assert.equal((await call('POST', '/api/auth/logout')).status, 204);
  assert.equal((await call('POST', '/api/admin/teams', { name: 'C', color: '#000000' })).status, 401);
});

test('Brute-Force wird begrenzt', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) statuses.push((await call('POST', '/api/auth/login', { password: 'nein' }, xhr)).status);
  assert.equal(statuses.at(-1), 429);
});
