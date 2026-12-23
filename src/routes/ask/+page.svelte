<script lang="ts">
	import CompanionChat from '#lib/components/CompanionChat.svelte';
</script>

<svelte:head>
	<title>Ask MovieLoom</title>
	<meta
		name="description"
		content="Ask for a movie in English or Taglish. Answers come only from the MovieLoom catalog."
	/>
</svelte:head>

<div class="mx-auto grid max-w-3xl gap-6 px-4 py-8">
	<header class="grid gap-2">
		<h1 class="text-3xl">Ask MovieLoom</h1>
		<p class="text-ink-muted">
			Describe what you feel like watching, in English or Taglish. Suggestions come only from films
			in the catalog. Without AI you still get catalog matches.
		</p>
	</header>
	<CompanionChat />
</div>
