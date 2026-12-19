"""Compare one new deployment run with the archived 90 primary summaries."""
from reproduce import D, BASE
import pandas as pd, numpy as np, sys, platform
from importlib.metadata import version
from pathlib import Path

def compare(path):
    path=Path(path)
    if (path/'INCOMPLETE_RUN').exists():raise RuntimeError('Run is incomplete')
    keys=['Target','Scenario','Validation','Estimand','Nominal']
    a,b=[pd.read_csv(t/'primary_95pct_summary.csv').set_index(keys).sort_index() for t in [D/'deployment',path]]
    assert a.index.is_unique and a.index.equals(b.index) and len(a)==90
    cols=['R2','RMSE','MAE','Coverage_exact','Containment','AOA_fraction','Lower_exceeds_TP','Lower_exceeds_FP','Lower_exceeds_FN','Lower_exceeds_TN']
    report=(a[cols]-b[cols]).abs().groupby(level='Target').max()
    print('Maximum absolute differences from archived summaries')
    print(report.to_string())
    report.to_csv(path/'comparison.csv')
    print('Python',platform.python_version(),platform.system())
    for name in ['numpy','pandas','scipy','scikit-learn','joblib','xgboost']:
        print(name,version(name))
    if not np.allclose(a[cols],b[cols],equal_nan=True,atol=1e-9,rtol=1e-9):
        raise SystemExit('Mismatch. Preserve the archived analysis and review the environment and models before reporting this rerun.')
if __name__=='__main__':compare(sys.argv[1])
