-- The database role scheduled catalog jobs sign in with (docs/DEPLOYMENT.md). It can work on the catalog and cannot read or write
-- accounts, sessions, libraries, history or conversations. Run by the owner role; safe to run again, and needed after a migration
-- adds a catalog table: a table that is not listed here stays closed to the jobs. The password is set separately.
-- A blank line follows every statement: job-role.ts sends them one at a time.
do $$ begin
	if not exists (select 1 from pg_roles where rolname = 'catalog_jobs') then
		create role catalog_jobs login;
	end if;
end $$;

revoke all on all tables in schema public from catalog_jobs;

grant usage on schema public to catalog_jobs;

-- Never delete: a deleted film takes its rows in viewers' libraries and history with it.
grant select, insert, update on films to catalog_jobs;

-- Vacuum after an import, which keeps search fast.
grant maintain on people, films to catalog_jobs;

grant select, insert, update, delete on
	show_details, show_seasons, people, credits, series, series_members,
	franchises, franchise_sources, franchise_groups, franchise_continuities, franchise_entries, franchise_links,
	images, channels, trailers, canon, film_evidence, film_text, film_embeddings, film_tmdb,
	discover_list, collections, collection_members, related, match_review, job_runs, usage
to catalog_jobs;

grant usage on sequence images_id_seq, match_review_id_seq, job_runs_id_seq to catalog_jobs;
