import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from './app.mjs';

const evaluation = {
  overallScore: 88, overallFeedback: 'A clear answer with relevant details.', detailedFeedback: 'The answer presents a main idea and support.',
  criteria: ['fluency', 'grammar', 'vocabulary', 'speaking_pace', 'filler_words', 'content_relevance', 'response_structure']
    .map(criterion => ({ criterion, score: criterion === 'vocabulary' ? 88 : 80, explanation: `${criterion} evidence`, strengths: ['Observed strength'], improvements: ['Actionable next step'] })),
  strengths: ['Clear main point'], weaknesses: ['Add another example'], suggestions: ['Use a supporting detail'], practiceRecommendation: 'Practice a one minute response.'
};
const transcription = { text: 'I believe regular practice helps speakers build confidence and communicate ideas clearly.', language: 'english', segments: [{ start: 0, end: 1.8, no_speech_prob: 0.02, avg_logprob: -0.2 }] };

function wav(silent = false) {
  const rate = 16000, count = rate * 2, buffer = Buffer.alloc(44 + count * 2);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVE', 8);
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) buffer.writeInt16LE(silent ? 0 : Math.round(Math.sin(2 * Math.PI * 180 * i / rate) * 8000), 44 + i * 2);
  return buffer;
}

async function start(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return { server, baseUrl, close: async () => { await new Promise(resolve => server.close(resolve)); app.locals.closeDatabase(); } };
}

async function register(baseUrl, username = 'speaker_one') {
  const response = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, email: `${username}@example.test`, displayName: username.replace('_', ' '), password: 'a-strong-password-123' }) });
  const body = await response.json();
  return { response, body };
}

async function account(baseUrl, username = 'speaker_one') {
  const created = await register(baseUrl, username);
  const login = created.response.status === 201
    ? await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'a-strong-password-123' }) })
    : null;
  return {
    ...created,
    login,
    cookie: login?.headers.get('set-cookie')?.split(';')[0] || ''
  };
}

function authOptions(cookie, options = {}) {
  const headers = new Headers(options.headers || {});
  if (cookie) headers.set('Cookie', cookie);
  return { ...options, headers };
}

async function uploadRecording(baseUrl, cookie, audio = wav()) {
  const form = new FormData();
  form.append('recording', new Blob([audio], { type: 'audio/wav' }), 'speaking.wav');
  form.append('expectedLanguage', 'en'); form.append('activityId', 'impromptu');
  form.append('challengeName', 'Impromptu Speaking'); form.append('prompt', 'Why is practice useful?');
  return fetch(`${baseUrl}/api/transcriptions`, authOptions(cookie, { method: 'POST', body: form }));
}

function app(options = {}) {
  return createApp({ config: { databasePath: ':memory:', groqApiKey: 'test-provider-key' }, ...options, config: { databasePath: ':memory:', groqApiKey: 'test-provider-key', ...(options.config || {}) } });
}

test('registration, login, profile and cookie sessions are persisted and private', async t => {
  const instance = app(); const running = await start(instance); t.after(running.close);
  const created = await register(running.baseUrl);
  assert.equal(created.response.status, 201);
  assert.equal(created.response.headers.get('set-cookie'), null);
  assert.equal(instance.locals.database.prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id=?').get(created.body.user.id).count, 0);
  assert.equal(instance.locals.database.prepare('SELECT password_hash FROM users WHERE id=?').get(created.body.user.id).password_hash.includes('a-strong-password'), false);
  const login = await fetch(`${running.baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'speaker_one', password: 'a-strong-password-123' }) });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /HttpOnly/);
  assert.match(login.headers.get('set-cookie'), /SameSite=Lax/);
  const cookie = login.headers.get('set-cookie')?.split(';')[0] || '';
  const profile = await fetch(`${running.baseUrl}/api/profile`, authOptions(cookie));
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).profile.username, 'speaker_one');
  assert.equal((await fetch(`${running.baseUrl}/api/progress`)).status, 401);
  const duplicate = await account(running.baseUrl);
  assert.equal(duplicate.response.status, 409);
  const usernameLogin = await fetch(`${running.baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'SPEAKER_ONE', password: 'a-strong-password-123' }) });
  assert.equal(usernameLogin.status, 200);
  const emailLogin = await fetch(`${running.baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'speaker_one@example.test', password: 'a-strong-password-123' }) });
  assert.equal(emailLogin.status, 200);
  const wrong = await fetch(`${running.baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'speaker_one', password: 'wrong password' }) });
  assert.equal(wrong.status, 401);
  const logout = await fetch(`${running.baseUrl}/api/auth/logout`, authOptions(cookie, { method: 'POST' }));
  assert.equal(logout.status, 200);
  assert.equal((await fetch(`${running.baseUrl}/api/auth/me`, authOptions(cookie))).status, 401);
});

test('registration validates email and rejects duplicate email independently of username', async t => {
  const instance = app(); const running = await start(instance); t.after(running.close);
  const first = await account(running.baseUrl, 'mail_user');
  assert.equal(first.response.status, 201);
  const duplicateEmail = await fetch(`${running.baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'different_user', email: 'MAIL_USER@example.test', displayName: 'Different', password: 'a-strong-password-123' }) });
  assert.equal(duplicateEmail.status, 409);
  assert.equal((await duplicateEmail.json()).code, 'EMAIL_TAKEN');
  const duplicateUsername = await fetch(`${running.baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'mail_user', email: 'different@example.test', displayName: 'Different', password: 'a-strong-password-123' }) });
  assert.equal(duplicateUsername.status, 409);
  assert.equal((await duplicateUsername.json()).code, 'USERNAME_TAKEN');
  const invalidEmail = await fetch(`${running.baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'invalid_mail', email: 'not-an-email', displayName: 'Invalid', password: 'a-strong-password-123' }) });
  assert.equal(invalidEmail.status, 400);
  assert.equal((await invalidEmail.json()).code, 'INVALID_EMAIL');
});

test('valid evaluation awards XP once, stores history, updates streak and badges, and keeps user data private', async t => {
  let evaluationCalls = 0;
  let transcriptionCalls = 0;
  const instance = createApp({ config: { databasePath: ':memory:', groqApiKey: 'test-provider-key' },
    transcribe: async () => { transcriptionCalls++; return transcription; }, evaluate: async () => { evaluationCalls++; return evaluation; } });
  const running = await start(instance); t.after(running.close);
  const firstUser = await account(running.baseUrl, 'speaker_one');
  const secondUser = await account(running.baseUrl, 'speaker_two');
  const transcriptResponse = await uploadRecording(running.baseUrl, firstUser.cookie);
  assert.equal(transcriptResponse.status, 200);
  const transcript = await transcriptResponse.json();
  assert.ok(transcript.recordingId);
  const duplicateUpload = await (await uploadRecording(running.baseUrl, firstUser.cookie)).json();
  assert.equal(duplicateUpload.recordingId, transcript.recordingId);
  assert.equal(transcriptionCalls, 2, 'each upload is transcribed, but identical audio maps to the same persisted recording');
  const request = () => fetch(`${running.baseUrl}/api/evaluations`, authOptions(firstUser.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recordingId: transcript.recordingId }) }));
  const response = await request();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.gamification.xpEarned, 80);
  assert.equal(result.gamification.currentLevel, 1);
  assert.equal(result.gamification.currentStreak, 1);
  assert.ok(result.gamification.newlyUnlockedBadges.some(badge => badge.id === 'first_steps'));
  assert.ok(result.gamification.newlyUnlockedBadges.some(badge => badge.id === 'confident_speaker'));
  const replay = await request();
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).gamification.alreadyCompleted, true);
  assert.equal(evaluationCalls, 1);
  const progress = await (await fetch(`${running.baseUrl}/api/progress`, authOptions(firstUser.cookie))).json();
  assert.equal(progress.profile.totalXp, 80);
  assert.equal(progress.profile.challengesCompleted, 1);
  assert.equal(progress.profile.currentStreak, 1);
  assert.equal(progress.recentAttempts.length, 1);
  assert.equal(progress.recentAttempts[0].transcript, undefined);
  assert.equal(progress.badges.find(badge => badge.id === 'vocabulary_explorer').earned, true);
  const history = await (await fetch(`${running.baseUrl}/api/history`, authOptions(firstUser.cookie))).json();
  assert.equal(history.attempts.length, 1);
  assert.equal(history.attempts[0].transcript, transcription.text);
  const privateHistory = await (await fetch(`${running.baseUrl}/api/history`, authOptions(secondUser.cookie))).json();
  assert.deepEqual(privateHistory.attempts, []);
  const stolen = await fetch(`${running.baseUrl}/api/evaluations`, authOptions(secondUser.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recordingId: transcript.recordingId }) }));
  assert.equal(stolen.status, 404);
  const leaderboard = await (await fetch(`${running.baseUrl}/api/leaderboard`, authOptions(secondUser.cookie))).json();
  assert.equal(leaderboard.total, 2);
  assert.equal(leaderboard.entries[0].username, 'speaker_one');
  assert.equal(leaderboard.entries[0].xp, 80);
  assert.equal(leaderboard.currentUserRank, 2);
  const weekly = await (await fetch(`${running.baseUrl}/api/leaderboard?period=weekly`, authOptions(secondUser.cookie))).json();
  assert.equal(weekly.total, 2);
  assert.equal(weekly.currentUserRank, 2);
});

test('no-speech and failed AI evaluation award no XP or completion badges', async t => {
  const instance = createApp({ config: { databasePath: ':memory:', groqApiKey: 'test-provider-key' },
    transcribe: async () => transcription, evaluate: async () => { throw new Error('provider failure'); } });
  const running = await start(instance); t.after(running.close);
  const user = await account(running.baseUrl, 'speaker_test');
  const silence = await uploadRecording(running.baseUrl, user.cookie, wav(true));
  assert.equal(silence.status, 422);
  assert.equal((await silence.json()).code, 'NO_SPEECH_DETECTED');
  const valid = await (await uploadRecording(running.baseUrl, user.cookie)).json();
  const evaluationResponse = await fetch(`${running.baseUrl}/api/evaluations`, authOptions(user.cookie, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recordingId: valid.recordingId }) }));
  assert.equal(evaluationResponse.status, 500);
  const progress = await (await fetch(`${running.baseUrl}/api/progress`, authOptions(user.cookie))).json();
  assert.equal(progress.profile.totalXp, 0);
  assert.equal(progress.profile.challengesCompleted, 0);
  assert.equal(progress.badges.some(badge => badge.earned), false);
  assert.equal(instance.locals.database.prepare('SELECT evaluation_status FROM recordings WHERE id=?').get(valid.recordingId).evaluation_status, 'pending');
});

test('unauthenticated recording upload is rejected before file parsing and health stays non-sensitive', async t => {
  const instance = app(); const running = await start(instance); t.after(running.close);
  assert.equal((await fetch(`${running.baseUrl}/api/transcriptions`, { method: 'POST', body: new FormData() })).status, 401);
  const health = await (await fetch(`${running.baseUrl}/api/health`)).json();
  assert.equal(health.database, 'connected');
  assert.equal(health.apiKeyPresent, true);
  assert.equal(Object.hasOwn(health, 'apiKey'), false);
});

test('empty and one-word transcripts are rejected before a recording or reward is persisted', async t => {
  let evaluationCalls = 0;
  const instance = createApp({ config: { databasePath: ':memory:', groqApiKey: 'test-provider-key' },
    transcribe: async () => ({ text: 'Gracias.', language: 'spanish', segments: [{ start: 0, end: 1, no_speech_prob: 0.02, avg_logprob: -0.2 }] }),
    evaluate: async () => { evaluationCalls++; return evaluation; } });
  const running = await start(instance); t.after(running.close);
  const user = await account(running.baseUrl, 'short_answer');
  const response = await uploadRecording(running.baseUrl, user.cookie);
  assert.equal(response.status, 422);
  assert.equal((await response.json()).code, 'INSUFFICIENT_RESPONSE');
  assert.equal(evaluationCalls, 0);
  assert.equal(instance.locals.database.prepare('SELECT COUNT(*) AS count FROM recordings').get().count, 0);
  const progress = await (await fetch(`${running.baseUrl}/api/progress`, authOptions(user.cookie))).json();
  assert.equal(progress.profile.totalXp, 0);
  assert.equal(progress.profile.challengesCompleted, 0);
});
