import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { SpeechEvaluationResponse, SpeechTranscriptionResponse } from './evaluation.models';

export interface TranscriptionSubmission {
  recording: Blob;
  challengeName: string;
  prompt: string;
  activityId: string;
  expectedLanguage: string;
}

export interface EvaluationSubmission {
  transcription: SpeechTranscriptionResponse;
  challengeName: string;
  prompt: string;
  activityId: string;
  expectedLanguage: string;
}

@Injectable({ providedIn: 'root' })
export class SpeechEvaluationService {
  constructor(private http: HttpClient) {}

  transcribe(submission: TranscriptionSubmission): Observable<SpeechTranscriptionResponse> {
    const form = new FormData();
    const file = new File([submission.recording], 'speaking-practice.wav', { type: 'audio/wav' });
    form.append('recording', file);
    form.append('durationSeconds', '0'); // The server derives duration from the PCM WAV data.
    form.append('challengeName', submission.challengeName);
    form.append('prompt', submission.prompt);
    form.append('activityId', submission.activityId);
    form.append('expectedLanguage', submission.expectedLanguage);
    return this.http.post<SpeechTranscriptionResponse>('/api/transcriptions', form);
  }

  evaluate(submission: EvaluationSubmission): Observable<SpeechEvaluationResponse> {
    return this.http.post<SpeechEvaluationResponse>('/api/evaluations', {
      recordingId: submission.transcription.recordingId,
      expectedLanguage: submission.expectedLanguage
    });
  }
}
