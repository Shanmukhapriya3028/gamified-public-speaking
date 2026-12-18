import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { HttpClientModule } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { AppComponent } from './app.component';
import { HomeComponent } from './home/home.component';
import { FeaturesComponent } from './features/features.component';
import { AboutComponent } from './about/about.component';
import { ContactComponent } from './contact/contact.component';
import { AdminComponent } from './admin/admin.component';
import { LoginComponent } from './login/login.component';
import { SignupComponent } from './signup/signup.component';
import { AppRoutingModule } from './app-routing.module';
import { StartSpeakingComponent } from './start-speaking/start-speaking.component';
import { NewChallengeComponent } from './new-challenge/new-challenge.component'; // Import AppRoutingModule
import { DashboardComponent } from './dashboard/dashboard.component';
import { ChallengeHistoryComponent } from './history/challenge-history.component';
import { LeaderboardComponent } from './leaderboard/leaderboard.component';
import { BadgesComponent } from './badges/badges.component';
import { ProfileComponent } from './profile/profile.component';

@NgModule({
  declarations: [
    AppComponent,
    HomeComponent,
    FeaturesComponent,
    AboutComponent,
    ContactComponent,
    AdminComponent,
    LoginComponent,
    SignupComponent,
    StartSpeakingComponent,
    NewChallengeComponent,
    DashboardComponent,
    ChallengeHistoryComponent,
    LeaderboardComponent,
    BadgesComponent,
    ProfileComponent
  ],
  imports: [
    BrowserModule,
    HttpClientModule,
    FormsModule,
    AppRoutingModule  // Make sure AppRoutingModule is imported
  ],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule { }
