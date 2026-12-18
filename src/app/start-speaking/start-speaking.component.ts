import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, Subscription } from 'rxjs';
import { SPEAKING_ACTIVITIES } from '../speaking-activities';
import { SpeechEvaluationResponse, SpeechTranscriptionResponse } from '../evaluation.models';
import { SpeechAudioAnalysisService } from '../speech-audio-analysis.service';
import { SpeechEvaluationService } from '../speech-evaluation.service';

export type EvaluationWorkflowState =
  | 'idle' | 'recording' | 'recording-stopped' | 'uploading' | 'transcribing' | 'validating'
  | 'evaluating' | 'completed' | 'no-speech' | 'insufficient-response'
  | 'transcription-failed' | 'evaluation-failed';

interface SkillAssessment {
  name: string;
  criterion: SpeechEvaluationResponse['evaluation']['criteria'][number] | null;
  score: number | null;
  explanation: string;
  strengths: string;
  improvements: string;
}

@Component({
  selector: 'app-start-speaking',
  templateUrl: './start-speaking.component.html',
  styleUrls: ['./start-speaking.component.css']
})
export class StartSpeakingComponent implements OnInit, OnDestroy {
  @ViewChild('liveVideo') liveVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('recordedVideo') recordedVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('recordedAudio') recordedAudio?: ElementRef<HTMLAudioElement>;
  @ViewChild('transcriptCard') transcriptCard?: ElementRef<HTMLElement>;

  videoStream: MediaStream | null = null;
  mediaRecorder: MediaRecorder | null = null;
  recordedChunks: Blob[] = [];
  recordingBlob: Blob | null = null;
  videoUrl: string | null = null;
  isRecording = false;
  isStarting = false;
  isFinalizing = false;
  elapsedSeconds = 0;
  errorMessage = '';
  submissionError = '';
  copyMessage = '';
  isSubmitting = false;
  evaluationResult: SpeechEvaluationResponse | null = null;
  transcriptionResult: SpeechTranscriptionResponse | null = null;
  recordingStatus = '';
  workflowState: EvaluationWorkflowState = 'idle';
  activityId = 'impromptu';
  challengeName = 'Impromptu Speaking';
  prompt = '';
  instructions: string[] = [];
  expectedLanguage = 'en';
  durationMinutes = 3;
  private timerHandle: ReturnType<typeof setInterval> | null = null;
  private routeSubscription?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private zone: NgZone,
    private evaluationService: SpeechEvaluationService,
    private audioAnalysis: SpeechAudioAnalysisService
  ) {}

  ngOnInit(): void {
    this.routeSubscription = this.route.queryParamMap.subscribe(params => {
      const activity = SPEAKING_ACTIVITIES.find(item => item.id === params.get('activity'));
      this.activityId = activity?.id || 'impromptu';
      this.challengeName = params.get('challenge') || activity?.name || 'Impromptu Speaking';
      this.prompt = params.get('prompt') || activity?.prompt || SPEAKING_ACTIVITIES[0].prompt;
      this.instructions = params.get('instructions')?.split('|').filter(Boolean) || activity?.instructions || SPEAKING_ACTIVITIES[0].instructions;
      this.expectedLanguage = activity?.expectedLanguage || 'en';
      const duration = Number(params.get('duration') || activity?.durationMinutes || 3);
      this.durationMinutes = Number.isFinite(duration) && duration > 0 ? duration : 3;
    });
  }

  get formattedTime(): string {
    const minutes = Math.floor(this.elapsedSeconds / 60).toString().padStart(2, '0');
    const seconds = (this.elapsedSeconds % 60).toString().padStart(2, '0');
    return `${minutes}:${seconds}`;
  }

  get workflowMessage(): string {
    const messages: Record<EvaluationWorkflowState, string> = {
      idle: '', recording: 'Recording your answer', 'recording-stopped': 'Recording saved and ready to review',
      uploading: 'Preparing your audio securely', transcribing: 'Transcribing your speech', validating: 'Checking speech and transcript quality',
      evaluating: 'Evaluating your response against the challenge', completed: 'Assessment complete',
      'no-speech': 'No speech detected', 'insufficient-response': 'More speech is needed',
      'transcription-failed': 'Transcription could not be completed', 'evaluation-failed': 'Evaluation could not be completed'
    };
    return messages[this.workflowState];
  }

  get performanceLabel(): string {
    const score = this.evaluationResult?.evaluation.overallScore;
    if (score === undefined) return '';
    if (score >= 85) return 'Excellent';
    if (score >= 70) return 'Good progress';
    if (score >= 50) return 'Developing';
    return 'Needs improvement';
  }

  get skillAssessments(): SkillAssessment[] {
    const evaluation = this.evaluationResult?.evaluation;
    if (!evaluation) return [];
    const item = (name: string, criterion: string): SkillAssessment => {
      const detail = evaluation.criteria.find(entry => entry.criterion === criterion) || null;
      return {
        name, criterion: detail, score: detail?.score ?? null,
        explanation: detail?.explanation || '',
        strengths: detail?.strengths[0] || '',
        improvements: detail?.improvements[0] || ''
      };
    };
    return [
      item('Fluency', 'fluency'), item('Grammar', 'grammar'), item('Vocabulary', 'vocabulary'),
      item('Speaking Pace', 'speaking_pace'), item('Filler Words', 'filler_words'),
      item('Content Relevance', 'content_relevance'), item('Response Structure', 'response_structure'),
      { name: 'Pronunciation', criterion: null, score: null, explanation: evaluation.pronunciation.explanation, strengths: '', improvements: '' }
    ];
  }

  async startRecording(): Promise<void> {
    if (this.isStarting || this.isRecording || this.isFinalizing || this.isSubmitting) return;
    this.errorMessage = '';
    this.recordingStatus = '';
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      this.errorMessage = 'Recording is not supported by this browser. Try a current version of Chrome, Edge, or Firefox.';
      return;
    }
    this.isStarting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      this.videoStream = stream;
      if (this.liveVideo) {
        const preview = this.liveVideo.nativeElement;
        preview.muted = true;
        preview.autoplay = true;
        preview.playsInline = true;
        preview.srcObject = stream;
        void preview.play().catch(() => undefined);
      }
      const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        .find(type => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      this.mediaRecorder = recorder;
      this.recordedChunks = [];
      this.elapsedSeconds = 0;
      recorder.ondataavailable = event => this.zone.run(() => {
        if (event.data.size > 0) this.recordedChunks.push(event.data);
      });
      recorder.onerror = () => this.zone.run(() => {
        this.errorMessage = 'The recording could not be completed. Please try again.';
        this.recordingStatus = 'Recording failed.';
        this.workflowState = 'transcription-failed';
        this.isRecording = false;
        this.isFinalizing = false;
        this.clearTimer();
        this.stopStream();
      });
      recorder.onstop = () => this.zone.run(() => {
        const chunkType = this.recordedChunks.find(chunk => chunk.type)?.type;
        const recording = new Blob(this.recordedChunks, { type: recorder.mimeType || chunkType || 'video/webm' });
        this.recordingBlob = recording;
        this.recordedChunks = [];
        this.isRecording = false;
        this.isFinalizing = false;
        this.clearTimer();
        this.stopStream();
        if (!recording.size) {
          this.errorMessage = 'No audio or video data was captured. Check your devices and try again.';
          this.recordingStatus = 'No recording was saved.';
          this.recordingBlob = null;
          return;
        }
        if (this.videoUrl) URL.revokeObjectURL(this.videoUrl);
        this.videoUrl = URL.createObjectURL(recording);
        this.recordingStatus = `Recording ready · ${this.formattedTime}`;
        this.workflowState = 'recording-stopped';
        setTimeout(() => {
          this.recordedVideo?.nativeElement.load();
          this.recordedAudio?.nativeElement.load();
        });
      });
      recorder.start(250);
      this.clearSavedRecording();
      this.isRecording = true;
      this.workflowState = 'recording';
      this.recordingStatus = 'Recording in progress.';
      this.timerHandle = setInterval(() => this.elapsedSeconds++, 1000);
    } catch (error) {
      const name = (error as DOMException)?.name;
      this.errorMessage = name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Camera and microphone access was denied. Allow access in your browser settings, then try again.'
        : name === 'NotFoundError'
          ? 'No camera or microphone was found. Connect a device and try again.'
          : name === 'NotReadableError' || name === 'AbortError'
            ? 'Your camera or microphone is busy in another app. Close the other app and try again.'
            : 'Could not start recording. Check that your camera and microphone are available.';
      this.stopStream();
    } finally {
      this.isStarting = false;
    }
  }

  stopRecording(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') return;
    this.isRecording = false;
    this.isFinalizing = true;
    this.recordingStatus = 'Finishing and saving your recording…';
    this.clearTimer();
    try { this.mediaRecorder.stop(); }
    catch {
      this.isFinalizing = false;
      this.errorMessage = 'The recording could not be finalized. Please try recording again.';
      this.recordingStatus = 'Recording failed.';
      this.stopStream();
    }
  }

  async submitRecording(): Promise<void> {
    if (this.isSubmitting) return;
    this.submissionError = '';
    this.copyMessage = '';
    if (!this.recordingBlob) {
      this.submissionError = 'Record and stop a session before submitting it.';
      return;
    }
    if (this.elapsedSeconds < 1) {
      this.submissionError = 'Record for at least one second before submitting.';
      return;
    }

    this.isSubmitting = true;
    this.evaluationResult = null;
    try {
      if (!this.transcriptionResult) {
        this.workflowState = 'uploading';
        const prepared = await this.audioAnalysis.prepare(this.recordingBlob);
        if (prepared.durationSeconds < 0.25 || !prepared.speechDetected) {
          this.workflowState = 'no-speech';
          this.submissionError = "We couldn't detect your speech. Please check your microphone and try recording again.";
          return;
        }
        this.workflowState = 'transcribing';
        this.transcriptionResult = await firstValueFrom(this.evaluationService.transcribe({
          recording: prepared.blob,
          challengeName: this.challengeName,
          prompt: this.prompt,
          activityId: this.activityId,
          expectedLanguage: this.expectedLanguage
        }));
        this.workflowState = 'validating';
        await new Promise(resolve => setTimeout(resolve, 250));
      }

      this.workflowState = 'evaluating';
      this.evaluationResult = await firstValueFrom(this.evaluationService.evaluate({
        transcription: this.transcriptionResult,
        challengeName: this.challengeName,
        prompt: this.prompt,
        activityId: this.activityId,
        expectedLanguage: this.expectedLanguage
      }));
      this.workflowState = 'completed';
    } catch (error: any) {
      const code = error?.error?.code;
      const apiMessage = error?.error?.error;
      this.submissionError = typeof apiMessage === 'string' ? apiMessage : 'The assessment failed. Your recording is still available; please retry.';
      if (code === 'NO_SPEECH_DETECTED' || code === 'NO_SPEECH_UNDERSTOOD') this.workflowState = 'no-speech';
      else if (code === 'INSUFFICIENT_RESPONSE') this.workflowState = 'insufficient-response';
      else if (code === 'LANGUAGE_MISMATCH') this.workflowState = 'transcription-failed';
      else if (this.transcriptionResult) this.workflowState = 'evaluation-failed';
      else this.workflowState = 'transcription-failed';
    } finally {
      this.isSubmitting = false;
    }
  }

  async copyTranscript(): Promise<void> {
    const transcript = this.evaluationResult?.transcript || this.transcriptionResult?.transcript;
    if (!transcript) return;
    try {
      await navigator.clipboard.writeText(transcript);
      this.copyMessage = 'Transcript copied';
    } catch {
      this.copyMessage = 'Copy is unavailable in this browser';
    }
  }

  reviewRecording(): void {
    this.recordedAudio?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    void this.recordedAudio?.nativeElement.play().catch(() => undefined);
  }

  tryAnotherChallenge(): void { void this.router.navigate(['/new-challenge']); }
  practiceAgain(): void { void this.startRecording(); }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    this.clearTimer();
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.ondataavailable = null;
      this.mediaRecorder.onerror = null;
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.stop();
    }
    this.stopStream();
    if (this.videoUrl) URL.revokeObjectURL(this.videoUrl);
  }

  private clearTimer(): void {
    if (this.timerHandle !== null) clearInterval(this.timerHandle);
    this.timerHandle = null;
  }

  private stopStream(): void {
    this.videoStream?.getTracks().forEach(track => track.stop());
    this.videoStream = null;
    if (this.liveVideo) this.liveVideo.nativeElement.srcObject = null;
  }

  private clearSavedRecording(): void {
    if (this.videoUrl) URL.revokeObjectURL(this.videoUrl);
    this.videoUrl = null;
    this.recordingBlob = null;
    this.recordedChunks = [];
    this.recordingStatus = '';
    this.submissionError = '';
    this.transcriptionResult = null;
    this.evaluationResult = null;
    this.workflowState = 'idle';
  }
}
