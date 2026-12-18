# GamifiedSpeakingApp

This project was generated with [Angular CLI](https://github.com/angular/angular-cli) version 16.2.16.

## Development server

Run `ng serve` for a dev server. Navigate to `http://localhost:4200/`. The application will automatically reload if you change any of the source files.

## Speech transcription and evaluation API

During development, `proxy.conf.json` forwards `/api` requests to the Node API on port 3000. Signed-in users submit recordings as `multipart/form-data` to `POST /api/transcriptions`; the server validates and transcribes the audio with Groq Whisper. `POST /api/evaluations` accepts the server-issued recording ID, evaluates the stored transcript with Groq chat completions, and saves the result. Pronunciation remains unscored because this integration does not perform phonetic/acoustic analysis.

Requirements: Node.js 22.13 or newer and a Groq API key.

1. Set `GROQ_API_KEY` in the root `.env` using a key created at <https://console.groq.com/keys>. Keep it in the backend only; never put it in Angular source or `src/environments`.
2. Start the API in one terminal with `npm run start:api`.
3. Start Angular in a second terminal with `npm start`, then submit a recording from `http://localhost:4200`.
4. Run backend tests with `npm run test:api`; run frontend tests with `npm test -- --watch=false --browsers=ChromeHeadless`.

Set `GROQ_TRANSCRIPTION_MODEL`, `GROQ_EVALUATION_MODEL`, `MAX_UPLOAD_MB`, `PORT`, and `FRONTEND_ORIGIN` in `.env` to override defaults. Defaults are `whisper-large-v3-turbo` and `openai/gpt-oss-20b`. Groq accepts FLAC, MP3, MP4, MPEG, MPGA, M4A, OGG, WAV, and WebM uploads; raw AAC is rejected with a clear error. API errors are returned to the client without discarding the local recording, so submission can be retried.

See Groq's current [speech-to-text documentation](https://console.groq.com/docs/speech-to-text), [structured outputs documentation](https://console.groq.com/docs/structured-outputs), and [pricing](https://groq.com/pricing/) for model access, upload limits, rate limits, and current costs.

## Accounts and persistent gamification data

The backend uses Node's built-in SQLite API (`node:sqlite`) and initializes its schema and seed badge definitions on startup. The default persistent database is `data/speaking.sqlite` in the project root. Set `DATABASE_PATH` to override it. The database, WAL, and shared-memory files are ignored by Git; back up the database file to preserve progress.

Users register with a unique username and password. Passwords are stored as scrypt hashes. The API uses random, database-backed sessions in HttpOnly, SameSite cookies; user profiles, recordings, evaluations, XP transactions, streaks, badges, and challenge history are scoped to the signed-in account. Streak dates use UTC calendar days. XP rules can be changed with `XP_COMPLETION`, `XP_GOOD_BONUS`, `XP_EXCELLENT_BONUS`, and `XP_DAILY_BONUS` in `.env`.

Progress endpoints: `GET /api/profile`, `/api/progress`, `/api/xp`, `/api/streak`, `/api/badges`, `/api/history`, and `/api/leaderboard?period=all|weekly`. Registration/login are `POST /api/auth/register` and `/api/auth/login`; sign out is `POST /api/auth/logout`.

## Code scaffolding

Run `ng generate component component-name` to generate a new component. You can also use `ng generate directive|pipe|service|class|guard|interface|enum|module`.

## Build

Run `ng build` to build the project. The build artifacts will be stored in the `dist/` directory.

## Running unit tests

Run `ng test` to execute the unit tests via [Karma](https://karma-runner.github.io).

## Running end-to-end tests

Run `ng e2e` to execute the end-to-end tests via a platform of your choice. To use this command, you need to first add a package that implements end-to-end testing capabilities.

## Further help

To get more help on the Angular CLI use `ng help` or go check out the [Angular CLI Overview and Command Reference](https://angular.io/cli) page.
