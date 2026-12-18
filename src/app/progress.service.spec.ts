import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProgressService } from './progress.service';

describe('ProgressService', () => {
  let service: ProgressService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(ProgressService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('loads persistent dashboard progress from the authenticated API', () => {
    service.getProgress().subscribe();
    const request = http.expectOne('/api/progress');
    expect(request.request.method).toBe('GET');
    request.flush({ profile: { totalXp: 0, currentLevel: 1 }, badges: [], recentBadges: [], recentAttempts: [], calendar: [] });
  });

  it('requests real history and supports global and weekly leaderboard periods', () => {
    service.getHistory(10, 20).subscribe();
    const history = http.expectOne(request => request.url === '/api/history' && request.params.get('limit') === '10' && request.params.get('offset') === '20');
    expect(history.request.method).toBe('GET');
    history.flush({ attempts: [], limit: 10, offset: 20 });
    service.getLeaderboard('weekly', 25, 0).subscribe();
    const leaderboard = http.expectOne(request => request.url === '/api/leaderboard' && request.params.get('period') === 'weekly');
    expect(leaderboard.request.method).toBe('GET');
    leaderboard.flush({ period: 'weekly', entries: [], total: 0, currentUserRank: null });
  });
});
