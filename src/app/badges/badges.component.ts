import { Component, OnInit } from '@angular/core';
import { Badge, ProgressService } from '../progress.service';

@Component({ selector: 'app-badges', templateUrl: './badges.component.html', styleUrls: ['./badges.component.css'] })
export class BadgesComponent implements OnInit {
  badges: Badge[] = [];
  loading = true;
  error = '';
  constructor(private progressService: ProgressService) {}
  ngOnInit(): void {
    this.progressService.getProgress().subscribe({
      next: value => { this.badges = value.badges; this.loading = false; },
      error: error => { this.error = error?.error?.error || 'Achievements could not be loaded.'; this.loading = false; }
    });
  }
  get earnedCount(): number { return this.badges.filter(badge => badge.earned).length; }
}
