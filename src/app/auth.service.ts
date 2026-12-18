import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, Observable, catchError, finalize, map, of, shareReplay, tap, throwError } from 'rxjs';

export interface AppUser { id: number; username: string; email?: string | null; displayName: string; createdAt: string; }
interface AuthResponse { user: AppUser; }

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly userSubject = new BehaviorSubject<AppUser | null>(null);
  private readonly initializedSubject = new BehaviorSubject(false);
  private currentUserRequest: Observable<AppUser | null> | null = null;
  readonly user$ = this.userSubject.asObservable();
  readonly initialized$ = this.initializedSubject.asObservable();
  constructor(private http: HttpClient) {}

  get user(): AppUser | null { return this.userSubject.value; }

  register(input: { username: string; displayName: string; email: string; password: string }): Observable<AppUser> {
    return this.http.post<AuthResponse>('/api/auth/register', input).pipe(map(result => result.user));
  }

  login(input: { username: string; password: string }): Observable<AppUser> {
    return this.http.post<AuthResponse>('/api/auth/login', input).pipe(
      map(result => result.user),
      tap(user => {
        this.userSubject.next(user);
        this.initializedSubject.next(true);
      })
    );
  }

  loadCurrentUser(): Observable<AppUser | null> {
    if (this.currentUserRequest) return this.currentUserRequest;

    this.currentUserRequest = this.http.get<AuthResponse>('/api/auth/me').pipe(
      map(result => result.user),
      catchError(error => error instanceof HttpErrorResponse && error.status === 401
        ? of(null)
        : throwError(() => error)),
      tap(user => {
        this.userSubject.next(user);
        this.initializedSubject.next(true);
      }),
      finalize(() => { this.currentUserRequest = null; }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.currentUserRequest;
  }

  logout(): Observable<void> {
    return this.http.post('/api/auth/logout', {}).pipe(
      map(() => undefined),
      tap(() => {
        this.userSubject.next(null);
        this.initializedSubject.next(true);
      })
    );
  }
}
