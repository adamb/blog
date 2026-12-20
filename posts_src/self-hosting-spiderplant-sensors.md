---
title: "Self-hosting two Spiderplant WiFi sensors in Home Assistant"
date: "2026-12-20"
slug: "self-hosting-spiderplant-sensors"
---

# Self-hosting two Spiderplant WiFi sensors in Home Assistant

I have two custom WiFi sensors around the house built by my friend Robert "Bob" Manchek, [Spiderplant](http://www.spiderplant.com/) "therm" (Featherm) units. One watches the freezer: an Adafruit HUZZAH ESP8266 with an SHT40 for the freezer room and a DS18B20 probe inside the freezer. The other sits in an outdoor box watching the water tank with an SHT40 and an HC-SR04-style ultrasonic depth sensor.

On December 9, Bob's sensor backend server had a disk failure. Hat tip to Bob for very quickly sharing the firmware source ([manchek/Featherm](https://github.com/manchek/Featherm)). That made the whole fix possible. Because he thought ahead when designing it, moving both sensors to a local Home Assistant setup turned out to be straightforward.

![Home Assistant Spider Sensors dashboard showing freezer temperature, tank level, 48-hour chart, and daily Featherm hardware stats.](/assets/spider-sensors-dashboard.png)

## No reflashing needed

Normally when a custom ESP8266 sensor loses its backend, you're looking at flashing ESPHome and starting over. Here that would have been a hassle: the HUZZAH breakout has no USB-serial chip (the micro-USB on the carrier board is power-only), so reflashing means wiring up a USB-TTL adapter and risking two working boards.

Bob saved me from all of that. Reading his firmware source showed that each unit's built-in WiFi setup hotspot (`http://192.168.4.1/config`) already includes a plain **Server URL** field. That's great engineering. It anticipates pointing a sensor at a backup or local server without touching the firmware. No DNS hijacking. No reflashing. Just give the stock firmware a local receiver to talk to.

## What I built

Between December 18 and 20, I put together a local receiver that feeds straight into Home Assistant.

- **A zero-dependency receiver.** `featherm_receiver.py` uses only the Python standard library (~23 MB RAM, 0.0% CPU). It accepts the stock firmware's `PUT /therm-api/upload` JSON payloads, logs them locally, replies `200 OK`, and forwards each reading to a Home Assistant webhook (`spiderplant_featherm`).
- **Two narrow firewall rules.** The sensors live on the IoT VLAN, which OpenWrt blocks from the main LAN by default. Two MAC-based rules let only those two units reach port 8099.
- **Webhook-triggered template sensors in Home Assistant.** Native template sensors survive restarts and keep Home Assistant decoupled from wherever the receiver runs. Tank level converts raw depth with `(1.52 - depth) / (1.52 - 0.1) * 100`.
- **Home Assistant alerts.** Once the sensors are wired into Home Assistant, setting up alerts is trivial. I have alerts for a warm freezer, a stale sensor that stops checking in, a low water tank, and an immediate alert when the tank hits 90% or above, since the tank has a sticky fill valve that can overfill if nobody catches it.
- **A Spider Sensors dashboard.** Freezer temp and tank level tiles up top (`5.8 °F` and `66.2%` as I write this), a compact room/outdoor box table, a 48-hour ApexCharts graph, and daily hardware health stats from the firmware: uptime, upload failures, WiFi state changes, and SHT/1-Wire errors.

## Upstream and next

I sent the local receiver back upstream so anyone else running Featherm boards can self-host with the stock firmware too: [PR #1 on manchek/Featherm](https://github.com/manchek/Featherm/pull/1) is open for Bob's review.

The receiver is now running on my always-on Linux box behind local DNS at `featherm.lan:8099`, so moving it to another machine later is a one-line DNS change. For now it's running in parallel with the initial dev host until I walk out to both sensors and point them at `featherm.lan`.
