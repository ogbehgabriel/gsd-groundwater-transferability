[![DOI]:https://z10.5281/zenodo.25432210
# Groundwater contaminant modelling | Middle Benue Trough, Nigeria
Research release candidate 1.0 · 19 December 2026

## Start with the public analysis
Extract the three ZIPs into a common directory so 01_GEE, 02_Python and 03_Validation are siblings. Open a terminal in 02_Python. Use a clean virtual environment and run

    python -m pip install -r requirements-public.txt
    python reproduce.py

Alternatively start JupyterLab in 02_Python, open 00_Public_replay.ipynb and run all cells. For tables only, NumPy and pandas suffice with `python reproduce.py --no-rasters`. Set GSD_DATA to the absolute 03_Validation directory if stored elsewhere. Keep Python assertions enabled. This path verifies checksums, reconstructs screening and interval metrics, Table S12e and Table 4c, and writes ten multiband rasters plus ten priority layers in runs/public. Existing replay files there are replaced. No well records, credentials or model downloads are required.

## Reproducibility finding
Archived outputs are the reference for this deposit. The local test used Python 3.12.16 on Linux. The archived compatibility log recorded Python 3.14.7 on Windows, NumPy 2.5.3, pandas 2.3.3, SciPy 1.18.1, scikit-learn 1.9.1, joblib 1.6.0 and XGBoost 3.4.2. This log documents a related compatibility run. The deployment archive itself does not contain a full lockfile. XGBoost 3.4.2 was unavailable from the test package index. requirements-models.txt targets the recorded core versions. Use the original author environment when possible. Ancillary packages are unpinned. CatBoost and SHAP are optional for legacy branches.

In the second local deployment test, five recorded numerical packages matched, with XGBoost 3.4.1. All 50 spatial fits ran. The ten checked metrics agreed for Mn, Pb, Cr and As across 72 primary summary rows. Cd differed. In G2 leave-one-LGA-out tests the archived and local seasonal counts were 7 and 4 true positives, respectively, with 94/105 and 85/105 fully quantified means covered. Campaign coverage was 381/399 versus 371/399. No causal attribution to any single package has been established. The two differences CSVs report diagnostics only. Grid Changed_alerts counts all lower-bound classification flips irrespective of applicability. Preserve original outputs and validate Cd on the original platform before claiming full refit reproducibility.

## Controlled inputs and runs
These notebooks require approved individual records or trusted fitted artefacts. Use a fresh kernel for each notebook, with working directory 02_Python. Keep the private folder and runs out of all public deposits. The default private folder is a sibling of 02_Python. Set GSD_PRIVATE before starting Python to select another location. The author can stage the four verified files and unpack the grid locally, for example

    python stage_inputs.py "C:\Python_Projects\MLRF-GTB"

This searches by expected name and SHA-256, including duplicate training-file names, and never replaces mismatched inputs. Required files are the original 600-row Groundwater_contaminant_predictors_updated CSV (staged as monitoring.csv), conformal_site_assignments.csv, GSD_V4_2_Validated_GEE_Exports.zip and GSD_V4_Grid_to_Site_Paired_DI.csv from the V4 diagnosis ZIP. Exact hashes appear in config.py. Earlier exports with similar names are incompatible.

| Notebook | Purpose and inputs |
|---|---|
| 01_Models | Runs the original revised seasonal inference, RF–GTB and censor-aware Cd AFT fits, spatial and grouped-site validation, calibration, ablation and primary plots using monitoring.csv. Plots-only mode was disabled. The obsolete final G0 mapping cell was removed. Move prior runs/model before rerunning. |
| 02_Deployment | Uses the four staged inputs to test original, G2 and G3 predictors at withheld sites. After completion run `python check_refit.py runs/GSD_G2_Deployment_Validation_TIMESTAMP` using the actual run name. A mismatch returns a non-zero status. |
| 03_AOA | Historical G0–G3 replay. Requires private/grid, private/GEE_grids (two historical TIFFs and predictor band manifest), private/GSD_V5_Final_Mapping (original and candidate site inputs) and private/conformal. Set GSD_LGA_ASSET to the recorded historical LGA asset identifier. |
| 04_Mapping | Exact V5 replay requires the entire original GSD_V5_Final_Mapping input folder and archived conformal folder including production_models. This uses fixed models and calibration. Preserve original compressed file bytes. |
| 05_Attribution | V5.1 permutation and signed SHAP analyses on calibration vectors. Requires original site inputs and the same archived conformal folder. |
| 06_Refit_grid_check | Reconstructs seasonal grid inputs from private/grid on the archived common mask and fits five models using the original production split. Writes diagnostic predictions and comparisons only. |

Use the original reviewer_revision/conformal directory as private/conformal for 03–05. Load only trusted joblib files. New serialisations can differ from frozen artefacts. Do not disable provenance checks or replace the study data with candidate predictors. The controlled notebooks are alternative branches, not a single sequential Run All. Use prepare_exports.py as described in 01_GEE to check fresh exports. The historical input tables, model binaries and well locations are excluded.

## Tests and scope
All notebook code cells were compiled and notebook structure validated. Cells for the model preparation and partition design in 01, the full 02 and 06 analyses and the public replay were exercised in Python. The full 01 analysis and frozen 03–05 replays were not run here. The public GeoTIFFs reproduced all 152 original bands pixel for pixel. The G2 predictor arrays agreed across 9,996 cells per season with the archived input grids. The public replay reconstructs archived evidence and cannot test new wells.

Code is supplied for review. Authors should select an authorised software licence and add release citation metadata before public distribution. No licence is granted here on behalf of other rights holders.
