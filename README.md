# Night Shift

Plans a full year of overnight and morning crews for a church, shares the shifts equally, and
reroutes people when a shift is not needed or someone is away.

## Try it

```sh
npm install
npm run demo   # made-up team, never touches the real database
```

`npm run dev` uses the database in `.env` (see `.env.example`).
Checks: `npm test`, `npm run typecheck`, `npm run lint`.

## Database

Run these in the Supabase SQL editor, in order:

1. `supabase/migrations/0001_v1_security_fix.sql` stops visitors from editing the v1 tables. Safe on
   the live app at any time.
2. `supabase/migrations/0002_v2_year_planner.sql` creates the v2 tables and copies the units and
   team across. Run it before deploying v2. It does not change the v1 tables.

3. `supabase/migrations/0003_setdown.sql` adds after-service setdown. Also needed before deploying.
4. `supabase/migrations/0004_duties.sql` adds cable leads and operator positions, and sets Sound's
   morning crew to 4. Also needed before deploying.

`supabase/schema.sql` is the original v1 setup, kept for reference. Admins are the emails in the
`crew_admins` table.

## How planning works

The rules live in `src/lib/crew/planner.ts`:

- A service has three parts: overnight setup, morning service operation, and setdown after it. Only
  the first two have planned crews. The operation crew leads setdown and everyone else helps, except
  that service's overnight crew, so setdown does not count towards the balance.
- In a unit that runs positions (Sound), someone leads cables at setup and at setdown, and the morning
  crew moves one position along after each session. See `src/lib/crew/duties.ts`.
- Each calendar year starts from zero. Dec 31 is the crossover service, with its own crew sizes.
- Within each unit, overnights are shared equally among the people who chose them. Mornings then level
  everyone's combined total, so people who only do mornings take more of them. Someone who only does
  overnights gets the same number of overnights as everyone else and no mornings.
- Gender only breaks ties. No-shows earn no credit. People who join mid-year get a smaller share.
- Rerouting never changes locked services or ones that have started, and uses dates after the
  change before earlier ones.
