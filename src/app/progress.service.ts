import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Badge { id: string; name: string; description: string; icon: string; earned: boolean; earnedAt: string | null; progress: { current: number; required: number } | null; }
export interface ChallengeHistoryItem {
  id: string; challengeId: string; challengeName: string; category: string; completedAt: string;
  durationSeconds: number; transcript?: string; overallScore: number; skillScores?: Record<string, number>;
  evaluation?: any; xpEarned: number; status: string;
}
export interface GamificationProgress {
  profile: {
    id: number; username: string; displayName: string; totalXp: number; currentLevel: number;
    challengesCompleted: number; createdAt: string; currentStreak: number; longestStreak: number;
    lastPracticeDate: string | null; levelProgress: { level: number; currentFloor: number; nextLevelXp: number; progressXp: number; progressNeeded: number };
  };
  badges: Badge[]; recentBadges: Badge[]; recentAttempts: ChallengeHistoryItem[];
  calendar: Array<{ date: string; practiced: boolean; count: number }>;
}
export interface LeaderboardResult {
  period: string; total: number; currentUserRank: number | null;
  entries: Array<{ id: number; username: string; displayName: string; currentLevel: number; currentStreak: number; xp: number; rank: number; isCurrentUser: boolean }>;
}

@Injectable({ providedIn: 'root' })
export class ProgressService {
  constructor(private http: HttpClient) {}
  getProgress(): Observable<GamificationProgress> { return this.http.get<GamificationProgress>('/api/progress'); }
  getHistory(limit = 50, offset = 0): Observable<{ attempts: ChallengeHistoryItem[]; limit: number; offset: number }> {
    return this.http.get<{ attempts: ChallengeHistoryItem[]; limit: number; offset: number }>('/api/history', { params: { limit, offset } });
  }
  getLeaderboard(period: 'all' | 'weekly' = 'all', limit = 50, offset = 0): Observable<LeaderboardResult> {
    return this.http.get<LeaderboardResult>('/api/leaderboard', { params: { period, limit, offset } });
  }
}
