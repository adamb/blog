---
title: "Building a live wind and tide page for Las Picúas"
date: "2026-12-26"
slug: "live-wind-page-las-picuas"
---

# Building a live wind and tide page for Las Picúas

I live near Las Picúas in Río Grande, Puerto Rico, which is a popular kitesurfing spot. A lot of my friends kite, and the question is always the same: is it actually blowing enough right now to load the car and drive over?

I already have an Ecowitt GW2000B weather gateway paired with a WH90 ultrasonic sensor array on the roof. It pushes wind speed, gusts, direction, piezo rain, temperature, barometric pressure, solar radiation, and UV index to Home Assistant every 60 seconds. What I did not have was a clean, public, no-login page anyone could check on their phone without exposing my home network or anything private about the house.

Now it is live at [wind.dev.pr](https://wind.dev.pr), and the source is public at [adamb/wind-pr](https://github.com/adamb/wind-pr).

![Live wind, gusts, direction compass, rain, barometric pressure, and NOAA Fajardo tides for Las Picúas at wind.dev.pr](/assets/wind-dev-pr.png)

## The privacy boundary first

The Ecowitt gateway collects more than outdoor weather. In Home Assistant it also reports indoor temperature and humidity (which would leak AC usage and occupancy), soil moisture sensors in the yard, and hardware battery voltages. And obviously I did not want to open a Cloudflare Tunnel or port directly into Home Assistant.

So the whole design is **push-only** with a strict allowlist on both sides:

- **Outbound only.** Nothing on the internet can connect back to my LAN. Home Assistant sends an authenticated HTTPS `POST` to Cloudflare once a minute, and Cloudflare serves 100% of public traffic from edge cache. If a hundred kitesurfers refresh the page on a windy Saturday, my home internet never notices.
- **Strict allowlist.** Both the outbound Home Assistant payload and the Worker's `/api/ingest` endpoint accept only 18 outdoor meteorological fields. The indoor, yard, and battery columns do not even exist in the database schema.
- **No house metadata.** The page is scoped to the general area (Las Picúas, Río Grande) with no address, no house name, and no exact coordinates.

## Architecture: Cloudflare Workers + D1

I already use Cloudflare Workers and D1 on `dev.pr` for other projects, so this followed the same pattern:

```
Ecowitt WH90 / GW2000B  --(60s LAN webhook)-->  Home Assistant
                                                     |
                          (60s outbound HTTPS POST, allowlisted fields)
                                                     v
                                  Cloudflare Worker (wind.dev.pr)
                                   |-- POST /api/ingest  --> D1 (SQLite)
                                   |-- GET  /api/latest      (30s edge cache)
                                   |-- GET  /api/history     (3h / 12h / 24h / 3d / 7d)
                                   |-- GET  /api/tides       (NOAA Fajardo, 1h D1 cache)
                                   `-- GET  /                (mobile-first UI)
```

At one reading per minute, D1 gets about 1,440 writes a day and uses roughly 3 MB of storage a month for 30 days of rolling history. A daily Cloudflare cron (`0 6 * * *`) prunes readings older than 30 days and refreshes the tide cache. Everything stays comfortably inside Cloudflare's free tier.

## Why Home Assistant pushes instead of another Linux daemon

The GW2000B only has one "Customized Server" HTTP upload slot, and Home Assistant already owns it (for shade wind safety and rain-delay irrigation automations). That left two ways to forward the data out to Cloudflare: run another service on my always-on Linux box, or push straight from Home Assistant.

I did not want yet another daemon to babysit on Linux, and I also did not want to overload the Home Assistant Green. Checking the Green showed plenty of headroom (4 cores, load under 0.8, over 1.2 GB free RAM), and a single 400-byte async HTTPS `POST` once a minute via Home Assistant's built-in `rest_command` uses essentially zero CPU or memory.

One nice trick: `rest_command.push_wind_pr` in `configuration.yaml` just passes through `payload: "{{ payload }}"` with the Bearer token pulled from `secrets.yaml`. The actual JSON dictionary lives in a separate `automations/wind_pr_push.yaml` file. Adding `rest_command` took one Home Assistant restart, and any future tweak to the payload or schedule is just a hot-reload.

## Kitesurfer details

Generic weather pages bury the numbers riders actually care about, so the dashboard is built around a five-second "should I drive over?" check on a phone:

- **Knots by default**, with a one-tap `kt` / `mph` toggle saved in `localStorage`.
- **Compass rose with beach orientation.** Las Picúas faces roughly NNE (~20 degrees), so the compass shades ocean vs. land and labels classic ENE trade winds as **Side-Onshore**, while S/SW winds flag as **Offshore**. It also plots the Ecowitt's 10-minute average wind direction as a separate dot so you can tell steady trades from shifty air.
- **Circular wind-direction averaging.** When downsampling `24h`, `3d`, and `7d` history buckets, linear averaging breaks across north (355 degrees and 5 degrees average to 180 degrees). The Worker uses `atan2(avg(sin), avg(cos))` for direction while preserving the **peak gust** (`MAX`) in every bucket.
- **Rain and 3-hour pressure trend.** The WH90 piezo rain sensor catches passing squalls immediately, and plotting barometric pressure right next to rain rate makes it easier to tell a quick shower from a dying front.
- **NOAA tides.** The Worker fetches High/Low predictions from NOAA CO-OPS station `9753216` (Fajardo, the nearest northeast coast reference station), caches them hourly in D1, and cosine-interpolates the current tide height, rising/falling trend, and a 24-hour wave with a live "now" marker.

## Backfilling a full week on day one

Nobody wants to open a brand-new wind chart and stare at a single dot. Because Home Assistant's recorder keeps 7 days of history, I wrote a small Python backfill script (`backfill_wind_pr.py`) that pulled the past 7 days of those same 18 entities from the Home Assistant REST API in 1-day chunks and posted them in 500-row batches to `/api/ingest`.

In about 24 seconds it uploaded **10,087 one-minute readings** with zero rejections, so the `24h`, `3d`, and `7d` graphs were populated immediately.

## How it was built

The whole thing went from idea to live production site in one sitting inside T3 Code on Roux, using Antigravity with Gemini Neon on high. It started by inspecting how my Ecowitt GW2000B was already wired into Home Assistant, proposed the push-only architecture and privacy split, scaffolded the standalone TypeScript Worker and unit tests (11 Vitest tests covering auth, circular wind math, tide interpolation, and strict allowlist filtering), provisioned the Cloudflare D1 database and custom domain, wired up the Home Assistant `rest_command` and automation, ran the 7-day backfill, and published the clean public repo to GitHub.

Next time the trades kick up in Río Grande, my friends can just check [wind.dev.pr](https://wind.dev.pr).
