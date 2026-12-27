<script lang="ts">
	// The one red button of a sign-in form. aria-disabled while it works: a disabled button would drop keyboard focus.
	let { label, busyLabel, busy }: { label: string; busyLabel: string; busy: boolean } = $props();
</script>

<button
	type="submit"
	aria-disabled={busy}
	class="inline-flex min-h-(--control,3rem) w-full items-center justify-center gap-2.5 rounded-full bg-accent-deep px-7 text-base font-bold text-accent-ink transition-[filter] duration-(--duration-fast) hover:brightness-115 aria-disabled:cursor-progress aria-disabled:brightness-75"
>
	{#if busy}
		<span
			class="size-4 animate-spin rounded-full border-2 border-accent-ink/35 border-t-accent-ink"
			aria-hidden="true"
		></span>
	{/if}
	{busy ? busyLabel : label}
</button>
