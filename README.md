# Immich Recap

A local-first **Year Recap** companion for [Immich](https://immich.app) — the
"Wrapped"-style story your photo library deserves, rendered from your own
server and never uploaded anywhere.

![status](https://img.shields.io/badge/mode-local--first-7c5cff)

Cover, numbers, rhythm, places, people, duo, AI semantic picks, a favorite shot,
and a closing card. Plus expiring share links and one-click "save highlights to
an Immich album".

<p align="center">
  <img src="docs/screenshots/01-cover.png" width="240" alt="Cover card" />
  <img src="docs/screenshots/02-numbers.png" width="240" alt="The year in numbers" />
  <img src="docs/screenshots/03-rhythm.png" width="240" alt="Photos per month" />
  <img src="docs/screenshots/04-map.png" width="240" alt="World map of places" />
  <img src="docs/screenshots/05-people.png" width="240" alt="Your people" />
  <img src="docs/screenshots/06-duo.png" width="240" alt="Your duo" />
  <img src="docs/screenshots/07-ai-city.png" width="240" alt="AI picks: city life" />
  <img src="docs/screenshots/10-one-for-the-wall.png" width="240" alt="One for the wall" />
</p>

## Quick start (no Immich needed)

```bash
npm install
npm run demo
```

Open <http://127.0.0.1:4827>. `npm run demo` builds the app and starts it in
**mock mode**: a deterministic synthetic library with made-up people and places.
It uses its own `data-demo/` cache, so it never touches a real library. The same
mode is used automatically whenever `IMMICH_URL` / `IMMICH_API_KEY` are not set.

For development with hot reload, use `npm run dev` (Vite on
<http://localhost:5173>, API on `:4827`).

## Connect a real Immich server

1. In Immich: **Account Settings → API Keys → New API Key**. Read-only access
   covers everything except the optional album save.
2. Edit `.env`:

```env
IMMICH_URL=http://localhost:2283
IMMICH_API_KEY=your_key_here
IMMICH_MOCK=0
```

3. Restart `npm run dev`.

The first recap for a year paginates that year month-by-month, caches a lean
asset index under `data/`, then every card is computed locally from that index.

## What it renders

| Card | Data |
| --- | --- |
| Cover | Year + total photo count |
| The year in numbers | Photos, favorites, active days, longest streak, people |
| When you were shooting | Photos per month, busiest month highlighted |
| Milestones | Busiest day, first photo, and last photo of the year |
| Your people | Top faces by appearance count |
| Where the year took you | World map, top places, countries, approximate distance |
| Your duo | The two faces that co-appear most, with photos |
| AI picks | 2–3 coherent bits of the year (food, water, music, winter…) |
| One for the wall | A seeded pick from your favorites |
| That's a wrap | Top camera + closing |

Cards self-disable when there isn't enough data (no people card in a people-free
year), so small libraries still produce a coherent story.

### Hide and regenerate

Not every moment belongs in your recap. Hover a person on **Your people** and
press **Hide**, or press **Hide this photo** on **One for the wall**. The recap
regenerates without them, and the choice is saved per year in `data/hidden.json`.
**Restore** in the footer clears every hidden item.

### Save a card as an image

**Save image** downloads the current card as a 2× PNG, which is handy for posting
to chat apps and social media. The export is rendered in the browser, so your
photos never leave your machine.

## Why "companion add-on"

- **No Immich schema changes, no core PR** — it talks to the public API only.
- **Local-first** — thumbnails are proxied from your server; nothing leaves it.
- **Deterministic** — `year + seed` always produces the same cut. "Shuffle"
  bumps the seed for an alternate edit without re-fetching.
- **Cheap to host** — one Node process + JSON cache. No Postgres, no Redis, no
  native modules.

## Architecture

```
src/
  server/
    app.ts          Fastify routes (recap, shares, album, media, static web)
    immich.ts       Immich API client (search, smart search, albums, media)
    ingest.ts       per-year asset index + semantic enrichment, cached to disk
    semantics.ts    date-filtered smart-search categories + coherence scoring
    shares.ts       token store for immutable, expiring share snapshots
    hidden.ts       per-year hidden photos/people, applied before the recap is built
    mock.ts         synthetic library + generated gradient thumbnails
    recap/
      engine.ts     card registry / story assembly
      random.ts     seeded PRNG (mulberry32)
    store.ts        JSON cache (assets + recap)
  web/
    App.tsx         data loading, year + seed state, /s/:token share mode
    Story.tsx       swipe / keyboard / progress story viewer
    ShareDialog.tsx expiring link + save-to-album dialog
    cards.tsx       card renderers
    urls.ts         private vs token-scoped media URL context
  shared/types.ts   shared recap + asset contracts
```

### API

| Route | Purpose |
| --- | --- |
| `GET /api/health` | mode (`mock` or `immich`) |
| `GET /api/years` | available years |
| `GET /api/recap?year=&seed=&refresh=1` | build (or read cached) recap |
| `POST /api/share` | create a 7/30/90-day share snapshot |
| `GET /api/share/:token` | public recap snapshot (410 when expired) |
| `GET /api/share/:token/thumb/:id` | token-scoped asset thumbnail |
| `GET /api/share/:token/person/:id/thumb` | token-scoped person avatar |
| `DELETE /api/share/:token` | revoke a link |
| `POST /api/hidden` | replace the hidden photos/people for a year and return the rebuilt recap |
| `GET /api/shares` | list active links |
| `POST /api/album` | save `highlights` as a "Recap YYYY" album |
| `GET /api/thumb/:assetId` | thumbnail proxy |
| `GET /api/person/:personId/thumb?name=` | person avatar proxy |

Share thumbnails are allow-listed to the assets and people actually shown in the
snapshot, so a token cannot be used to page through the rest of the library.

## Docker

```bash
docker compose up -d --build
```

Set `IMMICH_URL` + `IMMICH_API_KEY` in a `.env` beside `docker-compose.yml`, or
leave them empty to run in mock mode. Recaps persist in the `recap-data` volume.

For production, rebuild the web bundle:

```bash
npm run build
npm start   # serves dist/web + API on :4827
```

## Required API key permissions

Create the key under **Account Settings → API Keys → New API Key** and enable
only what this app reads:

| Permission | Used for |
| --- | --- |
| `asset.read` | `search/metadata` + date-filtered `search/smart` |
| `asset.view` | asset thumbnails (`/api/assets/:id/thumbnail`) |
| `timeline.read` | `timeline/buckets` (the year picker) |
| `person.read` | people list + person avatars |

Sharing recaps needs **no additional Immich permissions** — links are managed by
this companion and thumbnails are proxied through your existing key.

The "Save to Immich album" button is the only write path. Add these only if you
want it:

| Permission | Feature |
| --- | --- |
| `album.create` | create the `Recap YYYY` album |
| `albumAsset.create` | add the highlight photos to it |

You can leave them off; the dialog will explain the 403.

> Immich **older than v1.138.0** does not enforce scoped key permissions; on
> those versions the key needs the `all` permission. Scoped keys are the safe
> choice on current releases.

## Testing

```bash
npm run test:api          # 17 integration tests against a running server
BASE_URL=http://host:4827 npm run test:api
```

Covers the story schema, determinism, seed handling, refresh, year fallback,
thumbnail/person proxies, JSON 404s, the web shell, share-link round-trip
(including token-scoped media and revocation), the album dry-run, and concurrent
requests.

To validate the Immich contract (read-only) before trusting real data:

```bash
npm run probe:immich        # uses .env credentials
npm run probe:immich -- 2024
```

It checks `/api/server/about`, `/api/timeline/buckets?size=YEAR`,
`/api/search/metadata` pagination, the exact EXIF/people fields the recap needs,
asset thumbnails, and person avatars — printing which fields are populated.

## Roadmap

- **Milestone 2** — ✅ places & travel distance, local SVG map card, co-appearance duo
- **Milestone 3** — ✅ expiring share links + "save highlights to album"
- **Milestone 4** — ✅ semantic cards via date-filtered `search/smart`
- **Milestone 5** — MP4 export (Remotion) and a "family recap" that merges users
- **Later** — SQLite instead of JSON once libraries get large; per-user API keys

## Notes

- Timezone fallback order is `dateTimeOriginal → localDateTime → fileCreatedAt`.
- The places card derives from EXIF `city`/`country`/GPS (`asset.read` only). If a
  year has fewer than two location clusters, the card is skipped.
- The map is rendered locally from `world-atlas` — no tile server, no network
  calls, and no `map.read` permission needed.
- Hidden/archived assets are excluded by the search defaults; add explicit
  filters before sharing publicly.
- Share links are **immutable snapshots** with an opaque 192-bit token. The
  snapshot's `highlights` are stripped, and only allow-listed thumbnails are
  served. Expiry defaults to 30 days; `GET /api/shares` lists active links and
  `DELETE /api/share/:token` revokes one.
- Semantic cards are approximate: `search/smart` always returns nearest
  neighbours, so categories are gated by a multi-anchor coherence score and
  broad labels. Results are cached in the year's asset index.
- The only write to Immich is the optional album save; everything else is
  read-only.
- This app has no built-in auth. Put it behind your reverse proxy / VPN before
  exposing it beyond your LAN.
- The server binds to **127.0.0.1** by default. Set `HOST=0.0.0.0` (the Docker
  image already does) only when you intend to expose it.

## License

Released under the [MIT License](LICENSE). Immich is a separate project with its
own license; this companion only talks to its public API.
