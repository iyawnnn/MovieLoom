<script lang="ts">
	// Provenance (FR-C5): films.src maps field -> { source, at }. Canon reason and link are shown when present.
	let {
		sources,
		canon
	}: {
		sources: Record<string, unknown>;
		canon: { reason: string; sourceUrl: string } | null;
	} = $props();

	const rows = $derived(
		Object.entries(sources).flatMap(([field, v]) => {
			const s = v as { source?: unknown; at?: unknown } | null;
			return typeof s?.source === 'string'
				? [{ field, source: s.source, at: typeof s.at === 'string' ? s.at.slice(0, 10) : null }]
				: [];
		})
	);
	const bySource = $derived(
		Object.entries(
			rows.reduce<Record<string, { fields: string[]; at: string | null }>>((acc, r) => {
				const e = (acc[r.source] ??= { fields: [], at: r.at });
				e.fields.push(r.field);
				if (r.at && (!e.at || r.at > e.at)) e.at = r.at;
				return acc;
			}, {})
		)
	);
	const SOURCES: Record<string, string> = {
		wikidata: 'Wikidata (CC0)',
		trakt: 'Trakt',
		rule: 'MovieLoom rules',
		curated: 'MovieLoom curation'
	};
	const FIELDS: Record<string, string> = { cert: 'certification', trakt: 'record' };
	const label = (s: string) => SOURCES[s] ?? s;
	const fieldLabel = (f: string) => FIELDS[f] ?? f;
	const safeUrl = (u: string) => /^https?:\/\//i.test(u);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

{#if bySource.length || canon}
	<details class="border-t border-line pt-3">
		<summary class="flex min-h-11 items-center text-lg font-bold">Sources</summary>
		<ul class="mt-2 grid gap-2 text-sm text-ink-muted">
			{#each bySource as [source, e] (source)}
				<li>
					{label(source)}: {e.fields.map(fieldLabel).join(', ')}{e.at ? `, retrieved ${e.at}` : ''}.
				</li>
			{/each}
			{#if canon}
				<li>
					In the canon: {canon.reason}.
					{#if safeUrl(canon.sourceUrl)}
						<a
							href={canon.sourceUrl}
							rel="noopener noreferrer"
							class="text-accent-strong underline"
						>
							Source
						</a>
					{/if}
				</li>
			{/if}
		</ul>
	</details>
{/if}
