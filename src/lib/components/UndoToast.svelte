<script lang="ts">
	import Button from './Button.svelte';

	// Polite status toast with one action. Auto-dismisses; hover or focus inside keeps it open so it can be reached.
	let {
		message,
		actionLabel = 'Undo',
		onaction,
		ondismiss,
		duration = 10_000
	}: {
		message: string;
		actionLabel?: string;
		onaction: () => void;
		ondismiss: () => void;
		duration?: number;
	} = $props();

	let held = $state(false);
	$effect(() => {
		if (held) return;
		const t = setTimeout(ondismiss, duration);
		return () => clearTimeout(t);
	});
</script>

<div
	role="status"
	onmouseenter={() => (held = true)}
	onmouseleave={() => (held = false)}
	onfocusin={() => (held = true)}
	onfocusout={() => (held = false)}
	class="fixed right-4 bottom-20 left-4 z-50 flex items-center justify-between gap-3 rounded-md border border-line-strong bg-raised p-3 pl-4 shadow-lift md:left-auto md:max-w-sm"
>
	<span class="text-sm">{message}</span>
	<Button variant="primary" onclick={onaction}>{actionLabel}</Button>
</div>
