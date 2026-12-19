// Release companion derived from V4.2. Site reconstruction check only.
// Exports private site keys, sampling dates and predictors. Do not publish raw exports.
var ROOT = 'projects/YOUR_PROJECT/assets/';
if(ROOT.indexOf('YOUR_PROJECT')>=0) throw new Error('Set ROOT to your approved asset folder first.');
var OUT = 'GSD_Reconstructed_Sites'; // new Drive folder: do not mix with defective V4.1 exports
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

var AOI=historicalAOI.geometry();
var cols=['ID','LGA','SampleDateISO','Season','Season_Code','RecordKey'];
var pts=ref.map(function(f){
  var p=ee.Geometry.Point([ee.Number(f.get('Longitude')),ee.Number(f.get('Latitude'))]);
  return ee.Feature(p,f.toDictionary(cols.concat(['Latitude','Longitude'])));
});
if(pts.aggregate_count_distinct('RecordKey').getInfo()!==600 || pts.aggregate_count_distinct('ID').getInfo()!==100)
  throw new Error('Expected 600 distinct records and 100 sites.');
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
  return vals.map(function(f){return f.setGeometry(ee.Geometry.Point([ee.Number(f.get('Longitude')),ee.Number(f.get('Latitude'))]));});
}
function staticFor(points){
  var t=firstAt(terrain,points,TERR,927.67).map(vectorDistance);
  t=circleMean(t,im500,[WC[0],WC[2],WC[4]],500);
  t=circleMean(t,im250,[WC[1]],250);
  t=circleMean(t,im1000,[WC[3]],1000);
  return t.map(function(f){return clean(f,STATIC);});
}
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

var fixed=staticFor(pts.distinct(['ID']));
exportCsv(fixed,'Sites_static',['ID','LGA'].concat(STATIC));
CAMPAIGNS.forEach(function(c,i){
  var parts=LGAS.map(function(l){
    var ds=DATES[l][i];
    var fc=pts.filter(ee.Filter.eq('LGA',l)).filter(ee.Filter.eq('SampleDateISO',ds));
    var t=firstAt(chFor(ds),fc,CH,5566);
    return firstAt(eraFor(ds),t,ERA,11132).map(function(f){return clean(f,DYNAMIC);});
  });
  exportCsv(ee.FeatureCollection(parts).flatten(),'Sites_'+c,cols.concat(DYNAMIC));
});
