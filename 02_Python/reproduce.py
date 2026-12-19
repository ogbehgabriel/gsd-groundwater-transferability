"""Public, outcome-free replay from aggregated counts and archived grid predictions."""
from pathlib import Path
import json,os,hashlib
import numpy as np
import pandas as pd
BASE=Path(__file__).resolve().parent
D=Path(os.environ.get("GSD_DATA",BASE.parent/'03_Validation'))
OUT=BASE/'runs'/'public'
def verify_data():
    for row in (D/'SHA256SUMS').read_text().splitlines():
        value,name=row.split('  ',1)
        if hashlib.sha256((D/name).read_bytes()).hexdigest()!=value:
            raise ValueError('File changed: '+name)
def audit():
    OUT.mkdir(exist_ok=True,parents=True)
    f=pd.read_csv(D/'deployment/fold_counts.csv')
    group=['Validation','Target','Scenario','Estimand','Nominal']
    a=f.groupby(group)[list(f.columns[7:])].sum()
    for tag in ['Lower','Point']:
        assert (a[[tag+'_'+k for k in ['TP','FP','TN','FN']]].sum(axis=1)==a.Known).all()
    a['Coverage_exact']=a.Covered_n/a.Exact_n
    a['Brier_diagnostic']=a.Brier_sum/a.Known
    a['Sensitivity']=a.Lower_TP/(a.Lower_TP+a.Lower_FN)
    a['Precision']=a.Lower_TP/(a.Lower_TP+a.Lower_FP)
    a['Specificity']=a.Lower_TN/(a.Lower_TN+a.Lower_FP)
    ref=pd.read_csv(D/'deployment/primary_95pct_summary.csv').set_index(group)
    assert len(ref)==90 and ref.index.is_unique
    for field in ['Coverage_exact','Brier_diagnostic','Lower_TP','Lower_TN','Lower_FP','Lower_FN','Known','Exact_n','Rows']:
        key={'Known':'Known_n','Exact_n':'n'}.get(field,field.replace('Lower_','Lower_exceeds_'))
        np.testing.assert_allclose(a.loc[ref.index,field],ref[key],atol=1e-10)
    a.reset_index().to_csv(OUT/'screening.csv',index=False)
    cd=a.reset_index().query("Target=='Cd' and Scenario=='G2' and Validation=='LOLO' and Nominal==0.95 and Estimand!='Seasonal_original_calibration_diagnostic'").copy()
    assert list(cd.Lower_TP)==[0,7] and list(cd.Exact_n)==[399,105]
    cd['Observed_exceedances']=cd.Lower_TP+cd.Lower_FN
    for field in ['Sensitivity','Precision','Specificity','Coverage_exact']:
        cd[field+'_pct']=100*cd[field]
    cd.to_csv(OUT/'Table_S12e.csv',index=False,na_rep='NA')
    return cd[['Estimand','Known','Exact_n','Lower_TP','Lower_FP','Sensitivity_pct','Coverage_exact_pct']]
def maps(write=True):
    folder=D/'maps'
    layout=json.loads((folder/'layout.json').read_text())
    data=pd.read_csv(folder/'GSD_V5_Paired_Grid_Predictions.csv.gz',float_precision='round_trip')
    ref=pd.read_csv(folder/'Table_4c_Final_G2_Verified_Numeric.csv').set_index(['Target','Season'])
    bands=pd.read_csv(folder/'GSD_V5_Raster_Band_Manifest.csv')
    counts=pd.read_csv(folder/'Priority_Class_Counts.csv').set_index(['element','season'])
    if write:
        import rasterio
        from rasterio.transform import Affine
        dest=OUT/'geotiffs'; dest.mkdir(exist_ok=True,parents=True)
    assert len(data)==99960 and len(ref)==10
    rows=[]; mask=None
    for (t,s),h in data.groupby(['Target','Season']):
        assert len(h)==9996 and h.GridKey.is_unique
        r=h.Grid_row.to_numpy(int); c=h.Grid_col.to_numpy(int)
        assert (h.Easting_m==394500+1000*c).all() and (h.Northing_m==998500-1000*r).all()
        cells=set(zip(r,c))
        if mask is None: mask=cells
        assert cells==mask and len(cells)==9996
        inside=h.AOA_relative_DI<=1
        lower=h.Lower>h.Benchmark
        assert (inside==h.AOA_inside).all() and (lower==h.Lower_exceeds).all()
        priority=inside.astype(int)+2*lower.astype(int)
        np.testing.assert_array_equal(np.bincount(priority,minlength=4),counts.loc[(t,s)].values)
        metrics=[h.Benchmark.iloc[0],h.Prediction.mean(),h.Width.median(),100*(h.Prediction>h.Benchmark).mean(),lower.sum(),100*lower.mean(),100*(h.Upper<=h.Benchmark).mean(),100*h.PoE_lower.mean(),100*h.PoE_upper.mean(),inside.sum(),100*inside.mean(),(lower&inside).sum()]
        np.testing.assert_allclose(metrics,ref.loc[(t,s)].values,atol=1e-10)
        rows.append([t,s]+metrics)
        if not write:continue
        b=bands[(bands.Target==t)&(bands.Season==s)].sort_values('Band')
        assert len(b)==15+(t=='Cd')
        profile=dict(driver='GTiff',width=layout['width'],height=layout['height'],crs=layout['crs'],transform=Affine(*layout['transform']),compress='deflate')
        def layer(values):
            arr=np.full((profile['height'],profile['width']),-9999,dtype='float32')
            arr[r,c]=values
            return arr
        with rasterio.open(dest/Path(b.File.iloc[0]).name,'w',**profile,count=len(b),dtype='float32',nodata=-9999) as out:
            for row in b.itertuples():
                out.write(layer(h[row.Source_column].to_numpy(float)*row.Scale_from_csv),row.Band)
                out.set_band_description(row.Band,row.Name)
        with rasterio.open(dest/f'{t}_{s}_priority.tif','w',**profile,count=1,dtype='uint8',nodata=255) as out:
            arr=np.full((profile['height'],profile['width']),255,dtype='uint8')
            arr[r,c]=priority
            out.write(arr,1)
    result=pd.DataFrame(rows,columns=['Target','Season',*ref.columns])
    OUT.mkdir(exist_ok=True,parents=True)
    result.to_csv(OUT/'Table_4c.csv',index=False)
    return result
if __name__=='__main__':
    import sys
    verify_data()
    print(audit().to_string(index=False))
    print(maps('--no-rasters' not in sys.argv).to_string(index=False))
