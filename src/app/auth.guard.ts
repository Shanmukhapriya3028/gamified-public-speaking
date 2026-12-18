import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Observable, map } from 'rxjs';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class AuthGuard implements CanActivate {
  constructor(private auth: AuthService, private router: Router) {}
  canActivate(_route: ActivatedRouteSnapshot, state: RouterStateSnapshot): Observable<boolean | UrlTree> {
    return this.auth.loadCurrentUser().pipe(map(user => user ? true : this.router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } })));
  }
}

@Injectable({ providedIn: 'root' })
export class GuestOnlyGuard implements CanActivate {
  constructor(private auth: AuthService, private router: Router) {}
  canActivate(): Observable<boolean | UrlTree> {
    return this.auth.loadCurrentUser().pipe(map(user => user ? this.router.createUrlTree(['/dashboard']) : true));
  }
}
