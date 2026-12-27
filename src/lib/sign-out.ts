import { goto } from '$app/navigation';
import { authClient } from './auth-client';
import { attempt } from './auth-form';
import { clearChatSession } from './chat-session';

/** Ends this session and leaves the page. False when it could not, and then nothing has changed. */
export async function signOut(to = '/') {
	if (await attempt(authClient.signOut())) return false;
	clearChatSession(); // the assistant chat belongs to this account and this tab
	await goto(to, { invalidateAll: true }); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
	return true;
}
