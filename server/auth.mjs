import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { transaction } from './database.mjs';

const SESSION_DAYS = 30;
const hashToken = token => createHash('sha256').update(token).digest('hex');

export function validateRegistration({ username, displayName, email, password }) {
  const cleanUsername = String(username || '').trim();
  const cleanDisplayName = String(displayName || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) throw Object.assign(new Error('Username must be 3–24 characters and use only letters, numbers, or underscores.'), { statusCode: 400, code: 'INVALID_USERNAME' });
  if (cleanDisplayName.length < 1 || cleanDisplayName.length > 60) throw Object.assign(new Error('Display name must be between 1 and 60 characters.'), { statusCode: 400, code: 'INVALID_DISPLAY_NAME' });
  if (cleanEmail && (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) throw Object.assign(new Error('Enter a valid email address.'), { statusCode: 400, code: 'INVALID_EMAIL' });
  if (typeof password !== 'string' || password.length < 10 || password.length > 128) throw Object.assign(new Error('Password must be between 10 and 128 characters.'), { statusCode: 400, code: 'INVALID_PASSWORD' });
  return { username: cleanUsername, displayName: cleanDisplayName, email: cleanEmail || null, password };
}

export function registerUser(db, input, now = new Date()) {
  const { username, displayName, email, password } = validateRegistration(input);
  const salt = randomBytes(16).toString('hex');
  const passwordHash = scryptSync(password, salt, 64).toString('hex');
  try {
    return transaction(db, () => {
      const result = db.prepare('INSERT INTO users(username,email,password_hash,password_salt,created_at) VALUES(?,?,?,?,?)').run(username, email, passwordHash, salt, now.toISOString());
      const userId = Number(result.lastInsertRowid);
      db.prepare('INSERT INTO user_profiles(user_id,display_name,created_at) VALUES(?,?,?)').run(userId, displayName, now.toISOString());
      return { id: userId, username, email, displayName, createdAt: now.toISOString() };
    });
  } catch (error) {
    if (String(error.message).includes('UNIQUE constraint failed: users.username')) throw Object.assign(new Error('That username is already in use.'), { statusCode: 409, code: 'USERNAME_TAKEN' });
    if (String(error.message).includes('idx_users_email_unique') || String(error.message).includes('users.email')) throw Object.assign(new Error('That email address is already registered.'), { statusCode: 409, code: 'EMAIL_TAKEN' });
    throw error;
  }
}

export function verifyPassword(db, username, password) {
  const identifier = String(username || '').trim();
  const user = db.prepare(`SELECT u.id,u.username,u.password_hash AS passwordHash,u.password_salt AS passwordSalt,
    u.email,p.display_name AS displayName,u.created_at AS createdAt FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.username=? COLLATE NOCASE OR u.email=? COLLATE NOCASE`).get(identifier, identifier);
  // Do a scrypt operation even for unknown usernames to reduce obvious timing differences.
  const salt = user?.passwordSalt || 'speaking-platform-invalid-account-salt';
  const expected = user ? Buffer.from(user.passwordHash, 'hex') : Buffer.alloc(64);
  const actual = scryptSync(typeof password === 'string' ? password : '', salt, 64);
  if (!user || !timingSafeEqual(actual, expected)) throw Object.assign(new Error('Username or password is incorrect.'), { statusCode: 401, code: 'INVALID_CREDENTIALS' });
  return { id: user.id, username: user.username, email: user.email, displayName: user.displayName, createdAt: user.createdAt };
}

export function createSession(db, userId, now = new Date()) {
  const token = randomBytes(32).toString('base64url');
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86400000).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(createdAt);
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(hashToken(token), userId, createdAt, expiresAt);
  return { token, expiresAt };
}

export function readSession(db, token, now = new Date()) {
  if (!token || token.length > 128) return null;
  return db.prepare(`SELECT u.id,u.username,u.email,p.display_name AS displayName,u.created_at AS createdAt
    FROM sessions s JOIN users u ON u.id=s.user_id JOIN user_profiles p ON p.user_id=u.id
    WHERE s.token_hash=? AND s.expires_at>?`).get(hashToken(token), now.toISOString()) || null;
}

export function revokeSession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));
}

export function sessionTokenFromRequest(req) {
  const cookie = req.headers.cookie || '';
  for (const part of cookie.split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === 'speaking_session') return value.join('=');
  }
  return '';
}

export function setSessionCookie(res, token) {
  const parts = [`speaking_session=${token}`, 'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${SESSION_DAYS * 86400}`];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  const parts = ['speaking_session=', 'HttpOnly', 'SameSite=Lax', 'Path=/', 'Max-Age=0'];
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}
