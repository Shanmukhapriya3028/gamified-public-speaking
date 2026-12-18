export interface SpeakingActivity {
  id: string;
  name: string;
  description: string;
  durationMinutes: number;
  prompt: string;
  instructions: string[];
  expectedLanguage?: string;
}

export const SPEAKING_ACTIVITIES: SpeakingActivity[] = [
  {
    id: 'impromptu', name: 'Impromptu Speaking', description: 'Organize your thoughts and speak confidently with little preparation.', durationMinutes: 3, expectedLanguage: 'en',
    prompt: 'If you could make one everyday task easier for everyone, what would you change?',
    instructions: ['Take a few seconds to choose your main point.', 'Give one or two reasons and a concrete example.', 'Finish by restating your idea clearly.']
  },
  {
    id: 'picture-description', name: 'Picture Description', description: 'Practise clear observation and descriptive language.', durationMinutes: 3, expectedLanguage: 'en',
    prompt: 'Imagine a busy train station at sunrise. Describe what a listener could see, hear, and feel there.',
    instructions: ['Set the scene and describe the overall atmosphere.', 'Add details in a clear order, such as foreground to background.', 'Avoid simply listing objects; connect details into a picture.']
  },
  {
    id: 'storytelling', name: 'Storytelling', description: 'Shape a memorable story with a beginning, turning point, and ending.', durationMinutes: 5, expectedLanguage: 'en',
    prompt: 'Tell a story about a time a plan took an unexpected turn.',
    instructions: ['Introduce the people and setting.', 'Build toward one important moment or problem.', 'Resolve the story and share what you learned.']
  },
  {
    id: 'debate', name: 'Debate Challenge', description: 'Make a reasoned case and address another point of view.', durationMinutes: 4, expectedLanguage: 'en',
    prompt: 'Should students learn more through projects than exams?',
    instructions: ['State your position in the opening.', 'Support it with two reasons or examples.', 'Acknowledge a counterargument and close with your strongest point.']
  },
  {
    id: 'topic-speech', name: 'Topic-based Speech', description: 'Deliver a focused short speech with a clear structure.', durationMinutes: 5, expectedLanguage: 'en',
    prompt: 'What is one small change that could make your community better?',
    instructions: ['Open with your central message.', 'Develop two supporting points with examples.', 'End with a concise summary or call to action.']
  },
  {
    id: 'pronunciation', name: 'Pronunciation Practice', description: 'Practise articulation, pacing, and clear word endings.', durationMinutes: 2, expectedLanguage: 'en',
    prompt: '“Red leather, yellow leather. Unique New York. Truly rural.” Say each phrase slowly, then at a natural speaking pace.',
    instructions: ['Read each phrase slowly and articulate every syllable.', 'Repeat at a natural pace without sacrificing clarity.', 'Pause between phrases and take a steady breath.']
  },
  {
    id: 'interview', name: 'Interview Practice', description: 'Answer a common interview question with a specific example.', durationMinutes: 3, expectedLanguage: 'en',
    prompt: 'Tell me about a challenge you faced and how you handled it.',
    instructions: ['Briefly describe the situation and your responsibility.', 'Explain the actions you personally took.', 'Share the outcome and what you learned.']
  }
];
