import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-signup',
  templateUrl: './signup.component.html',
  styleUrls: ['./signup.component.css']
})
export class SignupComponent {
  message = '';
  displayName = '';
  username = '';
  email = '';
  password = '';
  confirmPassword = '';
  showPassword = false;
  showConfirmPassword = false;
  loading = false;
  successMessage = '';

  constructor(private auth: AuthService, private router: Router) {}

  submitSignup(): void {
    if (this.loading) return;
    if (this.password !== this.confirmPassword) { this.message = 'The passwords do not match.'; return; }
    this.loading = true;
    this.message = '';
    this.auth.register({ username: this.username, displayName: this.displayName, email: this.email, password: this.password }).subscribe({
      next: () => {
        this.loading = false;
        this.successMessage = 'Account created successfully! Please log in with your credentials.';
        setTimeout(() => void this.router.navigateByUrl('/login'), 1000);
      },
      error: error => { this.loading = false; this.message = error?.error?.error || 'Account creation failed. Please try again.'; }
    });
  }
}
