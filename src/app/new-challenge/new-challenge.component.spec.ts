import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { NewChallengeComponent } from './new-challenge.component';
import { SPEAKING_ACTIVITIES } from '../speaking-activities';

describe('NewChallengeComponent', () => {
  let component: NewChallengeComponent;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RouterTestingModule],
      declarations: [NewChallengeComponent]
    });
    component = TestBed.createComponent(NewChallengeComponent).componentInstance;
    router = TestBed.inject(Router);
  });

  it('provides distinct activity prompts and instructions for all requested activities', () => {
    expect(component.activities.map(activity => activity.name)).toEqual([
      'Impromptu Speaking', 'Picture Description', 'Storytelling', 'Debate Challenge',
      'Topic-based Speech', 'Pronunciation Practice', 'Interview Practice'
    ]);
    expect(component.activities.every(activity => activity.prompt && activity.instructions.length > 0)).toBeTrue();
  });

  it('opens the recording route with the selected activity content', async () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    const activity = SPEAKING_ACTIVITIES.find(item => item.id === 'debate')!;
    component.selectActivity(activity);
    component.beginActivity();
    expect(navigate).toHaveBeenCalledWith(['/start-speaking'], {
      queryParams: {
        activity: activity.id,
        challenge: activity.name,
        prompt: activity.prompt,
        duration: activity.durationMinutes,
        instructions: activity.instructions.join('|')
      }
    });
  });

  it('does not navigate until an activity is selected', () => {
    const navigate = spyOn(router, 'navigate');
    component.beginActivity();
    expect(navigate).not.toHaveBeenCalled();
  });
});
