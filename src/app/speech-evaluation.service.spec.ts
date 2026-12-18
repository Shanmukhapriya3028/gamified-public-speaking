import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SpeechEvaluationService } from './speech-evaluation.service';

describe('SpeechEvaluationService', () => {
  let service: SpeechEvaluationService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(SpeechEvaluationService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('uploads the prepared actual PCM WAV and challenge metadata for transcription', async () => {
    const recording = new Blob(['real prepared audio'], { type: 'audio/wav' });
    const expected = { recording, challengeName: 'Storytelling', prompt: 'Tell a story.', activityId: 'storytelling', expectedLanguage: 'en' };
    service.transcribe(expected).subscribe();
    const request = http.expectOne('/api/transcriptions');
    expect(request.request.method).toBe('POST');
    expect(request.request.headers.has('Content-Type')).toBeFalse();
    const form = request.request.body as FormData;
    expect(form.get('challengeName')).toBe('Storytelling');
    expect(form.get('expectedLanguage')).toBe('en');
    const file = form.get('recording') as File;
    expect(file.name).toBe('speaking-practice.wav');
    expect(file.type).toBe('audio/wav');
    expect(await file.text()).toBe('real prepared audio');
    request.flush({ recordingId: 'recording-1', transcript: 'Actual recognized words', detectedLanguage: 'English', expectedLanguage: 'English', metrics: { durationSeconds: 2, wordCount: 3, wordsPerMinute: 90, fillerWordCount: 0, fillerWordExamples: [] } });
  });

  it('posts only the actual transcription and measured metadata for evaluation', () => {
    const transcription = { recordingId: 'recording-1', transcript: 'I practice and improve my public speaking every week.', detectedLanguage: 'English', expectedLanguage: 'English', metrics: { durationSeconds: 12, wordCount: 9, wordsPerMinute: 45, fillerWordCount: 0, fillerWordExamples: [], speechActivitySeconds: 8, speechWordsPerMinute: 68 } };
    service.evaluate({ transcription, challengeName: 'Practice', prompt: 'Why practice?', activityId: 'impromptu', expectedLanguage: 'en' }).subscribe();
    const request = http.expectOne('/api/evaluations');
    expect(request.request.method).toBe('POST');
    expect(request.request.body.recordingId).toBe('recording-1');
    expect(request.request.body.expectedLanguage).toBe('en');
    expect(Object.hasOwn(request.request.body, 'transcript')).toBeFalse();
    request.flush({ transcript: transcription.transcript, detectedLanguage: 'English', evaluatedAt: new Date().toISOString(), metrics: transcription.metrics, evaluation: {}, gamification: { alreadyCompleted: false, attemptId: 'attempt-1', xpEarned: 70, newlyUnlockedBadges: [] } });
  });
});
