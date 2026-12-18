import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({
    imports: [RouterTestingModule, HttpClientTestingModule],
    declarations: [AppComponent]
  }));

  it('waits for the initial session check before showing public navigation', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
    http.expectOne('/api/auth/me').flush({ error: 'Sign in required.' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a'));
    expect(links.map(link => link.textContent?.trim())).toEqual([
      'Home', 'Features', 'How It Works', 'Login', 'Sign up'
    ]);
    expect(links.every(link => link.getAttribute('href'))).toBeTrue();
    http.verify();
  });

  it('shows only authenticated application navigation after restoring a session', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/auth/me').flush({
      user: { id: 1, username: 'speaker_one', email: 'speaker@example.test', displayName: 'Speaker One', createdAt: '2026-01-01T00:00:00.000Z' }
    });
    fixture.detectChanges();

    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a'));
    expect(links.map(link => link.textContent?.trim())).toEqual([
      'Dashboard', 'Speaking Challenges', 'Practice / My Progress', 'History', 'Badges', 'Leaderboard', 'Profile'
    ]);
    expect(fixture.nativeElement.textContent).not.toContain('Sign up');
    expect(fixture.nativeElement.textContent).not.toContain('How It Works');
    http.verify();
  });
});
