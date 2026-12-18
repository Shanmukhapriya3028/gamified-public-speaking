import { fileURLToPath } from 'node:url';

// Resolve the single supported backend environment file from this module's
// location so startup does not depend on the shell's current directory.
export const backendEnvPath = fileURLToPath(new URL('../.env', import.meta.url));

export function loadBackendEnvironment() {
  try {
    process.loadEnvFile(backendEnvPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return {
    envPath: backendEnvPath,
    groqKeyPresent: Boolean(process.env.GROQ_API_KEY?.trim())
  };
}
