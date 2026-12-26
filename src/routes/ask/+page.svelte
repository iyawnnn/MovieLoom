<script lang="ts">
	import { page } from '$app/state';
	import CompanionChat from '#lib/components/CompanionChat.svelte';
</script>

<svelte:head>
	<title>Ask MovieLoom</title>
	<meta
		name="description"
		content="Ask for a movie in your own words. Answers come only from the MovieLoom catalog."
	/>
</svelte:head>

<div class="mx-auto grid max-w-5xl gap-5 px-4 pt-6 pb-2 md:pt-8">
	<header class="grid gap-1">
		<h1 class="text-xl font-extrabold">Ask MovieLoom</h1>
		<p class="text-ink-muted">
			What do you feel like watching? This chat lasts as long as this tab.
		</p>
	</header>
	<!-- A different account (signed out or in elsewhere) remounts the chat empty, so no turn is ever saved under the wrong owner. -->
	{#key page.data.chatOwner}
		<CompanionChat />
	{/key}
</div>
