import { Component } from '@angular/core';

@Component({
  selector: 'app-contact',
  templateUrl: './contact.component.html',
  styleUrls: ['./contact.component.css']
})
export class ContactComponent {
  message = '';

  submitMessage(event: Event): void {
    event.preventDefault();
    this.message = 'Your message was not sent because no contact service is connected to this app.';
  }
}
