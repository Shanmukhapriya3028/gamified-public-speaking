import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { Router } from '@angular/router';

import { SignupComponent } from './signup.component';
import { AuthService } from '../auth.service';

describe('SignupComponent', () => {
  let component: SignupComponent;
  let fixture: ComponentFixture<SignupComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CommonModule, FormsModule, HttpClientTestingModule, RouterTestingModule],
      declarations: [SignupComponent]
    });
    fixture = TestBed.createComponent(SignupComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows a confirmation error as soon as the entered passwords differ', () => {
    component.password = 'a-valid-password';
    component.confirmPassword = 'a-different-password';
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Passwords do not match.');
  });

  it('shows success, redirects to login, and does not create an authenticated session', fakeAsync(() => {
    component.displayName = 'Speaker One';
    component.username = 'speaker_one';
    component.email = 'speaker@example.test';
    component.password = 'a-valid-password';
    component.confirmPassword = 'a-valid-password';
    const router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));

    component.submitSignup();

    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/auth/register').flush({
      user: { id: 1, username: 'speaker_one', email: 'speaker@example.test', displayName: 'Speaker One', createdAt: '2026-01-01T00:00:00.000Z' }
    });

    expect(component.successMessage).toBe('Account created successfully! Please log in with your credentials.');
    expect(TestBed.inject(AuthService).user).toBeNull();
    http.expectNone('/api/auth/login');
    tick(1000);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
    http.verify();
  }));
});
