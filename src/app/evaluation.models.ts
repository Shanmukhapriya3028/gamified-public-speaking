export interface SpeechMetrics {
  durationSeconds: number;
  wordCount: number;
  wordsPerMinute: number;
  fillerWordCount: number;
  fillerWordExamples: string[];
  speechActivitySeconds?: number;
  speechWordsPerMinute?: number;
}

export interface SpeechTranscriptionResponse {
  recordingId: string;
  transcript: string;
  detectedLanguage: string;
  expectedLanguage: string;
  metrics: SpeechMetrics;
  audioAnalysis?: {
    valid: boolean;
    speechDetected: boolean;
    durationSeconds: number;
    activeRatio?: number;
    voicedLikeRatio?: number;
  } | null;
}

export interface PronunciationResult {
  score: null;
  available: false;
  explanation: string;
}

export interface SpeechEvaluation {
  overallScore: number;
  overallFeedback: string;
  detailedFeedback: string;
  practiceRecommendation: string;
  criteria: SpeechCriterionEvaluation[];
  fluencyScore: number;
  grammarScore: number;
  vocabularyScore: number;
  speakingPaceScore: number;
  fillerWordsScore: number;
  contentRelevanceScore: number;
  responseStructureScore: number;
  fluencyFeedback: string;
  grammarFeedback: string;
  vocabularyFeedback: string;
  speakingPaceFeedback: string;
  fillerWordsFeedback: string;
  contentRelevanceFeedback: string;
  responseStructureFeedback: string;
  strengths: string[];
  weaknesses: string[];
  suggestions: string[];
  pronunciation: PronunciationResult;
}

export interface SpeechCriterionEvaluation {
  criterion: string;
  score: number;
  explanation: string;
  strengths: string[];
  improvements: string[];
}

export interface SpeechEvaluationResponse {
  transcript: string;
  detectedLanguage: string;
  evaluatedAt: string;
  metrics: SpeechMetrics;
  evaluation: SpeechEvaluation;
  gamification: {
    alreadyCompleted: boolean;
    attemptId: string;
    xpEarned: number;
    totalXp?: number;
    currentLevel?: number;
    currentStreak?: number;
    longestStreak?: number;
    newlyUnlockedBadges: Array<{ id: string; name: string; description: string; icon: string; earnedAt?: string }>;
  };
}
