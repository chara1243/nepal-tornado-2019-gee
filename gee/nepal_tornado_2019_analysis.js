// =====================================================================
// NEPAL BARA-PARSA TORNADO, 31 MARCH 2019 - EXTENDED ANALYSIS
// =====================================================================
// Adds to the original script:
//   1. Cloud-masked Sentinel-2 composites + image-availability checks
//   2. Control-area z-score change detection (NDVI + BSI), replacing the
//      fire-based dNBR thresholds that don't suit tornado damage
//   3. Land cover (Dynamic World) breakdown of the corridor and of damage
//   4. Population exposure (WorldPop) by buffer zone and by track section
//   5. VIIRS night-light time series (power loss / recovery proxy)
//   6. ERA5-Land storm environment + CHIRPS rainfall
//   7. Nepal context: nearby districts, Terai exposure, Chitwan NP
//   8. Track QA (computed vs reported section lengths), legend, inspector
//   9. Exports (tables + rasters)
// =====================================================================

var BPT = ee.FeatureCollection("projects/mygeepr/assets/Baraandparsa");
var Nepal = ee.FeatureCollection("projects/mygeepr/assets/Nepal_Districts");

// ---------------------------------------------------------------------
// 0. CONFIG  (edit here)
// ---------------------------------------------------------------------
var DISTRICT_FIELD = 'DISTRICT';        // check the printed Nepal properties below
var PRE_START  = '2019-03-06', PRE_END  = '2019-03-31';  // before event day
var POST_START = '2019-04-01', POST_END = '2019-04-15';
var CLOUD_MAX  = 40;                    // scene-level % filter (pixels are SCL-masked too)
var Z_LOW = 1, Z_MOD = 2, Z_HIGH = 3;   // z-score class breaks

var aoi = BPT.geometry();

// Quick look at the Nepal asset so you can fix DISTRICT_FIELD if needed
print('Nepal asset - first feature (check property names):', Nepal.first());

// ---------------------------------------------------------------------
// 1. TORNADO TRACK (from DHM/SEN Report 2019, Table 3.5) + QA
// ---------------------------------------------------------------------
var coords = [
  [84.7897, 27.1511], [84.8201, 27.1154], [84.8346, 27.1084], [84.8486, 27.0914],
  [84.8773, 27.0751], [84.9059, 27.0602], [84.9257, 27.0537], [84.9379, 27.0402],
  [84.9421, 27.0273], [84.9495, 27.0121], [84.9626, 27.0004], [84.9972, 26.9790],
  [85.0096, 26.9667], [85.0317, 26.9451], [85.0933, 26.8782]
];
var track = ee.Geometry.LineString(coords, 'EPSG:4326', true);   // geodesic

var sections = [
  {n: 'S1: Sokhuwa-Parsauni to Patani',  len: 4.9, bearing: 'S40E'},
  {n: 'S2: Patani to Bahuari',           len: 1.6, bearing: 'S64E'},
  {n: 'S3: Bahuari to Dokala',           len: 2.3, bearing: 'S39E'},
  {n: 'S4: Dokala to Jagannathpur',      len: 3.4, bearing: 'S60E'},
  {n: 'S5: Jagannathpur to Sukhchaina',  len: 3.3, bearing: 'S63E'},
  {n: 'S6: Sukhchaina to Chainpur',      len: 2.1, bearing: 'S72E'},
  {n: 'S7: Chainpur to Katti',           len: 2.0, bearing: 'S41E'},
  {n: 'S8: Katti to Bhaluhi',            len: 1.5, bearing: 'S18E'},
  {n: 'S9: Bhaluhi to Bharauliya',       len: 1.8, bearing: 'S26E'},
  {n: 'S10: Bharauliya to Purainiya',    len: 1.8, bearing: 'S48E'},
  {n: 'S11: Purainiya to Balirampur',    len: 4.2, bearing: 'S59E'},
  {n: 'S12: Balirampur to Rampurwa',     len: 2.1, bearing: 'S39E'},
  {n: 'S13: Rampurwa to Telgai',         len: 3.0, bearing: 'S50E'},
  {n: 'S14: Telgai to Bairiya',          len: 9.6, bearing: 'S42E'}
];

var sectionFC = ee.FeatureCollection(sections.map(function(s, i) {
  var line = ee.Geometry.LineString([coords[i], coords[i + 1]], 'EPSG:4326', true);
  return ee.Feature(line, {
    section: i + 1, name: s.n, reported_km: s.len, bearing: s.bearing,
    computed_km: line.length(1).divide(1000)
  });
}));

// QA: do the coordinates reproduce the report's section lengths?
var sectionQA = sectionFC.map(function(f) {
  return f.set('diff_km', ee.Number(f.get('computed_km')).subtract(f.get('reported_km')));
});
print('Track QA - total computed length (km), report says 43.6:', track.length(1).divide(1000));
print('Track QA - per-section reported vs computed:', sectionQA.select(['section', 'reported_km', 'computed_km', 'diff_km']));

// Approximate NW extension into Chitwan NP (report: 52.6 km total, 43.6 km in Bara-Parsa).
// ESTIMATED by projecting 9 km back along the S40E bearing - not surveyed data.
var extKm = 9.0, az = 40 * Math.PI / 180;
var extStart = [coords[0][0] - (extKm * Math.sin(az)) / (111.32 * Math.cos(27.15 * Math.PI / 180)),
                coords[0][1] + (extKm * Math.cos(az)) / 110.57];
var chitwanExt = ee.Geometry.LineString([extStart, coords[0]], 'EPSG:4326', true);

// Corridor / exposure zones
var corridor   = track.buffer(375, 1);     // max reported width 750 m
var corridorMin= track.buffer(100, 1);     // min reported width 200 m
var zone1km    = track.buffer(1000, 10);
var zone2km    = track.buffer(2000, 10);
var zone5km    = track.buffer(5000, 50);
var zone40km   = track.buffer(40000, 200); // regional context

// ---------------------------------------------------------------------
// 2. SENTINEL-2: CLOUD-MASKED BEFORE / AFTER
// ---------------------------------------------------------------------
function maskS2(img) {
  var scl = img.select('SCL');
  var ok = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10)).and(scl.neq(11));
  return img.updateMask(ok).select(['B2', 'B3', 'B4', 'B8', 'B11', 'B12'])
            .copyProperties(img, ['system:time_start']);
}
function s2Collection(start, end) {
  return ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(aoi).filterDate(start, end)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', CLOUD_MAX))
    .map(maskS2);
}
var preCol  = s2Collection(PRE_START, PRE_END);
var postCol = s2Collection(POST_START, POST_END);
print('Sentinel-2 scenes used - pre / post:', preCol.size(), postCol.size());
print('Pre dates:',  preCol.aggregate_array('system:time_start').map(function(t){return ee.Date(t).format('YYYY-MM-dd');}));
print('Post dates:', postCol.aggregate_array('system:time_start').map(function(t){return ee.Date(t).format('YYYY-MM-dd');}));

var pre  = preCol.median().clip(aoi);
var post = postCol.median().clip(aoi);

var rgbVis = {bands: ['B4', 'B3', 'B2'], min: 0, max: 2500, gamma: 1.2};
var falseVis = {bands: ['B8', 'B4', 'B3'], min: 0, max: 4000, gamma: 1.2};

// ---------------------------------------------------------------------
// 3. CHANGE DETECTION (control-area z-score)
// ---------------------------------------------------------------------
// March-April is wheat harvest in the Terai, so raw NDVI drop over-reports damage.
// Fix: standardise the change against the rest of the districts (the control area).
function indices(img) {
  var ndvi = img.normalizedDifference(['B8', 'B4']).rename('NDVI');
  var nbr  = img.normalizedDifference(['B8', 'B12']).rename('NBR');
  var bsi  = img.expression('((SWIR + RED) - (NIR + BLUE)) / ((SWIR + RED) + (NIR + BLUE))', {
    SWIR: img.select('B11'), RED: img.select('B4'), NIR: img.select('B8'), BLUE: img.select('B2')
  }).rename('BSI');
  return ee.Image.cat([ndvi, nbr, bsi]);
}
var idxPre = indices(pre), idxPost = indices(post);

// Mask permanent water (JRC occurrence > 50%) and pixels without both dates
var water = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence').gt(50).unmask(0);
var valid = idxPre.select('NDVI').mask().and(idxPost.select('NDVI').mask()).and(water.not());

var change = ee.Image.cat([
  idxPre.select('NDVI').subtract(idxPost.select('NDVI')).rename('NDVI_loss'),   // + = vegetation loss
  idxPre.select('NBR').subtract(idxPost.select('NBR')).rename('NBR_loss'),
  idxPost.select('BSI').subtract(idxPre.select('BSI')).rename('BSI_gain')        // + = more bare/built surface
]).updateMask(valid);

var control = aoi.difference(zone5km, 100);
var ctl = change.reduceRegion({
  reducer: ee.Reducer.mean().combine(ee.Reducer.stdDev(), '', true),
  geometry: control, scale: 30, maxPixels: 1e10, bestEffort: true, tileScale: 4
});
print('Control-area change statistics (mean / std):', ctl);

function z(band) {
  return change.select(band)
    .subtract(ee.Number(ctl.get(band + '_mean')))
    .divide(ee.Number(ctl.get(band + '_stdDev')));
}
var score = z('NDVI_loss').add(z('BSI_gain')).divide(2).rename('score');

var damageCls = ee.Image(0)
  .where(score.gt(Z_LOW), 1).where(score.gt(Z_MOD), 2).where(score.gt(Z_HIGH), 3)
  .updateMask(valid).clip(zone2km).rename('damage_class');   // 0 none, 1 low, 2 moderate, 3 high

var damagePalette = ['2c7bb6', 'ffffbf', 'fdae61', 'd7191c'];

// ---------------------------------------------------------------------
// 4. LAND COVER (Dynamic World, pre-event mode) + TERRAIN
// ---------------------------------------------------------------------
var dwNames = ['Water', 'Trees', 'Grass', 'Flooded veg', 'Crops', 'Shrub', 'Built', 'Bare', 'Snow'];
var dwPalette = ['419BDF', '397D49', '88B053', '7A87C6', 'E49635', 'DFC35A', 'C4281B', 'A59B8F', 'B39FE1'];
var dw = ee.ImageCollection('GOOGLE/DYNAMICWORLD/V1')
  .filterBounds(aoi).filterDate('2019-01-01', '2019-03-31')
  .select('label').mode().rename('lc').clip(aoi);

function areaByClass(img, region, scale) {
  var res = ee.Image.pixelArea().divide(1e4).addBands(img)
    .reduceRegion({
      reducer: ee.Reducer.sum().group({groupField: 1, groupName: 'lc'}),
      geometry: region, scale: scale, maxPixels: 1e10, tileScale: 4
    });
  return ee.FeatureCollection(ee.List(ee.Dictionary(res).get('groups')).map(function(d) {
    d = ee.Dictionary(d);
    var k = ee.Number(d.get('lc')).toInt();
    return ee.Feature(null, {lc: k, name: ee.List(dwNames).get(k), ha: d.get('sum')});
  }));
}
// Land cover inside the corridor
var lcCorridor = areaByClass(dw, corridor, 10);
print(ui.Chart.feature.byFeature(lcCorridor, 'name', 'ha')
  .setChartType('ColumnChart')
  .setOptions({title: 'Pre-event land cover inside the 750 m corridor (ha)', legend: {position: 'none'}, vAxis: {title: 'ha'}}));

// Moderate+High damage by land cover
var lcDamaged = areaByClass(dw.updateMask(damageCls.gte(2)), corridor, 10);
print(ui.Chart.feature.byFeature(lcDamaged, 'name', 'ha')
  .setChartType('ColumnChart')
  .setOptions({title: 'Moderate/High change score by land cover (ha) - corridor', legend: {position: 'none'}, vAxis: {title: 'ha'}}));

var srtm = ee.Image('USGS/SRTMGL1_003');
var elev = srtm.select('elevation');
var slope = ee.Terrain.slope(elev);

// ---------------------------------------------------------------------
// 5. POPULATION EXPOSURE (WorldPop 2019)
// ---------------------------------------------------------------------
var pop = ee.ImageCollection('WorldPop/GP/100m/pop')
  .filter(ee.Filter.eq('country', 'NPL')).filter(ee.Filter.eq('year', 2019))
  .first().select('population').rename('pop');

function popSum(region) {
  return ee.Number(pop.reduceRegion({
    reducer: ee.Reducer.sum(), geometry: region, scale: 100, maxPixels: 1e10, tileScale: 4
  }).get('pop'));
}
var zones = ee.FeatureCollection([
  ee.Feature(corridor,    {zone: 'Corridor (750 m)',  area_km2: corridor.area(10).divide(1e6),  pop: popSum(corridor)}),
  ee.Feature(zone1km,     {zone: '1 km buffer',       area_km2: zone1km.area(10).divide(1e6),   pop: popSum(zone1km)}),
  ee.Feature(zone2km,     {zone: '2 km buffer',       area_km2: zone2km.area(10).divide(1e6),   pop: popSum(zone2km)}),
  ee.Feature(zone5km,     {zone: '5 km buffer',       area_km2: zone5km.area(100).divide(1e6),  pop: popSum(zone5km)})
]).map(function(f) {
  return f.set('density_per_km2', ee.Number(f.get('pop')).divide(ee.Number(f.get('area_km2'))));
});
print('Population exposure by zone (WorldPop 2019 - modelled, not census):', zones.select(['zone', 'area_km2', 'pop', 'density_per_km2'], null, false));
print('Reported: 28 deaths, 1,176 injured, 3,291 families affected, 1,273 homes destroyed');

// ---------------------------------------------------------------------
// 6. SECTION-LEVEL STATS (14 segments)
// ---------------------------------------------------------------------
var builtArea = ee.Image.pixelArea().divide(1e4).updateMask(dw.eq(6)).rename('built_ha');
var flagArea  = ee.Image.pixelArea().divide(1e4).updateMask(damageCls.gte(2)).rename('mod_high_ha');
var meanStack = ee.Image.cat([change.select(['NDVI_loss', 'BSI_gain']), score, elev, slope]);

var sectionStats = sectionFC.map(function(f) {
  var zn = f.geometry().buffer(375, 1);
  var m = meanStack.reduceRegion({reducer: ee.Reducer.mean(), geometry: zn, scale: 20, maxPixels: 1e9});
  var p = pop.reduceRegion({reducer: ee.Reducer.sum(), geometry: zn, scale: 100, maxPixels: 1e9});
  var b = builtArea.reduceRegion({reducer: ee.Reducer.sum(), geometry: zn, scale: 10, maxPixels: 1e9});
  var d = flagArea.reduceRegion({reducer: ee.Reducer.sum(), geometry: zn, scale: 10, maxPixels: 1e9});
  return f.set(m).set({
    pop: p.get('pop'), built_ha: b.get('built_ha'), mod_high_ha: d.get('mod_high_ha'),
    zone_ha: zn.area(10).divide(1e4)
  }).set('pct_mod_high', ee.Number(d.get('mod_high_ha')).divide(zn.area(10).divide(1e4)).multiply(100));
});
print('Section statistics:', sectionStats.select(
  ['section', 'name', 'NDVI_loss', 'BSI_gain', 'score', 'elevation', 'pop', 'built_ha', 'mod_high_ha', 'pct_mod_high'], null, false));

print(ui.Chart.feature.byFeature(sectionStats, 'section', ['score'])
  .setChartType('ColumnChart')
  .setOptions({title: 'Mean change score (z) by track section', vAxis: {title: 'z-score'}, hAxis: {title: 'Section'}, legend: {position: 'none'}}));
print(ui.Chart.feature.byFeature(sectionStats, 'section', ['pop'])
  .setChartType('ColumnChart')
  .setOptions({title: 'Population inside 750 m corridor by section', vAxis: {title: 'people'}, hAxis: {title: 'Section'}, legend: {position: 'none'}}));
print(ui.Chart.feature.byFeature(sectionStats, 'section', ['pct_mod_high'])
  .setChartType('ColumnChart')
  .setOptions({title: '% of section corridor with moderate/high change', vAxis: {title: '%'}, hAxis: {title: 'Section'}, legend: {position: 'none'}}));

// ---------------------------------------------------------------------
// 7. NIGHT LIGHTS (VIIRS monthly) - power loss / recovery proxy
// ---------------------------------------------------------------------
var viirs = ee.ImageCollection('NOAA/VIIRS/DNB/MONTHLY_V1/VCMCFG')
  .filterDate('2018-10-01', '2019-10-01').select('avg_rad');
print(ui.Chart.image.series(viirs, zone5km, ee.Reducer.mean(), 500)
  .setOptions({title: 'Mean night-light radiance, 5 km zone (Oct 2018 - Sep 2019)',
               vAxis: {title: 'nW/cm2/sr'}, lineWidth: 2, pointSize: 4, legend: {position: 'none'}}));
print('Note: VIIRS is monthly and cloud/moon affected. A dip in April 2019 is only a hint.');

// ---------------------------------------------------------------------
// 8. STORM ENVIRONMENT - ERA5-Land hourly + CHIRPS rainfall
// ---------------------------------------------------------------------
// Event window (NPT = UTC+5:45): 19:20-20:15 NPT is about 13:35-14:30 UTC
var stormPt = ee.Geometry.Point([84.9626, 27.0004]);   // Purainiya
function era5Derived(img) {
  var t  = img.select('temperature_2m').subtract(273.15).rename('T2m_C');
  var td = img.select('dewpoint_temperature_2m').subtract(273.15).rename('Td_C');
  var ws = img.select('u_component_of_wind_10m').hypot(img.select('v_component_of_wind_10m')).rename('Wind10m_ms');
  var rh = td.expression('100 * exp((17.625 * Td) / (243.04 + Td) - (17.625 * T) / (243.04 + T))',
                         {Td: td, T: t}).rename('RH_pct');
  var pr = img.select('total_precipitation_hourly').multiply(1000).rename('Precip_mm');
  return ee.Image.cat([t, td, ws, rh, pr]).copyProperties(img, ['system:time_start']);
}
var era = ee.ImageCollection('ECMWF/ERA5_LAND/HOURLY')
  .filterDate('2019-03-29T00:00', '2019-04-01T12:00').map(era5Derived);

print(ui.Chart.image.series(era.select(['T2m_C', 'Td_C']), stormPt, ee.Reducer.mean(), 9000)
  .setOptions({title: 'ERA5-Land 2 m temperature & dew point (UTC). Event ~13:35-14:30 UTC on 31 Mar',
               vAxis: {title: 'deg C'}, lineWidth: 2}));
print(ui.Chart.image.series(era.select(['Wind10m_ms']), stormPt, ee.Reducer.mean(), 9000)
  .setOptions({title: 'ERA5-Land 10 m wind speed (m/s) - ~9 km grid, will NOT resolve a tornado', lineWidth: 2}));
print(ui.Chart.image.series(era.select(['RH_pct']), stormPt, ee.Reducer.mean(), 9000)
  .setOptions({title: 'ERA5-Land relative humidity (%)', lineWidth: 2}));

var chirps = ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').filterDate('2019-03-24', '2019-04-06');
print(ui.Chart.image.series(chirps, zone5km, ee.Reducer.mean(), 5000)
  .setChartType('ColumnChart')
  .setOptions({title: 'CHIRPS daily rainfall, 5 km zone (mm)', legend: {position: 'none'}}));
print('Limit: GEE has no CAPE/shear/radar for this event. Use ERA5 pressure-level data (CDS) for supercell diagnostics.');

// ---------------------------------------------------------------------
// 9. NEPAL CONTEXT
// ---------------------------------------------------------------------
// 9a. Districts within 40 km of the track: population, density, distance to track
var nearby = Nepal.filterBounds(zone40km).map(function(f) {
  var g = f.geometry();
  var p = pop.reduceRegion({reducer: ee.Reducer.sum(), geometry: g, scale: 100,
                            maxPixels: 1e10, tileScale: 8}).get('pop');
  var a = g.area(100).divide(1e6);
  return f.set({
    pop: p, area_km2: a,
    density: ee.Number(p).divide(a),
    dist_to_track_km: g.centroid(100).distance(track, 100).divide(1000),
    touches_track: g.intersects(track, 100)
  });
});
print('Districts within 40 km of the track:',
      nearby.select([DISTRICT_FIELD, 'pop', 'area_km2', 'density', 'dist_to_track_km', 'touches_track'], null, false));

// 9b. Share of track length in each district
var trackByDistrict = nearby.filter(ee.Filter.eq('touches_track', true)).map(function(f) {
  var seg = track.intersection(f.geometry(), 100);
  return ee.Feature(null, {district: f.get(DISTRICT_FIELD), km: seg.length(10).divide(1000)});
});
print('Track length by district (km):', trackByDistrict);

// 9c. Terai relation: pre-monsoon severe storms hit the low plains (<300 m)
var nepalGeom = Nepal.geometry(100);
var terai = elev.lt(300);
var teraiArea = ee.Number(ee.Image.pixelArea().updateMask(terai).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: nepalGeom, scale: 90, maxPixels: 1e11, tileScale: 16}).get('area')).divide(1e6);
var teraiPop = ee.Number(pop.updateMask(terai).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: nepalGeom, scale: 100, maxPixels: 1e11, tileScale: 16}).get('pop'));
var nepalPop = ee.Number(pop.reduceRegion({
  reducer: ee.Reducer.sum(), geometry: nepalGeom, scale: 100, maxPixels: 1e11, tileScale: 16}).get('pop'));
var nepalArea = nepalGeom.area(1000).divide(1e6);
print('Terai (<300 m) share of Nepal - area %:', teraiArea.divide(nepalArea).multiply(100));
print('Terai (<300 m) share of Nepal - population %:', teraiPop.divide(nepalPop).multiply(100));
print('Bara+Parsa population (WorldPop 2019):', popSum(aoi));

// 9d. Chitwan National Park (WDPA)
var chitwanNP = ee.FeatureCollection('WCMC/WDPA/current/polygons')
  .filterBounds(zone40km).filter(ee.Filter.stringContains('NAME', 'Chitwan'));

// 9e. Choropleth: population density of nearby districts
var densityImg = ee.Image().float().paint(nearby, 'density');

// ---------------------------------------------------------------------
// 10. VILLAGES (original list, kept) + exposure within 1 km
// ---------------------------------------------------------------------
function village(name, dist, lon, lat, note, deaths, time) {
  return ee.Feature(ee.Geometry.Point([lon, lat]), {
    name: name, district: dist, type: note, deaths: deaths, time: time});
}
var villages = ee.FeatureCollection([
  village('Jagannathpur', 'Parsa', 84.8773, 27.0751, 'Start of major damage', 0, '7:20 PM'),
  village('Chainpur',     'Bara',  84.9257, 27.0537, 'CCTV confirmed',        0, '7:30 PM'),
  village('Bharauliya',   'Bara',  84.9495, 27.0121, 'Cyclonic pattern',      0, '7:35 PM'),
  village('Purainiya/Pheta', 'Bara', 84.9626, 27.0004, 'Deadliest area (EF3)', 26, '7:40 PM'),
  village('Rampurwa',     'Bara',  85.0096, 26.9667, 'Severe damage',         0, '7:50 PM'),
  village('Telgai',       'Bara',  85.0317, 26.9451, 'Near end',              0, '8:00 PM'),
  village('Bairiya',      'Bara',  85.0933, 26.8782, 'End of track',          0, '8:15 PM')
]).map(function(f) {
  var b = f.geometry().buffer(1000);
  return f.set({
    pop_1km: pop.reduceRegion({reducer: ee.Reducer.sum(), geometry: b, scale: 100}).get('pop'),
    mean_score_1km: score.reduceRegion({reducer: ee.Reducer.mean(), geometry: b, scale: 20, maxPixels: 1e9}).get('score')
  });
});
print('Villages with 1 km exposure and mean change score:', villages);

// ---------------------------------------------------------------------
// 11. MAP LAYERS
// ---------------------------------------------------------------------
Map.setCenter(84.95, 27.0, 11);
Map.setOptions('HYBRID');

Map.addLayer(densityImg, {min: 0, max: 1500, palette: ['ffffcc', 'a1dab4', '41b6c4', '2c7fb8', '253494']},
             'Nearby districts - population density', false, 0.6);
Map.addLayer(Nepal.style({color: '666666', fillColor: '00000000', width: 1}), {}, 'Nepal districts', false);
Map.addLayer(nearby.style({color: 'ffffff', fillColor: '00000000', width: 1.5}), {}, 'Districts within 40 km');
Map.addLayer(BPT.style({color: 'black', fillColor: '00000000', width: 2}), {}, 'Bara & Parsa');
Map.addLayer(chitwanNP.style({color: '00aa00', fillColor: '00aa0022'}), {}, 'Chitwan NP (WDPA)', false);

Map.addLayer(pre,  rgbVis, 'Sentinel-2 pre-event (RGB)', false);
Map.addLayer(post, rgbVis, 'Sentinel-2 post-event (RGB)', true);
Map.addLayer(post, falseVis, 'Sentinel-2 post-event (false colour)', false);
Map.addLayer(change.select('NDVI_loss'), {min: -0.3, max: 0.5, palette: ['2166ac', 'ffffff', 'b2182b']}, 'NDVI loss (pre - post)', false);
Map.addLayer(score, {min: -2, max: 5, palette: ['2c7bb6', 'ffffbf', 'fdae61', 'd7191c', '67000d']}, 'Change score (z)', false);
Map.addLayer(damageCls.selfMask(), {min: 0, max: 3, palette: damagePalette}, 'Damage class (relative, unvalidated)');
Map.addLayer(dw, {min: 0, max: 8, palette: dwPalette}, 'Dynamic World pre-event land cover', false);
Map.addLayer(elev.clip(zone40km), {min: 80, max: 400, palette: ['006837', '78c679', 'ffffcc', 'd9a066', '8c510a']}, 'Elevation (SRTM)', false);
Map.addLayer(pop.updateMask(pop.gt(0)).clip(zone5km), {min: 0, max: 15, palette: ['ffffd4', 'fed98e', 'fe9929', 'cc4c02']}, 'Population (WorldPop)', false);

Map.addLayer(zone5km.difference(zone2km), {color: '888888'}, '5 km zone', false, 0.2);
Map.addLayer(zone2km.difference(zone1km), {color: 'ffaa00'}, '2 km zone', false, 0.25);
Map.addLayer(zone1km.difference(corridor), {color: 'ff8800'}, '1 km zone', false, 0.3);
Map.addLayer(corridor, {color: 'FF0000'}, 'Max corridor (750 m)', false, 0.35);
Map.addLayer(corridorMin, {color: 'FF0000'}, 'Min corridor (200 m)', false, 0.5);
Map.addLayer(chitwanExt, {color: 'FF00FF'}, 'Chitwan extension (ESTIMATED)', false);
Map.addLayer(track, {color: 'FF0000'}, 'Tornado track (43.6 km)');
Map.addLayer(sectionFC, {color: 'FFA500'}, 'Track sections (14)', false);
Map.addLayer(villages, {color: '0000FF'}, 'Affected villages');

// ---------------------------------------------------------------------
// 12. LEGEND + CLICK INSPECTOR
// ---------------------------------------------------------------------
var legend = ui.Panel({style: {position: 'bottom-left', padding: '8px 12px'}});
legend.add(ui.Label('Relative change class', {fontWeight: 'bold'}));
[['None (z<=1)', damagePalette[0]], ['Low (1-2)', damagePalette[1]],
 ['Moderate (2-3)', damagePalette[2]], ['High (>3)', damagePalette[3]]].forEach(function(r) {
  legend.add(ui.Panel([
    ui.Label('', {backgroundColor: '#' + r[1], padding: '8px', margin: '0 6px 4px 0'}),
    ui.Label(r[0], {margin: '2px 0 4px 0'})], ui.Panel.Layout.Flow('horizontal')));
});
legend.add(ui.Label('Not field-validated. Compare with DHM/SEN survey.', {fontSize: '10px', color: '#666'}));
Map.add(legend);

var info = ui.Label('Click the map to inspect a pixel', {position: 'top-right', padding: '6px', whiteSpace: 'pre'});
Map.add(info);
var inspectStack = ee.Image.cat([change.select(['NDVI_loss', 'BSI_gain']), score, damageCls, dw, pop, elev]);
Map.onClick(function(c) {
  info.setValue('Loading...');
  inspectStack.reduceRegion({reducer: ee.Reducer.first(), geometry: ee.Geometry.Point([c.lon, c.lat]), scale: 10})
    .evaluate(function(v) {
      if (!v) { info.setValue('No data'); return; }
      var r = function(x, d) { return (x === null || x === undefined) ? 'n/a' : x.toFixed(d); };
      info.setValue(
        'Lon/Lat: ' + c.lon.toFixed(4) + ', ' + c.lat.toFixed(4) +
        '\nNDVI loss: ' + r(v.NDVI_loss, 3) +
        '\nBSI gain: ' + r(v.BSI_gain, 3) +
        '\nScore (z): ' + r(v.score, 2) +
        '\nDamage class: ' + (v.damage_class === null ? 'n/a' : v.damage_class) +
        '\nLand cover: ' + (v.lc === null ? 'n/a' : dwNamesClient[v.lc]) +
        '\nPop (per 100 m cell): ' + r(v.pop, 1) +
        '\nElevation: ' + r(v.elevation, 0) + ' m');
    });
});
var dwNamesClient = dwNames;

// ---------------------------------------------------------------------
// 13. EXPORTS
// ---------------------------------------------------------------------
var exportRegion = zone5km;

Export.table.toDrive({collection: sectionStats, description: 'Tornado_Section_Stats',
  folder: 'GEE_Exports', fileFormat: 'CSV'});
Export.table.toDrive({collection: zones, description: 'Tornado_Exposure_Zones',
  folder: 'GEE_Exports', fileFormat: 'CSV'});
Export.table.toDrive({collection: nearby, description: 'Tornado_Nearby_Districts',
  folder: 'GEE_Exports', fileFormat: 'SHP'});
Export.table.toDrive({collection: villages, description: 'Tornado_Villages',
  folder: 'GEE_Exports', fileFormat: 'SHP'});
Export.table.toDrive({
  collection: ee.FeatureCollection([ee.Feature(track, {
    name: 'Nepal_Tornado_Track_2019', date: '2019-03-31', length_km: 43.6,
    width_m: '200-750', intensity: 'EF3', deaths: 28})]),
  description: 'Tornado_Track', folder: 'GEE_Exports', fileFormat: 'SHP'});

Export.image.toDrive({
  image: damageCls.toByte(), description: 'Tornado_Damage_Class_10m', folder: 'GEE_Exports',
  region: exportRegion, scale: 10, maxPixels: 1e10});
Export.image.toDrive({
  image: pre.select(['B2', 'B3', 'B4', 'B8']).addBands(post.select(['B2', 'B3', 'B4', 'B8']).rename(['B2_post', 'B3_post', 'B4_post', 'B8_post'])).toFloat(),
  description: 'Tornado_PrePost_Composite', folder: 'GEE_Exports',
  region: exportRegion, scale: 10, maxPixels: 1e10});
Export.image.toDrive({
  image: ee.Image.cat([change.select(['NDVI_loss', 'BSI_gain']), score]).toFloat(),
  description: 'Tornado_Change_Score', folder: 'GEE_Exports',
  region: exportRegion, scale: 10, maxPixels: 1e10});
