<script lang="ts">
	import type { Snippet } from 'svelte';
	import { authMessage, type AuthError } from '../auth-form';
	import Button from './Button.svelte';
	import Icon from '../ui/Icon.svelte';

	// What follows a form that sends an email. `resend` returns an error or null.
	let {
		children,
		resend,
		restart
	}: { children: Snippet; resend: () => Promise<AuthError>; restart: () => void } = $props();

	let phase = $state<'idle' | 'busy' | 'sent'>('idle');
	let error = $state('');
	// The server sends three emails an hour to one address, the first one included, and stays silent past that.
	let left = $state(2);

	async function again() {
		if (phase === 'busy') return;
		phase = 'busy';
		const e = await resend();
		error = e ? authMessage(e) : '';
		phase = e ? 'idle' : 'sent';
		if (!e) left--;
	}
	// The form this replaced had focus.
	const focus = (el: HTMLElement) => el.focus();
</script>

<div class="grid gap-(--gap-block)">
	<span class="grid size-14 place-items-center rounded-full bg-accent-deep text-accent-ink">
		<Icon name="mail" size={26} />
	</span>
	<div class="grid gap-3">
		<h1 class="text-3xl outline-none" tabindex="-1" {@attach focus}>Check your email</h1>
		<p class="text-ink-muted">{@render children()}</p>
	</div>
	<div class="flex flex-wrap items-center gap-2">
		{#if left}
			<Button aria-disabled={phase === 'busy'} onclick={again}>
				{phase === 'busy' ? 'Sending' : 'Send it again'}
			</Button>
		{/if}
		<Button variant="ghost" onclick={restart}>Use another email</Button>
	</div>
	<p role="status" class={['text-sm empty:hidden', error ? 'text-danger' : 'text-ok']}>
		{error ||
			(phase !== 'sent'
				? ''
				: left
					? 'Sent. It can take a minute, so check spam too.'
					: 'Sent again. If nothing arrives, check the address and your spam folder, or try again in an hour.')}
	</p>
</div>
