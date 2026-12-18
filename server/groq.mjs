const TRANSCRIPTION_PATH = '/audio/transcriptions';
const CHAT_COMPLETIONS_PATH = '/chat/completions';

export class ProviderError extends Error {
  constructor(message, statusCode = 502, providerStatus = null, providerCode = null) {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = statusCode;
    this.providerStatus = providerStatus;
    this.providerCode = providerCode;
  }
}

const CRITERIA = [
  'fluency', 'grammar', 'vocabulary', 'speaking_pace',
  'filler_words', 'content_relevance', 'response_structure'
];

function extractError(responseBody) {
  const raw = responseBody?.error?.code ?? responseBody?.error?.type;
  const code = typeof raw === 'string' && /^[a-z0-9_-]{1,80}$/i.test(raw) ? raw : null;
  return { code };
}

function logProviderError(operation, status, code) {
  console.error(`[Groq] ${operation} failed: HTTP ${status}; error.code=${code || 'unknown'}`);
}

const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function fetchWithRetry(url, options, operation) {
  const maxRetries = 2;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, options);
    // Groq documents 429 for request rate limits and 498/capacity_exceeded for
    // temporary Flex capacity exhaustion. Other errors are returned directly.
    const temporary = response.status === 429 || response.status === 498;
    if (!temporary || attempt >= maxRetries) return response;
    const seconds = Number(response.headers.get('retry-after'));
    const wait = Number.isFinite(seconds) && seconds > 0
      ? Math.min(seconds * 1000, 5000)
      : 500 * (2 ** attempt);
    console.warn(`[Groq] ${operation} temporary HTTP ${response.status}; retry ${attempt + 1}/${maxRetries} in ${wait}ms.`);
    await pause(wait);
  }
}

async function providerJson(response, operation) {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const { code } = extractError(body);
    logProviderError(operation, response.status, code);
    if (response.status === 401) {
      throw new ProviderError('Groq rejected the backend API key. Check GROQ_API_KEY.', 503, response.status, code);
    }
    if (response.status === 403) {
      throw new ProviderError('Groq denied access to this model or endpoint. Check your Groq project permissions.', 503, response.status, code);
    }
    if (response.status === 400 && code === 'blocked_api_access') {
      throw new ProviderError('Groq API access is blocked by the organization spend limit. Review billing and spend limits.', 503, response.status, code);
    }
    if (response.status === 429) {
      throw new ProviderError('Groq rate limits remain active after two retries. Wait briefly, then retry your recording.', 503, response.status, code);
    }
    if (response.status === 498 || code === 'capacity_exceeded') {
      throw new ProviderError('Groq is temporarily out of Flex capacity after two retries. Retry your recording shortly.', 503, response.status, code);
    }
    if (response.status === 413) {
      throw new ProviderError('Groq rejected the recording because it exceeds the provider upload limit. Record a shorter session.', 413, response.status, code);
    }
    throw new ProviderError(`${operation} failed at Groq with HTTP ${response.status}${code ? ` (${code})` : ''}. Please retry later.`, 502, response.status, code);
  }
  if (!body || typeof body !== 'object') throw new ProviderError(`${operation} returned an unreadable response.`);
  return body;
}

export async function transcribeWithGroq({ file, apiKey, model, baseUrl = 'https://api.groq.com/openai/v1' }) {
  const form = new FormData();
  const mimeType = file.validatedMimeType || file.mimetype;
  const extension = file.validatedExtension || file.originalname?.split('.').pop() || 'webm';
  const safeName = `speaking-practice.${String(extension).replace(/[^a-z0-9]/gi, '')}`;
  form.append('file', new Blob([file.buffer], { type: mimeType }), safeName);
  form.append('model', model);
  // verbose_json exposes per-segment speech/no-speech confidence in addition
  // to the real transcript, allowing the caller to reject hallucinated text.
  form.append('response_format', 'verbose_json');

  let response;
  try {
    response = await fetchWithRetry(`${baseUrl}${TRANSCRIPTION_PATH}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(120_000)
    }, 'Transcription');
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new ProviderError('Groq transcription timed out. Try a shorter recording.', 504);
    throw new ProviderError('Could not reach Groq transcription. Check the backend network connection.', 502);
  }
  const result = await providerJson(response, 'Transcription');
  return {
    text: typeof result.text === 'string' ? result.text.trim() : '',
    language: typeof result.language === 'string' ? result.language : '',
    segments: Array.isArray(result.segments) ? result.segments : []
  };
}

const criterionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['criterion', 'score', 'explanation', 'strengths', 'improvements'],
  properties: {
    criterion: { type: 'string', enum: CRITERIA },
    score: { type: 'integer', minimum: 0, maximum: 100 },
    explanation: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    improvements: { type: 'array', items: { type: 'string' } }
  }
};

const evaluationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['overallScore', 'overallFeedback', 'detailedFeedback', 'criteria', 'strengths', 'weaknesses', 'suggestions', 'practiceRecommendation'],
  properties: {
    overallScore: { type: 'integer', minimum: 0, maximum: 100 },
    overallFeedback: { type: 'string' },
    detailedFeedback: { type: 'string' },
    criteria: { type: 'array', items: criterionSchema },
    strengths: { type: 'array', items: { type: 'string' } },
    weaknesses: { type: 'array', items: { type: 'string' } },
    suggestions: { type: 'array', items: { type: 'string' } },
    practiceRecommendation: { type: 'string' }
  }
};

export function validateGroqEvaluation(result) {
  const score = value => Number.isInteger(value) && value >= 0 && value <= 100;
  if (!score(result?.overallScore) || typeof result?.overallFeedback !== 'string' ||
      typeof result?.detailedFeedback !== 'string' || typeof result?.practiceRecommendation !== 'string') return false;
  if (!Array.isArray(result.criteria) || result.criteria.length !== CRITERIA.length) return false;
  const seen = new Set();
  for (const item of result.criteria) {
    if (!CRITERIA.includes(item?.criterion) || seen.has(item.criterion) || !score(item.score) ||
        typeof item.explanation !== 'string' || !Array.isArray(item.strengths) ||
        item.strengths.some(text => typeof text !== 'string') || !Array.isArray(item.improvements) ||
        item.improvements.some(text => typeof text !== 'string')) return false;
    seen.add(item.criterion);
  }
  return CRITERIA.every(name => seen.has(name)) &&
    ['strengths', 'weaknesses', 'suggestions'].every(key => Array.isArray(result[key]) && result[key].every(text => typeof text === 'string'));
}

export function toAngularEvaluation(result) {
  const criteria = Object.fromEntries(result.criteria.map(item => [item.criterion, item]));
  return {
    ...result,
    fluencyScore: criteria.fluency.score,
    fluencyFeedback: criteria.fluency.explanation,
    grammarScore: criteria.grammar.score,
    grammarFeedback: criteria.grammar.explanation,
    vocabularyScore: criteria.vocabulary.score,
    vocabularyFeedback: criteria.vocabulary.explanation,
    speakingPaceScore: criteria.speaking_pace.score,
    speakingPaceFeedback: criteria.speaking_pace.explanation,
    fillerWordsScore: criteria.filler_words.score,
    fillerWordsFeedback: criteria.filler_words.explanation,
    contentRelevanceScore: criteria.content_relevance.score,
    contentRelevanceFeedback: criteria.content_relevance.explanation,
    responseStructureScore: criteria.response_structure.score,
    responseStructureFeedback: criteria.response_structure.explanation
  };
}

export async function evaluateWithGroq({ transcript, challengeName, prompt, activityId, expectedLanguage, metrics, apiKey, model, baseUrl = 'https://api.groq.com/openai/v1' }) {
  const request = {
    model,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content: 'You are an evidence-based public-speaking coach. Evaluate only the supplied original-language transcript, challenge prompt, activity type, and measured audio metadata. The expected language is provided; do not translate the response or recommend switching languages. Do not infer pronunciation, accent, articulation, tone, or pauses from text. Score speaking pace only from measured duration, words, and speech activity. Score filler words from the transcript and measured filler count. Use the actual challenge prompt when scoring content relevance. For picture-description, assess the overall scene, observable details, foreground/background, activities, atmosphere, feelings, logical organization, and descriptive vocabulary; never invent visual details, people, sounds, or events absent from the prompt and transcript. Be conservative and identify insufficient evidence instead of filling gaps with generic praise. For every criterion provide a score, concise explanation, response-specific evidence for strengths, and a practical improvement. Never assign a perfect score without strong evidence. Return only the requested schema.'
      },
      {
        role: 'user',
        content: JSON.stringify({ transcript, challengeName, activityId, prompt, expectedLanguage, measuredMetrics: metrics, criteria: CRITERIA })
      }
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'speech_evaluation', strict: true, schema: evaluationSchema }
    }
  };

  let response;
  try {
    response = await fetchWithRetry(`${baseUrl}${CHAT_COMPLETIONS_PATH}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(120_000)
    }, 'Evaluation');
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new ProviderError('Groq evaluation timed out. Please retry.', 504);
    throw new ProviderError('Could not reach Groq evaluation. Check the backend network connection.', 502);
  }
  const result = await providerJson(response, 'Evaluation');
  const content = result.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new ProviderError('Groq returned no evaluation content. Please retry.');
  let parsed;
  try { parsed = JSON.parse(content); }
  catch { throw new ProviderError('Groq returned malformed evaluation JSON. Please retry.'); }
  if (!validateGroqEvaluation(parsed)) throw new ProviderError('Groq returned incomplete or invalid evaluation fields. Please retry.');
  return parsed;
}
