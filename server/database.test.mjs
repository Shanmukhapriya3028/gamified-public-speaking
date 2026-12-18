import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDatabase, levelForXp, completeChallenge, getProgress, createChallengeHistory, getLeaderboard } from './database.mjs';
import { registerUser } from './auth.mjs';

function evaluation(score = 80, vocabulary = 86) {
  const criteria = ['fluency', 'grammar', 'vocabulary', 'speaking_pace', 'filler_words', 'content_relevance', 'response_structure']
    .map(criterion => ({ criterion, score: criterion === 'vocabulary' ? vocabulary : score, explanation: 'Evidence from transcript', strengths: ['Observed strength'], improvements: ['Specific improvement'] }));
  return { overallScore: score, overallFeedback: 'Grounded feedback', detailedFeedback: 'Detailed evaluation', practiceRecommendation: 'Practice again.', criteria, strengths: ['Clear idea'], weaknesses: ['Add support'], suggestions: ['Use an example'], pronunciation: { score: null, available: false, explanation: 'Not scored' } };
}

function makeRecording(db, user, date, name = 'Practice') {
  const id = randomUUID();
  db.prepare(`INSERT INTO recordings(id,user_id,audio_hash,challenge_id,challenge_name,challenge_category,prompt,duration_seconds,transcript,detected_language,expected_language,metrics_json,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, user.id, randomUUID(), 'impromptu', name, 'impromptu', 'Practice prompt', 30, 'A transcript with enough real words for evaluation.', 'English', 'English', JSON.stringify({ durationSeconds: 30, wordCount: 9 }), date.toISOString());
  return db.prepare('SELECT * FROM recordings WHERE id=?').get(id);
}

test('SQLite schema initializes idempotently with foreign keys and badge definitions', () => {
  const db = openDatabase(':memory:');
  const second = openDatabase(':memory:');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM badges').get().count, 8);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count, 3);
  assert.ok(db.prepare('PRAGMA table_info(users)').all().some(column => column.name === 'email'));
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  db.close(); second.close();
});

test('XP thresholds progress consistently through the configured levels', () => {
  assert.equal(levelForXp(99).level, 1);
  assert.equal(levelForXp(100).level, 2);
  assert.equal(levelForXp(249).level, 2);
  assert.equal(levelForXp(250).level, 3);
  assert.equal(levelForXp(450).level, 4);
  assert.equal(levelForXp(700).level, 5);
});

test('challenge transaction awards XP once, updates UTC streaks, badges and history', () => {
  const db = openDatabase(':memory:');
  const user = registerUser(db, { username: 'streak_user', displayName: 'Streak User', password: 'strong-test-password' });
  const days = ['2026-01-01T10:00:00.000Z', '2026-01-01T18:00:00.000Z', '2026-01-02T12:00:00.000Z', '2026-01-03T09:00:00.000Z', '2026-01-05T09:00:00.000Z'];
  const records = days.map((day, index) => makeRecording(db, user, new Date(day), `Practice ${index + 1}`));
  const first = completeChallenge(db, records[0], evaluation(95, 90), new Date(days[0]));
  assert.equal(first.xpEarned, 80);
  assert.ok(first.newlyUnlockedBadges.some(badge => badge.id === 'first_steps'));
  assert.ok(first.newlyUnlockedBadges.some(badge => badge.id === 'perfect_performance'));
  const retry = completeChallenge(db, records[0], evaluation(95, 90), new Date(days[0]));
  assert.equal(retry.alreadyCompleted, true);
  assert.equal(retry.xpEarned, 80);
  completeChallenge(db, records[1], evaluation(80), new Date(days[1]));
  assert.equal(db.prepare('SELECT current_streak FROM user_streaks WHERE user_id=?').get(user.id).current_streak, 1, 'multiple challenges in one UTC date do not add streak days');
  completeChallenge(db, records[2], evaluation(80), new Date(days[2]));
  completeChallenge(db, records[3], evaluation(80), new Date(days[3]));
  assert.ok(db.prepare('SELECT 1 FROM user_badges WHERE user_id=? AND badge_id=?').get(user.id, 'consistent_3'));
  completeChallenge(db, records[4], evaluation(60), new Date(days[4]));
  for (let index = 5; index < 10; index++) {
    const extra = makeRecording(db, user, new Date(days[4]), `Practice ${index + 1}`);
    completeChallenge(db, extra, evaluation(60), new Date(days[4]));
  }
  const progress = getProgress(db, user.id, new Date(days[4]));
  assert.equal(progress.profile.currentStreak, 1, 'a missed calendar day restarts the current streak');
  assert.equal(progress.profile.longestStreak, 3);
  assert.equal(progress.profile.challengesCompleted, 10);
  assert.equal(progress.profile.totalXp, 590);
  assert.equal(progress.profile.currentLevel, 4);
  assert.equal(progress.badges.find(badge => badge.id === 'challenge_champion').earned, true);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM challenge_attempts WHERE user_id=?').get(user.id).count, 10);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM xp_transactions WHERE user_id=?').get(user.id).count, 10);
  assert.equal(createChallengeHistory(db, user.id).length, 10);
  const leaderboard = getLeaderboard(db, { userId: user.id, period: 'all' });
  assert.equal(leaderboard.currentUserRank, 1);
  assert.equal(leaderboard.entries[0].xp, 590);
  db.close();
});

test('SQLite progress and sessions survive closing and reopening the database', () => {
  const path = join(tmpdir(), `speaking-progress-${randomUUID()}.sqlite`);
  let db = openDatabase(path);
  const user = registerUser(db, { username: 'persist_user', displayName: 'Persist User', password: 'strong-test-password' });
  const recording = makeRecording(db, user, new Date('2026-04-01T10:00:00Z'));
  completeChallenge(db, recording, evaluation(75), new Date('2026-04-01T10:00:00Z'));
  db.close();
  db = openDatabase(path);
  const reopenedUser = db.prepare('SELECT id FROM users WHERE username=?').get('persist_user');
  const progress = getProgress(db, reopenedUser.id, new Date('2026-04-01T12:00:00Z'));
  assert.equal(progress.profile.totalXp, 70);
  assert.equal(progress.profile.challengesCompleted, 1);
  assert.equal(createChallengeHistory(db, reopenedUser.id)[0].transcript, recording.transcript);
  db.close();
  for (const file of [path, `${path}-wal`, `${path}-shm`]) { try { rmSync(file); } catch { /* SQLite may have checkpointed these files */ } }
});
