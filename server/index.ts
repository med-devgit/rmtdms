import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { callMoodle, getMoodleConfig, MoodleApiError } from './moodle.js';

const port = Number(process.env.API_PORT || 3004);
const isVercel = Boolean(process.env.VERCEL);
const databaseUrl = process.env.DATABASE_URL?.trim();
const placeholderValuePattern = /change_me|replace_me|your_|example|dummy|sample|default/i;

const startupErrors: string[] = [];

const validateSecretValue = (name: string, value: string | undefined) => {
  if (!value || placeholderValuePattern.test(value)) {
    const message = `${name} must be set to a real non-placeholder value in environment variables.`;
    if (isVercel) {
      startupErrors.push(message);
    } else {
      throw new Error(`${message} Do not use a committed .env file in production.`);
    }
  }
};

let pool!: Pool;
if (!databaseUrl) {
  const message = 'DATABASE_URL is missing in environment variables.';
  if (isVercel) {
    startupErrors.push(message);
  } else {
    throw new Error(message);
  }
} else {
  try {
    const databaseConnection = new URL(databaseUrl);
    if (!databaseConnection.password || placeholderValuePattern.test(databaseConnection.password)) {
      const message = 'DATABASE_URL must include a real PostgreSQL password (not a placeholder).';
      if (isVercel) {
        startupErrors.push(message);
      } else {
        throw new Error(message);
      }
    } else {
      const isLocalDatabase = databaseConnection.hostname === 'localhost' || databaseConnection.hostname === '127.0.0.1';
      pool = new Pool({
        connectionString: databaseUrl,
        ssl: isLocalDatabase ? undefined : { rejectUnauthorized: false },
        max: isVercel ? 2 : 10,
        idleTimeoutMillis: 10_000,
        connectionTimeoutMillis: 10_000,
        statement_timeout: 30_000,
      });
    }
  } catch (urlError) {
    const message = 'DATABASE_URL is not a valid PostgreSQL URL. If your password contains special characters (@, #, %, /, ?), URL-encode them.';
    if (isVercel) {
      startupErrors.push(message);
    } else {
      throw urlError;
    }
  }
}

const app = express();
const authSecret = process.env.AUTH_SECRET?.trim() || '';
validateSecretValue('AUTH_SECRET', authSecret);
const configuredOrigins = [
  ...(process.env.ALLOWED_ORIGINS || '').split(','),
  process.env.APP_URL || '',
].map((origin) => origin.trim().replace(/\/$/, '')).filter((origin) => /^https?:\/\//.test(origin));
const allowedOrigins = new Set([
  ...configuredOrigins,
  ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:3003', 'http://127.0.0.1:3003'] : []),
]);

if (process.env.NODE_ENV === 'production' && !isVercel) {
  validateSecretValue('ADMIN_PASSWORD', process.env.ADMIN_PASSWORD);
  validateSecretValue('MOODLE_TOKEN', process.env.MOODLE_TOKEN);
}

const AUTH_COOKIE_NAME = 'dms_session';
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

const parseCookieValue = (cookieHeader: string | undefined, name: string): string => {
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return '';
};

const setSessionCookie = (response: express.Response, token: string, remember = false) => {
  const isSecure = process.env.NODE_ENV === 'production' || isVercel;
  const parts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    ...(remember ? [`Max-Age=${SESSION_MAX_AGE_SECONDS}`] : []),
    ...(isSecure ? ['Secure'] : []),
  ];
  response.setHeader('Set-Cookie', parts.join('; '));
};

const clearSessionCookie = (response: express.Response) => {
  const isSecure = process.env.NODE_ENV === 'production' || isVercel;
  const parts = [
    `${AUTH_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    'Max-Age=0',
    ...(isSecure ? ['Secure'] : []),
  ];
  response.setHeader('Set-Cookie', parts.join('; '));
};

const createToken = (user: { id: string; role: string; tokenVersion?: number }) => {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    role: user.role,
    tv: Number(user.tokenVersion ?? 1),
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  })).toString('base64url');
  const signature = createHmac('sha256', authSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
};

const getAuthenticatedUser = (request: express.Request) => {
  const cookieToken = parseCookieValue(request.headers.cookie, AUTH_COOKIE_NAME);
  const bearerToken = request.headers.authorization?.startsWith('Bearer ')
    ? request.headers.authorization.slice(7)
    : '';
  const token = cookieToken || bearerToken;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = createHmac('sha256', authSecret).update(payload).digest('base64url');
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { id: string; role: string; tv?: number; exp: number };
    return parsed.exp > Date.now() ? parsed : null;
  } catch { return null; }
};

app.set('trust proxy', 1);
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin.replace(/\/$/, ''))),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  maxAge: 86400,
}));
app.use(express.json({ limit: isVercel ? '4mb' : '10mb' }));

app.use('/api', (_request, response, next) => {
  if (startupErrors.length > 0 || !pool) {
    response.status(503).json({ error: `Server configuration error: ${startupErrors.join(' ')}` });
    return;
  }
  next();
});

const initializeDatabase = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contact_records (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price NUMERIC NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      customer TEXT NOT NULL,
      email TEXT NOT NULL,
      tags JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes TEXT,
      custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contact_batches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      owner TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      accent TEXT NOT NULL,
      records JSONB NOT NULL DEFAULT '[]'::jsonb,
      hidden_columns JSONB NOT NULL DEFAULT '[]'::jsonb,
      groups JSONB NOT NULL DEFAULT '[]'::jsonb
    )
  `);
  await pool.query(`
    DELETE FROM contact_batches
    WHERE id IN ('batch-enterprise', 'batch-vendors', 'batch-community')
  `);
  await pool.query(`ALTER TABLE contact_batches ADD COLUMN IF NOT EXISTS hidden_columns JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await pool.query(`ALTER TABLE contact_batches ADD COLUMN IF NOT EXISTS groups JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await pool.query(`ALTER TABLE contact_batches ADD COLUMN IF NOT EXISTS year INTEGER`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS score_batches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      source_contact_batch_id TEXT,
      scores JSONB NOT NULL DEFAULT '{}'::jsonb,
      deadlines JSONB NOT NULL DEFAULT '{}'::jsonb,
      completion_dates JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TEXT NOT NULL
    )
  `);
  await pool.query(`ALTER TABLE score_batches ADD COLUMN IF NOT EXISTS deadlines JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await pool.query(`ALTER TABLE score_batches ADD COLUMN IF NOT EXISTS completion_dates JSONB NOT NULL DEFAULT '{}'::jsonb`);
  await pool.query(`ALTER TABLE score_batches ADD COLUMN IF NOT EXISTS year INTEGER`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS quiz_batches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      source_contact_batch_id TEXT,
      results JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TEXT NOT NULL
    )
  `);
  await pool.query('ALTER TABLE quiz_batches ALTER COLUMN source_contact_batch_id DROP NOT NULL');
  await pool.query(`ALTER TABLE quiz_batches ADD COLUMN IF NOT EXISTS year INTEGER`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS statistics_batches (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      source_contact_batch_id TEXT NOT NULL,
      groups JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TEXT NOT NULL
    )
  `);
  await pool.query(`ALTER TABLE statistics_batches ADD COLUMN IF NOT EXISTS year INTEGER`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      department TEXT NOT NULL DEFAULT 'Operations',
      password_hash TEXT NOT NULL,
      must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
      last_login TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS username TEXT');
  await pool.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1');
  await pool.query("UPDATE app_users SET username = email WHERE username IS NULL OR username = ''");
  await pool.query('ALTER TABLE app_users ALTER COLUMN username SET NOT NULL');
  await pool.query('ALTER TABLE app_users ALTER COLUMN email DROP NOT NULL');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS app_users_username_key ON app_users (username)');
  await pool.query(`UPDATE app_users SET role = 'admin' WHERE role = 'editor'`);
  await pool.query(`UPDATE app_users SET role = 'user' WHERE role = 'viewer'`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS login_attempts (
      key TEXT PRIMARY KEY,
      attempts INTEGER NOT NULL DEFAULT 0,
      reset_at TIMESTAMPTZ NOT NULL
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGSERIAL PRIMARY KEY,
      event_type TEXT NOT NULL,
      actor_id TEXT,
      actor_username TEXT,
      ip_address TEXT,
      target_id TEXT,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
};

const logAuditEvent = async (params: {
  eventType: string;
  actorId?: string | null;
  actorUsername?: string | null;
  ipAddress?: string | null;
  targetId?: string | null;
  details?: Record<string, unknown>;
}) => {
  try {
    await pool.query(
      `INSERT INTO audit_logs (event_type, actor_id, actor_username, ip_address, target_id, details)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        params.eventType,
        params.actorId || null,
        params.actorUsername || null,
        (params.ipAddress || '').slice(0, 100) || null,
        params.targetId || null,
        JSON.stringify(params.details || {}),
      ],
    );
  } catch {
    // Do not block primary operations if audit_logs has not been migrated yet.
  }
};

const publicUserFields = `id, name, username, COALESCE(email, '') AS email, role, status, department,
  last_login AS "lastLogin", created_at AS "createdAt",
  must_change_password AS "mustChangePassword"`;

const getConfiguredAdmin = () => ({
  username: (process.env.ADMIN_USERNAME || process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  password: process.env.ADMIN_PASSWORD || '',
});

const healthRequests = new Map<string, { count: number; resetAt: number }>();
app.get('/api/health', async (request, response) => {
  const ipKey = (request.ip || 'unknown').slice(0, 100);
  const now = Date.now();
  const current = healthRequests.get(ipKey);
  const entry = !current || current.resetAt <= now ? { count: 0, resetAt: now + 60_000 } : current;
  entry.count += 1;
  healthRequests.set(ipKey, entry);
  if (entry.count > 30) {
    response.status(429).json({ error: 'Too many health check requests.' });
    return;
  }
  try {
    await pool.query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

app.post('/api/auth/logout', async (request, response) => {
  const tokenUser = getAuthenticatedUser(request);
  clearSessionCookie(response);
  if (tokenUser) {
    void logAuditEvent({ eventType: 'logout', actorId: tokenUser.id, ipAddress: request.ip });
  }
  response.json({ loggedOut: true });
});

app.use('/api', async (request, response, next) => {
  if (request.path === '/health' || request.path === '/auth/login' || request.path === '/auth/logout') {
    next();
    return;
  }
  const tokenUser = getAuthenticatedUser(request);
  if (!tokenUser) {
    response.status(401).json({ error: 'Authentication is required.' });
    return;
  }
  try {
    const result = await pool.query(
      `SELECT id, role, status, must_change_password AS "mustChangePassword",
              COALESCE(token_version, 1) AS "tokenVersion"
       FROM app_users WHERE id = $1`,
      [tokenUser.id],
    );
    const authenticatedUser = result.rows[0];
    if (!authenticatedUser || authenticatedUser.status !== 'active') {
      response.status(401).json({ error: 'The account is unavailable or inactive.' });
      return;
    }
    if (Number(tokenUser.tv ?? 1) !== Number(authenticatedUser.tokenVersion ?? 1)) {
      response.status(401).json({ error: 'Your session has expired. Please sign in again.' });
      return;
    }
    response.locals.authenticatedUser = authenticatedUser;
    const changesOwnPassword = request.path === '/auth/change-password';
    const validatesSession = request.path === '/auth/session';
    if (authenticatedUser.mustChangePassword && !changesOwnPassword && !validatesSession) {
      response.status(403).json({ error: 'A password change is required before accessing the system.' });
      return;
    }
    const changesData = !['GET', 'HEAD', 'OPTIONS'].includes(request.method);
    if (changesData && !changesOwnPassword && authenticatedUser.role !== 'superadmin' && authenticatedUser.role !== 'admin') {
      response.status(403).json({ error: 'Administrator access is required.' });
      return;
    }
    if (request.path.startsWith('/moodle') && authenticatedUser.role !== 'superadmin' && authenticatedUser.role !== 'admin') {
      response.status(403).json({ error: 'Administrator access is required for Moodle synchronization.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Failed to authorize API request', error);
    response.status(503).json({ error: 'Unable to validate account access.' });
  }
});

const MOODLE_RATE_LIMIT = 120;
const moodleRequests = new Map<string, { count: number; resetAt: number }>();
app.use('/api/moodle', (request, response, next) => {
  const authenticatedUser = response.locals.authenticatedUser as { id?: string } | undefined;
  const key = authenticatedUser?.id || request.ip || 'unknown';
  const now = Date.now();
  if (moodleRequests.size > 500) {
    for (const [entryKey, entryValue] of moodleRequests.entries()) {
      if (entryValue.resetAt <= now) moodleRequests.delete(entryKey);
    }
  }
  const current = moodleRequests.get(key);
  const entry = !current || current.resetAt <= now ? { count: 0, resetAt: now + 60_000 } : current;
  entry.count += 1;
  moodleRequests.set(key, entry);
  response.setHeader('RateLimit-Limit', String(MOODLE_RATE_LIMIT));
  response.setHeader('RateLimit-Remaining', String(Math.max(0, MOODLE_RATE_LIMIT - entry.count)));
  response.setHeader('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
  if (entry.count > MOODLE_RATE_LIMIT) {
    response.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    response.status(429).json({ error: 'Too many Moodle requests. Try again shortly.' });
    return;
  }
  next();
});

app.get('/api/auth/session', async (request, response) => {
  const authenticatedUser = response.locals.authenticatedUser as { id: string };
  try {
    const result = await pool.query(`SELECT ${publicUserFields} FROM app_users WHERE id = $1`, [authenticatedUser.id]);
    const account = result.rows[0];
    if (!account || account.status !== 'active') {
      response.status(401).json({ error: 'The account is unavailable or inactive.' });
      return;
    }
    response.json({ user: account });
  } catch (error) {
    console.error('Failed to validate session', error);
    response.status(500).json({ error: 'Unable to validate the session.' });
  }
});

app.post('/api/auth/register', async (request, response) => {
  const name = String(request.body?.name || '').trim();
  const username = String(request.body?.username || '').trim().toLowerCase();
  const email = String(request.body?.email || '').trim().toLowerCase() || null;
  const password = String(request.body?.password || '');
  const department = String(request.body?.department || 'Operations').trim();
  const authenticatedUser = response.locals.authenticatedUser as { role: string };
  const role = String(request.body?.role || 'user');

  if (authenticatedUser?.role !== 'superadmin') {
    response.status(403).json({ error: 'Only a Superadmin can create accounts.' });
    return;
  }
  if (role !== 'admin' && role !== 'user') {
    response.status(400).json({ error: 'New accounts can only have the Admin or User role.' });
    return;
  }
  if (!name || !username || !password) {
    response.status(400).json({ error: 'Name, username, and password are required.' });
    return;
  }
  if (password.length < 8) {
    response.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    response.status(400).json({ error: 'Username must be 3-32 characters and use only letters, numbers, dots, underscores, or hyphens.' });
    return;
  }

  try {
    const existing = await pool.query('SELECT 1 FROM app_users WHERE username = $1', [username]);
    if (existing.rowCount) {
      response.status(409).json({ error: 'An account with this username already exists.' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const user = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name,
      username,
      email,
      role,
      status: 'active',
      department: department || 'Operations',
      mustChangePassword: true,
    };
    await pool.query(
      `INSERT INTO app_users (id, name, username, email, role, status, department, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [user.id, user.name, user.username, user.email, user.role, user.status, user.department, passwordHash, user.mustChangePassword],
    );
    const actor = response.locals.authenticatedUser as { id?: string } | undefined;
    void logAuditEvent({ eventType: 'account_created', actorId: actor?.id, ipAddress: request.ip, targetId: user.id, details: { username: user.username, role: user.role } });
    response.status(201).json({ user });
  } catch (error) {
    console.error('Failed to create account', error);
    response.status(500).json({ error: 'Failed to create account.' });
  }
});

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_IP_ATTEMPTS = 15;
const LOGIN_MAX_USER_ATTEMPTS = 10;

const checkLoginLimit = async (key: string, maxAttempts: number): Promise<{ blocked: boolean; retryAfterSeconds: number }> => {
  try {
    const { rows } = await pool.query(
      'SELECT attempts, reset_at FROM login_attempts WHERE key = $1',
      [key],
    );
    const row = rows[0];
    if (!row) return { blocked: false, retryAfterSeconds: 0 };
    const resetAtMs = new Date(row.reset_at).getTime();
    if (resetAtMs <= Date.now()) return { blocked: false, retryAfterSeconds: 0 };
    if (Number(row.attempts) >= maxAttempts) {
      return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - Date.now()) / 1000)) };
    }
    return { blocked: false, retryAfterSeconds: 0 };
  } catch {
    return { blocked: false, retryAfterSeconds: 0 };
  }
};

const recordFailedLogin = async (key: string) => {
  try {
    const nextResetAt = new Date(Date.now() + LOGIN_WINDOW_MS).toISOString();
    await pool.query(
      `INSERT INTO login_attempts (key, attempts, reset_at)
       VALUES ($1, 1, $2)
       ON CONFLICT (key) DO UPDATE SET
         attempts = CASE WHEN login_attempts.reset_at <= NOW() THEN 1 ELSE login_attempts.attempts + 1 END,
         reset_at = CASE WHEN login_attempts.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE login_attempts.reset_at END`,
      [key, nextResetAt],
    );
  } catch {
    // Do not block login if login_attempts table has not been migrated yet.
  }
};

const clearLoginAttempts = async (key: string) => {
  try {
    await pool.query('DELETE FROM login_attempts WHERE key = $1', [key]);
  } catch {
    // Ignore if table not yet migrated.
  }
};

app.post('/api/auth/login', async (request, response) => {
  const username = String(request.body?.username || '').trim().toLowerCase();
  const password = String(request.body?.password || '');
  const configuredAdmin = getConfiguredAdmin();

  if (!username || !password) {
    response.status(400).json({ error: 'Username and password are required.' });
    return;
  }

  const clientIp = (request.ip || 'unknown').slice(0, 100);
  const ipKey = `ip:${clientIp}`;
  const userKey = `user:${username}`;

  const [ipCheck, userCheck] = await Promise.all([
    checkLoginLimit(ipKey, LOGIN_MAX_IP_ATTEMPTS),
    checkLoginLimit(userKey, LOGIN_MAX_USER_ATTEMPTS),
  ]);
  if (ipCheck.blocked || userCheck.blocked) {
    const retryAfter = Math.max(ipCheck.retryAfterSeconds, userCheck.retryAfterSeconds);
    void logAuditEvent({ eventType: 'login_rate_limited', actorUsername: username, ipAddress: clientIp });
    response.setHeader('Retry-After', String(retryAfter));
    response.status(429).json({ error: `Too many failed login attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).` });
    return;
  }

  try {
    if (configuredAdmin.username && configuredAdmin.password && username === configuredAdmin.username) {
      let adminResult = await pool.query(`SELECT ${publicUserFields}, password_hash AS "passwordHash", COALESCE(token_version, 1) AS "tokenVersion" FROM app_users WHERE username = $1`, [username]);
      if (!adminResult.rowCount) {
        if (configuredAdmin.email) {
          const legacyAdmin = await pool.query('SELECT id FROM app_users WHERE email = $1', [configuredAdmin.email]);
          if (legacyAdmin.rowCount) {
            await pool.query('UPDATE app_users SET username = $1, role = \'superadmin\' WHERE email = $2', [configuredAdmin.username, configuredAdmin.email]);
          } else {
            const passwordHash = await bcrypt.hash(configuredAdmin.password, 12);
            await pool.query(
              `INSERT INTO app_users (id, name, username, email, role, status, department, password_hash, must_change_password)
               VALUES ('superadmin', 'System Superadmin', $1, $2, 'superadmin', 'active', 'Administration', $3, FALSE)`,
              [configuredAdmin.username, configuredAdmin.email, passwordHash],
            );
          }
        } else {
          const passwordHash = await bcrypt.hash(configuredAdmin.password, 12);
          await pool.query(
            `INSERT INTO app_users (id, name, username, email, role, status, department, password_hash, must_change_password)
             VALUES ('superadmin', 'System Superadmin', $1, NULL, 'superadmin', 'active', 'Administration', $2, FALSE)`,
            [configuredAdmin.username, passwordHash],
          );
        }
        adminResult = await pool.query(`SELECT ${publicUserFields}, password_hash AS "passwordHash", COALESCE(token_version, 1) AS "tokenVersion" FROM app_users WHERE username = $1`, [username]);
      }
      await pool.query(`UPDATE app_users SET role = 'superadmin' WHERE username = $1`, [configuredAdmin.username]);
    }

    const result = await pool.query(`SELECT ${publicUserFields}, password_hash AS "passwordHash", COALESCE(token_version, 1) AS "tokenVersion" FROM app_users WHERE username = $1`, [username]);
    const account = result.rows[0];
    if (!account || !(await bcrypt.compare(password, account.passwordHash))) {
      await Promise.all([
        recordFailedLogin(ipKey),
        recordFailedLogin(userKey),
        logAuditEvent({ eventType: 'login_failed', actorUsername: username, ipAddress: clientIp }),
      ]);
      response.status(401).json({ error: 'Invalid username or password.' });
      return;
    }
    if (account.status !== 'active') {
      await Promise.all([
        recordFailedLogin(ipKey),
        logAuditEvent({ eventType: 'login_inactive_blocked', actorId: account.id, actorUsername: username, ipAddress: clientIp }),
      ]);
      response.status(403).json({ error: 'This account is inactive. Contact an administrator.' });
      return;
    }
    await Promise.all([
      pool.query('UPDATE app_users SET last_login = NOW() WHERE id = $1', [account.id]),
      clearLoginAttempts(userKey),
      logAuditEvent({ eventType: 'login_success', actorId: account.id, actorUsername: username, ipAddress: clientIp }),
    ]);
    const token = createToken(account);
    const remember = Boolean(request.body?.remember);
    setSessionCookie(response, token, remember);
    delete account.passwordHash;
    delete account.tokenVersion;
    response.json({ user: account });
  } catch (error) {
    console.error('Failed to authenticate account', error);
    response.status(500).json({ error: 'Unable to authenticate. Check that the API and database are running.' });
  }
});

app.post('/api/auth/change-password', async (request, response) => {
  const userId = String(request.body?.userId || '');
  const currentPassword = String(request.body?.currentPassword || '');
  const newPassword = String(request.body?.newPassword || '');
  const authenticatedUser = response.locals.authenticatedUser as { id: string; role: string };
  if (!authenticatedUser || authenticatedUser.id !== userId) {
    response.status(401).json({ error: 'Authentication is required.' });
    return;
  }
  if (!userId || !currentPassword || !newPassword) {
    response.status(400).json({ error: 'Current and new passwords are required.' });
    return;
  }
  if (newPassword.length < 8) {
    response.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }
  try {
    const result = await pool.query('SELECT password_hash, role FROM app_users WHERE id = $1', [userId]);
    const account = result.rows[0];
    if (!account || !(await bcrypt.compare(currentPassword, account.password_hash))) {
      response.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    const updated = await pool.query(
      'UPDATE app_users SET password_hash = $1, must_change_password = FALSE, token_version = COALESCE(token_version, 1) + 1 WHERE id = $2 RETURNING token_version AS "tokenVersion"',
      [passwordHash, userId],
    );
    const newToken = createToken({ id: userId, role: account.role, tokenVersion: updated.rows[0]?.tokenVersion ?? 2 });
    setSessionCookie(response, newToken, true);
    void logAuditEvent({ eventType: 'password_changed', actorId: userId, ipAddress: request.ip });
    response.json({ changed: true });
  } catch (error) {
    console.error('Failed to change password', error);
    response.status(500).json({ error: 'Failed to change password.' });
  }
});

app.get('/api/users', async (_request, response) => {
  const authenticatedUser = response.locals.authenticatedUser as { role: string };
  if (authenticatedUser.role !== 'superadmin') {
    response.status(403).json({ error: 'Only a Superadmin can manage user passwords.' });
    return;
  }
  try {
    const result = await pool.query(
      `SELECT ${publicUserFields}
       FROM app_users
       WHERE role IN ('admin', 'user')
       ORDER BY name ASC`,
    );
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to load user accounts', error);
    response.status(500).json({ error: 'Unable to load user accounts.' });
  }
});

app.post('/api/users/:id/reset-password', async (request, response) => {
  const authenticatedUser = response.locals.authenticatedUser as { id: string; role: string };
  const temporaryPassword = String(request.body?.temporaryPassword || '');
  if (authenticatedUser.role !== 'superadmin') {
    response.status(403).json({ error: 'Only a Superadmin can reset user passwords.' });
    return;
  }
  if (temporaryPassword.length < 8) {
    response.status(400).json({ error: 'The temporary password must be at least 8 characters.' });
    return;
  }
  try {
    const target = await pool.query('SELECT id, role FROM app_users WHERE id = $1', [request.params.id]);
    if (!target.rowCount) {
      response.status(404).json({ error: 'User account not found.' });
      return;
    }
    if (target.rows[0].role === 'superadmin' || target.rows[0].id === authenticatedUser.id) {
      response.status(403).json({ error: 'Superadmin passwords cannot be reset through user management.' });
      return;
    }
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    await pool.query(
      'UPDATE app_users SET password_hash = $1, must_change_password = TRUE, token_version = COALESCE(token_version, 1) + 1 WHERE id = $2',
      [passwordHash, request.params.id],
    );
    void logAuditEvent({ eventType: 'password_reset', actorId: authenticatedUser.id, ipAddress: request.ip, targetId: request.params.id });
    response.json({ reset: true, mustChangePassword: true });
  } catch (error) {
    console.error('Failed to reset user password', error);
    response.status(500).json({ error: 'Unable to reset the user password.' });
  }
});

app.get('/api/audit-logs', async (_request, response) => {
  const authenticatedUser = response.locals.authenticatedUser as { role: string };
  if (authenticatedUser.role !== 'superadmin') {
    response.status(403).json({ error: 'Only a Superadmin can view security audit logs.' });
    return;
  }
  try {
    const result = await pool.query(
      `SELECT id, event_type AS "eventType", actor_id AS "actorId", actor_username AS "actorUsername",
              ip_address AS "ipAddress", target_id AS "targetId", details, created_at AS "createdAt"
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT 100`,
    );
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to load audit logs', error);
    response.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

app.get('/api/moodle/status', async (_request, response) => {
  if (!getMoodleConfig()) {
    response.json({ configured: false, connected: false });
    return;
  }

  try {
    const courses = await callMoodle<unknown[]>('core_course_get_courses');
    response.json({ configured: true, connected: true, courseCount: courses.length });
  } catch (error) {
    console.error('Moodle connection failed', error);
    response.status(502).json({ configured: true, connected: false, error: 'Unable to connect to Moodle.' });
  }
});

app.get('/api/moodle/courses', async (_request, response) => {
  try {
    const courses = await callMoodle<unknown[]>('core_course_get_courses');
    response.json(courses);
  } catch (error) {
    console.error('Failed to load Moodle courses', error);
    response.status(502).json({ error: 'Unable to load Moodle courses.' });
  }
});

app.get('/api/moodle/online-users', async (_request, response) => {
  const onlineWindowMinutes = 5;
  const now = Math.floor(Date.now() / 1000);
  const onlineSince = now - onlineWindowMinutes * 60;
  const last7DaysSince = now - 7 * 24 * 60 * 60;
  try {
    try {
      const users = await callMoodle<Array<{ lastaccess?: number }>>('core_user_get_users', {
        'criteria[0][key]': 'username',
        'criteria[0][value]': '%',
        limitfrom: '0',
        limitnumber: '10000',
      });
      const onlineUsers = users.filter((user) => Number(user.lastaccess) >= onlineSince);
      const last7DaysUsers = users.filter((user) => Number(user.lastaccess) >= last7DaysSince);
      response.json({ count: onlineUsers.length, last7DaysCount: last7DaysUsers.length, onlineWindowMinutes, approximate: true, source: 'all-users' });
      return;
    } catch (userListError) {
      const courses = await callMoodle<Array<{ id: number }>>('core_course_get_courses');
      const courseIds = courses.map((course) => course.id).filter((id) => Number.isSafeInteger(id) && id > 1);
      const usersById = new Map<number, { lastaccess?: number }>();
      let nextCourse = 0;
      const worker = async () => {
        while (nextCourse < courseIds.length) {
          const courseId = courseIds[nextCourse++];
          const users = await callMoodle<Array<{ id: number; lastaccess?: number }>>('core_enrol_get_enrolled_users', { courseid: String(courseId) });
          users.forEach((user) => usersById.set(user.id, user));
        }
      };
      await Promise.all(Array.from({ length: Math.min(5, courseIds.length) }, () => worker()));
      const uniqueUsers = [...usersById.values()];
      const onlineUsers = uniqueUsers.filter((user) => Number(user.lastaccess) >= onlineSince);
      const last7DaysUsers = uniqueUsers.filter((user) => Number(user.lastaccess) >= last7DaysSince);
      response.json({ count: onlineUsers.length, last7DaysCount: last7DaysUsers.length, onlineWindowMinutes, approximate: true, source: 'enrolled-users' });
      return;
    }
  } catch (error) {
    console.error('Failed to load Moodle online users', error);
    const message = error instanceof MoodleApiError && error.code === 'permission'
      ? 'The Moodle token does not have permission to read users.'
      : 'Unable to load Moodle online users.';
    response.status(502).json({ error: message });
  }
});

app.post('/api/moodle/enrollment-status', async (request, response) => {
  const emails: unknown[] = Array.isArray(request.body?.emails) ? request.body.emails : [];
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (emails.length > 1000 || emails.some((email) => typeof email !== 'string' || email.length > 254 || !emailPattern.test(email))) {
    response.status(400).json({ error: 'The email filter is invalid or too large.' });
    return;
  }

  const validatedEmails = emails as string[];
  const requestedEmails = new Set(validatedEmails.map((email) => email.trim().toLowerCase()));
  if (requestedEmails.size === 0) {
    response.json({ enrolledEmails: [] });
    return;
  }

  try {
    const courses = await callMoodle<Array<{ id: number }>>('core_course_get_courses');
    const courseIds = courses.map((course) => course.id).filter((id) => Number.isSafeInteger(id) && id > 1);
    const enrolledEmails = new Set<string>();
    let nextCourse = 0;
    const worker = async () => {
      while (nextCourse < courseIds.length && enrolledEmails.size < requestedEmails.size) {
        const courseId = courseIds[nextCourse++];
        const users = await callMoodle<Array<{ email?: string }>>('core_enrol_get_enrolled_users', { courseid: String(courseId) });
        users.forEach((user) => {
          const email = String(user.email || '').trim().toLowerCase();
          if (requestedEmails.has(email)) enrolledEmails.add(email);
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, courseIds.length) }, () => worker()));
    response.json({ enrolledEmails: [...enrolledEmails] });
  } catch (error) {
    console.error('Failed to synchronize Moodle enrollments', error);
    const message = error instanceof MoodleApiError && error.code === 'permission'
      ? 'The Moodle token does not have permission to read enrollments.'
      : 'Unable to synchronize Moodle enrollments.';
    response.status(502).json({ error: message });
  }
});

app.post('/api/moodle/scorm-completions', async (request, response) => {
  const parsedCourseId = Number(request.body?.courseId);
  const quizName = typeof request.body?.quizName === 'string' ? request.body.quizName.trim() : '';
  const emails: unknown[] = Array.isArray(request.body?.emails) ? request.body.emails : [];
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!Number.isSafeInteger(parsedCourseId) || parsedCourseId <= 0 || !quizName || quizName.length > 200) {
    response.status(400).json({ error: 'A valid courseId and quizName are required.' });
    return;
  }
  if (emails.length === 0 || emails.length > 1000 || emails.some((email) => typeof email !== 'string' || email.length > 254 || !emailPattern.test(email))) {
    response.status(400).json({ error: 'The email filter is invalid or too large.' });
    return;
  }

  const courseId = String(parsedCourseId);
  const requestedEmails = new Set((emails as string[]).map((email) => email.trim().toLowerCase()));
  const compact = (value: unknown) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const extractArray = (value: unknown, keys: string[]) => {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== 'object') return [];
    for (const key of keys) {
      const candidate = (value as Record<string, unknown>)[key];
      if (Array.isArray(candidate)) return candidate;
    }
    return [];
  };

  try {
    const [scormData, courseContents, enrolledUsers] = await Promise.all([
      callMoodle<unknown>('mod_scorm_get_scorms_by_courses', { 'courseids[0]': courseId }),
      callMoodle<unknown>('core_course_get_contents', { courseid: courseId }),
      callMoodle<Array<{ id: number; email?: string }>>('core_enrol_get_enrolled_users', { courseid: courseId }),
    ]);
    const scorms = extractArray(scormData, ['scorms']);
    const selectedScorm = scorms.find((item) => item && typeof item === 'object' && compact((item as Record<string, unknown>).name || (item as Record<string, unknown>).cmname).includes(compact(quizName)));
    const scormId = selectedScorm && typeof selectedScorm === 'object' ? Number((selectedScorm as Record<string, unknown>).id) : 0;
    const sections = Array.isArray(courseContents) ? courseContents : [];
    const modules = sections.flatMap((section) => section && typeof section === 'object' && Array.isArray((section as Record<string, unknown>).modules)
      ? (section as Record<string, unknown>).modules as unknown[]
      : []);
    const selectedModule = modules.find((module) => {
      if (!module || typeof module !== 'object') return false;
      const item = module as Record<string, unknown>;
      return item.modname === 'scorm' && ((scormId && Number(item.instance) === scormId) || compact(item.name).includes(compact(quizName)));
    }) as Record<string, unknown> | undefined;
    const courseModuleId = Number(selectedModule?.id || (selectedScorm as Record<string, unknown> | undefined)?.coursemodule || (selectedScorm as Record<string, unknown> | undefined)?.cmid);
    if (!courseModuleId) throw new Error(`SCORM activity "${quizName}" was not found in course ${courseId}.`);

    const users = enrolledUsers.filter((user) => requestedEmails.has(String(user.email || '').trim().toLowerCase()));
    const completions: Array<{ userId: number; email: string; state: number; timeCompleted: number }> = [];
    let nextUser = 0;
    const worker = async () => {
      while (nextUser < users.length) {
        const user = users[nextUser++];
        const completionData = await callMoodle<unknown>('core_completion_get_activities_completion_status', { courseid: courseId, userid: String(user.id) });
        const statuses = extractArray(completionData, ['statuses']);
        const status = statuses.find((item) => item && typeof item === 'object' && Number((item as Record<string, unknown>).cmid) === courseModuleId) as Record<string, unknown> | undefined;
        const state = Number(status?.state || 0);
        const timeCompleted = Number(status?.timecompleted || status?.timeCompleted || 0);
        if (state > 0 && timeCompleted > 0) {
          completions.push({ userId: user.id, email: String(user.email || '').trim().toLowerCase(), state, timeCompleted });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, users.length) }, () => worker()));
    response.json({ courseId: parsedCourseId, courseModuleId, completions });
  } catch (error) {
    console.error('Failed to load Moodle SCORM completion dates', error);
    const message = error instanceof MoodleApiError && error.code === 'permission'
      ? 'The Moodle token does not have permission to read activity completion dates.'
      : error instanceof Error && error.message.startsWith('SCORM activity')
        ? error.message
        : 'Unable to load Moodle activity completion dates.';
    response.status(502).json({ error: message });
  }
});

app.get('/api/moodle/grades', async (request, response) => {
  const parsedCourseId = Number(request.query.courseId);
  if (!Number.isSafeInteger(parsedCourseId) || parsedCourseId <= 0) {
    response.status(400).json({ error: 'courseId must be a positive integer.' });
    return;
  }
  const courseId = String(parsedCourseId);

  try {
    const [courses, users, gradeData] = await Promise.all([
      callMoodle<Array<{ id: number; fullname: string }>>('core_course_get_courses'),
      callMoodle<Array<{ id: number; fullname: string; email?: string }>>('core_enrol_get_enrolled_users', { courseid: courseId }),
      callMoodle<{ usergrades?: Array<{ userid: number; gradeitems?: Array<{ itemname?: string; gradeformatted?: string; grademin?: number; grademax?: number; gradedatesubmitted?: number; gradedategraded?: number }> }> }>('gradereport_user_get_grade_items', { courseid: courseId }),
    ]);
    const usersById = new Map(users.map((user) => [user.id, user]));
    const course = courses.find((item) => String(item.id) === courseId);
    const grades = (gradeData.usergrades || []).flatMap((userGrade) => {
      const user = usersById.get(userGrade.userid);
      return (userGrade.gradeitems || []).map((item, index) => ({
        id: `${courseId}-${userGrade.userid}-${index}`,
        studentId: userGrade.userid,
        name: user?.fullname || `Moodle user ${userGrade.userid}`,
        email: user?.email || '',
        courseId: Number(courseId),
        courseName: course?.fullname || `Course ${courseId}`,
        gradeItem: item.itemname || 'Course grade',
        grade: item.gradeformatted || '-',
        minimum: item.grademin ?? 0,
        maximum: item.grademax ?? 100,
        gradeDateSubmitted: item.gradedatesubmitted || 0,
        gradeDateGraded: item.gradedategraded || 0,
      }));
    });
    response.json(grades);
  } catch (error) {
    console.error('Failed to load Moodle grades', error);
    const message = error instanceof MoodleApiError
      ? {
          configuration: 'Moodle is not configured correctly.',
          timeout: 'Moodle took too long to return the grade report. Try again.',
          permission: 'The Moodle token does not have permission to read grades.',
          http: 'Unable to connect to Moodle.',
          response: 'Moodle could not return the requested grade report.',
        }[error.code]
      : 'Unable to load Moodle grades.';
    response.status(502).json({ error: message });
  }
});

app.post('/api/moodle/scorm-interactions', async (request, response) => {
  const parsedCourseId = Number(request.body?.courseId);
  const parsedScormId = request.body?.scormId == null ? null : Number(request.body.scormId);
  const quizName = typeof request.body?.quizName === 'string' ? request.body.quizName.trim() : '';
  const emails: unknown[] = Array.isArray(request.body?.emails) ? request.body.emails : [];
  if (!Number.isSafeInteger(parsedCourseId) || parsedCourseId <= 0) {
    response.status(400).json({ error: 'courseId must be a positive integer.' });
    return;
  }
  if (parsedScormId !== null && (!Number.isSafeInteger(parsedScormId) || parsedScormId <= 0)) {
    response.status(400).json({ error: 'scormId must be a positive integer.' });
    return;
  }
  if (!parsedScormId && (!quizName || quizName.length > 200)) {
    response.status(400).json({ error: 'A valid scormId or quizName is required.' });
    return;
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (emails.length === 0 || emails.length > 1000 || emails.some((email) => typeof email !== 'string' || email.length > 254 || !emailPattern.test(email))) {
    response.status(400).json({ error: 'The email filter is invalid or too large.' });
    return;
  }
  const validatedEmails = emails as string[];
  const courseId = String(parsedCourseId);
  const scormId = parsedScormId === null ? '' : String(parsedScormId);
  const requestedEmails = new Set(validatedEmails.map((email) => email.trim().toLowerCase()).filter(Boolean));

  try {
    let courseScorms: unknown = [];
    try {
      courseScorms = await callMoodle<unknown>('mod_scorm_get_scorms_by_courses', { 'courseids[0]': courseId });
    } catch (discoveryError) {
      if (scormId) throw discoveryError;
      const courseContents = await callMoodle<unknown>('core_course_get_contents', { courseid: courseId });
      const sections = Array.isArray(courseContents) ? courseContents : [];
      courseScorms = sections.flatMap((section) => {
        if (!section || typeof section !== 'object') return [];
        const modules = (section as Record<string, unknown>).modules;
        if (!Array.isArray(modules)) return [];
        return modules.filter((module) => module && typeof module === 'object' && (module as Record<string, unknown>).modname === 'scorm').map((module) => {
          const item = module as Record<string, unknown>;
          return { id: item.instance, name: item.name, cmid: item.id };
        });
      });
    }
    const enrolledUsers = await callMoodle<Array<{ id: number; fullname: string; email?: string }>>('core_enrol_get_enrolled_users', { courseid: courseId });
    const users = enrolledUsers.filter((user) => requestedEmails.has(String(user.email || '').trim().toLowerCase()));
    if (users.length === 0) throw new Error('No Moodle users matched the contact email addresses.');

    const extractArray = (value: unknown, keys: string[]) => {
      if (Array.isArray(value)) return value;
      if (!value || typeof value !== 'object') return [];
      for (const key of keys) {
        const candidate = (value as Record<string, unknown>)[key];
        if (Array.isArray(candidate)) return candidate;
      }
      return [];
    };
    const scorms = extractArray(courseScorms, ['scorms']);
    const selectedScorm = scormId
      ? scorms.find((item) => item && typeof item === 'object' && String((item as Record<string, unknown>).id) === scormId)
      : scorms.find((item) => item && typeof item === 'object' && String((item as Record<string, unknown>).name || (item as Record<string, unknown>).cmname || '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(quizName.toLowerCase().replace(/[^a-z0-9]/g, '')));
    const resolvedScormId = scormId || (selectedScorm && typeof selectedScorm === 'object' ? String((selectedScorm as Record<string, unknown>).id || '') : '');
    if (!resolvedScormId) throw new Error(`SCORM activity "${quizName || scormId}" was not found in course ${courseId}.`);
    const scoData = await callMoodle<unknown>('mod_scorm_get_scorm_scoes', { scormid: resolvedScormId });
    const scoes = extractArray(scoData, ['scoes']);
    const interactions: Array<Record<string, unknown>> = [];

    const attemptCounts: Array<{ user: (typeof users)[number]; attemptCount: number }> = new Array(users.length);
    let nextUser = 0;
    const attemptWorker = async () => {
      while (nextUser < users.length) {
        const userIndex = nextUser++;
        const user = users[userIndex];
        const attemptData = await callMoodle<unknown>('mod_scorm_get_scorm_attempt_count', { scormid: resolvedScormId, userid: String(user.id) });
        const attemptCount = typeof attemptData === 'number'
          ? attemptData
          : Number((attemptData as Record<string, unknown> | null)?.attemptscount || (attemptData as Record<string, unknown> | null)?.attempts || 0);
        attemptCounts[userIndex] = { user, attemptCount: Number.isSafeInteger(attemptCount) && attemptCount > 0 ? attemptCount : 0 };
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, users.length) }, () => attemptWorker()));
    const jobs = attemptCounts.flatMap(({ user, attemptCount }) => Array.from({ length: attemptCount }, (_, index) => ({ user, attempt: index + 1 })).flatMap(({ user: attemptUser, attempt }) => scoes.flatMap((sco) => {
      if (!sco || typeof sco !== 'object') return [];
      const scoRecord = sco as Record<string, unknown>;
      const scoId = scoRecord.id ?? scoRecord.scoid;
      return scoId == null ? [] : [{ user: attemptUser, attempt, scoId }];
    })));
    if (jobs.length > 25_000) throw new Error('The requested Moodle synchronization is too large.');
    let nextJob = 0;
    const worker = async () => {
      while (nextJob < jobs.length) {
        const job = jobs[nextJob++];
        const trackData = await callMoodle<unknown>('mod_scorm_get_scorm_sco_tracks', { scoid: String(job.scoId), userid: String(job.user.id), attempt: String(job.attempt) });
        const trackDataRows = extractArray(trackData, ['tracks', 'data']);
        const nestedTrackData = trackData && typeof trackData === 'object' ? (trackData as Record<string, unknown>).data : undefined;
        const tracks = trackDataRows.length ? trackDataRows : extractArray(nestedTrackData, ['tracks']);
        tracks.forEach((track) => interactions.push({
          courseId: Number(courseId),
          scormId: Number(resolvedScormId),
          userId: job.user.id,
          userName: job.user.fullname,
          userEmail: job.user.email || '',
          attempt: job.attempt,
          scoId: job.scoId,
          ...(track && typeof track === 'object' ? track : { value: track }),
        }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, jobs.length) }, () => worker()));

    response.json({ courseId: Number(courseId), scormId: Number(resolvedScormId), scorms, scoes, interactions });
  } catch (error) {
    console.error('Failed to load Moodle SCORM interactions', error);
    response.status(502).json({ error: 'Unable to load Moodle SCORM interactions.' });
  }
});

app.get('/api/records', async (_request, response) => {
  try {
    const result = await pool.query(`
      SELECT id, sku, name, category, price, stock, status, priority, customer, email,
             tags, notes, custom_fields AS "customFields", created_at AS "createdAt", updated_at AS "updatedAt"
      FROM contact_records
      ORDER BY updated_at DESC
    `);
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to read records', error);
    response.status(500).json({ error: 'Failed to read records.' });
  }
});

app.get('/api/batches', async (_request, response) => {
  try {
    const result = await pool.query(`
            SELECT id, name, description, owner, updated_at AS "updatedAt", year, accent, records,
              hidden_columns AS "hiddenColumns", groups
      FROM contact_batches
      ORDER BY COALESCE(year, EXTRACT(YEAR FROM NOW())::int) DESC, updated_at DESC
    `);
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to read batches', error);
    response.status(500).json({ error: 'Failed to read batches.' });
  }
});

const validateContactBatchPayload = (batch: unknown, batchId: string): string | null => {
  if (!batch || typeof batch !== 'object' || Array.isArray(batch)) return 'Request body must include a valid batch object.';
  if (!batchId || batchId.length > 120) return 'Batch ID is invalid or too long.';
  const b = batch as Record<string, unknown>;
  if (typeof b.name === 'string' && b.name.length > 300) return 'Batch name is too long.';
  if (typeof b.description === 'string' && b.description.length > 2000) return 'Batch description is too long.';
  if (b.records !== undefined && (!Array.isArray(b.records) || b.records.length > 5000)) return 'Batch records must be an array of at most 5,000 items.';
  if (b.groups !== undefined && (!Array.isArray(b.groups) || b.groups.length > 200)) return 'Batch groups must be an array of at most 200 items.';
  if (b.hiddenColumns !== undefined && (!Array.isArray(b.hiddenColumns) || b.hiddenColumns.length > 100)) return 'hiddenColumns must be an array of at most 100 items.';
  return null;
};

app.put('/api/batches/:id', async (request, response) => {
  const batch = request.body?.batch;
  const batchId = request.params.id;
  const validationError = validateContactBatchPayload(batch, batchId);
  if (validationError) {
    response.status(400).json({ error: validationError });
    return;
  }
  const batchYear = Number.isInteger(Number(batch.year)) ? Number(batch.year) : null;
  try {
    await pool.query(
      `INSERT INTO contact_batches (id, name, description, owner, updated_at, year, accent, records, hidden_columns, groups)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         owner = EXCLUDED.owner,
         updated_at = EXCLUDED.updated_at,
         year = COALESCE(EXCLUDED.year, contact_batches.year),
         accent = EXCLUDED.accent,
         records = EXCLUDED.records,
         hidden_columns = EXCLUDED.hidden_columns,
         groups = EXCLUDED.groups`,
      [
        batchId,
        batch.name || '',
        batch.description || '',
        batch.owner || '',
        batch.updatedAt || new Date().toISOString(),
        batchYear,
        batch.accent || 'indigo',
        JSON.stringify(batch.records || []),
        JSON.stringify(batch.hiddenColumns || []),
        JSON.stringify(batch.groups || []),
      ],
    );
    response.json({ saved: true, id: batchId });
  } catch (error) {
    console.error('Failed to save batch', error);
    response.status(500).json({ error: 'Failed to save batch.' });
  }
});

app.put('/api/batches', async (request, response) => {
  const batches = request.body?.batches;
  if (!Array.isArray(batches) || batches.length > 100) {
    response.status(400).json({ error: 'Request body must include a batches array (max 100 batches).' });
    return;
  }
  for (const batch of batches) {
    const validationError = validateContactBatchPayload(batch, typeof batch?.id === 'string' ? batch.id : '');
    if (validationError) {
      response.status(400).json({ error: validationError });
      return;
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const batch of batches) {
      const batchYear = Number.isInteger(Number(batch.year)) ? Number(batch.year) : null;
      await client.query(
        `INSERT INTO contact_batches (id, name, description, owner, updated_at, year, accent, records, hidden_columns, groups)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           owner = EXCLUDED.owner,
           updated_at = EXCLUDED.updated_at,
           year = COALESCE(EXCLUDED.year, contact_batches.year),
           accent = EXCLUDED.accent,
           records = EXCLUDED.records,
           hidden_columns = EXCLUDED.hidden_columns,
           groups = EXCLUDED.groups`,
        [batch.id, batch.name, batch.description, batch.owner, batch.updatedAt, batchYear, batch.accent, JSON.stringify(batch.records || []), JSON.stringify(batch.hiddenColumns || []), JSON.stringify(batch.groups || [])],
      );
    }
    await client.query('COMMIT');
    response.json({ saved: batches.length });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Failed to save batches', error);
    response.status(500).json({ error: 'Failed to save batches.' });
  } finally {
    client.release();
  }
});

app.delete('/api/batches/:id', async (request, response) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM score_batches WHERE source_contact_batch_id = $1', [request.params.id]);
    await client.query('DELETE FROM quiz_batches WHERE source_contact_batch_id = $1', [request.params.id]);
    await client.query('DELETE FROM statistics_batches WHERE source_contact_batch_id = $1', [request.params.id]);
    const result = await client.query('DELETE FROM contact_batches WHERE id = $1', [request.params.id]);
    await client.query('COMMIT');
    if (!result.rowCount) {
      response.status(404).json({ error: 'Contact batch not found.' });
      return;
    }
    const actor = response.locals.authenticatedUser as { id?: string } | undefined;
    void logAuditEvent({ eventType: 'batch_deleted', actorId: actor?.id, ipAddress: request.ip, targetId: request.params.id });
    response.status(204).send();
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Failed to delete contact batch and linked results', error);
    response.status(500).json({ error: 'Failed to delete contact batch and linked results.' });
  } finally {
    client.release();
  }
});

app.get('/api/score-batches', async (_request, response) => {
  try {
    const result = await pool.query(`
      SELECT id, name, description, source_contact_batch_id AS "sourceContactBatchId", scores,
        deadlines, completion_dates AS "completionDates", updated_at AS "updatedAt", year
      FROM score_batches ORDER BY COALESCE(year, EXTRACT(YEAR FROM NOW())::int) DESC, updated_at DESC
    `);
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to read score batches', error);
    response.status(500).json({ error: 'Failed to read score batches.' });
  }
});

app.post('/api/score-batches', async (request, response) => {
  const batch = request.body?.batch;
  if (!batch?.id || !batch?.sourceContactBatchId) {
    response.status(400).json({ error: 'A score batch and source contact batch are required.' });
    return;
  }
  const batchYear = Number.isInteger(Number(batch.year)) ? Number(batch.year) : null;
  try {
    await pool.query(
      `INSERT INTO score_batches (id, name, description, source_contact_batch_id, scores, deadlines, completion_dates, updated_at, year)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
       source_contact_batch_id = EXCLUDED.source_contact_batch_id, scores = EXCLUDED.scores,
       deadlines = EXCLUDED.deadlines, completion_dates = EXCLUDED.completion_dates, updated_at = EXCLUDED.updated_at,
       year = COALESCE(EXCLUDED.year, score_batches.year)`,
      [batch.id, batch.name, batch.description, batch.sourceContactBatchId, JSON.stringify(batch.scores || {}), JSON.stringify(batch.deadlines || {}), JSON.stringify(batch.completionDates || {}), batch.updatedAt || new Date().toISOString(), batchYear],
    );
    response.status(201).json({ saved: true });
  } catch (error) {
    console.error('Failed to save score batch', error);
    response.status(500).json({ error: 'Failed to save score batch.' });
  }
});

app.delete('/api/score-batches/:id', async (request, response) => {
  try {
    await pool.query('DELETE FROM score_batches WHERE id = $1', [request.params.id]);
    response.status(204).send();
  } catch (error) {
    console.error('Failed to delete score batch', error);
    response.status(500).json({ error: 'Failed to delete score batch.' });
  }
});

app.get('/api/statistics-batches', async (_request, response) => {
  try {
    const result = await pool.query(`SELECT id, name, description, source_contact_batch_id AS "sourceContactBatchId", groups, updated_at AS "updatedAt", year FROM statistics_batches ORDER BY COALESCE(year, EXTRACT(YEAR FROM NOW())::int) DESC, updated_at DESC`);
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to read statistics batches', error);
    response.status(500).json({ error: 'Failed to read statistics batches.' });
  }
});

app.post('/api/statistics-batches', async (request, response) => {
  const batch = request.body?.batch;
  if (!batch?.id || !batch?.name || !batch?.sourceContactBatchId) {
    response.status(400).json({ error: 'A statistics batch and source contact batch are required.' });
    return;
  }
  const batchYear = Number.isInteger(Number(batch.year)) ? Number(batch.year) : null;
  try {
    await pool.query(
      `INSERT INTO statistics_batches (id, name, description, source_contact_batch_id, groups, updated_at, year)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
       source_contact_batch_id = EXCLUDED.source_contact_batch_id, groups = EXCLUDED.groups, updated_at = EXCLUDED.updated_at,
       year = COALESCE(EXCLUDED.year, statistics_batches.year)`,
      [batch.id, batch.name, batch.description, batch.sourceContactBatchId, JSON.stringify(batch.groups || []), batch.updatedAt || new Date().toISOString(), batchYear],
    );
    response.status(201).json({ saved: true });
  } catch (error) {
    console.error('Failed to save statistics batch', error);
    response.status(500).json({ error: 'Failed to save statistics batch.' });
  }
});

app.delete('/api/statistics-batches/:id', async (request, response) => {
  try {
    await pool.query('DELETE FROM statistics_batches WHERE id = $1', [request.params.id]);
    response.status(204).send();
  } catch (error) {
    console.error('Failed to delete statistics batch', error);
    response.status(500).json({ error: 'Failed to delete statistics batch.' });
  }
});

app.get('/api/quiz-batches', async (_request, response) => {
  try {
    const result = await pool.query(`SELECT id, name, description, source_contact_batch_id AS "sourceContactBatchId", results, updated_at AS "updatedAt", year FROM quiz_batches ORDER BY COALESCE(year, EXTRACT(YEAR FROM NOW())::int) DESC, updated_at DESC`);
    response.json(result.rows);
  } catch (error) {
    console.error('Failed to read quiz batches', error);
    response.status(500).json({ error: 'Failed to read quiz batches.' });
  }
});

app.post('/api/quiz-batches', async (request, response) => {
  const batch = request.body?.batch;
  if (!batch?.id || !batch?.name) {
    response.status(400).json({ error: 'A quiz results batch name is required.' });
    return;
  }
  const batchYear = Number.isInteger(Number(batch.year)) ? Number(batch.year) : null;
  try {
    const result = await pool.query(
      `INSERT INTO quiz_batches (id, name, description, source_contact_batch_id, results, updated_at, year)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description,
       source_contact_batch_id = EXCLUDED.source_contact_batch_id, results = EXCLUDED.results, updated_at = EXCLUDED.updated_at,
       year = COALESCE(EXCLUDED.year, quiz_batches.year)
       RETURNING id, name, description, source_contact_batch_id AS "sourceContactBatchId", results, updated_at AS "updatedAt", year`,
      [batch.id, batch.name, batch.description, batch.sourceContactBatchId, JSON.stringify(batch.results || {}), batch.updatedAt || new Date().toISOString(), batchYear],
    );
    response.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Failed to save quiz batch', error);
    response.status(500).json({ error: 'Failed to save quiz batch.' });
  }
});

app.delete('/api/quiz-batches/:id', async (request, response) => {
  try {
    await pool.query('DELETE FROM quiz_batches WHERE id = $1', [request.params.id]);
    response.status(204).send();
  } catch (error) {
    console.error('Failed to delete quiz batch', error);
    response.status(500).json({ error: 'Failed to delete quiz batch.' });
  }
});

app.post('/api/records/import', async (request, response) => {
  const records = request.body?.records;
  if (!Array.isArray(records)) {
    response.status(400).json({ error: 'Request body must include a records array.' });
    return;
  }
  if (records.length > 1000) {
    response.status(400).json({ error: 'A single import request can contain at most 1,000 records. Please chunk larger imports.' });
    return;
  }
  if (records.length === 0) {
    response.status(201).json({ imported: 0 });
    return;
  }
  for (const record of records) {
    if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id.trim() || record.id.length > 120) {
      response.status(400).json({ error: 'Each imported record must be an object with a valid id.' });
      return;
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const CHUNK_SIZE = 200;
    const nowIso = new Date().toISOString();
    for (let offset = 0; offset < records.length; offset += CHUNK_SIZE) {
      const slice = records.slice(offset, offset + CHUNK_SIZE);
      const values: unknown[] = [];
      const placeholders = slice.map((record, index) => {
        const base = index * 15;
        values.push(
          record.id,
          record.sku || record.id,
          record.name || 'Imported Record',
          record.category || 'Software',
          Number(record.price) || 0,
          Number(record.stock) || 0,
          record.status || 'Active',
          record.priority || 'Medium',
          record.customer || '',
          record.email || '',
          JSON.stringify(record.tags || []),
          record.notes || null,
          JSON.stringify(record.customFields || {}),
          record.createdAt || nowIso,
          record.updatedAt || nowIso,
        );
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}::jsonb, $${base + 12}, $${base + 13}::jsonb, $${base + 14}, $${base + 15})`;
      });
      await client.query(
        `INSERT INTO contact_records
          (id, sku, name, category, price, stock, status, priority, customer, email, tags, notes, custom_fields, created_at, updated_at)
         VALUES ${placeholders.join(', ')}
         ON CONFLICT (id) DO UPDATE SET
           sku = EXCLUDED.sku, name = EXCLUDED.name, category = EXCLUDED.category,
           price = EXCLUDED.price, stock = EXCLUDED.stock, status = EXCLUDED.status,
           priority = EXCLUDED.priority, customer = EXCLUDED.customer, email = EXCLUDED.email,
           tags = EXCLUDED.tags, notes = EXCLUDED.notes, custom_fields = EXCLUDED.custom_fields,
           updated_at = EXCLUDED.updated_at`,
        values,
      );
    }
    await client.query('COMMIT');
    const actor = response.locals.authenticatedUser as { id?: string } | undefined;
    void logAuditEvent({ eventType: 'records_imported', actorId: actor?.id, ipAddress: request.ip, details: { count: records.length } });
    response.status(201).json({ imported: records.length });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Failed to import records', error);
    response.status(500).json({ error: 'Failed to import records.' });
  } finally {
    client.release();
  }
});

export { app, initializeDatabase };
export default app;

if (!isVercel) {
  initializeDatabase()
    .then(() => {
      app.listen(port, '0.0.0.0', () => console.log(`API server listening on port ${port}`));
    })
    .catch((error) => {
      console.error('Failed to initialize PostgreSQL database', error);
      process.exit(1);
    });
}
