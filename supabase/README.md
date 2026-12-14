## Install and connect Supabase CLI

Run `brew install supabase/tap/supabase` to install package

Run `supabase login` to authenticate with your account

Run `supabase link` to connect to your project

## Apply migrations

Run `supabase db push` to apply all migrations to the remote database

Review applied migrations in your project's Supabase dashboard.

Alternatively, you can copy the content of the migration files and run them directly in the Supabase SQL editor.

## Scheduled activity check

Schedule [the keepalive script](../scripts/supabase-keepalive.sh) with cron to send a lightweight, read-only request to the Supabase REST API.

Store `request.conf` outside the web root and repository with file mode `600`. Replace `<project-ref>` and `<anon-key>` with your project reference and legacy Supabase `anon` key. The request is subject to row-level security.

```ini
url = "https://<project-ref>.supabase.co/rest/v1/moments?select=id&limit=1"
header = "apikey: <anon-key>"
header = "Authorization: Bearer <anon-key>"
proto = "=https"
```

To run the script manually from the repository root:

```sh
sh scripts/supabase-keepalive.sh /path/to/private/request.conf
```

This activity can help prevent Free-plan pausing, but Supabase does not guarantee that a particular request frequency will prevent it. See [Project Pausing](https://supabase.com/docs/guides/platform/free-project-pausing).
