import { Component } from '@angular/core';

@Component({
  selector: 'app-admin',
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css']
})
export class AdminComponent {
  message = '';

  showUnavailableSection(section: string): void {
    this.message = `${section} are unavailable because no admin API or user database is connected.`;
  }
}
