import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { FeaturesComponent } from './features/features.component';
import { AboutComponent } from './about/about.component';
import { ContactComponent } from './contact/contact.component';
import { LoginComponent } from './login/login.component';
import { SignupComponent } from './signup/signup.component';
import { HomeComponent } from './home/home.component';
import { StartSpeakingComponent } from './start-speaking/start-speaking.component';
import { NewChallengeComponent } from './new-challenge/new-challenge.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { AuthGuard, GuestOnlyGuard } from './auth.guard';
import { ChallengeHistoryComponent } from './history/challenge-history.component';
import { LeaderboardComponent } from './leaderboard/leaderboard.component';
import { BadgesComponent } from './badges/badges.component';
import { ProfileComponent } from './profile/profile.component';

const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'features', component: FeaturesComponent },
  { path: 'dashboard', component: DashboardComponent, canActivate: [AuthGuard] },
  { path: 'about', component: AboutComponent },
  { path: 'contact', component: ContactComponent },
  { path: 'login', component: LoginComponent, canActivate: [GuestOnlyGuard] },
  { path: 'start-speaking', component: StartSpeakingComponent, canActivate: [AuthGuard] },
  { path: 'new-challenge', component: NewChallengeComponent, canActivate: [AuthGuard] },
  { path: 'history', component: ChallengeHistoryComponent, canActivate: [AuthGuard] },
  { path: 'leaderboard', component: LeaderboardComponent, canActivate: [AuthGuard] },
  { path: 'badges', component: BadgesComponent, canActivate: [AuthGuard] },
  { path: 'profile', component: ProfileComponent, canActivate: [AuthGuard] },
  { path: 'signup', component: SignupComponent, canActivate: [GuestOnlyGuard] },
  { path: '**', redirectTo: '' }
];

@NgModule({
  // Hash URLs let a static host serve deep links after refresh without an API rewrite rule.
  imports: [RouterModule.forRoot(routes, {
    useHash: true,
    anchorScrolling: 'enabled',
    scrollPositionRestoration: 'enabled'
  })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
