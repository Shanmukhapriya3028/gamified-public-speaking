import { loadBackendEnvironment, backendEnvPath } from './environment.mjs';

const environment = loadBackendEnvironment();
// Import after loading environment variables so backend configuration reads
// the loaded values when the app is created.
const { createApp } = await import('./app.mjs');

const port = Number(process.env.PORT || 3000);
const app = createApp();
app.listen(port, () => {
  console.log(`Speech evaluation API listening on http://localhost:${port}`);
  console.log(`SQLite progress database ready at ${app.locals.databasePath}`);
  if (environment.groqKeyPresent) {
    console.log(`GROQ_API_KEY is present in the backend environment (${backendEnvPath}); provider authentication has not been checked.`);
  } else {
    console.warn(`GROQ_API_KEY is missing. Add it to ${backendEnvPath}; /api/evaluations will return 503.`);
  }
});
