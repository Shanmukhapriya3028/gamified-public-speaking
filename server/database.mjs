import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_DATABASE_PATH = resolve(fileURLToPath(new URL('../data/speaking.sqlite', import.meta.url)));
const PROJECT_ROOT = dirname(DEFAULT_DATABASE_PATH);

export const BADGE_DEFINITIONS = [
  ['first_steps', 'First Steps', 'Complete your first speaking challenge.', '🎤'],
  ['consistent_3', 'Consistent Speaker', 'Practice on 3 consecutive days.', '🔥'],
  ['dedicated_7', 'Dedicated Speaker', 'Practice on 7 consecutive days.', '📅'],
  ['challenge_champion', 'Challenge Champion', 'Complete 10 speaking challenges.', '🏆'],
  ['confident_speaker', 'Confident Speaker', 'Score 80 or higher in an evaluation.', '✨'],
  ['perfect_performance', 'Perfect Performance', 'Score 95 or higher in an evaluation.', '⭐'],
  ['vocabulary_explorer', 'Vocabulary Explorer', 'Score 85 or higher for vocabulary.', '📚'],
  ['comeback_speaker', 'Comeback Speaker', 'Complete a second speaking challenge.', '💪']
];

export function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* transaction already closed */ }
    throw error;
  }
}

export function levelForXp(xp) {
  let level = 1;
  const threshold = value => value <= 1 ? 0 : 25 * (value - 1) * (value + 2);
  while (xp >= threshold(level + 1)) level++;
  const currentFloor = threshold(level);
  const nextLevelXp = threshold(level + 1);
  return { level, currentFloor, nextLevelXp, progressXp: Math.max(0, xp - currentFloor), progressNeeded: nextLevelXp - currentFloor };
}

export function openDatabase(path = process.env.DATABASE_PATH || DEFAULT_DATABASE_PATH) {
  const resolvedPath = path === ':memory:' ? path : (resolve(path) === path ? path : resolve(PROJECT_ROOT, path));
  if (resolvedPath !== ':memory:') mkdirSync(dirname(resolvedPath), { recursive: true });
  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      total_xp INTEGER NOT NULL DEFAULT 0 CHECK(total_xp >= 0),
      current_level INTEGER NOT NULL DEFAULT 1 CHECK(current_level >= 1),
      challenges_completed INTEGER NOT NULL DEFAULT 0 CHECK(challenges_completed >= 0),
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_streaks (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      current_streak INTEGER NOT NULL DEFAULT 0 CHECK(current_streak >= 0),
      longest_streak INTEGER NOT NULL DEFAULT 0 CHECK(longest_streak >= 0),
      last_practice_date TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_badges (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_id TEXT NOT NULL REFERENCES badges(id),
      awarded_at TEXT NOT NULL,
      attempt_id TEXT REFERENCES challenge_attempts(id),
      PRIMARY KEY(user_id, badge_id)
    );
    CREATE TABLE IF NOT EXISTS recordings (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      audio_hash TEXT NOT NULL,
      challenge_id TEXT NOT NULL,
      challenge_name TEXT NOT NULL,
      challenge_category TEXT NOT NULL,
      prompt TEXT NOT NULL,
      duration_seconds REAL NOT NULL CHECK(duration_seconds > 0),
      transcript TEXT NOT NULL,
      detected_language TEXT NOT NULL,
      expected_language TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      evaluation_status TEXT NOT NULL DEFAULT 'pending' CHECK(evaluation_status IN ('pending','evaluating','completed')),
      created_at TEXT NOT NULL,
      UNIQUE(user_id, audio_hash)
    );
    CREATE TABLE IF NOT EXISTS challenge_attempts (
      id TEXT PRIMARY KEY,
      recording_id TEXT NOT NULL UNIQUE REFERENCES recordings(id),
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      challenge_id TEXT NOT NULL,
      challenge_name TEXT NOT NULL,
      challenge_category TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      duration_seconds REAL NOT NULL,
      transcript TEXT NOT NULL,
      overall_score INTEGER NOT NULL CHECK(overall_score BETWEEN 0 AND 100),
      skill_scores_json TEXT NOT NULL,
      evaluation_json TEXT NOT NULL,
      xp_earned INTEGER NOT NULL CHECK(xp_earned >= 0),
      status TEXT NOT NULL CHECK(status IN ('completed'))
    );
    CREATE INDEX IF NOT EXISTS idx_attempts_user_date ON challenge_attempts(user_id, completed_at DESC);
    CREATE TABLE IF NOT EXISTS xp_transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempt_id TEXT NOT NULL REFERENCES challenge_attempts(id),
      amount INTEGER NOT NULL CHECK(amount > 0),
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, attempt_id, reason)
    );
    CREATE INDEX IF NOT EXISTS idx_xp_user_date ON xp_transactions(user_id, created_at DESC);
  `);
  // Add email without disturbing existing accounts. Legacy records remain
  // sign-in capable by username; new registrations are required to provide it.
  const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map(column => column.name));
  if (!userColumns.has('email')) db.exec('ALTER TABLE users ADD COLUMN email TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(email COLLATE NOCASE) WHERE email IS NOT NULL');
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES(1,?)').run(new Date().toISOString());
  const recordingColumns = new Set(db.prepare('PRAGMA table_info(recordings)').all().map(column => column.name));
  if (!recordingColumns.has('expected_language')) db.exec("ALTER TABLE recordings ADD COLUMN expected_language TEXT NOT NULL DEFAULT 'English'");
  if (!recordingColumns.has('evaluation_status')) db.exec("ALTER TABLE recordings ADD COLUMN evaluation_status TEXT NOT NULL DEFAULT 'pending' CHECK(evaluation_status IN ('pending','evaluating','completed'))");
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES(2,?)').run(new Date().toISOString());
  db.prepare('INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES(3,?)').run(new Date().toISOString());
  db.prepare("UPDATE recordings SET evaluation_status='pending' WHERE evaluation_status='evaluating'").run();
  const insertBadge = db.prepare('INSERT INTO badges(id,name,description,icon) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,icon=excluded.icon');
  for (const badge of BADGE_DEFINITIONS) insertBadge.run(...badge);
  return db;
}

export function listBadges(db, userId, now = new Date()) {
  const earnedRows = db.prepare(`SELECT b.id,b.name,b.description,b.icon,ub.awarded_at AS earnedAt,
    CASE WHEN ub.user_id IS NULL THEN 0 ELSE 1 END AS earned
    FROM badges b LEFT JOIN user_badges ub ON ub.badge_id=b.id AND ub.user_id=? ORDER BY b.rowid`).all(userId)
    .map(badge => ({ ...badge, earned: Boolean(badge.earned) }));
  const counts = db.prepare('SELECT challenges_completed AS challengesCompleted FROM user_profiles WHERE user_id=?').get(userId);
  const streak = db.prepare('SELECT current_streak AS currentStreak,last_practice_date AS lastPracticeDate FROM user_streaks WHERE user_id=?').get(userId);
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)).toISOString().slice(0, 10);
  const activeStreak = streak?.lastPracticeDate && streak.lastPracticeDate < yesterday ? 0 : streak?.currentStreak || 0;
  const measurable = {
    first_steps: [counts?.challengesCompleted || 0, 1],
    consistent_3: [activeStreak, 3],
    dedicated_7: [activeStreak, 7],
    challenge_champion: [counts?.challengesCompleted || 0, 10],
    comeback_speaker: [Math.min(counts?.challengesCompleted || 0, 2), 2]
  };
  return earnedRows.map(badge => {
    const progress = measurable[badge.id];
    return { ...badge, progress: progress ? { current: Math.min(progress[0], progress[1]), required: progress[1] } : null };
  });
}

export function getProgress(db, userId, now = new Date()) {
  const profile = db.prepare(`SELECT u.id,u.username,p.display_name AS displayName,p.total_xp AS totalXp,
    p.current_level AS currentLevel,p.challenges_completed AS challengesCompleted,p.created_at AS createdAt
    FROM users u JOIN user_profiles p ON p.user_id=u.id WHERE u.id=?`).get(userId);
  if (!profile) return null;
  const streak = db.prepare('SELECT current_streak AS currentStreak,longest_streak AS longestStreak,last_practice_date AS lastPracticeDate FROM user_streaks WHERE user_id=?').get(userId)
    || { currentStreak: 0, longestStreak: 0, lastPracticeDate: null };
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)).toISOString().slice(0, 10);
  const currentStreak = streak.lastPracticeDate && streak.lastPracticeDate < yesterday ? 0 : streak.currentStreak;
  const level = levelForXp(profile.totalXp);
  const week = db.prepare(`SELECT substr(completed_at,1,10) AS practiceDate,COUNT(*) AS count
    FROM challenge_attempts WHERE user_id=? AND completed_at>=? GROUP BY substr(completed_at,1,10)`).all(userId, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6)).toISOString());
  const calendar = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6 + index)).toISOString().slice(0, 10);
    return { date, practiced: week.some(row => row.practiceDate === date), count: week.find(row => row.practiceDate === date)?.count || 0 };
  });
  const recentAttempts = db.prepare(`SELECT id,challenge_id AS challengeId,challenge_name AS challengeName,challenge_category AS category,
    completed_at AS completedAt,duration_seconds AS durationSeconds,overall_score AS overallScore,xp_earned AS xpEarned,status
    FROM challenge_attempts WHERE user_id=? ORDER BY completed_at DESC LIMIT 5`).all(userId);
  const recentBadges = db.prepare(`SELECT b.id,b.name,b.description,b.icon,ub.awarded_at AS earnedAt FROM user_badges ub JOIN badges b ON b.id=ub.badge_id WHERE ub.user_id=? ORDER BY ub.awarded_at DESC LIMIT 4`).all(userId);
  return { profile: { ...profile, ...streak, currentStreak, levelProgress: level }, badges: listBadges(db, userId, now), recentBadges, recentAttempts, calendar };
}

export function completeChallenge(db, recording, evaluation, now = new Date(), rules = {}) {
  return transaction(db, () => {
    const existing = db.prepare('SELECT id,overall_score AS overallScore,xp_earned AS xpEarned,evaluation_json AS evaluationJson FROM challenge_attempts WHERE recording_id=?').get(recording.id);
    if (existing) return { alreadyCompleted: true, attemptId: existing.id, overallScore: existing.overallScore, xpEarned: existing.xpEarned, evaluation: JSON.parse(existing.evaluationJson), newlyUnlockedBadges: [] };

    const overallScore = evaluation.overallScore;
    const skillScores = Object.fromEntries(evaluation.criteria.map(skill => [skill.criterion, skill.score]));
    const completedAt = now.toISOString();
    const day = completedAt.slice(0, 10);
    const streak = db.prepare('SELECT current_streak AS currentStreak,longest_streak AS longestStreak,last_practice_date AS lastPracticeDate FROM user_streaks WHERE user_id=?').get(recording.user_id)
      || { currentStreak: 0, longestStreak: 0, lastPracticeDate: null };
    let currentStreak = streak.currentStreak;
    if (streak.lastPracticeDate !== day) {
      const previousDate = new Date(`${day}T00:00:00.000Z`);
      previousDate.setUTCDate(previousDate.getUTCDate() - 1);
      currentStreak = streak.lastPracticeDate === previousDate.toISOString().slice(0, 10) ? streak.currentStreak + 1 : 1;
    }
    const longestStreak = Math.max(streak.longestStreak, currentStreak);
    db.prepare(`INSERT INTO user_streaks(user_id,current_streak,longest_streak,last_practice_date,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET current_streak=excluded.current_streak,longest_streak=excluded.longest_streak,last_practice_date=excluded.last_practice_date,updated_at=excluded.updated_at`)
      .run(recording.user_id, currentStreak, longestStreak, day, completedAt);

    let xp = rules.completionXp ?? 50;
    if (overallScore >= 85) xp += rules.excellentBonusXp ?? 30;
    else if (overallScore >= 70) xp += rules.goodBonusXp ?? 20;
    if (recording.challenge_category === 'daily') xp += rules.dailyBonusXp ?? 20;
    const attemptId = randomUUID();
    const result = { ...evaluation, overallScore };
    db.prepare(`INSERT INTO challenge_attempts(id,recording_id,user_id,challenge_id,challenge_name,challenge_category,completed_at,duration_seconds,transcript,overall_score,skill_scores_json,evaluation_json,xp_earned,status)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'completed')`).run(attemptId, recording.id, recording.user_id, recording.challenge_id, recording.challenge_name, recording.challenge_category, completedAt, recording.duration_seconds, recording.transcript, overallScore, JSON.stringify(skillScores), JSON.stringify(result), xp);
    db.prepare('INSERT INTO xp_transactions(user_id,attempt_id,amount,reason,created_at) VALUES(?,?,?,?,?)').run(recording.user_id, attemptId, xp, overallScore >= 85 ? 'challenge_completed_excellent' : overallScore >= 70 ? 'challenge_completed_good' : 'challenge_completed', completedAt);
    db.prepare("UPDATE recordings SET evaluation_status='completed' WHERE id=? AND user_id=?").run(recording.id, recording.user_id);
    const oldProfile = db.prepare('SELECT total_xp AS totalXp,challenges_completed AS challengesCompleted FROM user_profiles WHERE user_id=?').get(recording.user_id);
    const totalXp = oldProfile.totalXp + xp;
    const nextLevel = levelForXp(totalXp).level;
    db.prepare('UPDATE user_profiles SET total_xp=?,current_level=?,challenges_completed=challenges_completed+1 WHERE user_id=?').run(totalXp, nextLevel, recording.user_id);

    const totalChallenges = oldProfile.challengesCompleted + 1;
    const earned = [];
    const grant = badgeId => {
      const inserted = db.prepare('INSERT OR IGNORE INTO user_badges(user_id,badge_id,awarded_at,attempt_id) VALUES(?,?,?,?)').run(recording.user_id, badgeId, completedAt, attemptId);
      if (inserted.changes) earned.push(db.prepare('SELECT id,name,description,icon,? AS earnedAt FROM badges WHERE id=?').get(completedAt, badgeId));
    };
    if (totalChallenges >= 1) grant('first_steps');
    if (currentStreak >= 3) grant('consistent_3');
    if (currentStreak >= 7) grant('dedicated_7');
    if (totalChallenges >= 10) grant('challenge_champion');
    if (overallScore >= 80) grant('confident_speaker');
    if (overallScore >= 95) grant('perfect_performance');
    if ((skillScores.vocabulary || 0) >= 85) grant('vocabulary_explorer');
    if (totalChallenges >= 2) grant('comeback_speaker');
    return { alreadyCompleted: false, attemptId, overallScore, xpEarned: xp, totalXp, currentLevel: nextLevel, currentStreak, longestStreak, newlyUnlockedBadges: earned };
  });
}

export function createChallengeHistory(db, userId, limit = 50, offset = 0) {
  const attempts = db.prepare(`SELECT id,challenge_id AS challengeId,challenge_name AS challengeName,challenge_category AS category,
    completed_at AS completedAt,duration_seconds AS durationSeconds,transcript,overall_score AS overallScore,
    skill_scores_json AS skillScoresJson,evaluation_json AS evaluationJson,xp_earned AS xpEarned,status
    FROM challenge_attempts WHERE user_id=? ORDER BY completed_at DESC LIMIT ? OFFSET ?`).all(userId, limit, offset);
  return attempts.map(({ skillScoresJson, evaluationJson, ...attempt }) => ({ ...attempt, skillScores: JSON.parse(skillScoresJson), evaluation: JSON.parse(evaluationJson) }));
}

export function getLeaderboard(db, { period = 'all', limit = 50, offset = 0, userId, now = new Date() }) {
  const rows = period === 'weekly'
    ? db.prepare(`SELECT u.id,u.username,p.display_name AS displayName,p.current_level AS currentLevel,s.current_streak AS currentStreak,
        COALESCE(SUM(x.amount),0) AS xp FROM users u JOIN user_profiles p ON p.user_id=u.id
        LEFT JOIN user_streaks s ON s.user_id=u.id LEFT JOIN xp_transactions x ON x.user_id=u.id AND x.created_at>=?
        GROUP BY u.id ORDER BY xp DESC,u.username COLLATE NOCASE ASC LIMIT ? OFFSET ?`)
      .all(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7))).toISOString(), limit, offset)
    : db.prepare(`SELECT u.id,u.username,p.display_name AS displayName,p.current_level AS currentLevel,s.current_streak AS currentStreak,p.total_xp AS xp
        FROM users u JOIN user_profiles p ON p.user_id=u.id LEFT JOIN user_streaks s ON s.user_id=u.id
        ORDER BY p.total_xp DESC,u.username COLLATE NOCASE ASC LIMIT ? OFFSET ?`).all(limit, offset);
  const total = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const userRank = userId ? (period === 'weekly'
    ? db.prepare(`SELECT rank FROM (SELECT u.id,ROW_NUMBER() OVER (ORDER BY COALESCE(SUM(x.amount),0) DESC,u.username COLLATE NOCASE ASC) AS rank
        FROM users u LEFT JOIN xp_transactions x ON x.user_id=u.id AND x.created_at>=? GROUP BY u.id) WHERE id=?`)
      .get(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7))).toISOString(), userId)?.rank || null
    : db.prepare(`SELECT rank FROM (SELECT id,ROW_NUMBER() OVER (ORDER BY total_xp DESC,username COLLATE NOCASE ASC) AS rank FROM users JOIN user_profiles ON users.id=user_profiles.user_id) WHERE id=?`).get(userId)?.rank || null) : null;
  return { period, entries: rows.map((row, index) => ({ ...row, rank: offset + index + 1, currentStreak: row.currentStreak || 0, isCurrentUser: row.id === userId })), total, currentUserRank: userRank };
}
