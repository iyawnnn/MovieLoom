<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; typed resolve() has no route ids for these static pages -->
<svelte:head>
	<title>Terms | MovieLoom</title>
	<meta name="description" content="The short terms for using MovieLoom." />
</svelte:head>

<article
	class="page-narrow grid max-w-3xl gap-9 py-8 leading-relaxed text-ink-soft [&_h1]:text-ink [&_h2]:text-ink"
>
	<header class="grid gap-2">
		<h1 class="text-3xl">Terms of use</h1>
	</header>

	<section class="grid gap-3" aria-labelledby="use">
		<h2 id="use" class="text-xl">Using MovieLoom</h2>
		<ul class="list-disc space-y-1 pl-6">
			<li>MovieLoom is a free, personal, non-commercial project. Use it for your own enjoyment.</li>
			<li>Do not scrape it, overload it or try to get around its limits or sign-in.</li>
			<li>
				Do not use the assistant for anything unlawful, or against the Llama acceptable use policy.
			</li>
		</ul>
	</section>

	<section class="grid gap-3" aria-labelledby="content">
		<h2 id="content" class="text-xl">Content</h2>
		<p>
			Film data, images and trailers belong to their sources (see
			<a class="underline underline-offset-4" href="/legal">Legal and sources</a>). Recommendations
			and AI answers can be wrong. Check details before you rely on them.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="service">
		<h2 id="service" class="text-xl">No guarantees</h2>
		<p>
			The service is provided as it is, without warranty. It runs on free plans and may be slow,
			limited, changed or stopped at any time. We may remove accounts that break these terms. You
			can delete your own account whenever you like from the
			<a class="underline underline-offset-4" href="/account">account page</a>.
		</p>
	</section>

	<p class="text-ink-muted">
		How we handle your data is in the <a class="underline underline-offset-4" href="/privacy">
			privacy policy
		</a>.
	</p>
</article>
