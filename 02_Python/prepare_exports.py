"""Join the release Earth Engine exports. Never overwrites training data."""
import sys
from pathlib import Path
import pandas as pd
import numpy as np
from reproduce import D,OUT
months='Feb Mar Apr Jul Aug Sep'.split()
lgas='Awe Doma Keana Lafia Obi'.split()
def prepare(folder,mode):
    folder=Path(folder)
    def read(name):
        x=pd.read_csv(folder/(name+'.csv'))
        if not x.columns.is_unique:raise ValueError(name)
        return x.replace(-9999,np.nan)
    dest=OUT.parent/('private_sites' if mode=='sites' else 'reconstructed_grid')
    dest.mkdir(exist_ok=True,parents=True)
    if mode=='sites':
        fixed=read('Sites_static')
        dyn=pd.concat([read('Sites_'+m) for m in months])
        j=dyn.merge(fixed,on=['ID','LGA'],validate='many_to_one')
        assert len(fixed)==100 and len(j)==600 and j.RecordKey.is_unique
        assert j.groupby(['ID','Season']).size().eq(3).all() and not j.isna().any().any()
        j.to_csv(dest/'candidate_only.csv',index=False)
        return
    keys=['GridKey','Easting_m','Northing_m','LGA']
    fixed=pd.concat([read('GSD_V4_Static_'+l) for l in lgas])
    manifest=read('GSD_V4_Campaign_Manifest')
    assert len(manifest)==30 and not manifest.duplicated(['LGA','Campaign']).any()
    assert fixed.GridKey.is_unique and len(fixed)==10013
    mask=pd.read_csv(D/'maps/GSD_V5_Paired_Grid_Predictions.csv.gz',usecols=keys+['Grid_row','Grid_col']).drop_duplicates()
    assert len(mask)==9996 and mask.GridKey.is_unique
    cols=list(fixed.columns[4:])
    assert len(cols)==10
    for season,ms in [('Dry',months[:3]),('Rainy',months[3:])]:
        frames=[]
        for m in ms:
            a=read('GSD_V4_Dynamic_'+m)
            assert a.GridKey.is_unique and a.Season.eq(season).all() and a.Campaign.eq(m).all()
            dates=manifest[manifest.Campaign.eq(m)].set_index('LGA').SampleDateISO
            assert a.SampleDateISO.eq(a.LGA.map(dates)).all()
            feats=list(a.columns[8:])+cols
            assert len(feats)==24
            h=mask.merge(fixed,on=keys,how='left',validate='one_to_one').merge(a,on=keys,how='left',validate='one_to_one')
            assert np.isfinite(h[feats].to_numpy()).all()
            frames.append(h[feats].to_numpy())
        y=mask.copy()
        y[feats]=np.mean(frames,axis=0)
        y['Season']=season
        y.to_csv(dest/(season+'.csv.gz'),index=False)
        print(season,len(y),'cells on archived common mask')
if __name__=='__main__':
    if len(sys.argv)!=3 or sys.argv[1] not in ('sites','grid'):raise SystemExit('python prepare_exports.py sites|grid DIRECTORY')
    prepare(sys.argv[2],sys.argv[1])
