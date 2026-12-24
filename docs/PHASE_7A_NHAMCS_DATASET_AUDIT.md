# Phase 7A: NHAMCS Dataset Acquisition and Audit

Date: 9 Nov 2026. Scope: dataset audit only. No model was trained, and no part of the ABEHA application was changed.

The NHAMCS files contain real, de-identified US emergency-department visits. **No patient rows from them are in this repository, in Supabase, or in the ABEHA demo data.** This report and the manifest hold aggregate counts only.

## 1. Kaggle source and verified dataset identifier

| Item | Finding |
|---|---|
| Kaggle candidate | `reaper0ai/nhamcs-2018-22`, "NHAMCS 2018-22": "Minimal Processed Data NHAMCS 2018 - 2022 for Emergency Aquity prediction" |
| Owner | Gaurav Upreti; version 1, last updated 2026-04-21; 15,774,917 bytes |
| Licence | MIT, as declared by the uploader |
| Kaggle CLI / credentials | Not installed or configured on this machine. Metadata was read from Kaggle's public, unauthenticated `datasets/view` endpoint, and no token was used or requested. |
| **Verdict** | **Not verified as a genuine NHAMCS copy. Not downloaded.** |

**Reasons it was rejected:**
- **Personal derivative.** It is a renamed, processed dataset made by an individual, and the processing steps (filters, recodes, missing-value handling) are not documented.
- **Survey design dropped.** The schema has no survey weight (`PATWT`), stratum (`CSTRATM`) or cluster (`CPSUM`). Without them, weighted or design-aware evaluation is impossible.
- **Target mislabelled.** `target_triage_acuity` is described as "ESI or equivalent", but `IMMEDR` is not a confirmed ESI level.
- **Post-triage information included.** It contains `wait_time_minutes` and `intervention_iv_fluids`, which are not known at triage and would leak into a model.
- **No checkable source link.** Attribution says only "NCHS/CDC NHAMCS annual files", with no file list or checksums to compare against.

**Source used instead:** with owner approval, the **official CDC/NCHS public-use files** listed in section 4.

Synthetic Kaggle competition data ("Triagegeist", "AI in Emergency Medicine – Türkiye") was **not** used and must not be described as real data.

## 2. Provenance and licence

- **Publisher:** National Center for Health Statistics (NCHS), CDC. Landing page: <https://www.cdc.gov/nchs/nhamcs/documentation/index.html>.
- **Download:** `ftp.cdc.gov/pub/Health_Statistics/NCHS/Dataset_Documentation/NHAMCS/` (the `sas/` folder plus the documentation PDFs and readmes). Accessed 2026-11-09T13:50:33Z.
- **Terms** (from each year's readme): use for statistical reporting and analysis only. Do not attempt to identify any person or establishment, do not link to identifiable data, and do not research disclosure methods.
- **What this means for ABEHA:**
  - model development and evaluation may use the data offline;
  - records must never be shown as patients in the app;
  - re-identification must never be attempted.
- **Local storage:** `D:\ABEHA_data\nhamcs`, outside the Git repository.
  - `raw/` and `docs/` hold the original downloads, unchanged.
  - `work/` holds the extracted SAS files.
  - `SHA256SUMS.txt` lists the hashes.
  - The analysis environment is `D:\ABEHA_data\.venv-audit` (pandas 3.1.1, pyreadstat 1.3.7, pypdf), separate from `ai-service`.

## 3. Years available

**2018–2022** (all five). 2022 was the final NHAMCS data collection; since 2018 only the ED component has been fielded. Successor data will come from the National Hospital Care Survey.

## 4. Files downloaded

Full SHA-256 hashes, sizes and URLs are in `docs/PHASE_7A_NHAMCS_DATASET_MANIFEST.json`.

| File | Bytes | SHA-256 (prefix) |
|---|---|---|
| `ed2018_sas.zip` | 3,523,267 | `0ae6bd22d874f579` |
| `ed2019_sas.zip` | 3,548,292 | `c1aed6d425ab8790` |
| `ed2020_sas.zip` | 2,859,448 | `48c94e484914cc83` |
| `ed2021_sas.zip` | 3,134,388 | `ab84d3c2ceb063de` |
| `ed2022_sas.zip` | 3,110,598 | `f4479e0b72c084b9` |
| `doc18-ed-508.pdf` … `doc22-ed-508.pdf` | 1.8–2.6 MB each | in manifest |
| `readme2018.txt` … `readme2022.txt` | ~5 KB each | in manifest |

## 5. Row and column counts

| Year | Rows (visits) | Columns | Duplicate rows | Weighted visits (ΣPATWT) | Strata | PSUs |
|---|---|---|---|---|---|---|
| 2018 | 20,291 | 945 | 0 | 129,973,941 | 8 | 145 |
| 2019 | 19,481 | 911 | 0 | 150,649,792 | 8 | 132 |
| 2020 | 14,860 | 912 | 0 | 131,296,604 | 8 | 117 |
| 2021 | 16,207 | 912 | 0 | 139,781,459 | 8 | 121 |
| 2022 | 16,025 | 913 | 0 | 155,397,747 | 8 | 122 |
| **Total** | **86,864** | | | | | |

## 6. Variable inventory

- **Shared columns:** 905 columns appear in all five years.
- **Schema changes between years:**
  - **2018 → 2019:** 40 EHR-capability items removed (e.g. `ECPOEER`, `PTONLINEE1`–`6`); 3-digit reason-for-visit codes `RFV13D`–`RFV53D` and `SURGDAY` added.
  - **2020:** `COVID_VALIDATION` added; it was removed again in 2022.
  - **2022:** `COVIDTEST` and `COVIDANTIBODY` added.
- **Data types:** 554 character and 357–391 numeric columns per year. All key analysis fields are numeric, except `ARRTIME`, which is stored as text (HHMM).
- **Key variables:** present in every year, and checked against each year's codebook.

| Variable | Official label (2022) | Codes (checked against 2018 and 2022 codebooks) |
|---|---|---|
| `IMMEDR` | Immediacy with which patient should be seen (unimputed) | See section 8 |
| `TEMPF` | Initial vital signs: Temperature (Fahrenheit) | −9 = Blank. Implied decimal: `0998` = 99.8 °F, so **998 here is a valid reading**. Reported range 90.9–108.3 °F (2018) and 89.6–105.6 °F (2022). |
| `PULSE` | Initial heart rate per minute | −9 = Blank; reported range 0–240. **998 = Doppler appears in the 2022 codebook only**; 88 visits carry it in 2022, none in 2018. |
| `RESPR` | Initial respiratory rate | −9 = Blank; reported range 0–150 |
| `BPSYS` | Initial systolic BP | −9 = Blank; reported range 0–289 |
| `BPDIAS` | Initial diastolic BP | −9 = Blank; 998 = palpated/Doppler (22 visits in 2018, 1 in 2022) |
| `POPCT` | Initial pulse oximetry (%) | −9 = Blank; reported range 0–100 |
| `PATWT` / `CSTRATM` / `CPSUM` | Visit weight / masked stratum / masked PSU | Design variables |

**Other variables available at triage:** age, sex, race/ethnicity (imputed recodes), residence, arrival by ambulance (`ARREMS`), pain scale, seen in the last 72 hours, episode, injury flags (`INJURY`, `INJPOISAD`, `INJURY72`), coded reasons for visit (`RFV1`–`RFV5`; 518 distinct codes in 2022), 24 chronic-condition indicators, and expected payment source.

**Not in the public files:** free-text chief complaints. Only coded reasons for visit are available. `INTENT`, `INJR1` and `INJR2` are also absent in all years; injury intent is recorded as `INTENT15`, which is pending review.

## 7. Missing values and target quality

**`IMMEDR` raw codes (unweighted visit counts):**

| Year | −9 Blank | −8 Unknown | 0 No triage* | 1 | 2 | 3 | 4 | 5 | 7 ESA without triage | Valid 1–5 |
|---|---|---|---|---|---|---|---|---|---|---|
| 2018 | 620 | 4,070 | 467 | 180 | 1,983 | 6,954 | 4,379 | 707 | 931 | 14,203 (70.0%) |
| 2019 | 779 | 3,580 | 755 | 198 | 1,872 | 6,881 | 4,082 | 562 | 772 | 13,595 (69.8%) |
| 2020 | 912 | 3,675 | 316 | 100 | 1,496 | 4,964 | 2,661 | 403 | 333 | 9,624 (64.8%) |
| 2021 | 632 | 3,844 | 444 | 229 | 1,651 | 5,429 | 2,767 | 419 | 792 | 10,495 (64.8%) |
| 2022 | 364 | 3,788 | 587 | 139 | 1,595 | 5,340 | 2,826 | 307 | 1,079 | 10,207 (63.7%) |

\*Code 0: "no triage" reported for the visit, although the ESA does conduct nursing triage.

**Non-response among visits to ESAs that conduct nursing triage:**

| Year | Blank + unknown | Including code 0 |
|---|---|---|
| 2018 | 24.2% | 26.6% |
| 2019 | 23.3% | 27.3% |
| 2020 | 31.6% | 33.8% |
| 2021 | 29.0% | 31.9% |
| 2022 | **27.8%** | 31.7% |

The 2022 figure matches the CDC's published 27.8% item non-response, which confirms the files were read correctly. **Missing targets were not imputed.** About 30–36% of visits have no usable label and are excluded from supervised training.

**Vital signs:**
- **Blank rate:** 5–13% per vital per year. Blood pressure is the most often blank (10.8–13.5%).
- **All six vitals present:**

  | Group | 2018 | 2022 |
  |---|---|---|
  | All visits | 77.5% | 81.5% |
  | Visits with a valid label | 80.4% | 86.7% |

- **Missingness is not random.** Complete-vitals rates are lowest for **Immediate** (67.8–73.7%) and **Nonurgent** (54.6–80.8%) visits. Plausibly, the sickest patients are treated before vitals are recorded, and the least urgent sometimes have no vitals. Missingness must therefore be modelled explicitly, not dropped row-wise.
- **Implausible but reported values:** e.g. 0 bpm, 0% SpO₂, respiratory rate above 70. These number 41–110 per vital per year and are flagged for review, not silently clipped.

## 8. `IMMEDR` code mapping

Taken from each year's codebook; codes were identical in 2018–2022, and no unexpected codes appear in the data.

| Code | Meaning | Use |
|---|---|---|
| 1 | Immediate | Target class |
| 2 | Emergent | Target class |
| 3 | Urgent | Target class |
| 4 | Semi-urgent | Target class |
| 5 | Nonurgent | Target class |
| 0 | "No triage" reported (ESA does triage) | Excluded; not imputed |
| −8 | Unknown | Excluded; not imputed |
| −9 | Blank | Excluded; not imputed |
| 7 | ESA does not conduct nursing triage | Excluded; out of scope |

**Wording rule:** `IMMEDR` is the historical, clinician-recorded *immediacy with which the patient should be seen*. Hospitals may have used ESI or another five-level system. It is **not** a mortality probability, an outcome, a confirmed ESI level, or a measure of true patient danger. Since 2012 it has not been imputed, and the CDC cautions about combining years.

## 9. Class imbalance

**Valid labels: unweighted %, then weighted %:**

| Year | 1 Immediate | 2 Emergent | 3 Urgent | 4 Semi-urgent | 5 Nonurgent |
|---|---|---|---|---|---|
| 2018 | 1.27 / 1.33 | 13.96 / 15.31 | 48.96 / 48.34 | 30.83 / 30.72 | 4.98 / 4.30 |
| 2019 | 1.46 / 1.22 | 13.77 / 13.68 | 50.61 / 50.93 | 30.03 / 30.26 | 4.13 / 3.91 |
| 2020 | 1.04 / 1.12 | 15.54 / 17.14 | 51.58 / 50.47 | 27.65 / 27.48 | 4.19 / 3.79 |
| 2021 | 2.18 / **4.29** | 15.73 / 15.04 | 51.73 / 50.44 | 26.36 / 26.61 | 3.99 / 3.63 |
| 2022 | 1.36 / 1.50 | 15.63 / 15.42 | 52.32 / 50.74 | 27.69 / 29.64 | 3.01 / 2.71 |

**Proposed temporal split (valid labels only):**

| Split | 1 | 2 | 3 | 4 | 5 | Total |
|---|---|---|---|---|---|---|
| Train/validation 2018–2021 | **707** | 7,002 | 24,228 | 13,889 | 2,091 | 47,917 |
| Hold-out 2022 | **139** | 1,595 | 5,340 | 2,826 | 307 | 10,207 |

**Rare classes:**
- **Immediate** is about 1–2% of visits. With only 139 hold-out cases, its recall can be estimated only roughly: a 95% interval of about ±7 percentage points at a recall of 0.8.
- **Nonurgent** is also small (307).
- **2021 weight spike:** the weighted Immediate share (4.29%) is twice the unweighted share, probably because a few high-weight visits dominate (not yet checked). Weighted Immediate estimates are unstable.

## 10. Leakage exclusions

Features are chosen with an **allow-list** of information available at initial triage. Everything else is excluded by default.

**Allowed (2022 counts):**
- **Arrival and administrative (6):** `VMONTH`, `VDAYR`, `ARRTIME`, `ARREMS`, `SEEN72`, `EPISODE`.
- **Demographics (8).**
- **Vital signs at triage (7):** the six vitals plus pain scale.
- **Coded reasons for visit (5):** `RFV1`–`RFV5`.
- **Injury at presentation (3).**
- **Chronic conditions (24).**
- **Expected payment (9).** Flagged for **fairness review**: payer is a social, not a clinical, attribute and may encode bias.

**Excluded, 2022 column counts by group:**

| Group | Columns | Examples |
|---|---|---|
| Medications | 574 | `MED1`…, `GPMED`…, `NUMGIV` |
| Diagnostic tests / imaging | 41 | `CBC`, `BMP`, `CATSCAN`, `TOTDIAG` |
| Disposition / outcome | 22 | `ADMITHOS`, `DIEDED`, `DOA`, `LEFTAMA`, `OBSHOS` |
| Diagnoses | 17 | `DIAG1`–`5`, `PRDIAG1`–`5` |
| Procedures / treatments | 16 | `IVFLUIDS`, `CPR`, `ENDOINT`, `SUTURE` |
| Providers seen | 10 | `ATTPHYS`, `CONSULT`, `NURSEPR` |
| Hospital / sampling frame | 9 | `HOSPCODE`, `PATCODE`, `REGION`, `YEAR` |
| Wait time / length of visit | 6 | `WAITTIME`, `LOV`, `LWBS`, `BOARDED` |
| Imputation flags | 5 | `AGEFL`, `SEXFL` |
| Not allow-listed, **pending review** | 147 | `RFV13D`–`RFV53D`, `AMBTRANSFER`, `AGER`, `INTENT15`, `CAUSE1` |

**Pending review:** some of these are probably available at triage. Examples are the 3-digit reason-for-visit codes and arrival by transfer. `CAUSE*` injury codes are assigned from the medical record and may contain post-triage detail. Each one needs a codebook decision before use.

**Never use as features:** `HOSPCODE` / `PATCODE`. They are useful only for **grouping** splits, to avoid leakage between hospitals.

## 11. Survey weights and design

- **Retained:** `PATWT`, `CSTRATM` and `CPSUM` are kept for every visit.
- **Development metrics are unweighted.** Training and model selection use unweighted, sample-level metrics. These describe performance **on surveyed visits**, not on the US ED population.
- **Population-level claims need design-aware evaluation:**
  - weighted metrics using `PATWT`;
  - design-based variance (Taylor linearisation or replicate methods over strata and PSUs), for example with the R `survey` package or `samplics`;
  - weighted confusion matrices and undertriage rates on the 2022 hold-out.
- **No population claims from unweighted results.**
- **Masked design variables.** NCHS masks the public design variables, so variance estimates are approximate.
- **Clustering.** Visits cluster within hospitals (117–145 PSUs per year). Cross-validation within 2018–2021 should be **grouped by `HOSPCODE`** to avoid optimistic estimates.

## 12. Limitations and population differences

- **Population mismatch.** These are **US** ED visits from 2018–2022, while ABEHA is an India-oriented, ABDM-inspired prototype. Demographics, disease mix, triage systems, staffing and vital-sign practice differ, so a model trained here is **not validated for Indian EDs**.
- **COVID-19 years.** 2020–2021 have lower volume and a shifted case mix, and the 2021 weighted Immediate share is anomalous. Temporal drift is expected.
- **The label is a recorded human judgement**, made with local triage systems that may differ between hospitals. It is not ground truth.
- **Non-ignorable missing data.** About 30% of labels are missing, and vitals are missing more often at the extremes of acuity.
- **No free text and no prior visit history per patient.** Each row is an independent visit, so a "patient history" feature can come only from the chronic-condition indicators.
- **Data-use terms** limit the data to statistical analysis. No record may appear in the ABEHA UI or database.

## 13. Proposed modelling and temporal validation plan (not started)

1. **Cohort:** visits with `IMMEDR` 1–5 and age recorded. Keep design variables; never impute the target.
2. **Features:** allow-listed triage-time variables only.
   - Vitals keep their sentinel handling: −9 → missing with an explicit missing indicator; 998 → "Doppler/palpated" flag; `TEMPF` decoded from its implied decimal.
   - Implausible values are flagged.
   - Coded reasons for visit are grouped into categories.
3. **Splits:**
   - **Train/validate:** 2018–2021, with grouped (by `HOSPCODE`), stratified 5-fold CV.
   - **Temporal hold-out:** 2022, used once.
4. **Models:**
   - **Baselines:** multinomial logistic regression and random forest.
   - **Candidate:** LightGBM or XGBoost, with class weighting or cost-sensitive loss for classes 1, 2 and 5.
   - **Selection rule:** not overall accuracy.
5. **Metrics:**
   - macro F1;
   - quadratic-weighted Cohen's κ;
   - confusion matrix and class-specific recall, especially Immediate and Emergent;
   - **undertriage rate**: true 1–2 predicted as 3–5;
   - overtriage rate;
   - calibration: reliability curves and Brier score per class;
   - subgroup performance by age group, sex, race/ethnicity, payer and arrival mode.
6. **Reporting:**
   - unweighted results, plus `PATWT`-weighted hold-out results with design-aware confidence intervals;
   - explanations via SHAP or model coefficients.
7. **ABEHA integration (later phase, separate approval):**
   - offline artefact only;
   - shown as "experimental urgency suggestion, human review required";
   - never grants access;
   - the current synthetic model stays until a reviewed replacement exists.

**Enough data for a prototype?** Yes for classes 2–4, which have thousands of samples each. **Marginal** for Immediate (707 train, 139 hold-out) and Nonurgent (2,091 / 307). A prototype is feasible if undertriage of class 1 is reported with confidence intervals and treated as the main safety metric.

## 14. Git status confirmation

- **Branch:** `dev/besu-phase2-verification`. Nothing was staged, committed, stashed, reset or discarded; the staged diff is still empty.
- **Repository changes from this phase:**
  - `docs/PHASE_7A_NHAMCS_DATASET_AUDIT.md` (this report);
  - `docs/PHASE_7A_NHAMCS_DATASET_MANIFEST.json` (sources, hashes, aggregate counts; no patient rows);
  - `scratch/phase7a_nhamcs_audit.py` (aggregate-only audit script).
- **No raw data in the repository.** All NHAMCS files are under `D:\ABEHA_data`, outside Git.
- **Untouched:** identity matching, the synthetic risk model, Next.js, Supabase, Docker, emergency access, consent, Pinata and Besu. No MedGemma and no model weights were downloaded.
