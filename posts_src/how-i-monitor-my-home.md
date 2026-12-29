---
title: "How I monitor my home"
date: "2026-12-29"
slug: "how-i-monitor-my-home"
---

# How I monitor my home

Since I put up [grid.dev.pr](https://grid.dev.pr) for local power, water, and internet status and [wind.dev.pr](https://wind.dev.pr) for live wind, people have been asking me how I monitor my home and what I do with it. Here are all the pieces and what they're for.

## Network

- OpenWrt One gateway for routing, failover, and keeping IoT devices on their own network
- Fiber, with Starlink as backup
- Cudy and GL.iNet access points running an OpenWrt mesh
- AdGuard Home
- Tailscale for remote access
- SmokePing for latency

## Brains

- Home Assistant Green runs the house
- Home Assistant Connect ZBT-2 for Thread and Matter
- Deb, an always-on Linux server for monitoring services
- Roux, a Linux box with a 4090 for development and local AI
- HomeOps, an AI monitor that watches for things acting up
- Grok Bot
- Mosquitto MQTT
- Grafana
- Home Assistant app on my phone for alerts

## Power

- Enphase solar
- Tesla Powerwalls
- Refoss EM16 Pro for per-circuit usage in the main house
- Sense monitor for the casita
- CyberPower UPS
- Digital Loggers Web Power Switch
- TeslaMate

## Water, pool, and weather

- Spiderplant sensors for the freezer and water tank
- Flume water monitor
- YoLink leak and temperature sensors
- IKEA leak sensors
- Hayward OmniLogic for the pool
- OpenSprinkler
- Ecowitt weather station

## Climate

- Gree and TCL air conditioners
- LinknLink eRemote and SwitchBot for the main AC
- IKEA and Athom temperature and humidity sensors
- IKEA air quality monitor
- SmartWings shades

## Lights and switches

- IKEA plugs, bulbs, and buttons
- Shelly relays
- Eve, Inovelli, Kasa, and Tuya switches
- Onvis plugs
- Cync bulbs

## Presence and security

- Bermuda and ESPHome Bluetooth proxies for room-level presence
- IKEA door, window, and motion sensors
- LD2410 presence sensors
- Heiman smoke detectors
- Reolink, Ring, and Blink cameras
- Remootio for the front gate

## Other

- Sonos
- Sub-Zero fridge
- LG TV
- Brother printer
