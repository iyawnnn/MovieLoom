<script lang="ts">
	import { authClient } from '../auth-client';
	import { attempt } from '../auth-form';

	// Google's dark button: their colours, their mark unaltered, their wording (developers.google.com/identity/branding-guidelines).
	let {
		next,
		errorPath,
		link = false
	}: {
		next: string;
		/** Where Google returns to when it fails, with ?error=. */
		errorPath: string;
		/** Connects Google to the signed-in account instead of signing in. */
		link?: boolean;
	} = $props();

	let busy = $state(false);
	let failed = $state(false);

	async function go() {
		if (busy) return;
		busy = true;
		const o = { provider: 'google' as const, callbackURL: next, errorCallbackURL: errorPath };
		failed = !!(await attempt(link ? authClient.linkSocial(o) : authClient.signIn.social(o)));
		if (failed) busy = false; // otherwise the browser is on its way to Google
	}
</script>

<!-- Back from Google with the browser's Back button: the page is restored as it was left. -->
<svelte:window onpageshow={() => (busy = false)} />

<div class="grid gap-2">
	<button
		type="button"
		aria-disabled={busy}
		onclick={go}
		class="google inline-flex min-h-(--control,3rem) w-full items-center justify-center gap-3 rounded-full px-6 text-base font-medium aria-disabled:cursor-progress"
	>
		<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
			<path
				fill="#EA4335"
				d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
			/>
			<path
				fill="#4285F4"
				d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
			/>
			<path
				fill="#FBBC05"
				d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
			/>
			<path
				fill="#34A853"
				d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
			/>
		</svg>
		{busy ? 'Opening Google' : 'Continue with Google'}
	</button>
	<p role="alert" class="text-sm text-danger empty:hidden">
		{failed ? 'Google sign-in could not start. Try again.' : ''}
	</p>
</div>

<style>
	.google {
		background: #131314;
		color: #e3e3e3;
		border: 1px solid #8e918f;
		transition: background-color var(--duration-fast);
	}
	.google:hover {
		background: #232326;
	}
</style>
