<script lang="ts">
	import { isSaving, more, quickActions } from '../library-state.svelte';
	import Icon from '../ui/Icon.svelte';
	import Sheet from './Sheet.svelte';

	// A card's three actions where there is no hover. One for the whole site: the button on a card fills it.
	// A choice closes it, so the toast (and its Undo) is not left behind the dialog.
	let dlg = $state<HTMLDialogElement>();
	const film = $derived(more.film);

	$effect(() => {
		if (!film || !dlg) return;
		dlg.showModal();
		const el = dlg;
		const closed = () => (more.film = null);
		el.addEventListener('close', closed);
		return () => el.removeEventListener('close', closed);
	});
</script>

<Sheet bind:dlg title={film?.title ?? ''}>
	{#if film}
		<div class="-mx-3 grid gap-1">
			{#each quickActions(film) as a (a.label)}
				<button
					type="button"
					aria-pressed={a.on}
					aria-disabled={isSaving(film.id)}
					onclick={() => {
						void a.fire();
						dlg?.close();
					}}
					class="flex min-h-13 items-center gap-4 rounded-md px-3 text-left font-semibold transition-colors duration-(--duration-fast) hover:bg-ink/8"
				>
					<Icon name={a.icon} size={20} filled={a.on} />
					{a.label}
					{#if a.on}<span class="ml-auto text-sm font-medium text-ink-muted">On</span>{/if}
				</button>
			{/each}
		</div>
	{/if}
</Sheet>
