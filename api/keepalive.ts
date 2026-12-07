/**
 * Keeps the free tier Supabase project from pausing (it pauses after 7 days
 * with no activity). Vercel Cron calls this once a day (see `crons` in
 * vercel.json); it runs one tiny read against the database through the REST
 * API, which counts as activity.
 *
 * It reads `schedules`, which the anon role may already SELECT (policy
 * `read_schedules_anon` in supabase/schema.sql), so it needs no extra key.
 * When CRON_SECRET is set in Vercel, only Vercel Cron can call it.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return Response.json({ ok: false, error: "Supabase env vars missing" }, { status: 500 });
  }

  const res = await fetch(`${url}/rest/v1/schedules?select=id&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });

  return Response.json(
    { ok: res.ok, status: res.status, at: new Date().toISOString() },
    { status: res.ok ? 200 : 502 },
  );
}
