export interface Config {
  dataDir: string;
  adminPassword: string;
  cookieSecure: boolean;
  sessionTtlMs: number;
  maxUploadBytes: number;
  port: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const adminPassword = env.ADMIN_PASSWORD ?? '';
  if (adminPassword.length < 10 || Buffer.byteLength(adminPassword) > 72) {
    throw new Error('ADMIN_PASSWORD muss gesetzt sein (mindestens 10 Zeichen, höchstens 72 Bytes).');
  }
  const positive = (value: string | undefined, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };
  return {
    dataDir: env.DATA_DIR || './data',
    adminPassword,
    cookieSecure: env.COOKIE_SECURE === 'true',
    sessionTtlMs: positive(env.SESSION_TTL_HOURS, 12) * 3_600_000,
    maxUploadBytes: 25 * 1024 * 1024,
    port: positive(env.PORT, 3000),
  };
}
