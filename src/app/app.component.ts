import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit {
  title = 'gamified-speaking-app';
  mobileMenuOpen = false;
  logoutError = '';
  get user$() { return this.auth.user$; }
  get authReady$() { return this.auth.initialized$; }
  sessionError = '';

  constructor(private auth: AuthService, private router: Router) {}

  ngOnInit(): void {
    this.auth.loadCurrentUser().subscribe({
      error: () => { this.sessionError = 'Unable to verify your session. Check the API connection and reload.'; }
    });
  }

  toggleMobileMenu(): void { this.mobileMenuOpen = !this.mobileMenuOpen; }
  closeMobileMenu(): void { this.mobileMenuOpen = false; }

  logout(): void {
    this.logoutError = '';
    this.auth.logout().subscribe({
      next: () => {
        this.closeMobileMenu();
        void this.router.navigate(['/']);
      },
      error: () => { this.logoutError = 'Unable to log out. Please try again.'; }
    });
  }
}
