import { createAuthClient } from 'better-auth/svelte';

// Same origin as the app, so no baseURL: requests go to /api/auth/* handled by the hook.
export const authClient = createAuthClient();
