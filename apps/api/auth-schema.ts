// Generator entry point only. No queue or HTTP server is started.
import { createAuth } from './src/auth';
import { loadEnv } from './src/env';
export const auth = createAuth(loadEnv(), async () => {
  throw new Error('Schema generation cannot send mail');
});
