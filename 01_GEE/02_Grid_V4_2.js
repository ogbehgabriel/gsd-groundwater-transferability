/* GSD V4.2 metric grid and reducer output repair — geographical AOA diagnosis, not model training or production mapping.
   Paste into a NEW Earth Engine Code Editor script; run the 12 Drive tasks.
   The old 1-km GeoTIFFs stay unchanged and are read locally for G0/G1.
   Reconstructed values are exported at exact 1-km CELL CENTRES as CSV (double
   precision), NOT resampled source rasters. Static blocks are calculated once.
   Dynamic blocks use each LGA's actual sampling day, six campaigns in 2024.
   See README: no predictor or AOA threshold is fitted or tuned in this script. */
var ROOT = 'projects/YOUR_PROJECT/assets/';
if(ROOT.indexOf('YOUR_PROJECT')>=0) throw new Error('Set ROOT to your approved asset folder first.');
var OUT = 'GSD_V4_2_Geographical_Grids'; // new Drive folder: do not mix with defective V4.1 exports
// V4.1: identify boundary attributes automatically; never guess names from row order.
var BOUNDARY_ASSET = ROOT+'LGA'; // change only if separate verified LGA polygons are needed
var LGA_NAME_FIELD = ''; // blank = auto-detect; optional exact original attribute name
var LGA_FIELD = '_V4_LGA'; // canonical internal field; leave unchanged
var CRS = 'EPSG:32632';
var TRANSFORM = [1000,0,0,0,-1000,0];
var GRID = ee.Projection(CRS,TRANSFORM); // for raster sampling only
var METRIC = ee.Projection(CRS); // unscaled UTM metres for all point geometries
var LGAS = ['Awe','Doma','Keana','Lafia','Obi'];
var CAMPAIGNS = ['Feb','Mar','Apr','Jul','Aug','Sep'];
// Actual sampling dates from the immutable 600-record V3.3 reference, not nominal months.
var DATES = {
  Awe:   ['2024-02-04','2024-03-14','2024-04-14','2024-07-15','2024-08-15','2024-09-07'],
  Doma:  ['2024-02-12','2024-03-09','2024-04-09','2024-07-19','2024-08-18','2024-09-05'],
  Keana: ['2024-02-08','2024-03-28','2024-04-28','2024-07-27','2024-08-05','2024-09-09'],
  Lafia: ['2024-02-23','2024-03-21','2024-04-08','2024-07-06','2024-08-01','2024-09-14'],
  Obi:   ['2024-02-16','2024-03-20','2024-04-20','2024-07-17','2024-08-22','2024-09-18']
};
var CH = ['API3','API7','API15','API30','API60','APIMAX30'];
var ERA = ['ERA5_Runoff_30d_mm','ERA5_SurfaceRunoff_7d_mm','ERA5_SM_0_7cm_7d','ERA5_SM_0_7cm_30d',
  'ERA5_SM_7_28cm_7d','ERA5_SM_28_100cm_7d','ERA5_SM_100_289cm_7d','ERA5_SM_4LayerMean_30d'];
var TERR = ['elevation_m','slope_deg','TWI','flow_accumulation_cells'];
var DTR = 'distance_to_river_m';
var WC = ['WorldCover_BuiltUp_500m_pct','WorldCover_Cropland_250m_pct','WorldCover_Cropland_500m_pct',
  'WorldCover_Cropland_1km_pct','WorldCover_NaturalVeg_500m_pct'];
var STATIC = TERR.concat([DTR],WC), DYNAMIC = CH.concat(ERA);
var KEYS = ['GridKey','Easting_m','Northing_m','LGA'];
var NODATA = -9999;
// Preserve the original AOI even if a separate, verified LGA boundary asset is used.
var historicalAOI = ee.FeatureCollection(ROOT+'LGA');
var boundary = ee.FeatureCollection(BOUNDARY_ASSET);
var ref=ee.FeatureCollection(ROOT+'GSD_Training_Reference_600');
// Check exact dates against the previously uploaded V3.3 reference asset.
var schedule=ref.map(function(f){return f.set('DateKey',ee.String(f.get('LGA')).cat('|').cat(ee.String(f.get('SampleDateISO'))));});
var counts=schedule.aggregate_histogram('DateKey').getInfo();
var expected=[];
LGAS.forEach(function(l){DATES[l].forEach(function(d){expected.push(l+'|'+d);});});
if(Object.keys(counts).length!==30 || expected.some(function(k){return counts[k]!==20;}))
  throw new Error('Reference campaign dates/counts disagree with audited schedule. Do not export.');
var nBoundary=boundary.size().getInfo();
if(nBoundary<1) throw new Error('Boundary asset is empty: '+BOUNDARY_ASSET);
// Read attributes only, never download the polygon geometries to the client.
var metadata=boundary.map(function(f){return ee.Feature(null,f.toDictionary().set('_V4_id',f.id()));}).getInfo().features.map(function(f){return f.properties;});
print('Boundary asset',BOUNDARY_ASSET,'feature count',nBoundary);
print('Boundary attribute records (geometry omitted)',metadata);
var fields=[];
metadata.forEach(function(row){Object.keys(row).forEach(function(k){if(k.indexOf('system:')!==0 && k!=='_V4_id' && fields.indexOf(k)<0) fields.push(k);});});
print('Available boundary attribute fields',fields);
function normalizeName(v){
  if(typeof v!=='string') return null;
  var t=v.toLowerCase().replace(/^\s+|\s+$/g,'').replace(/[_.-]+/g,' ').replace(/\s+/g,' ');
  t=t.replace(/\s*\(?\s*(local government area|local government|l\s*g\s*a)\s*\)?$/,'').replace(/^\s+|\s+$/g,'');
  for(var i=0;i<LGAS.length;i++) if(t===LGAS[i].toLowerCase()) return LGAS[i];
  return null;
}
function completeLabels(labels){
  return labels.length===nBoundary && labels.every(function(v){return LGAS.indexOf(v)>=0;}) && LGAS.every(function(l){return labels.indexOf(l)>=0;});
}
var valid=[];
fields.forEach(function(k){
  var labels=metadata.map(function(row){return normalizeName(row[k]);});
  if(completeLabels(labels)) valid.push({field:k,labels:labels});
});
var chosen=null, labelMethod='';
if(LGA_NAME_FIELD){
  var manual=valid.filter(function(c){return c.field===LGA_NAME_FIELD;});
  if(manual.length!==1) throw new Error('Specified LGA_NAME_FIELD does not identify all five study LGAs: '+LGA_NAME_FIELD+'. Inspect boundary attribute records in Console.');
  chosen=manual[0]; labelMethod='attribute:'+chosen.field;
}else if(valid.length){
  chosen=valid.filter(function(c){return c.field==='LGA';})[0] || valid[0];
  if(valid.some(function(c){return JSON.stringify(c.labels)!==JSON.stringify(chosen.labels);}))
    throw new Error('Conflicting LGA-name fields: '+valid.map(function(c){return c.field;}).join(', ')+'. Set LGA_NAME_FIELD explicitly after inspecting Console.');
  labelMethod='attribute:'+chosen.field;
}
// If names are absent but the asset has five separate unnamed LGA polygons,
// infer labels ONLY from unanimous, exhaustive containment of the 100 known sites.
// No nearest-site assignment, row-order assumption, or arbitrary geometry split.
if(!chosen){
  if(nBoundary!==5) throw new Error('No valid LGA-name attribute and boundary asset has '+nBoundary+' features. If dissolved, supply the five original separate LGA polygons as BOUNDARY_ASSET; the historical AOI remains unchanged. Inspect Console attributes.');
  var sites=ref.distinct(['ID']).map(function(f){return ee.Feature(ee.Geometry.Point([ee.Number(f.get('Longitude')),ee.Number(f.get('Latitude'))]),{ID:f.get('ID'),LGA:f.get('LGA')});});
  var siteQC=sites.aggregate_histogram('LGA').getInfo();
  if(sites.size().getInfo()!==100 || LGAS.some(function(l){return siteQC[l]!==20;})) throw new Error('Reference site counts invalid; cannot infer unnamed polygon labels.');
  var containment=boundary.map(function(f){var inside=sites.filterBounds(f.geometry());return ee.Feature(null,{_V4_id:f.id(),hist:inside.aggregate_histogram('LGA'),site_n:inside.size()});}).getInfo().features.map(function(f){return f.properties;});
  print('Unnamed polygon containment audit',containment);
  var byId={}; containment.forEach(function(row){var names=Object.keys(row.hist);if(names.length===1 && row.site_n===20 && row.hist[names[0]]===20 && LGAS.indexOf(names[0])>=0) byId[row._V4_id]=names[0];});
  var inferred=metadata.map(function(row){return byId[row._V4_id] || null;});
  if(!completeLabels(inferred)) throw new Error('Cannot safely label unnamed polygons: require five separate polygons each containing exactly the 20 sites of one distinct LGA. Supply a named boundary asset; inspect containment audit.');
  chosen={labels:inferred}; labelMethod='verified_20_site_containment';
}
var lookup={};
metadata.forEach(function(row,i){if(row._V4_id===null || row._V4_id===undefined || Object.prototype.hasOwnProperty.call(lookup,row._V4_id)) throw new Error('Boundary feature identifiers missing or duplicated.');lookup[row._V4_id]=chosen.labels[i];});
var dictionary=ee.Dictionary(lookup);
var lga=boundary.map(function(f){return f.set(LGA_FIELD,dictionary.get(f.id()));});
var actual=lga.aggregate_array(LGA_FIELD).distinct().sort().getInfo();
if(JSON.stringify(actual)!==JSON.stringify(LGAS)) throw new Error('Canonical LGA labels failed validation: '+JSON.stringify(actual));
print('LGA identification method',labelMethod,'verified names',actual);
print('Canonical boundary counts',lga.aggregate_histogram(LGA_FIELD));
var AOI=historicalAOI.geometry();
// Identical lattice and AOI mask construction to the original GSD_01 raster export.
var mask=ee.Image.constant(1).rename('AOI_mask').toFloat().setDefaultProjection(GRID).clip(AOI);
var raw=mask.sample({region:AOI.bounds(1,GRID),projection:GRID,geometries:true,dropNulls:true,tileScale:4});
var centers=raw.map(function(f){
  // IMPORTANT: GRID carries a 1000-m affine transform; its geometry coordinates
  // are grid units, not UTM metres. Transform to unscaled UTM before snapping.
  var xy=f.geometry().transform(METRIC,1).coordinates();
  var rawX=ee.Number(xy.get(0)), rawY=ee.Number(xy.get(1));
  // The existing TIFF lattice has corners at multiples of 1000 m and centres at +500 m.
  // Snap only a numerical geometry-transform error, never an arbitrary point.
  var x=rawX.subtract(500).divide(1000).round().multiply(1000).add(500);
  var y=rawY.subtract(500).divide(1000).round().multiply(1000).add(500);
  var err=rawX.subtract(x).abs().max(rawY.subtract(y).abs());
  var key=x.format('%.0f').cat('_').cat(y.format('%.0f'));
  return ee.Feature(ee.Geometry.Point([x,y],METRIC),{GridKey:key,Easting_m:x,Northing_m:y,_snap_error_m:err});
});
// Spatially join cell centres to LGAs. Exact boundary ties use alphabetic first;
// centres not intersecting any polygon are excluded and explicitly audited locally.
var joined=ee.FeatureCollection(ee.Join.saveFirst({matchKey:'zone',ordering:LGA_FIELD,ascending:true,outer:false}).apply({
  primary:centers,secondary:lga,condition:ee.Filter.intersects({leftField:'.geo',rightField:'.geo',maxError:1})
})).map(function(f){return ee.Feature(f.geometry(),f.toDictionary(KEYS.slice(0,3))).set('LGA',ee.Feature(f.get('zone')).get(LGA_FIELD));});
// Fail BEFORE registering export tasks if the exported lattice is corrupt.
var gridQC=ee.Dictionary({
  raw_centres:centers.size(), raw_unique:centers.aggregate_count_distinct('GridKey'),
  assigned_centres:joined.size(), assigned_unique:joined.aggregate_count_distinct('GridKey'),
  max_snap_error_m:centers.aggregate_max('_snap_error_m'),
  min_easting:centers.aggregate_min('Easting_m'),max_easting:centers.aggregate_max('Easting_m'),
  min_northing:centers.aggregate_min('Northing_m'),max_northing:centers.aggregate_max('Northing_m'),
  by_lga:joined.aggregate_histogram('LGA')
}).getInfo();
print('V4.2 metric grid preflight',gridQC);
if(gridQC.raw_centres<1 || gridQC.raw_unique!==gridQC.raw_centres ||
   gridQC.assigned_unique!==gridQC.assigned_centres ||
   gridQC.max_snap_error_m===null || gridQC.max_snap_error_m>2 ||
   gridQC.min_easting<100000 || gridQC.max_easting>900000 ||
   gridQC.min_northing<0 || gridQC.max_northing>10000000 ||
   LGAS.some(function(l){return !gridQC.by_lga[l];}))
  throw new Error('Metric grid preflight FAILED: '+JSON.stringify(gridQC));
if(gridQC.assigned_centres<0.95*gridQC.raw_centres)
  throw new Error('More than 5% of mask centres unassigned. Inspect boundary geometry before export.');
print('AOI mask centre count, LGA-assigned centre count',centers.size(),joined.size());
print('Centres by LGA',joined.aggregate_histogram('LGA'));
function clean(f,names){
  return f.set(ee.Dictionary.fromLists(names,names.map(function(n){
    var v=f.get(n);return ee.Algorithms.If(ee.Algorithms.IsEqual(v,null),NODATA,v);
  })));
}
function firstAt(im,fc,names,scale){
  // Precisely the verified nominal-scale reduceRegions convention: NO explicit
  // CRS, affine, native projection, or 1-km resampling for the source extraction.
  return im.select(names).reduceRegions({collection:fc,reducer:ee.Reducer.first(),scale:scale,tileScale:4});
}
function exportCsv(fc,name,columns){
  Export.table.toDrive({collection:fc,description:name,folder:OUT,fileNamePrefix:name,fileFormat:'CSV',selectors:columns});
}
// STATIC 1: recovered H4 convention (exact terrain code from V3.3).
var dem=ee.Image('WWF/HydroSHEDS/30CONDEM').select('b1').rename(TERR[0]);
var rawFAC=ee.Image('WWF/HydroSHEDS/30ACC').select('b1').rename(TERR[3]);
var fp=rawFAC.projection().getInfo();
if(!fp || typeof fp.crs!=='string' || !Array.isArray(fp.transform) || fp.transform.length!==6) throw new Error('FAC projection unavailable');
var slope=ee.Terrain.slope(dem).rename(TERR[1]);
var fac=rawFAC.max(1).rename(TERR[3]);
var area=ee.Image.pixelArea().reproject({crs:fp.crs,crsTransform:fp.transform});
var twi=fac.multiply(area).divide(slope.multiply(Math.PI/180).tan().max(0.001))
  .log().rename(TERR[2]).setDefaultProjection(fp.crs,fp.transform);
var terrain=dem.addBands(slope).addBands(twi).addBands(fac).select(TERR);
// STATIC 2: direct vector distance (no 1-km distance raster).
var rivers=ee.FeatureCollection('WWF/HydroSHEDS/v1/FreeFlowingRivers').filterBounds(AOI.bounds(10).buffer(50000,10));
function vectorDistance(f){
  var p=f.geometry();
  var near=rivers.filterBounds(p.buffer(50000,10)).map(function(r){return r.set('d_m',r.geometry().distance(p,1));});
  return f.set(DTR,ee.Algorithms.If(near.size().gt(0),near.aggregate_min('d_m'),NODATA));
}
// STATIC 3: weighted circular neighbourhood means of binary 10-m land-cover masks.
// Natural vegetation 10/20/30 is the retained candidate, not uniquely recovered.
var wc=ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var built=wc.eq(50), crop=wc.eq(40);
var natural=wc.remap([10,20,30],[1,1,1],0).updateMask(wc.mask());
var im500=ee.Image.cat([built.rename(WC[0]),crop.rename(WC[2]),natural.rename(WC[4])]).multiply(100);
var im250=crop.multiply(100).rename(WC[1]), im1000=crop.multiply(100).rename(WC[3]);
function circleMean(fc,im,names,r){
  var buffers=fc.map(function(f){return f.setGeometry(f.geometry().buffer(r,1));});
  var selected=im.select(names);
  // Explicit per-band outputs: a single-band reducer otherwise emits "mean",
  // so the 250-m and 1000-m columns were previously exported as -9999.
  var reducer=ee.Reducer.mean().forEachBand(selected);
  var vals=selected.reduceRegions({collection:buffers,reducer:reducer,scale:10,tileScale:4});
  return vals.map(function(f){return f.setGeometry(ee.Geometry.Point([ee.Number(f.get('Easting_m')),ee.Number(f.get('Northing_m'))],METRIC));});
}
function staticFor(points){
  var t=firstAt(terrain,points,TERR,927.67).map(vectorDistance);
  t=circleMean(t,im500,[WC[0],WC[2],WC[4]],500);
  t=circleMean(t,im250,[WC[1]],250);
  t=circleMean(t,im1000,[WC[3]],1000);
  return t.map(function(f){return clean(f,STATIC);});
}
// Verify the actual WorldCover outputs at one grid centre per LGA before
// registering ANY export task. This is a smoke check, not a reconstruction exercise.
var qcPoints=ee.FeatureCollection(LGAS.map(function(l){return joined.filter(ee.Filter.eq('LGA',l)).limit(1);})).flatten();
var qcWC=circleMean(qcPoints,im500,[WC[0],WC[2],WC[4]],500);
qcWC=circleMean(qcWC,im250,[WC[1]],250);
qcWC=circleMean(qcWC,im1000,[WC[3]],1000);
var wcQC=qcWC.map(function(f){return ee.Feature(null,f.toDictionary(KEYS.concat(WC)));}).getInfo().features.map(function(f){return f.properties;});
print('V4.2 WorldCover preflight: five LGAs, five named percentages',wcQC);
if(wcQC.length!==5 || wcQC.some(function(row){return WC.some(function(n){return typeof row[n]!=='number' || !isFinite(row[n]) || row[n]<0 || row[n]>100.00000001;});}))
  throw new Error('WorldCover preflight FAILED: missing or invalid named percentage. No exports registered.');
LGAS.forEach(function(l){exportCsv(staticFor(joined.filter(ee.Filter.eq('LGA',l))),'GSD_V4_Static_'+l,KEYS.concat(STATIC));});
// DYNAMIC: legacy CHIRPS daily sums/max exclude sampling day; E5 ERA5 includes it.
var chirps=ee.ImageCollection('UCSB-CHG/CHIRPS/DAILY').select('precipitation');
var era=ee.ImageCollection('ECMWF/ERA5_LAND/DAILY_AGGR');
var SM=[1,2,3,4].map(function(i){return 'volumetric_soil_water_layer_'+i;});
var DAYS=[3,7,15,30,60,30];
function chFor(ds){var d=ee.Date(ds);return ee.Image.cat(DAYS.map(function(n,i){var c=chirps.filterDate(d.advance(-n,'day'),d);return (i===5?c.max():c.sum()).rename(CH[i]);}));}
function eraFor(ds){
  var d=ee.Date(ds).advance(1,'day');
  var w7=era.filterDate(d.advance(-7,'day'),d),w30=era.filterDate(d.advance(-30,'day'),d);
  var a=SM.map(function(b){return w7.select(b).mean();});
  var b=SM.map(function(x){return w30.select(x).mean();});
  var four=ee.Image.cat(b).reduce(ee.Reducer.mean());
  return ee.Image.cat([w30.select('runoff_sum').sum().multiply(1000),w7.select('surface_runoff_sum').sum().multiply(1000),
    a[0],b[0],a[1],a[2],a[3],four]).rename(ERA);
}
var meta=[];
CAMPAIGNS.forEach(function(c,i){
  var season=i<3?'Dry':'Rainy', code=i<3?0:1;
  var parts=LGAS.map(function(l){
    var ds=DATES[l][i], d=ee.Date(ds), end=d.advance(1,'day');
    var points=joined.filter(ee.Filter.eq('LGA',l));
    var t=firstAt(chFor(ds),points,CH,5566);
    t=firstAt(eraFor(ds),t,ERA,11132);
    var m={Version:'V4',LGA:l,Campaign:c,SampleDateISO:ds,Season:season,Season_Code:code,
      CHIRPS_scale_m:5566,ERA5_scale_m:11132,Terrain_scale_m:927.67,WorldCover_scale_m:10,
      CHIRPS_end_exclusive:ds,ERA5_end_exclusive:end.format('yyyy-MM-dd'),
      ERA7_count:era.filterDate(end.advance(-7,'day'),end).size(),ERA30_count:era.filterDate(end.advance(-30,'day'),end).size(),
      NaturalVeg_classes:'10,20,30',CRS:CRS,Grid_transform:'1000,0,0,0,-1000,0',
      AOI_asset:ROOT+'LGA',Boundary_asset:BOUNDARY_ASSET,Boundary_label_method:labelMethod,AOI_centres:centers.size(),Assigned_centres:joined.size(),LGA_centres:points.size()};
    [3,7,15,30,60].forEach(function(n){m['CH'+n+'_count']=chirps.filterDate(d.advance(-n,'day'),d).size();});
    meta.push(ee.Feature(null,m));
    return t.map(function(f){return clean(f,DYNAMIC).set({Campaign:c,SampleDateISO:ds,Season:season,Season_Code:code});});
  });
  exportCsv(ee.FeatureCollection(parts).flatten(),'GSD_V4_Dynamic_'+c,KEYS.concat(['Campaign','SampleDateISO','Season','Season_Code'],DYNAMIC));
});
exportCsv(ee.FeatureCollection(meta),'GSD_V4_Campaign_Manifest',[
  'Version','LGA','Campaign','SampleDateISO','Season','Season_Code','CHIRPS_scale_m','ERA5_scale_m','Terrain_scale_m','WorldCover_scale_m',
  'CHIRPS_end_exclusive','ERA5_end_exclusive','CH3_count','CH7_count','CH15_count','CH30_count','CH60_count','ERA7_count','ERA30_count',
  'NaturalVeg_classes','CRS','Grid_transform','AOI_asset','Boundary_asset','Boundary_label_method','AOI_centres','Assigned_centres','LGA_centres']);
Map.centerObject(lga,8);
Map.addLayer(lga.style({color:'000000',fillColor:'00000000',width:1}),{},'Study LGAs');
print('V4.2 PREFLIGHT PASSED. Run all 12 tasks in the NEW Drive folder '+OUT+'. Do not mix previous exports. Do not change source scales to 1000 m.');
