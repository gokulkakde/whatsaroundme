ALTER TABLE "actions" ADD COLUMN IF NOT EXISTS "created" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "actions" ADD COLUMN IF NOT EXISTS "attended" boolean DEFAULT false NOT NULL;
CREATE TABLE IF NOT EXISTS "audit" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"uid" integer NOT NULL,
	"event" integer NOT NULL,
	"body" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "label" text;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "enabled" boolean DEFAULT true NOT NULL;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "position" integer DEFAULT 0 NOT NULL;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "symbol" text;
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "cover" text;
CREATE TABLE IF NOT EXISTS "codes" (
	"token" text PRIMARY KEY NOT NULL,
	"uid" integer NOT NULL,
	"purpose" text NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "created" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "deadline" timestamp with time zone;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "contact" text DEFAULT '' NOT NULL;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "notes" text DEFAULT '' NOT NULL;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "feedback" text DEFAULT '' NOT NULL;
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "requestId" text;
CREATE TABLE IF NOT EXISTS "limits" (
	"key" text PRIMARY KEY NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	"expires" timestamp with time zone NOT NULL
);
CREATE TABLE IF NOT EXISTS "localities" (
	"name" text PRIMARY KEY NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL
);
CREATE TABLE IF NOT EXISTS "messages" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "messages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"uid" integer NOT NULL,
	"event" integer NOT NULL,
	"body" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL,
	"seen" boolean DEFAULT false NOT NULL
);
CREATE TABLE IF NOT EXISTS "photos" (
	"key" text PRIMARY KEY NOT NULL,
	"uid" integer NOT NULL,
	"data" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "created" timestamp with time zone DEFAULT now() NOT NULL;
ALTER TABLE "reports" ADD COLUMN IF NOT EXISTS "resolution" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "emailVerified" boolean DEFAULT false NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "reminders" boolean DEFAULT true NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "suspended" boolean DEFAULT false NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "verified" boolean DEFAULT false NOT NULL;
DO $$ BEGIN ALTER TABLE "audit" ADD CONSTRAINT "audit_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "audit" ADD CONSTRAINT "audit_event_events_id_fk" FOREIGN KEY ("event") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "codes" ADD CONSTRAINT "codes_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "messages" ADD CONSTRAINT "messages_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "messages" ADD CONSTRAINT "messages_event_events_id_fk" FOREIGN KEY ("event") REFERENCES "public"."events"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "photos" ADD CONSTRAINT "photos_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "events_requestId_unique" ON events ("requestId");
ALTER TABLE events ADD COLUMN IF NOT EXISTS question text NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS "groupMax" integer NOT NULL DEFAULT 1;
ALTER TABLE actions ADD COLUMN IF NOT EXISTS answer text NOT NULL DEFAULT '';
ALTER TABLE actions ADD COLUMN IF NOT EXISTS party integer NOT NULL DEFAULT 1;
