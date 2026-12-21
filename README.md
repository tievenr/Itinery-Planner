# Tally

Plan a trip with your group, or just split one bill. A shareable trip planner (day-by-day itinerary with a map, finances, reservations, bills) and a standalone bill splitter.
("Tally" is a working name.)
Static site (no build step) on GitHub Pages, with a free Supabase project as the shared backend.

- **Itinerary**: day tabs, ordered activities (time, category, cost, notes, link), and a map with pins.
- **Finances**: planned vs spent by category and by day, for the whole group or just you. Spending comes straight from the bills.
- **Reservations**: flights, stays and anything else you've booked, with tap-to-copy confirmation numbers.
- **Bills**: the bill splitter. Bills with items shared by different people. Tax, tip and fees are split in proportion to each person's items. Running balances and a short settle-up list across the whole trip, with "Mark paid" to record money that has changed hands.
- **Settings**: trip details, travelers, share link, duplicate as template, JSON export / import. A **Share** button in the top bar copies the trip link from any page (on phones it opens the share sheet).
- **Split a bill** (no trip needed): from the home screen, name the bill, add who is splitting it and who paid, then type the items. You get a link straight away; friends open it, pick their name (or add themselves) and tap what they had. The bill screen shows who owes what, with "Mark paid" and a summary to copy into the group chat. Bills are listed separately from trips on the home screen. A bill link looks like `#/b/<id>?k=<code>`; it is stored the same way as a trip, so no database change is needed.
- Light and dark mode (follows your system, with a toggle). Works on phones.

## How sharing works

Creating a trip generates a trip id and an edit code. The share link looks like
`https://you.github.io/repo/#/t/<trip-id>/itinerary?k=<code>`. Anyone with the link can view and edit.
There are no accounts: the first time someone opens a trip they pick themselves from the traveler list
(or add themselves, or choose "Just looking"). The choice is stored in their browser, shown on edits, and used
as the default payer and for the "you owe / you're owed" summary in the splitter. Whoever creates a trip is
added as its first traveler.
The code is stored in the link's `#` fragment, so it is never sent to GitHub's servers.

The database tables are locked down. The browser can only call functions in `supabase/functions.sql`,
and every one of them checks the code before reading or writing. The anon key in `config.js` is meant
to be public.

## Setup (about 10 minutes)

### 1. Supabase

1. Create a free project at <https://supabase.com>.
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it.
3. Paste and run `supabase/functions.sql`.
4. Open **Project Settings → API** and copy the **Project URL** and the **anon public** key.

**Updating an existing project:** when a new version changes anything under `supabase/`, run `schema.sql` and then
`functions.sql` again in the SQL Editor. Both are safe to re-run and keep your data. Until you do, features that
need the change show a "database needs an update" message; everything else keeps working.

### 2. Configure the app

Copy `config.example.js` to `config.js` and fill in the two values:

```js
export const SUPABASE_URL = 'https://abcd1234.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJ...';
```

Never use the `service_role` key here. `config.js` is committed on purpose: GitHub Pages needs it.

### 3. Deploy on GitHub Pages

1. Create a GitHub repo (public; free accounts can only publish Pages from public repos) and push this folder.
2. **Settings → Pages → Build and deployment**: deploy from branch `main`, folder `/ (root)`.
3. After a minute the site is live at `https://<user>.github.io/<repo>/`.

Tip: the site is public, so use a non-obvious repo name if you'd rather it not be found. Trip data is protected by the trip code, not by hiding the site.

### 4. Keep the free Supabase project awake

Free Supabase projects pause after about a week of inactivity. While paused, nothing loads or saves
(your data is kept; restore the project from the Supabase dashboard). To reduce the chance of that:

1. In the GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**, add
   `SUPABASE_URL` and `SUPABASE_ANON_KEY` (same values as `config.js`).
2. Open the **Actions** tab, pick **Keep Supabase awake**, and click **Run workflow** once. It should finish green.
3. It then runs automatically every Monday and Thursday.

Notes: this is a mitigation, not a guarantee, so check that your project stays active. GitHub may disable
scheduled workflows in repos with no activity for 60 days; re-enable it from the Actions tab if so.
Also export trips to JSON now and then (**Settings → Backup**).

### 5. Use it

Open the site and tap **New trip**. Three short steps ask for the trip's name (plus an optional destination and the currency, pre-selected from where you are), the dates (or "Not sure yet"), and who's coming (your name, plus anyone else you want to add now). Nothing is created until the last step. The final screen gives you the link to send; **Share** in the top bar gets it again later.
You can also open a trip from a link with **Open with link** on the home screen.

## Using the pieces

- **Map pins**: edit an activity, then tap the map, or paste coordinates (`38.7139, -9.1394`) or a full Google / Apple / OpenStreetMap link. Short links (maps.app.goo.gl) don't contain coordinates and can't be read. There is no place search.
- **Bills**: **Quick split** is for one amount shared equally: enter what it was, the amount, who paid and who it is split between. For anything else use **Itemised bill**: pick the payer, add items, and tap the people who shared each one ("Everyone" for shared dishes). Items nobody is assigned to are flagged and left out until assigned. Enter tax, tip and fees on the bill; they're split in proportion to each person's items.
- **Finances**: *Planned* adds up itinerary costs, reservation costs and any budget lines you add for rough estimates. *Spent* is filled in by the bills: give a bill a category (it defaults to Other) and it counts on its date. **Group** shows the whole trip; **Me** shows your share of each bill against an equal share of the plan. Only amounts assigned to someone count, so finish assigning items on itemised bills.
- **Recap**: the bottom of the Finances page sums up the trip so far: average per day, the most expensive day, the categories that went over plan, where the money went by category, and the biggest expenses. It follows the Group / Me switch.
- **Personal expenses**: for something you bought just for yourself, use Quick split and tap **Just me**. It is kept out of the shared bill list and the balances. The amount counts in the group's total spending, but the item itself is only listed on your own **Me** view, where you can edit or delete it. (This is a display choice, not a lock: the data is stored in the trip like everything else.)
- **Assigning by person**: once an itemised bill has items, switch the Items section from **By item** to **By person**, pick someone, and tap everything they had. An item that several people tap is split equally between them. Both views edit the same assignments.
- **Settling up**: **Copy summary** puts who pays whom, each person's share and the trip link into text for the group chat (on phones it opens the share sheet). The link lets anyone who sees the message edit the trip, so only post it where that's fine.
- **Marking payments**: when someone pays what they owe, tap **Mark paid** on that row (lower the amount for a part payment). Recorded payments are listed under the bills and can be removed if entered by mistake.
- **Duplicate as template**: Settings → Share → Duplicate. Copies travelers, days, activities and budget lines (dates shifted if you pick a new start date); reservations, bills and payments are not copied.
- **Export / import**: Settings → Backup exports a JSON file. **Import file** on the home screen always creates a new trip (new link and code); it never overwrites an existing one.

## Project layout

```
index.html              entry point
config.example.js       copy to config.js
css/                    base.css (tokens, shell), components.css
js/app.js               boot, routing, shell, re-rendering
js/who.js               "which one are you?" picker
js/share.js             share / copy the trip link
js/api.js               Supabase calls and live-sync channel
js/store.js             client state, optimistic writes, selectors
js/pages/               home, newtrip (creation steps), setup, itinerary, budget, bookings, splitter
js/lib/                 split.js (bill maths), spend.js (spending from bills), money.js, currency.js, dates.js, mapLinks.js, map.js, dom.js, cats.js
supabase/               schema.sql, functions.sql
tests/split.test.mjs    unit tests for the splitting, spending, money, currency-guess and map-link logic
.github/workflows/      keep-alive.yml
```

Run the tests with `node tests/split.test.mjs` (Node 18+).

## Things to know

- **Money** is stored as integer minor units (cents) and the split always adds up to the exact bill total. Each money column also has a currency field, so mixed currencies can be added later without a schema change. For now one currency applies to the whole trip.
- **Live updates** use Supabase Broadcast: after a save, other open copies refetch. There is also a 30-second refresh as a fallback. Edits are last-write-wins per field.
- **Anyone with the link can edit** and can pick any traveler as themselves. That's fine for friends and family; don't share the link publicly.
- **Anyone who finds your site can create trips** (and so use some of your free database space). Per-trip row limits are enforced in the database. If you ever see abuse, rotate the anon key in Supabase and update `config.js`.
- **Map tiles** come from OpenStreetMap's public tile server, which is fine for personal use.

## Troubleshooting

- *"Setup needed"*: `config.js` is missing or still has placeholder values.
- *"Can't reach the server"* or everything fails after a quiet spell: the free Supabase project is probably paused. Restore it from the Supabase dashboard.
- *"That trip code is not valid"*: the link was truncated; ask for the full link.
- *A function error mentioning `gen_random_bytes` or `crypt`*: `schema.sql` creates the `pgcrypto` extension; re-run it, or enable `pgcrypto` under **Database → Extensions**.
