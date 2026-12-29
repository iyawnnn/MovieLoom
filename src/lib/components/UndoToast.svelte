<script lang="ts">
	import { fly } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import Icon from '../ui/Icon.svelte';

	// What was just done, with a way back. Auto-dismisses; hover or focus inside keeps it open so it can be reached.
	// Shown by Toaster, which holds the live regions.
	let {
		message,
		detail,
		error = false,
		actionLabel = 'Undo',
		onaction,
		ondismiss,
		duration = 10_000
	}: {
		message: string;
		/** A side effect worth knowing, on its own quieter line. */
		detail?: string;
		/** Something went wrong: an alert sign instead of the check. */
		error?: boolean;
		actionLabel?: string;
		/** Leave it out when there is nothing to take back. */
		onaction?: () => void;
		ondismiss: () => void;
		duration?: number;
	} = $props();

	let held = $state(false);
	let root = $state<HTMLDivElement>();
	const motion = $derived({ y: 12, duration: prefersReducedMotion.current ? 0 : 200 });
	const from = typeof document === 'undefined' ? null : document.activeElement;

	$effect(() => {
		if (held) return;
		const t = setTimeout(ondismiss, duration);
		return () => clearTimeout(t);
	});
	/** The buttons are about to go: focus returns to the control that opened the toast. */
	function leave(then: () => void) {
		if (root?.contains(document.activeElement) && from instanceof HTMLElement) from.focus();
		then();
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={root}
	transition:fly|global={motion}
	onmouseenter={() => (held = true)}
	onmouseleave={() => (held = false)}
	onfocusin={() => (held = true)}
	onfocusout={() => (held = false)}
	onkeydown={(e) => e.key === 'Escape' && leave(ondismiss)}
	class="toast flex items-center rounded-lg border border-ink/12 bg-raised py-2 pr-2 pl-4 text-sm shadow-lift"
>
	<span class="mr-3.5 shrink-0 {error ? 'text-danger' : 'text-ok'}">
		<Icon name={error ? 'alert' : 'check'} size={18} filled={!error} />
	</span>
	<div class="grid min-w-0 flex-1 gap-0.5 py-1 leading-snug">
		<p class="font-semibold">{message}</p>
		{#if detail}<p class="truncate text-xs text-ink-muted">{detail}</p>{/if}
	</div>
	{#if onaction}
		<button
			type="button"
			onclick={() => leave(onaction)}
			class="ml-3 min-h-11 shrink-0 rounded-md px-3.5 font-bold underline-offset-4 transition-colors duration-(--duration-fast) hover:bg-ink/8"
		>
			{actionLabel}
		</button>
	{/if}
	<button
		type="button"
		aria-label="Dismiss"
		onclick={() => leave(ondismiss)}
		class="ml-1 grid size-11 shrink-0 place-items-center rounded-md text-ink-muted transition-colors duration-(--duration-fast) hover:text-ink"
	>
		<Icon name="close" size={16} />
	</button>
</div>

<style>
	/* Bottom centre, standing on the phone navigation (--nav-h, with its safe area). Back to top makes way for it there. */
	.toast {
		position: fixed;
		z-index: 30;
		inset-inline: 1rem;
		bottom: calc(var(--nav-h) + 1rem);
		margin-inline: auto;
	}
	/* 400 to 440px, by what it says; a phone gives it the full width between the gutters. */
	@media (width >= 30rem) {
		.toast {
			width: fit-content;
			min-width: 25rem;
			max-width: 27.5rem;
		}
	}
</style>
