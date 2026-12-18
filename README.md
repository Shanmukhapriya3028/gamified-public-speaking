# 🎤 Gamified Public Speaking Application

An AI-powered, gamified public speaking platform designed to help users improve their communication and presentation skills through interactive speaking challenges, speech analysis, and personalized feedback.

The application combines speech recognition, AI-based evaluation, and gamification features to make public speaking practice engaging, measurable, and effective.

## 🚀 Features

### 1. User Authentication
- User registration and login.
- Secure password hashing.
- Session management.
- Protected application routes.
- Individual user profiles.

### 2. Speaking Challenges
- Interactive public speaking challenges.
- Different speaking topics and prompts.
- Picture description and other speaking exercises.
- Challenge-based practice sessions.

### 3. Voice Recording
- Record responses using a microphone.
- Play recorded audio.
- Record again before submission.
- Submit recordings for AI evaluation.

### 4. AI-Powered Speech Evaluation
- Speech-to-text transcription using Groq Whisper.
- AI-powered evaluation of spoken responses.
- Overall performance score.
- Fluency analysis.
- Grammar assessment.
- Vocabulary evaluation.
- Speaking pace analysis.
- Filler-word detection.
- Content relevance and response structure feedback.
- Personalized suggestions for improvement.

### 5. Gamification
- XP points for completing eligible challenges.
- Level progression.
- Daily practice streaks.
- Achievement badges.
- Challenge history.
- Leaderboard to compare user progress.

### 6. Progress Tracking
- Track speaking performance.
- View previous challenge attempts.
- Review AI-generated feedback.
- Monitor improvement over time.

## 🛠️ Technologies Used

| Category | Technologies |
|---|---|
| Frontend | Angular, TypeScript, HTML, CSS |
| Backend | Node.js |
| Backend Framework | Express.js / existing Node.js API |
| Database | SQLite |
| AI Evaluation | Groq API |
| Speech Recognition | Groq Whisper |
| AI Language Model | Groq-compatible chat completion model |
| Authentication | Secure password hashing and session management |
| Development Tools | Visual Studio Code, Codex, npm |

## 🏗️ Application Architecture

```text
                    User
                     |
                     v
             Angular Frontend
                     |
              HTTP API Requests
                     |
                     v
              Node.js Backend
                     |
          +----------+----------+
          |          |          |
          v          v          v
      Database    Groq API   Authentication
      (SQLite)       |          |
                     v          |
              Speech-to-Text    |
                     |          |
                     v          |
               AI Evaluation    |
                     |          |
                     v          |
              Scores & Feedback |
                     |          |
                     +----------+
                          |
                          v
                  Angular Results UI
```

## 📋 Prerequisites

Install the following before running the project:

- Node.js (LTS version recommended).
- npm.
- Visual Studio Code.
- A Groq API key.

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
```

### 2. Navigate to the Project Folder

```powershell
cd E:\gamified-speaking-app
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env` file in the project root directory.

Add the following configuration using your own Groq API key and the model names supported by your backend:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_TRANSCRIPTION_MODEL=your_transcription_model
GROQ_EVALUATION_MODEL=your_evaluation_model
```

**Important:**
- Replace the placeholder values with your actual configuration.
- Never upload `.env` to GitHub.
- Keep API keys exclusively on the backend.
- Refer to `.env.example` if available.

### 5. Start the Backend

Open a terminal in the project directory:

```powershell
npm.cmd run start:api
```

The backend should start on:

```text
http://localhost:3000
```

### 6. Start the Frontend

Open another terminal in the project directory:

```powershell
npm.cmd start
```

Open the frontend in your browser:

```text
http://localhost:4200
```

## 🔄 Application Workflow

1. Open the application landing page.
2. Register a new account.
3. Log in using the registered credentials.
4. Access the personalized dashboard.
5. Select a speaking challenge.
6. Read the speaking prompt.
7. Record your response using the microphone.
8. Listen to the recording or record again.
9. Submit the recording for evaluation.
10. Receive a transcript, performance score, and AI-generated feedback.
11. Earn XP and achievements for eligible completed challenges.
12. Track progress through the dashboard, history, badges, and leaderboard.

## 📁 Project Structure

```text
gamified-speaking-app/
│
├── src/
│   ├── app/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── guards/
│   │   ├── app-routing.module.ts
│   │   ├── app.component.ts
│   │   └── app.module.ts
│   │
│   ├── assets/
│   └── styles.css
│
├── server/
│   ├── app.mjs
│   └── ...
│
├── .env
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

*Note: This is a high-level structure. Actual folders and filenames may differ depending on the current implementation.*

## 🔐 Security

- Passwords are stored using secure hashing.
- API keys are maintained in backend environment variables.
- Protected routes restrict unauthorized access.
- User-specific data is associated with authenticated accounts.
- Environment files containing secrets should not be committed to version control.

## 🎯 Project Objective

The main objective of this project is to make public speaking practice accessible, interactive, and effective.

By combining AI-powered speech evaluation with gamification, the platform encourages consistent practice, provides actionable feedback, and helps users build confidence in communication.

## 🔮 Future Enhancements

- Advanced pronunciation and voice analysis.
- Personalized speaking improvement plans.
- More interactive speaking challenge categories.
- Detailed performance analytics.
- Adaptive difficulty levels.
- Enhanced speech delivery insights.

## 👩‍💻 Development

This project is developed as an AI-powered application integrating web technologies, speech recognition, natural language processing, and gamification to improve public speaking skills.
