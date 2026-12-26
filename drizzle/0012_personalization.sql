CREATE TABLE "user_interest" (
	"user_id" text NOT NULL,
	"facet" text NOT NULL,
	"score" real DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_interest_user_id_facet_pk" PRIMARY KEY("user_id","facet")
);
--> statement-breakpoint
CREATE TABLE "user_signal" (
	"user_id" text NOT NULL,
	"film_id" text NOT NULL,
	"kind" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_signal_user_id_film_id_kind_pk" PRIMARY KEY("user_id","film_id","kind"),
	CONSTRAINT "user_signal_kind" CHECK ("user_signal"."kind" in ('like', 'dislike', 'view', 'search'))
);
--> statement-breakpoint
CREATE TABLE "user_taste" (
	"user_id" text PRIMARY KEY NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_interest" ADD CONSTRAINT "user_interest_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_signal" ADD CONSTRAINT "user_signal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_signal" ADD CONSTRAINT "user_signal_film_id_films_id_fk" FOREIGN KEY ("film_id") REFERENCES "public"."films"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_taste" ADD CONSTRAINT "user_taste_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;