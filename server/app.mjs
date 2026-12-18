import express from 'express';
import multer from 'multer';
import { createHash, randomUUID } from 'node:crypto';
import { analyzePcmWav } from './audio-analysis.mjs';
import { evaluateWithGroq, ProviderError, toAngularEvaluation, transcribeWithGroq, validateGroqEvaluation } from './groq.mjs';
import { detectMediaFormat } from './media-type.mjs';
import { clearSessionCookie, createSession, readSession, registerUser, revokeSession, sessionTokenFromRequest, setSessionCookie, verifyPassword } from './auth.mjs';
import { completeChallenge, createChallengeHistory, DEFAULT_DATABASE_PATH, getLeaderboard, getProgress, listBadges, openDatabase } from './database.mjs';

export class RequestError extends Error {
  constructor(message, statusCode, code = 'REQUEST_FAILED', details = {}) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function normalizeTranscript(transcript) {
  return String(transcript || '').replace(/\s+/g, ' ').trim();
}

export function countWords(transcript) {
  return normalizeTranscript(transcript).match(/[\p{L}\p{N}]+(?:['\u2019][\p{L}\p{N}]+)*/gu)?.length || 0;
}

export function measureTranscript(transcript, durationSeconds) {
  const normalized = normalizeTranscript(transcript);
  const wordCount = countWords(normalized);
  const matches = normalized.match(/\b(?:um+|uh+|erm+|er+|ah+|you know|I mean)\b/giu) || [];
  return {
    durationSeconds,
    wordCount,
    wordsPerMinute: durationSeconds > 0 ? Math.round(wordCount * 60 / durationSeconds) : 0,
    fillerWordCount: matches.length,
    fillerWordExamples: [...new Set(matches.map(value => value.toLowerCase()))]
  };
}

function languageLabel(language) {
  const value = String(language || '').trim().toLowerCase();
  if (['en', 'eng', 'english'].includes(value)) return 'English';
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function speechDurationFromSegments(segments, durationSeconds) {
  const intervals = (Array.isArray(segments) ? segments : [])
    .filter(segment => Number(segment.no_speech_prob) < 0.65 && Number.isFinite(Number(segment.start)) && Number.isFinite(Number(segment.end)))
    .map(segment => [Math.max(0, Number(segment.start)), Math.min(durationSeconds, Number(segment.end))])
    .filter(([start, end]) => end > start)
    .sort((left, right) => left[0] - right[0]);
  let total = 0;
  let start = null;
  let end = null;
  for (const [nextStart, nextEnd] of intervals) {
    if (start === null) { start = nextStart; end = nextEnd; }
    else if (nextStart <= end) end = Math.max(end, nextEnd);
    else { total += end - start; start = nextStart; end = nextEnd; }
  }
  if (start !== null) total += end - start;
  return total > 0 ? Number(total.toFixed(3)) : null;
}

function rejectUnusableTranscript(transcription, expectedLanguage) {
  const transcript = normalizeTranscript(transcription?.text);
  if (!transcript) {
    throw new RequestError("We couldn't understand any speech in your recording. Please try again.", 422, 'NO_SPEECH_UNDERSTOOD');
  }
  const segments = Array.isArray(transcription.segments) ? transcription.segments : [];
  if (!segments.length || segments.every(segment => Number(segment.no_speech_prob) >= 0.65)) {
    throw new RequestError("We couldn't detect your speech. Please check your microphone and try recording again.", 422, 'NO_SPEECH_DETECTED');
  }
  const logProbabilities = segments.map(segment => Number(segment.avg_logprob)).filter(Number.isFinite);
  if (logProbabilities.length && logProbabilities.every(value => value < -1.0)) {
    throw new RequestError("We couldn't understand the words clearly. Please reduce background noise and try again.", 422, 'UNINTELLIGIBLE_SPEECH');
  }
  const words = transcript.match(/[\p{L}\p{N}]+/gu) || [];
  const meaningfulWords = words.filter(word => word.length > 1);
  if (words.length < 4 || new Set(meaningfulWords.map(word => word.toLowerCase())).size < 3) {
    throw new RequestError('Your response is too short for a meaningful evaluation. Please provide a more complete answer.', 422, 'INSUFFICIENT_RESPONSE', { transcript });
  }

  const detectedLanguage = languageLabel(transcription.language);
  const expected = languageLabel(expectedLanguage || 'en');
  if (detectedLanguage && detectedLanguage !== expected) {
    throw new RequestError(`This challenge expects ${expected}, but the recording appears to be in ${detectedLanguage}. Please record your response in ${expected}.`, 422, 'LANGUAGE_MISMATCH', { detectedLanguage, expectedLanguage: expected });
  }
  return { transcript, detectedLanguage: detectedLanguage || expected };
}

export function createApp({ config = {}, transcribe = transcribeWithGroq, evaluate = evaluateWithGroq } = {}) {
  const settings = {
    apiKey: config.groqApiKey ?? process.env.GROQ_API_KEY,
    transcriptionModel: config.transcriptionModel || process.env.GROQ_TRANSCRIPTION_MODEL || 'whisper-large-v3-turbo',
    evaluationModel: config.evaluationModel || process.env.GROQ_EVALUATION_MODEL || 'openai/gpt-oss-20b',
    maxUploadBytes: config.maxUploadBytes || Number(process.env.MAX_UPLOAD_MB || 25) * 1024 * 1024,
    groqBaseUrl: (config.groqBaseUrl || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
    frontendOrigin: config.frontendOrigin || process.env.FRONTEND_ORIGIN || 'http://localhost:4200',
    databasePath: config.databasePath || process.env.DATABASE_PATH,
    dailyChallengeId: config.dailyChallengeId || process.env.DAILY_CHALLENGE_ID || '',
    xpRules: {
      completionXp: config.completionXp ?? Number(process.env.XP_COMPLETION || 50),
      goodBonusXp: config.goodBonusXp ?? Number(process.env.XP_GOOD_BONUS || 20),
      excellentBonusXp: config.excellentBonusXp ?? Number(process.env.XP_EXCELLENT_BONUS || 30),
      dailyBonusXp: config.dailyBonusXp ?? Number(process.env.XP_DAILY_BONUS || 20)
    }
  };
  const db = openDatabase(settings.databasePath);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (!origin || origin === settings.frontendOrigin) {
      if (origin) res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Credentials', 'true');
      res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.set('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(origin && origin !== settings.frontendOrigin ? 403 : 204);
    next();
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: settings.maxUploadBytes, files: 1, fields: 6, fieldSize: 2048 }
  });

  const requireUser = (req, res, next) => {
    const user = readSession(db, sessionTokenFromRequest(req));
    if (!user) return res.status(401).json({ error: 'Sign in to save and view your speaking progress.', code: 'AUTH_REQUIRED' });
    req.user = user;
    next();
  };

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', apiKeyPresent: Boolean(settings.apiKey?.trim()), database: 'connected' }));

  app.post('/api/auth/register', (req, res, next) => {
    try {
      if (!String(req.body?.email || '').trim()) throw new RequestError('Email address is required.', 400, 'EMAIL_REQUIRED');
      const user = registerUser(db, req.body || {});
      return res.status(201).json({ user });
    } catch (error) { next(error); }
  });

  app.post('/api/auth/login', (req, res, next) => {
    try {
      const user = verifyPassword(db, req.body?.username, req.body?.password);
      const session = createSession(db, user.id);
      setSessionCookie(res, session.token);
      return res.json({ user });
    } catch (error) { next(error); }
  });

  app.get('/api/auth/me', requireUser, (req, res) => res.json({ user: req.user }));
  app.post('/api/auth/logout', (req, res) => {
    revokeSession(db, sessionTokenFromRequest(req));
    clearSessionCookie(res);
    res.json({ success: true });
  });

  app.get('/api/profile', requireUser, (req, res) => res.json({ profile: getProgress(db, req.user.id)?.profile }));
  app.get('/api/progress', requireUser, (req, res) => res.json(getProgress(db, req.user.id)));
  app.get('/api/xp', requireUser, (req, res) => {
    const profile = getProgress(db, req.user.id)?.profile;
    res.json({ totalXp: profile.totalXp, currentLevel: profile.currentLevel, levelProgress: profile.levelProgress });
  });
  app.get('/api/streak', requireUser, (req, res) => {
    const profile = getProgress(db, req.user.id)?.profile;
    res.json({ currentStreak: profile.currentStreak, longestStreak: profile.longestStreak, lastPracticeDate: profile.lastPracticeDate, calendar: getProgress(db, req.user.id)?.calendar });
  });
  app.get('/api/badges', requireUser, (req, res) => res.json({ badges: listBadges(db, req.user.id) }));
  app.get('/api/history', requireUser, (req, res) => {
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 20));
    const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
    res.json({ attempts: createChallengeHistory(db, req.user.id, limit, offset), limit, offset });
  });
  app.get('/api/leaderboard', requireUser, (req, res) => {
    const period = req.query.period === 'weekly' ? 'weekly' : 'all';
    const limit = Math.max(1, Math.min(100, Number.parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
    res.json(getLeaderboard(db, { period, limit, offset, userId: req.user.id }));
  });

  app.post('/api/transcriptions', requireUser, upload.single('recording'), async (req, res, next) => {
    try {
      const user = req.user;
      if (!req.file || req.file.size === 0) throw new RequestError('Attach a non-empty recording in the recording form field.', 400, 'EMPTY_RECORDING');
      const mediaFormat = detectMediaFormat(req.file.buffer);
      if (!mediaFormat) throw new RequestError('The uploaded bytes are not a supported audio/video recording.', 415, 'UNSUPPORTED_MEDIA');
      if (mediaFormat.extension === 'aac') throw new RequestError('Groq does not support raw AAC uploads. Try recording again or use WAV, MP3, M4A, OGG, FLAC, or WebM.', 415, 'UNSUPPORTED_MEDIA');
      req.file.validatedMimeType = mediaFormat.mimeType;
      req.file.validatedExtension = mediaFormat.extension;
      if (!settings.apiKey?.trim()) throw new RequestError('Speech evaluation is not configured on the server. Set GROQ_API_KEY in the backend environment.', 503, 'PROVIDER_NOT_CONFIGURED');

      const audioAnalysis = mediaFormat.extension === 'wav' ? analyzePcmWav(req.file.buffer) : null;
      if (audioAnalysis && !audioAnalysis.valid) throw new RequestError('The extracted WAV audio is invalid or uses an unsupported encoding. Please record again.', 415, 'INVALID_AUDIO');
      if (audioAnalysis && !audioAnalysis.speechDetected) {
        throw new RequestError("We couldn't detect your speech. Please check your microphone and try recording again.", 422, 'NO_SPEECH_DETECTED', { audioAnalysis });
      }

      const transcription = await transcribe({
        file: req.file,
        model: settings.transcriptionModel,
        apiKey: settings.apiKey,
        baseUrl: settings.groqBaseUrl
      });
      const expectedLanguage = String(req.body.expectedLanguage || 'en').slice(0, 16);
      const validated = rejectUnusableTranscript(transcription, expectedLanguage);
      const durationSeconds = audioAnalysis?.durationSeconds || Number(req.body.durationSeconds);
      if (!Number.isFinite(durationSeconds) || durationSeconds < 0.25 || durationSeconds > 3600) {
        throw new RequestError('The recorded audio duration is invalid. Please record again.', 422, 'INVALID_DURATION');
      }
      const metrics = measureTranscript(validated.transcript, durationSeconds);
      // Whisper segment timestamps better estimate voiced time than energy-only
      // heuristics. Fall back to the conservative PCM activity estimate only
      // when the provider does not return usable timestamps.
      const voicedDuration = speechDurationFromSegments(transcription.segments, durationSeconds) || audioAnalysis?.speechActivitySeconds;
      if (Number.isFinite(voicedDuration) && voicedDuration > 0) {
        metrics.speechActivitySeconds = voicedDuration;
        metrics.speechWordsPerMinute = Math.round(metrics.wordCount * 60 / voicedDuration);
      }
      const challengeId = String(req.body.activityId || 'impromptu').slice(0, 64);
      if (!/^[a-zA-Z0-9_-]+$/.test(challengeId)) throw new RequestError('Challenge information is invalid.', 400, 'INVALID_CHALLENGE');
      const challengeName = String(req.body.challengeName || 'Speaking practice').trim().slice(0, 120) || 'Speaking practice';
      const prompt = String(req.body.prompt || '').slice(0, 1000);
      const challengeCategory = settings.dailyChallengeId && challengeId === settings.dailyChallengeId ? 'daily' : challengeId;
      const audioHash = createHash('sha256').update(req.file.buffer).digest('hex');
      let recording = db.prepare('SELECT id,transcript,detected_language AS detectedLanguage,expected_language AS expectedLanguage,metrics_json AS metricsJson FROM recordings WHERE user_id=? AND audio_hash=?').get(user.id, audioHash);
      if (!recording) {
        recording = { id: randomUUID(), transcript: validated.transcript, detectedLanguage: validated.detectedLanguage, expectedLanguage: languageLabel(expectedLanguage), metricsJson: JSON.stringify(metrics) };
        db.prepare(`INSERT INTO recordings(id,user_id,audio_hash,challenge_id,challenge_name,challenge_category,prompt,duration_seconds,transcript,detected_language,expected_language,metrics_json,created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(recording.id, user.id, audioHash, challengeId, challengeName, challengeCategory, prompt, durationSeconds, validated.transcript, validated.detectedLanguage, recording.expectedLanguage, recording.metricsJson, new Date().toISOString());
      }
      return res.json({
        recordingId: recording.id,
        transcript: recording.transcript,
        detectedLanguage: recording.detectedLanguage,
        expectedLanguage: languageLabel(expectedLanguage),
        metrics: JSON.parse(recording.metricsJson),
        audioAnalysis
      });
    } catch (error) { next(error); }
  });

  app.post('/api/evaluations', requireUser, async (req, res, next) => {
    try {
      const user = req.user;
      const recordingId = String(req.body?.recordingId || '');
      const recording = db.prepare('SELECT * FROM recordings WHERE id=? AND user_id=?').get(recordingId, user.id);
      if (!recording) throw new RequestError('This recording is unavailable. Record and transcribe it again.', 404, 'RECORDING_NOT_FOUND');
      const transcript = recording.transcript;
      const detectedLanguage = recording.detected_language;
      const expected = recording.expected_language;
      const priorAttempt = db.prepare('SELECT id,completed_at AS completedAt,overall_score AS overallScore,xp_earned AS xpEarned,evaluation_json AS evaluationJson FROM challenge_attempts WHERE recording_id=? AND user_id=?').get(recording.id, user.id);
      if (priorAttempt) {
        return res.json({ transcript, detectedLanguage, evaluatedAt: priorAttempt.completedAt, metrics: JSON.parse(recording.metrics_json), evaluation: JSON.parse(priorAttempt.evaluationJson),
          gamification: { alreadyCompleted: true, attemptId: priorAttempt.id, overallScore: priorAttempt.overallScore, xpEarned: priorAttempt.xpEarned, newlyUnlockedBadges: [] } });
      }
      if (!settings.apiKey?.trim()) throw new RequestError('Speech evaluation is not configured on the server. Set GROQ_API_KEY in the backend environment.', 503, 'PROVIDER_NOT_CONFIGURED');
      if (recording.evaluation_status === 'evaluating') throw new RequestError('This recording is already being evaluated. Please wait for it to finish.', 409, 'EVALUATION_IN_PROGRESS');
      const expectedLanguage = String(recording.expected_language || 'English').slice(0, 16);
      if (!transcript) throw new RequestError("We couldn't understand any speech in your recording. Please try again.", 422, 'NO_SPEECH_UNDERSTOOD');
      const words = transcript.match(/[\p{L}\p{N}]+/gu) || [];
      const meaningfulWords = words.filter(word => word.length > 1);
      if (words.length < 4 || new Set(meaningfulWords.map(word => word.toLowerCase())).size < 3) {
        throw new RequestError('Your response is too short for a meaningful evaluation. Please provide a more complete answer.', 422, 'INSUFFICIENT_RESPONSE');
      }
      if (detectedLanguage && detectedLanguage !== expected) {
        throw new RequestError(`This challenge expects ${expected}, but the recording appears to be in ${detectedLanguage}. Please record your response in ${expected}.`, 422, 'LANGUAGE_MISMATCH', { detectedLanguage, expectedLanguage: expected });
      }
      const durationSeconds = Number(recording.duration_seconds);
      if (!Number.isFinite(durationSeconds) || durationSeconds < 0.25 || durationSeconds > 3600) {
        throw new RequestError('The recorded audio duration is invalid. Please record again.', 422, 'INVALID_DURATION');
      }
      const metrics = JSON.parse(recording.metrics_json);
      const activityId = recording.challenge_id;
      const challengeName = recording.challenge_name;
      const prompt = recording.prompt;
      const reserved = db.prepare("UPDATE recordings SET evaluation_status='evaluating' WHERE id=? AND user_id=? AND evaluation_status='pending'").run(recording.id, user.id);
      if (!reserved.changes) throw new RequestError('This recording is already being evaluated. Please wait for it to finish.', 409, 'EVALUATION_IN_PROGRESS');
      let evaluation;
      let gamification;
      let evaluatedAt;
      try {
        const rawEvaluation = await evaluate({
          transcript, challengeName, prompt, activityId, expectedLanguage: expected,
          metrics, model: settings.evaluationModel, apiKey: settings.apiKey, baseUrl: settings.groqBaseUrl
        });
        if (!validateGroqEvaluation(rawEvaluation)) throw new ProviderError('Groq returned incomplete or invalid evaluation fields. Please retry.');
        evaluatedAt = new Date().toISOString();
        evaluation = {
          ...toAngularEvaluation(rawEvaluation),
          pronunciation: { score: null, available: false, explanation: 'Not scored: this workflow does not run phonetic or acoustic pronunciation analysis.' }
        };
        gamification = completeChallenge(db, recording, evaluation, new Date(evaluatedAt), settings.xpRules);
      } catch (error) {
        db.prepare("UPDATE recordings SET evaluation_status='pending' WHERE id=? AND user_id=? AND evaluation_status='evaluating'").run(recording.id, user.id);
        throw error;
      }
      return res.json({
        transcript,
        detectedLanguage,
        evaluatedAt,
        metrics,
        evaluation,
        gamification
      });
    } catch (error) { next(error); }
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const message = error.code === 'LIMIT_FILE_SIZE'
        ? `Recording is too large. Maximum upload size is ${Math.floor(settings.maxUploadBytes / (1024 * 1024))} MB.`
        : 'The upload must contain one recording and valid metadata.';
      return res.status(status).json({ error: message, code: error.code });
    }
    const statusCode = error instanceof RequestError || error instanceof ProviderError ? error.statusCode : (Number(error.statusCode) || 500);
    const message = statusCode === 500 ? 'The request could not be completed due to a server error.' : error.message;
    if (statusCode >= 500) console.error('API request failed:', error.message);
    return res.status(statusCode).json({ error: message, code: error.code || 'EVALUATION_FAILED', ...error.details });
  });
  app.locals.database = db;
  app.locals.databasePath = settings.databasePath || DEFAULT_DATABASE_PATH;
  app.locals.closeDatabase = () => db.close();
  return app;
}
