<script lang="ts">
	let {
		label,
		people,
		limit = 12
	}: { label: string; people: { id: string; name: string }[]; limit?: number } = $props();
	const shown = $derived(people.slice(0, limit));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

{#if people.length}
	<div>
		<dt class="text-xs font-semibold text-ink-muted">{label}</dt>
		<dd class="mt-0.5 text-sm">
			<ul class="flex flex-wrap gap-x-4 gap-y-1">
				{#each shown as p (p.id)}
					<li>
						<a
							href="/search?q={encodeURIComponent(p.name)}"
							class="inline-flex min-h-11 items-center"
						>
							{p.name}
						</a>
					</li>
				{/each}
			</ul>
			{#if people.length > limit}
				<p class="text-sm text-ink-muted">and {people.length - limit} more</p>
			{/if}
		</dd>
	</div>
{/if}
