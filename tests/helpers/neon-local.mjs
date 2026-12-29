// Preloaded into a job by a test: sends the Neon driver's requests to the local server neon-http.ts starts.
import { neonConfig } from '@neondatabase/serverless';

neonConfig.fetchEndpoint = () => /** @type {string} */ (process.env.NEON_LOCAL);
