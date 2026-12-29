<script lang="ts">
	// The name drawn to go with the logo: its heavy, square-cut letters, with the two o's of Loom as its pair of red reels.
	// Vector outlines, so it is sharp at any size; the caller sets the height and the colour of the letters.
	let { class: extra = '' }: { class?: string } = $props();
</script>

<svg viewBox="0 0 476 72" role="img" aria-label="MovieLoom" class="w-auto {extra}">
	<path
		fill="currentColor"
		d="M0 72V0h13l22 34L57 0h13v72H57V23L38.500 51h-7L13 23v49ZM127 21h14.500L155 54l13.500-33H183l-21 51h-14ZM188 21h13v51h-13zM188 0h13v13h-13zM270 0h13.500v59H308v13h-38Z"
	/>
	<g fill="none" stroke="currentColor" stroke-width="13">
		<circle cx="102" cy="46" r="19.500" />
		<path
			d="M253.500 46a19.500 19.500 0 1 0-5.700 13.800M415.500 72V21M415.500 72V40a13.500 13.500 0 0 1 27 0v32M442.500 40a13.500 13.500 0 0 1 27 0v32"
		/>
		<path stroke-width="11" d="M212 46.500h48" />
	</g>
	<g fill="none" stroke="var(--color-accent)" stroke-width="13">
		<circle cx="336" cy="46" r="19.500" />
		<circle cx="375" cy="46" r="19.500" />
	</g>
</svg>
