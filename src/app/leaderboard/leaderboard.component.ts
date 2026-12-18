import { Component, OnInit } from '@angular/core';
import { LeaderboardResult, ProgressService } from '../progress.service';

@Component({ selector: 'app-leaderboard', templateUrl: './leaderboard.component.html', styleUrls: ['./leaderboard.component.css'] })
export class LeaderboardComponent implements OnInit {
  period: 'all' | 'weekly' = 'all';
  result: LeaderboardResult | null = null;
  loading = true;
  error = '';
  constructor(private progressService: ProgressService) {}
  ngOnInit(): void { this.load(); }
  setPeriod(period: 'all' | 'weekly'): void { this.period = period; this.load(); }
  private load(): void {
    this.loading = true; this.error = '';
    this.progressService.getLeaderboard(this.period).subscribe({ next: value => { this.result = value; this.loading = false; }, error: error => { this.error = error?.error?.error || 'Leaderboard could not be loaded.'; this.loading = false; } });
  }
}
