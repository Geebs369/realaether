# RealAether

A citizen-science notebook, served as a static GitHub Pages site. We test popular space-weather and ancient-sky ideas in the open, with rules fixed before we look at the data, chance (shuffle) baselines, and correction for running many tests, and we publish the results, including nulls.

- **AetherWeather** (front page): a cosmic + Earth weather dashboard for the Upstate of South Carolina. Live geomagnetic Kp and forecast, solar wind, solar flares and space-weather alerts (NOAA SWPC), aurora outlook, ISS position, meteor shower calendar, earthquakes (USGS) and elevated volcanoes (USGS). Data is fetched live by your browser from those public APIs.
  **https://geebs369.github.io/realaether/**
- **Cosmic Ray Detector (CRRD)**, described below.
- **Solar wind × volcano & quake log**: does solar wind trigger earthquakes? Our 20-year test says no. https://geebs369.github.io/realaether/logger/
- **NEO tracker and impact studies**, **timeline**, **precession clock** and **mission log**: linked from the front page.

## Cosmic Ray Detector (CRRD)

A light-sealed Raspberry Pi Camera Module 3 on a Raspberry Pi 5 in South Carolina, used as a home-built cosmic-ray / radiation detector.

**Live site:** https://geebs369.github.io/realaether/crrd/
**Methods:** https://geebs369.github.io/realaether/crrd/methods.html

## What it does
- Takes continuous 1-second raw dark frames, subtracts a calibrated dark image, masks hot and flickering pixels, and detects particle hits (position, energy, length, track angle).
- Compares hit rates with space weather: NOAA Kp, GOES X-ray, solar wind, and the Oulu neutron monitor.
- Checks track angles against the sensor's own pixel grid. Short tracks prefer 0°, 45°, 90° and 135° because of that grid; a camera-rotation test is planned.
- Sorts hit images with a stock AI image model on a Hailo accelerator and flags unusual-looking ones.

The CRRD page is a static snapshot refreshed every 15 minutes; nothing on the site connects back to the Pi.

## Data
`crrd/data/`: `latest.json`, `series.json` (hourly, 30 days), `angles.json`, `hits_recent.json`, `hailo.json`, `crops/` (50 most recent hits), `daily/` (one hits CSV per completed day; older per-minute sensor-noise CSVs from the retired randomness statistics are kept for transparency).

## License
- Code: MIT (see `LICENSE`). Background and avatar art on AetherWeather are in-game Star Citizen® screenshots by 3Th3R3AL1 (credited on the page).
- Data and charts: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit **"RealAether (Geebs369)"**.
- Space weather from NOAA SWPC; neutron monitor data from NMDB (Oulu).
