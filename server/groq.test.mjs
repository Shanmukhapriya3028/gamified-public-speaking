import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWithGroq, ProviderError, toAngularEvaluation, transcribeWithGroq, validateGroqEvaluation } from './groq.mjs';

const criteria = [
  'fluency', 'grammar', 'vocabulary', 'speaking_pace', 'filler_words', 'content_relevance', 'response_structure'
].map(criterion => ({ criterion, score: 80, explanation: `${criterion} grounded explanation`, strengths: ['Grounded strength'], improvements: ['Actionable improvement'] }));
const evaluation = {
  overallScore: 81,
  overallFeedback: 'Clear response with one example.',
  detailedFeedback: 'The response states a position and provides support.',
  criteria,
  strengths: ['Clear central idea'],
  weaknesses: ['Add a second supporting point'],
  suggestions: ['Use a second example'],
  practiceRecommendation: 'Practice a one minute answer with two supporting reasons.'
};

test('Groq transcription sends the received recording bytes to Whisper', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let call;
  globalThis.fetch = async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify({ text: 'Actual transcript returned by Groq.', language: 'english', segments: [{ no_speech_prob: 0.02 }] }), { status: 200 });
  };

  const transcript = await transcribeWithGroq({
    file: { buffer: Buffer.from('recorded audio bytes'), mimetype: 'video/webm', validatedMimeType: 'video/webm', validatedExtension: 'webm' },
    apiKey: 'server-side-test-key', model: 'whisper-large-v3-turbo'
  });
  assert.equal(transcript.text, 'Actual transcript returned by Groq.');
  assert.equal(transcript.language, 'english');
  assert.equal(transcript.segments[0].no_speech_prob, 0.02);
  assert.equal(call.url, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(call.options.headers.Authorization, 'Bearer server-side-test-key');
  assert.equal(call.options.body.get('model'), 'whisper-large-v3-turbo');
  assert.equal(call.options.body.get('file').name, 'speaking-practice.webm');
  assert.equal(await call.options.body.get('file').text(), 'recorded audio bytes');
  assert.equal(call.options.body.get('response_format'), 'verbose_json');
});

test('evaluation uses the actual transcript and Groq strict JSON schema response format', async t => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let call;
  globalThis.fetch = async (url, options) => {
    call = { url, options };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(evaluation) } }] }), { status: 200 });
  };

  const result = await evaluateWithGroq({
    transcript: 'The actual transcript from Whisper.', challengeName: 'Storytelling', prompt: 'Tell a story.',
    metrics: { durationSeconds: 30, wordCount: 60, wordsPerMinute: 120, fillerWordCount: 1, fillerWordExamples: ['um'] },
    apiKey: 'server-side-test-key', model: 'openai/gpt-oss-20b'
  });
  assert.deepEqual(result, evaluation);
  assert.equal(call.url, 'https://api.groq.com/openai/v1/chat/completions');
  const request = JSON.parse(call.options.body);
  assert.equal(request.model, 'openai/gpt-oss-20b');
  assert.equal(request.response_format.type, 'json_schema');
  assert.equal(request.response_format.json_schema.strict, true);
  assert.equal(request.messages[1].content.includes('The actual transcript from Whisper.'), true);
  assert.equal(request.messages[0].content.toLowerCase().includes('do not translate'), true);
  assert.equal(validateGroqEvaluation(result), true);
  const angularEvaluation = toAngularEvaluation(result);
  assert.equal(angularEvaluation.responseStructureScore, 80);
  assert.equal(angularEvaluation.speakingPaceFeedback, 'speaking_pace grounded explanation');
});

test('invalid or incomplete structured results are rejected', () => {
  assert.equal(validateGroqEvaluation(evaluation), true);
  assert.equal(validateGroqEvaluation({ ...evaluation, criteria: criteria.slice(1) }), false);
  assert.equal(validateGroqEvaluation({ ...evaluation, overallScore: 1000 }), false);
});

test('Groq authentication and blocked-spend errors are actionable and do not log credentials', async t => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  t.after(() => { globalThis.fetch = originalFetch; console.error = originalConsoleError; });
  let log = '';
  console.error = (...args) => { log += args.join(' '); };
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 'blocked_api_access', message: 'sensitive provider detail' } }), { status: 400 });
  await assert.rejects(
    evaluateWithGroq({ transcript: 'Words', challengeName: 'Practice', prompt: '', metrics: {}, apiKey: 'never-log-this-key', model: 'openai/gpt-oss-20b' }),
    error => error instanceof ProviderError && error.statusCode === 503 && /spend limit/.test(error.message)
  );
  assert.match(log, /HTTP 400; error\.code=blocked_api_access/);
  assert.equal(log.includes('never-log-this-key'), false);
  assert.equal(log.includes('sensitive provider detail'), false);
});

test('temporary Groq rate limits use bounded backoff retries', async t => {
  const originalFetch = globalThis.fetch;
  const originalConsoleWarn = console.warn;
  t.after(() => { globalThis.fetch = originalFetch; console.warn = originalConsoleWarn; });
  let calls = 0;
  let warnings = 0;
  console.warn = () => warnings++;
  globalThis.fetch = async () => {
    calls++;
    if (calls <= 2) return new Response(JSON.stringify({ error: { code: 'rate_limit_exceeded' } }), {
      status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '0.01' }
    });
    return new Response(JSON.stringify({ text: 'Transcribed after retry.', language: 'english', segments: [{ no_speech_prob: 0.1 }] }), { status: 200 });
  };
  const text = await transcribeWithGroq({ file: { buffer: Buffer.from('x'), mimetype: 'audio/wav' }, apiKey: 'key', model: 'whisper-large-v3-turbo' });
  assert.equal(text.text, 'Transcribed after retry.');
  assert.equal(calls, 3);
  assert.equal(warnings, 2);
});
