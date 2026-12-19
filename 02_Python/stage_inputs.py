"""Local author utility. Use a separate private directory outside version control."""
from config import EXPECTED,PRIVATE,BASE
from pathlib import Path
import sys,hashlib,zipfile,os
def stage(root):
    if PRIVATE.is_relative_to(BASE) or PRIVATE.is_relative_to(BASE.parent/'03_Validation'):
        raise ValueError('Choose a separate GSD_PRIVATE folder')
    PRIVATE.mkdir(exist_ok=True,parents=True)
    names={'monitoring.csv':['Groundwater_contaminant_predictors_updated*.csv','monitoring.csv'],
           'GSD_V4_Grid_to_Site_Paired_DI.csv':['GSD_V4_Grid_to_Site_Paired_DI.csv','GSD_V4_Geographical_AOA_Diagnosis*.zip']}
    for name,want in EXPECTED.items():
        dest=PRIVATE/name
        if dest.exists():
            if hashlib.sha256(dest.read_bytes()).hexdigest()!=want:raise FileExistsError(dest)
            continue
        for candidate in (f for pattern in names.get(name,[name]) for f in root.rglob(pattern) if f.is_file()):
            if name.endswith('.csv') and candidate.suffix.lower()=='.zip':
                with zipfile.ZipFile(candidate) as z:
                    members=[i for i in z.namelist() if Path(i).name==name]
                    if len(members)!=1:continue
                    data=z.read(members[0])
            else:data=candidate.read_bytes()
            if hashlib.sha256(data).hexdigest()==want:
                with dest.open('xb') as o:o.write(data)
                break
        if not dest.exists():raise FileNotFoundError('No checksum match for '+name)
    grid=PRIVATE/'grid'
    grid.mkdir(exist_ok=True)
    with zipfile.ZipFile(PRIVATE/'GSD_V4_2_Validated_GEE_Exports.zip') as z:
        for member in z.namelist():
            name=Path(member).name
            if name.startswith('GSD_V4_') and name.endswith('.csv'):
                f=grid/name
                if f.exists() and f.read_bytes()!=z.read(member):raise FileExistsError(f)
                if not f.exists():f.write_bytes(z.read(member))
    print('Verified private inputs for 01, 02 and 06. Keep these files and runs private.')
if __name__=='__main__':stage(Path(sys.argv[1]).resolve())
