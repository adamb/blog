---
title: "How I monitor my home"
date: "2026-12-29"
slug: "how-i-monitor-my-home"
---

# How I monitor my home

Home Assistant is the Swiss Army knife of home automation. It's the connector that ties everything together, and you can use pretty much any device with it.

Since I put up [grid.dev.pr](https://grid.dev.pr) for local power, water, and internet status and [wind.dev.pr](https://wind.dev.pr) for live wind, people have been asking me how I monitor my home. Here's a list of everything I use.

## Network

- [OpenWrt One](https://www.amazon.com/dp/B0DJS7STYL?tag=hanews01-20) gateway for routing, failover, and keeping IoT devices on their own network
- Fiber, with [Starlink](https://starlink.com/?referral=RC-DF-6221277-95858-60&app_source=share) as backup
- [Cudy AP3000](https://www.amazon.com/dp/B0BXNB7CC3?tag=hanews01-20) and [GL.iNet GL-MT3000](https://www.amazon.com/dp/B0BPSGJN7T?tag=hanews01-20) access points running an OpenWrt mesh
- [AdGuard Home](https://adguard.com/en/adguard-home/overview.html)
- [Tailscale](https://tailscale.com/) for remote access ([the day Tailscale broke my bots](/2026/09/grok-bots-died-tailscale-magicdns/))
- [SmokePing](https://oss.oetiker.ch/smokeping/) for latency

## Brains

- [Home Assistant Green](https://www.amazon.com/dp/B0CXVKSG19?tag=hanews01-20) runs the house ([how I manage it with Claude Code](/2026/04/claude-code-home-assistant/))
- [Home Assistant Connect ZBT-2](https://www.home-assistant.io/connect/zbt-2/) for Thread and Matter ([my Thread setup](/2026/07/building-thread-network-home-assistant/))
- Deb, an always-on Linux server for monitoring services
- Roux, a Linux box with a 4090 for development and local AI ([local GPU video](/2026/08/local-gpu-video-with-grokbot/))
- HomeOps, an AI monitor that watches for things acting up
- [Grok Bot](https://x.ai/news/introducing-grok-bot) ([moving my agents to Hermes](/2026/09/from-grokbot-to-hermes/))
- [Mosquitto](https://mosquitto.org/) MQTT
- [Grafana](https://grafana.com/)
- [Home Assistant app](https://companion.home-assistant.io/) on my phone for alerts

## Power

- [Enphase](https://enphase.com/homeowners) solar
- [Tesla Powerwalls](https://www.tesla.com/powerwall)
- [Refoss EM16 Pro](https://www.amazon.com/dp/B0DJNV3GPR?tag=hanews01-20) for per-circuit usage in the main house
- [Sense monitor](https://sense.com/) for the casita
- [CyberPower UPS](https://www.cyberpowersystems.com/product/ups/battery-backup/lx1500gu3/)
- [Digital Loggers Web Power Switch](https://www.amazon.com/dp/B0765NCB2L?tag=hanews01-20)
- [TeslaMate](https://github.com/teslamate-org/teslamate)

## Water, pool, and weather

- [Spiderplant](http://www.spiderplant.com/) sensors for the freezer and water tank ([self-hosting them in Home Assistant](/2026/12/self-hosting-spiderplant-sensors/), [adding alerts](/2025/09/adding-alerts-to-spiderplant-sensors/))
- [Flume](https://flumewater.com/product/) water monitor
- [YoLink leak](https://www.amazon.com/dp/B083Z5Z9HM?tag=hanews01-20) and [temperature sensors](https://www.amazon.com/dp/B0GVJH9BQX?tag=hanews01-20)
- [IKEA leak sensors](https://www.ikea.com/us/en/p/klippbok-water-leak-sensor-smart-50617769/)
- [Hayward OmniLogic](https://hayward.com/omnilogic-pool-spa-and-backyard-automation-system-hlbase.html) for the pool
- [OpenSprinkler](https://opensprinkler.com/product/opensprinkler/)
- [Ecowitt weather station](https://shop.ecowitt.com/products/gw2000) ([building the wind page](/2026/12/live-wind-page-las-picuas/))

## Climate

- [Gree](https://www.greecomfort.com/) and [TCL](https://us.tcl.com/pages/window-air-conditioners) air conditioners ([setting up Gree+ AC](/2026/02/setting-up-gree-plus-ac/))
- [LinknLink eRemote](https://www.amazon.com/dp/B0F18PN651?tag=hanews01-20) and [SwitchBot](https://www.amazon.com/dp/B07B7NXV4R?tag=hanews01-20) for the main AC
- [IKEA](https://www.ikea.com/us/en/p/timmerflotte-temperature-humidity-sensor-smart-50618957/) and [Athom](https://www.athom.tech/blank-1/tempreture-and-humidity-sensor) temperature and humidity sensors
- [IKEA air quality monitor](https://www.ikea.com/us/en/p/alpstuga-air-quality-sensor-smart-70609396/)
- [SmartWings](https://www.smartwingshome.com/pages/work-with-matter-over-thread) shades

## Lights and switches

- IKEA [plugs](https://www.ikea.com/us/en/p/grillplats-plug-smart-70624740/), [bulbs](https://www.ikea.com/us/en/p/kajplats-led-bulb-e26-1100-lumen-smart-white-spectrum-globe-opal-white-50611300/), and [buttons](https://www.ikea.com/us/en/p/bilresa-remote-control-white-smart-dual-button-80617876/)
- [Shelly relays](https://www.amazon.com/dp/B0DZHYKFZ8?tag=hanews01-20)
- [Eve](https://www.amazon.com/dp/B0DCK65T2Y?tag=hanews01-20), [Inovelli](https://inovelli.com/products/thread-matter-white-series-smart-on-off-switch-w-humidity), [Kasa](https://www.amazon.com/dp/B01EZV35QU?tag=hanews01-20), and [Tuya](https://www.tuya.com/) switches
- [Onvis plugs](https://www.amazon.com/dp/B0FRFPV5FK?tag=hanews01-20)
- [Cync bulbs](https://shop.gelighting.com/products/ge-cync-full-color-general-purpose-a19-60w-replacement-smart-led-bulbs)

## Presence and security

- [Bermuda](https://github.com/agittins/bermuda) and [ESPHome](https://esphome.io/) Bluetooth proxies for room-level presence
- IKEA [door, window](https://www.ikea.com/us/en/p/myggbett-door-window-sensor-smart-60617641/), and [motion sensors](https://www.ikea.com/us/en/p/myggspray-wireless-motion-sensor-smart-80619451/)
- [LD2410](https://www.amazon.com/dp/B0C35X73BV?tag=hanews01-20) presence sensors
- [Heiman](https://www.amazon.com/dp/B0FVSVNJBY?tag=hanews01-20) smoke detectors
- [Reolink](https://www.amazon.com/dp/B0DP9MYNQ5?tag=hanews01-20), [Ring](https://www.amazon.com/stores/Ring/page/77B53039-540E-4816-BABB-49AA21285FCF?tag=hanews01-20), and [Blink](https://www.amazon.com/stores/Blink/page/C5DECBBE-4F56-4C36-B933-E62144578691?tag=hanews01-20) cameras ([checking the beach gate with a camera](/2026/09/can-a-yard-camera-tell-if-my-beach-gate-is-open/))
- [Remootio](https://www.amazon.com/dp/B08F2V9KVD?tag=hanews01-20) for the front gate ([my smart gate](/2022/11/personal-gated-community/))

## Other

- [Sonos](https://www.amazon.com/stores/Sonos/page/E824C05C-5CF3-455D-BC1B-84D2C78FDEB4?tag=hanews01-20)
- [Sub-Zero](https://www.subzero-wolf.com/) fridge
- LG TV
- [Brother printer](https://www.amazon.com/dp/B0763WDSYZ?tag=hanews01-20)

*As an Amazon Associate I earn from qualifying purchases.*
