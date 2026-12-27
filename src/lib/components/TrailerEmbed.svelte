<script lang="ts">
	import Icon from '../ui/Icon.svelte';

	// Click-to-load facade: no YouTube request until the visitor asks for it (privacy and the JS/network budget).
	let {
		videoId,
		title,
		official = false,
		autoplay = false,
		bare = false
	}: {
		videoId: string;
		title: string;
		official?: boolean;
		autoplay?: boolean;
		/** Edge to edge, without the outside link (the player has its own). */
		bare?: boolean;
	} = $props();
	// `autoplay`: the viewer already pressed a "Watch trailer" button, so the facade would be a second click.
	// svelte-ignore state_referenced_locally
	let open = $state(autoplay);
</script>

<div class="relative aspect-video w-full overflow-hidden bg-raised {bare ? '' : 'rounded-lg'}">
	{#if open}
		<iframe
			src="https://www.youtube-nocookie.com/embed/{encodeURIComponent(videoId)}?autoplay=1&rel=0"
			title="{title}, trailer"
			allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
			referrerpolicy="strict-origin-when-cross-origin"
			class="absolute inset-0 size-full"
		></iframe>
	{:else}
		<button
			type="button"
			onclick={() => (open = true)}
			class="projector-light absolute inset-0 grid place-content-center justify-items-center gap-3 text-center hover:bg-surface/60"
		>
			<span class="grid size-16 place-items-center rounded-full bg-accent-deep text-accent-ink">
				<Icon name="play" size={28} filled />
			</span>
			<span class="font-semibold">Play trailer{official ? ' (official)' : ''}</span>
			<span class="max-w-xs text-sm text-ink-muted">
				Loads from YouTube only after you press play.
			</span>
		</button>
	{/if}
</div>
{#if !bare}
	<p class="mt-1 text-sm text-ink-muted">
		<a
			href="https://www.youtube.com/watch?v={encodeURIComponent(videoId)}"
			rel="noopener noreferrer"
			class="inline-flex min-h-11 items-center underline"
		>
			Watch on YouTube
		</a>
	</p>
{/if}
