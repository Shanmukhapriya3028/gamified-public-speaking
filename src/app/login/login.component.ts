import { Component } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {
  message = '';
  username = '';
  password = '';
  showPassword = false;
  loading = false;

  constructor(private auth: AuthService, private router: Router, private route: ActivatedRoute) {}

  submitLogin(): void {
    if (this.loading) return;
    this.loading = true;
    this.message = '';
    this.auth.login({ username: this.username, password: this.password }).subscribe({
      next: () => { this.loading = false; void this.router.navigateByUrl(this.returnUrl()); },
      error: error => { this.loading = false; this.message = error?.error?.error || 'Sign in failed. Please try again.'; }
    });
  }

  private returnUrl(): string {
    const path = this.route.snapshot.queryParamMap.get('returnUrl') || '/dashboard';
    return path.startsWith('/') && !path.startsWith('//') ? path : '/dashboard';
  }
}
