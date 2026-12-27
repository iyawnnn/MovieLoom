import { goto } from '$app/navigation';
import { authClient } from './auth-client';
import { attempt } from './auth-form';
import { clearChatSession } from './chat-session';
import { clearSeen } from './for-you';
import { clearRecent } from './recent-searches';

/** Ends this session and leaves the page. False when it could not, and then nothing has changed. */
export async function signOut(to = '/') {
	if (await attempt(authClient.signOut())) return false;
	clearChatSession(); // the assistant chat belongs to this account and this tab
	clearRecent();
	clearSeen();
	await goto(to, { invalidateAll: true }); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
	return true;
}
