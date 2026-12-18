import { CommonModule } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { StartSpeakingComponent } from './start-speaking.component';
import { SpeechEvaluationService } from '../speech-evaluation.service';
import { SpeechAudioAnalysisService } from '../speech-audio-analysis.service';
import { SpeechEvaluationResponse, SpeechTranscriptionResponse } from '../evaluation.models';

describe('StartSpeakingComponent', () => {
  let component: StartSpeakingComponent;
  let fixture: ComponentFixture<StartSpeakingComponent>;
  let evaluationService: jasmine.SpyObj<SpeechEvaluationService>;
  let audioAnalysis: jasmine.SpyObj<SpeechAudioAnalysisService>;
  const recording = new Blob(['captured audio'], { type: 'video/webm' });
  const transcription: SpeechTranscriptionResponse = {
    recordingId: 'recording-1',
    transcript: 'I believe regular practice helps speakers communicate with confidence.', detectedLanguage: 'English', expectedLanguage: 'English',
    metrics: { durationSeconds: 12, wordCount: 9, wordsPerMinute: 45, fillerWordCount: 0, fillerWordExamples: [], speechActivitySeconds: 8 }
  };
  const response: SpeechEvaluationResponse = {
    gamification: { alreadyCompleted: false, attemptId: 'attempt-1', xpEarned: 70, newlyUnlockedBadges: [] },
    transcript: transcription.transcript, detectedLanguage: 'English', evaluatedAt: '2026-12-18T10:00:00Z', metrics: transcription.metrics,
    evaluation: {
      overallFeedback: 'Clear point based on the response', detailedFeedback: 'The transcript states a main point.', practiceRecommendation: 'Add one example.',
      criteria: ['fluency', 'grammar', 'vocabulary', 'speaking_pace', 'filler_words', 'content_relevance', 'response_structure'].map(criterion => ({ criterion, score: 80, explanation: 'Observed response evidence', strengths: ['Clear main point'], improvements: ['Add a concrete example'] })),
      overallScore: 81, fluencyScore: 80, grammarScore: 82, vocabularyScore: 78, speakingPaceScore: 75, fillerWordsScore: 90, contentRelevanceScore: 84, responseStructureScore: 80,
      fluencyFeedback: 'Fluent response', grammarFeedback: 'Clear grammar', vocabularyFeedback: 'Appropriate vocabulary', speakingPaceFeedback: 'Measured pace', fillerWordsFeedback: 'No fillers in transcript', contentRelevanceFeedback: 'On prompt', responseStructureFeedback: 'Clear structure',
      strengths: ['Clear main point'], weaknesses: ['Could add detail'], suggestions: ['Add an example'], pronunciation: { score: null, available: false, explanation: 'Not analyzed' }
    }
  };

  beforeEach(() => {
    evaluationService = jasmine.createSpyObj<SpeechEvaluationService>('SpeechEvaluationService', ['transcribe', 'evaluate']);
    audioAnalysis = jasmine.createSpyObj<SpeechAudioAnalysisService>('SpeechAudioAnalysisService', ['prepare']);
    audioAnalysis.prepare.and.resolveTo({ blob: new Blob(['wav bytes'], { type: 'audio/wav' }), durationSeconds: 12, speechDetected: true, peakRms: 0.1, activeRatio: 0.8, voicedLikeRatio: 0.7 });
    evaluationService.transcribe.and.returnValue(of(transcription));
    evaluationService.evaluate.and.returnValue(of(response));
    TestBed.configureTestingModule({ imports: [CommonModule, RouterTestingModule], declarations: [StartSpeakingComponent], providers: [
      { provide: SpeechEvaluationService, useValue: evaluationService }, { provide: SpeechAudioAnalysisService, useValue: audioAnalysis }
    ] });
    fixture = TestBed.createComponent(StartSpeakingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders the activity prompt and guidance', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.prompt-card h2')?.textContent).toContain('everyday task');
    expect(element.querySelectorAll('.prompt-card li').length).toBeGreaterThan(0);
  });

  it('formats elapsed recording time as minutes and seconds', () => {
    component.elapsedSeconds = 125;
    expect(component.formattedTime).toBe('02:05');
  });

  it('shows an actionable message when microphone or camera permission is denied', async () => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.getUserMedia) pending('This browser does not expose getUserMedia.');
    spyOn(mediaDevices, 'getUserMedia').and.rejectWith(new DOMException('Permission denied', 'NotAllowedError'));
    await component.startRecording();
    expect(component.errorMessage).toContain('access was denied');
    expect(component.isRecording).toBeFalse();
  });

  it('mutes the live preview and saves playable media when MediaRecorder stops', async () => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.getUserMedia) pending('This browser does not expose getUserMedia.');
    const stream = new MediaStream();
    spyOn(mediaDevices, 'getUserMedia').and.returnValue(Promise.resolve(stream));
    spyOn(HTMLMediaElement.prototype, 'load').and.stub();
    const mimeType = 'video/webm;codecs=vp9,opus';
    const chunk = new Blob(['recorded chunk'], { type: mimeType });
    const recorder: any = {
      state: 'inactive', mimeType,
      start: jasmine.createSpy('start').and.callFake(function (this: any) { this.state = 'recording'; }),
      stop: jasmine.createSpy('stop').and.callFake(function (this: any) {
        this.state = 'inactive'; this.ondataavailable?.({ data: chunk }); this.onstop?.(new Event('stop'));
      }), ondataavailable: null, onerror: null, onstop: null
    };
    const recorderConstructor = spyOn(window as any, 'MediaRecorder').and.returnValue(recorder);
    (window as any).MediaRecorder.isTypeSupported = () => true;
    await component.startRecording();
    fixture.detectChanges();
    const preview = fixture.nativeElement.querySelector('.live-video') as HTMLVideoElement;
    expect(component.isRecording).toBeTrue();
    expect(preview.muted).toBeTrue();
    expect(preview.autoplay).toBeTrue();
    expect(preview.srcObject).toBe(stream);
    expect(recorderConstructor).toHaveBeenCalledWith(stream, { mimeType });
    component.stopRecording();
    fixture.detectChanges();
    expect(recorder.stop).toHaveBeenCalled();
    expect(component.recordingBlob?.size).toBe(chunk.size);
    expect(component.recordingBlob?.type).toBe(mimeType);
    expect(component.videoUrl).toMatch(/^blob:/);
    expect(component.workflowState).toBe('recording-stopped');
    expect(fixture.nativeElement.querySelector('audio[controls]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('video.recorded-video[controls]')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Submit Recording');
    component.ngOnDestroy();
  });

  it('rejects silence locally without calling transcription and preserves the recording', async () => {
    component.recordingBlob = recording; component.elapsedSeconds = 4;
    audioAnalysis.prepare.and.resolveTo({ blob: new Blob(['silent wav']), durationSeconds: 4, speechDetected: false, peakRms: 0, activeRatio: 0, voicedLikeRatio: 0 });
    await component.submitRecording();
    expect(evaluationService.transcribe).not.toHaveBeenCalled();
    expect(evaluationService.evaluate).not.toHaveBeenCalled();
    expect(component.workflowState).toBe('no-speech');
    expect(component.evaluationResult).toBeNull();
    expect(component.recordingBlob).toBe(recording);
  });

  it('completes transcription then evaluation and displays only returned results', async () => {
    component.recordingBlob = recording; component.elapsedSeconds = 12; component.challengeName = 'Picture Description'; component.prompt = 'Describe the scene.';
    await component.submitRecording();
    fixture.detectChanges();
    expect(evaluationService.transcribe).toHaveBeenCalledWith(jasmine.objectContaining({ recording: jasmine.any(Blob), expectedLanguage: 'en' }));
    expect(evaluationService.evaluate).toHaveBeenCalledWith(jasmine.objectContaining({ transcription, challengeName: 'Picture Description', prompt: 'Describe the scene.' }));
    expect(component.evaluationResult).toBe(response);
    expect(component.workflowState).toBe('completed');
    expect(fixture.nativeElement.textContent).toContain('81');
    expect(fixture.nativeElement.textContent).toContain(transcription.transcript);
  });

  it('retains the transcript after evaluation failure and retries evaluation without retranscribing', async () => {
    component.recordingBlob = recording; component.elapsedSeconds = 12;
    evaluationService.evaluate.and.returnValues(throwError(() => ({ status: 503, error: { error: 'Temporary provider issue' } })), of(response));
    await component.submitRecording();
    expect(component.workflowState).toBe('evaluation-failed');
    expect(component.transcriptionResult).toEqual(transcription);
    expect(component.recordingBlob).toBe(recording);
    await component.submitRecording();
    expect(evaluationService.transcribe).toHaveBeenCalledTimes(1);
    expect(evaluationService.evaluate).toHaveBeenCalledTimes(2);
    expect(component.workflowState).toBe('completed');
  });

  it('maps one-word transcript rejection to insufficient response and never evaluates', async () => {
    component.recordingBlob = recording; component.elapsedSeconds = 5;
    evaluationService.transcribe.and.returnValue(throwError(() => ({ status: 422, error: { code: 'INSUFFICIENT_RESPONSE', error: 'Your response is too short.' } })));
    await component.submitRecording();
    expect(component.workflowState).toBe('insufficient-response');
    expect(evaluationService.evaluate).not.toHaveBeenCalled();
    expect(component.recordingBlob).toBe(recording);
  });

  it('shows language mismatch and leaves scores empty', async () => {
    component.recordingBlob = recording; component.elapsedSeconds = 8;
    evaluationService.transcribe.and.returnValue(throwError(() => ({ status: 422, error: { code: 'LANGUAGE_MISMATCH', error: 'Record your response in English.' } })));
    await component.submitRecording();
    expect(component.submissionError).toContain('English');
    expect(component.evaluationResult).toBeNull();
    expect(component.workflowState).toBe('transcription-failed');
  });
});
