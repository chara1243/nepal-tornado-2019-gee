<div align="center">

# 🌪️ Mapping Nepal's First Recorded Tornado

### Satellite Change Detection and Exposure Analysis of the 31 March 2019 Bara–Parsa Tornado using Google Earth Engine

![Google Earth Engine](https://img.shields.io/badge/Google%20Earth%20Engine-JavaScript-4285F4?logo=google-earth&logoColor=white)
![Sentinel-2](https://img.shields.io/badge/Sentinel--2-SR%20Harmonized-2ea44f)
![GitHub Pages](https://img.shields.io/badge/Deployed%20on-GitHub%20Pages-222?logo=github)
![License](https://img.shields.io/badge/License-MIT-yellow.svg)

**Author: Charan Bhattarai**

[Live site](https://chara1243.github.io/nepal-tornado-2019-gee/) · [GEE script](gee/nepal_tornado_2019_analysis.js)

</div>

---

## Overview

On 31 March 2019 (about 19:20–20:15 NPT) a tornado tracked south-eastward across the Terai districts of
**Parsa** and **Bara** in southern Nepal. The post-event survey report (DHM/SEN 2019) gives:

| Item | Value |
|---|---|
| Track length (Bara–Parsa) | 43.6 km (52.6 km including Chitwan National Park) |
| Path width | 200 – 750 m |
| Intensity | EF3 |
| Deaths | 28 |
| Injured | 1,176 |
| Homes destroyed / damaged | 1,273 / 1,348 |
| Families affected | 3,291 |

This project maps the event with open satellite data and puts it in a Nepal-wide context.

> Figures are transcribed from the report as used in the script. Check them against the original document before citing.

## Features

- Cloud-masked Sentinel-2 before/after composites with scene-availability checks
- Control-area **z-score change detection** (NDVI loss and BSI gain), designed for the Terai wheat-harvest season
- Land-cover breakdown of the corridor and of the changed pixels (Dynamic World)
- Population exposure (WorldPop) by buffer zone and by each of the 14 track sections
- VIIRS night-light time series
- ERA5-Land storm environment and CHIRPS rainfall
- Nepal context: nearby districts, track length per district, Terai exposure, Chitwan NP
- Track QA: computed vs reported section lengths
- Interactive legend, click inspector and CSV/SHP/GeoTIFF exports
- Animated project website (GitHub Pages)

## Repository structure

```
.
├── .github/workflows/pages.yml   # GitHub Pages deployment
├── css/style.css                 # site styling and animations
├── js/main.js                    # animated track, counters, vortex canvas
├── gee/nepal_tornado_2019_analysis.js
├── index.html
├── LICENSE
└── README.md
```

## How to run the Earth Engine script

1. Sign in at https://code.earthengine.google.com
2. Create a new script and paste `gee/nepal_tornado_2019_analysis.js`
3. Replace the two asset paths at the top with assets you own:
   ```js
   var BPT   = ee.FeatureCollection("projects/YOUR_PROJECT/assets/Baraandparsa");
   var Nepal = ee.FeatureCollection("projects/YOUR_PROJECT/assets/Nepal_Districts");
   ```
   The original `projects/mygeepr/...` assets are private unless shared with you.
4. Set `DISTRICT_FIELD` to the district-name property of your Nepal asset
5. Click **Run**, then start the exports from the **Tasks** tab

## Data sources

| Dataset | Earth Engine ID |
|---|---|
| Sentinel-2 L2A | `COPERNICUS/S2_SR_HARMONIZED` |
| Dynamic World | `GOOGLE/DYNAMICWORLD/V1` |
| WorldPop 100 m | `WorldPop/GP/100m/pop` |
| JRC Global Surface Water | `JRC/GSW1_4/GlobalSurfaceWater` |
| SRTM | `USGS/SRTMGL1_003` |
| VIIRS monthly night lights | `NOAA/VIIRS/DNB/MONTHLY_V1/VCMCFG` |
| ERA5-Land hourly | `ECMWF/ERA5_LAND/HOURLY` |
| CHIRPS daily | `UCSB-CHG/CHIRPS/DAILY` |
| Protected areas (WDPA) | `WCMC/WDPA/current/polygons` |

## Method in brief

1. Build pre-event (6–31 Mar 2019) and post-event (1–15 Apr 2019) median composites after SCL cloud masking.
2. Compute NDVI, NBR and BSI. Take NDVI loss and BSI gain.
3. Standardise both against the control area (study districts outside a 5 km corridor buffer).
4. Average the two z-scores into a relative change score and class it: >1 low, >2 moderate, >3 high.
5. Summarise by land cover, population, buffer zone and track section.

## Limitations

- Damage classes are **relative change scores, not validated damage**. Validate with field or UAV data.
- Optical change can come from harvest, ploughing, shadows or residual cloud.
- WorldPop is modelled, not census data.
- ERA5-Land (about 9 km) cannot resolve a tornado, and GEE has no CAPE, shear or radar for this event.
- The Chitwan extension drawn on the map is an estimate, not surveyed.

## Citation

```bibtex
@misc{bhattarai2026nepaltornado,
  author = {Bhattarai, Charan},
  title  = {Mapping Nepal's First Recorded Tornado: Satellite Change Detection and
            Exposure Analysis of the 31 March 2019 Bara--Parsa Tornado using Google Earth Engine},
  year   = {2026},
  howpublished = {GitHub repository},
  url    = {https://github.com/chara1243/nepal-tornado-2019-gee}
}
```

## License

Released under the [MIT License](LICENSE). Source datasets keep their own licenses.

## Author

**Charan Bhattarai**
GitHub: [@chara1243](https://github.com/chara1243)
