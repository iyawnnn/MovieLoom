<script lang="ts">
	import Icon from '../ui/Icon.svelte';

	// One line of outcome beside a form. The wrapper is always in the page, so screen readers announce what appears in it.
	let { text, kind = 'error' }: { text: string; kind?: 'error' | 'ok' } = $props();
</script>

<div role={kind === 'error' ? 'alert' : 'status'} class="empty:hidden">
	{#if text}
		<p
			class={[
				'flex gap-2.5 rounded-md px-4 py-3 text-sm',
				kind === 'error' ? 'bg-danger/12 text-danger' : 'bg-ok/12 text-ok'
			]}
		>
			<Icon name={kind === 'error' ? 'alert' : 'check'} size={18} />
			{text}
		</p>
	{/if}
</div>
