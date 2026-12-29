<script lang="ts">
	import { toasts } from '../library-state.svelte';
	import UndoToast from './UndoToast.svelte';

	// The one place a toast shows. The status region is always in the page, so screen readers
	// announce what appears in it; an alert is announced when it arrives.
	const now = $derived(toasts.now);
	const dismiss = () => (toasts.now = null);
	function undo() {
		const act = toasts.now?.undo; // read before the toast goes
		dismiss();
		void act?.();
	}
</script>

{#snippet toast()}
	{#if now}
		{#key now.id}
			<UndoToast
				message={now.message}
				detail={now.detail}
				error={now.error}
				onaction={now.undo && undo}
				ondismiss={dismiss}
			/>
		{/key}
	{/if}
{/snippet}

<div role="status">
	{#if !now?.error}{@render toast()}{/if}
</div>
{#if now?.error}<div role="alert">{@render toast()}</div>{/if}
