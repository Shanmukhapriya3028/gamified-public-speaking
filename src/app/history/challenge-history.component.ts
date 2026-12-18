import { Component, OnInit } from '@angular/core';
import { ChallengeHistoryItem, ProgressService } from '../progress.service';

@Component({ selector: 'app-challenge-history', templateUrl: './challenge-history.component.html', styleUrls: ['./challenge-history.component.css'] })
export class ChallengeHistoryComponent implements OnInit {
  attempts: ChallengeHistoryItem[] = [];
  loading = true;
  error = '';
  constructor(private progressService: ProgressService) {}
  ngOnInit(): void {
    this.progressService.getHistory().subscribe({ next: value => { this.attempts = value.attempts; this.loading = false; }, error: error => { this.error = error?.error?.error || 'History could not be loaded.'; this.loading = false; } });
  }
}
