<script lang="ts">
	import { invalidateAll } from '$app/navigation';

	let { enabled }: { enabled: boolean } = $props();
	// svelte-ignore state_referenced_locally -- seeds the checkbox once; the cookie is the source of truth afterwards
	let on = $state(enabled);
	const uid = $props.id();

	async function change() {
		// A display preference, not a secret: readable by scripts is fine. One year, same-site only.
		document.cookie = `ml_mature=${on ? '1' : '0'}; Path=/; Max-Age=31536000; SameSite=Lax`;
		await invalidateAll();
	}
</script>

<div class="flex items-start gap-3">
	<input
		id="{uid}-m"
		type="checkbox"
		bind:checked={on}
		onchange={change}
		class="mt-1 size-5 accent-amber"
		aria-describedby="{uid}-d"
	/>
	<div>
		<label for="{uid}-m" class="font-semibold">Show mature films</label>
		<p id="{uid}-d" class="text-sm text-ink-muted">
			Films flagged as adult stay hidden from shelves, browse and search unless you turn this on.
			The choice is stored in a cookie on this device.
		</p>
	</div>
</div>
