<script lang="ts">
	import { fly } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import Icon from '../ui/Icon.svelte';

	// What was just done, with a way back. Auto-dismisses; hover or focus inside keeps it open so it can be reached.
	// Mount it inside an element with role="status" that is always in the page, so screen readers announce it.
	let {
		message,
		detail,
		actionLabel = 'Undo',
		onaction,
		ondismiss,
		duration = 10_000
	}: {
		message: string;
		/** A side effect worth knowing, on its own quieter line. */
		detail?: string;
		actionLabel?: string;
		onaction: () => void;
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
	class="toast flex items-center gap-1 rounded-lg border border-ink/12 bg-raised py-1 pr-1 pl-3.5 text-sm shadow-lift"
>
	<span class="mr-1.5 text-ok"><Icon name="check" size={18} filled /></span>
	<div class="min-w-0 flex-1 py-2 leading-snug">
		<p class="font-semibold">{message}</p>
		{#if detail}<p class="text-xs text-ink-muted">{detail}</p>{/if}
	</div>
	<button
		type="button"
		onclick={() => leave(onaction)}
		class="min-h-11 rounded-md px-3 font-bold underline-offset-4 hover:underline"
	>
		{actionLabel}
	</button>
	<button
		type="button"
		aria-label="Dismiss"
		onclick={() => leave(ondismiss)}
		class="grid size-11 place-items-center rounded-md text-ink-muted transition-colors duration-(--duration-fast) hover:text-ink"
	>
		<Icon name="close" size={16} />
	</button>
</div>

<style>
	/* Phones and tablets: under the header and a film's Back button, clear of the navigation, Back to top and the action
	   buttons below. Desktop: bottom right, beside Back to top. */
	.toast {
		position: fixed;
		z-index: 30;
		inset-inline: 1rem;
		top: calc(var(--header-h) + 4rem);
		width: fit-content;
		min-width: min(20rem, 100% - 2rem);
		max-width: min(26rem, 100% - 2rem);
		margin-inline: auto;
	}
	@media (min-width: 64rem) {
		.toast {
			inset: auto 5.5rem 1rem auto;
		}
	}
</style>
