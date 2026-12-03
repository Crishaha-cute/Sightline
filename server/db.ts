import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AuthUser } from '../src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,20}$/;

interface UserRow {
  id: number;
  username: string;
  callsign: string;
  password_hash: string;
  kills: number;
  deaths: number;
  headshots: number;
  wins: number;
  matches_played: number;
  created_at: number;
  last_login_at: number;
}

export interface AuthResult {
  ok: boolean;
  user?: AuthUser;
  token?: string;
  error?: string;
}

export interface MatchStatDelta {
  kills: number;
  deaths: number;
  headshots: number;
  won: boolean;
}

export function sanitizeCallsign(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\x00-\x1f\x7f<>]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 16);
}

export function validateUsername(raw: unknown): { ok: boolean; value: string; error?: string } {
  if (typeof raw !== 'string') {
    return { ok: false, value: '', error: 'Username is required.' };
  }
  const trimmed = raw.trim();
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      ok: false,
      value: '',
      error: 'Username must be 3–20 characters (letters, numbers, _, ., or -).',
    };
  }
  return { ok: true, value: trimmed };
}

export function validatePassword(raw: unknown): { ok: boolean; error?: string } {
  if (typeof raw !== 'string' || raw.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (raw.length > 128) {
    return { ok: false, error: 'Password cannot exceed 128 characters.' };
  }
  return { ok: true };
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const expected = Buffer.from(keyHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    callsign: row.callsign,
    createdAt: row.created_at,
    stats: {
      kills: row.kills,
      deaths: row.deaths,
      headshots: row.headshots,
      wins: row.wins,
      matchesPlayed: row.matches_played,
    },
  };
}

function resolveDbPath(): string {
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured && !configured.includes('\0')) {
    return path.resolve(configured);
  }
  return path.resolve(__dirname, '..', 'data', 'sightline.db');
}

export class SightlineDb {
  private db: Database.Database;
  private stmtFindByUsername: Database.Statement;
  private stmtFindById: Database.Statement;
  private stmtInsertUser: Database.Statement;
  private stmtTouchLogin: Database.Statement;
  private stmtUpdateCallsign: Database.Statement;
  private stmtRecordMatch: Database.Statement;
  private stmtInsertSession: Database.Statement;
  private stmtFindSessionUser: Database.Statement;
  private stmtDeleteSession: Database.Statement;
  private stmtPruneExpiredSessions: Database.Statement;

  constructor(customPath?: string) {
    const dbPath = customPath ? path.resolve(customPath) : resolveDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        callsign TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        kills INTEGER NOT NULL DEFAULT 0,
        deaths INTEGER NOT NULL DEFAULT 0,
        headshots INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        matches_played INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        last_login_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    `);

    this.stmtFindByUsername = this.db.prepare(
      'SELECT * FROM users WHERE username = ? COLLATE NOCASE LIMIT 1',
    );
    this.stmtFindById = this.db.prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    this.stmtInsertUser = this.db.prepare(
      `INSERT INTO users (username, callsign, password_hash, created_at, last_login_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    this.stmtTouchLogin = this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?');
    this.stmtUpdateCallsign = this.db.prepare('UPDATE users SET callsign = ? WHERE id = ?');
    this.stmtRecordMatch = this.db.prepare(
      `UPDATE users
       SET kills = kills + ?,
           deaths = deaths + ?,
           headshots = headshots + ?,
           wins = wins + ?,
           matches_played = matches_played + 1
       WHERE id = ?`,
    );
    this.stmtInsertSession = this.db.prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    );
    this.stmtFindSessionUser = this.db.prepare(
      `SELECT u.*
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`,
    );
    this.stmtDeleteSession = this.db.prepare('DELETE FROM sessions WHERE token_hash = ?');
    this.stmtPruneExpiredSessions = this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?');

    // Prune stale sessions on startup
    this.stmtPruneExpiredSessions.run(Date.now());
  }

  private issueSession(userId: number): string {
    const now = Date.now();
    this.stmtPruneExpiredSessions.run(now);
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    this.stmtInsertSession.run(tokenHash, userId, now, now + SESSION_TTL_MS);
    return rawToken;
  }

  public registerUser(rawUsername: unknown, rawCallsign: unknown, rawPassword: unknown): AuthResult {
    const usernameCheck = validateUsername(rawUsername);
    if (!usernameCheck.ok) {
      return { ok: false, error: usernameCheck.error };
    }
    const passwordCheck = validatePassword(rawPassword);
    if (!passwordCheck.ok) {
      return { ok: false, error: passwordCheck.error };
    }

    const cleanedCallsign = sanitizeCallsign(rawCallsign) || sanitizeCallsign(usernameCheck.value);
    if (cleanedCallsign.length < 2) {
      return { ok: false, error: 'Callsign must be 2–16 characters.' };
    }

    const existing = this.stmtFindByUsername.get(usernameCheck.value) as UserRow | undefined;
    if (existing) {
      return { ok: false, error: 'That username is already registered.' };
    }

    const now = Date.now();
    const passwordHash = hashPassword(rawPassword as string);

    try {
      const info = this.stmtInsertUser.run(
        usernameCheck.value,
        cleanedCallsign,
        passwordHash,
        now,
        now,
      );
      const userId = Number(info.lastInsertRowid);
      const created = this.stmtFindById.get(userId) as UserRow | undefined;
      if (!created) {
        return { ok: false, error: 'Could not create account. Please try again.' };
      }
      const token = this.issueSession(userId);
      return { ok: true, user: toAuthUser(created), token };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return { ok: false, error: 'That username is already registered.' };
      }
      return { ok: false, error: 'Account creation failed. Please try again.' };
    }
  }

  public loginUser(rawUsername: unknown, rawPassword: unknown): AuthResult {
    if (typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
      return { ok: false, error: 'Invalid username or password.' };
    }
    const trimmedUser = rawUsername.trim();
    if (!trimmedUser || rawPassword.length < 1 || rawPassword.length > 128) {
      return { ok: false, error: 'Invalid username or password.' };
    }

    const row = this.stmtFindByUsername.get(trimmedUser) as UserRow | undefined;
    if (!row || !verifyPassword(rawPassword, row.password_hash)) {
      return { ok: false, error: 'Invalid username or password.' };
    }

    const now = Date.now();
    this.stmtTouchLogin.run(now, row.id);
    const token = this.issueSession(row.id);
    return { ok: true, user: toAuthUser({ ...row, last_login_at: now }), token };
  }

  public getUserBySessionToken(rawToken: string): AuthUser | null {
    if (!rawToken || !/^[a-fA-F0-9]{64}$/.test(rawToken)) return null;
    const tokenHash = hashSessionToken(rawToken);
    const row = this.stmtFindSessionUser.get(tokenHash, Date.now()) as UserRow | undefined;
    return row ? toAuthUser(row) : null;
  }

  public revokeSessionToken(rawToken: string): void {
    if (!rawToken || !/^[a-fA-F0-9]{64}$/.test(rawToken)) return;
    const tokenHash = hashSessionToken(rawToken);
    this.stmtDeleteSession.run(tokenHash);
  }

  public updateCallsign(userId: number, rawCallsign: unknown): AuthResult {
    const cleaned = sanitizeCallsign(rawCallsign);
    if (cleaned.length < 2) {
      return { ok: false, error: 'Callsign must be 2–16 characters.' };
    }
    this.stmtUpdateCallsign.run(cleaned, userId);
    const updated = this.stmtFindById.get(userId) as UserRow | undefined;
    if (!updated) {
      return { ok: false, error: 'Account not found.' };
    }
    return { ok: true, user: toAuthUser(updated) };
  }

  public recordMatchStats(userId: number, delta: MatchStatDelta): void {
    const kills = Math.max(0, Math.floor(delta.kills));
    const deaths = Math.max(0, Math.floor(delta.deaths));
    const headshots = Math.max(0, Math.floor(delta.headshots));
    const winInc = delta.won ? 1 : 0;
    this.stmtRecordMatch.run(kills, deaths, headshots, winInc, userId);
  }

  public close(): void {
    this.db.close();
  }
}
