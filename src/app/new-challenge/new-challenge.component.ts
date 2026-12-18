import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { SPEAKING_ACTIVITIES, SpeakingActivity } from '../speaking-activities';

@Component({
  selector: 'app-new-challenge',
  templateUrl: './new-challenge.component.html',
  styleUrls: ['./new-challenge.component.css']
})
export class NewChallengeComponent {
  readonly activities = SPEAKING_ACTIVITIES;
  selectedActivity: SpeakingActivity | null = null;

  constructor(private router: Router) {}

  selectActivity(activity: SpeakingActivity): void { this.selectedActivity = activity; }

  beginActivity(): void {
    if (!this.selectedActivity) return;
    this.router.navigate(['/start-speaking'], {
      queryParams: {
        activity: this.selectedActivity.id,
        challenge: this.selectedActivity.name,
        prompt: this.selectedActivity.prompt,
        duration: this.selectedActivity.durationMinutes,
        instructions: this.selectedActivity.instructions.join('|')
      }
    });
  }
}
