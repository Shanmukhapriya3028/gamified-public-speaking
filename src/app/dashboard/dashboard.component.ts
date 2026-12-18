import { Component, OnInit } from '@angular/core';
import { ProgressService, GamificationProgress, LeaderboardResult } from '../progress.service';

@Component({ selector: 'app-dashboard', templateUrl: './dashboard.component.html', styleUrls: ['./dashboard.component.css'] })
export class DashboardComponent implements OnInit {
  progress: GamificationProgress | null = null;
  leaderboard: LeaderboardResult | null = null;
  loading = true;
  error = '';
  constructor(private progressService: ProgressService) {}
  countEarned(badges: Array<{ earned: boolean }>): number { return badges.filter(badge => badge.earned).length; }
  ngOnInit(): void {
    this.progressService.getProgress().subscribe({
      next: value => { this.progress = value; this.loading = false; },
      error: error => { this.error = error?.error?.error || 'Progress could not be loaded.'; this.loading = false; }
    });
    this.progressService.getLeaderboard('all', 5).subscribe({ next: value => this.leaderboard = value });
  }
}
