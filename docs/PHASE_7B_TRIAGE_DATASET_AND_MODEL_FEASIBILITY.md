# Phase 7B: Real Emergency Triage Dataset Selection and Model Feasibility

- **Date:** 9 Nov 2026.
- **Scope:** research and planning only. Nothing was downloaded, no model was trained, and no part of ABEHA was changed.
- **Inputs:** `docs/PHASE_7A_NHAMCS_DATASET_AUDIT.md`, `docs/PHASE_7A_NHAMCS_DATASET_MANIFEST.json`, the Phase 6A–6E reports, and the official sources cited below (checked 9 Nov 2026).

## 0. Blockers: training cannot start yet

| # | Blocker | Status | What unblocks it |
|---|---|---|---|
| B1 | **MIMIC-IV-ED access not confirmed.** It is the recommended dataset. | No PhysioNet credentials and no MIMIC data on this machine. Access can't be verified on the owner's behalf. | The owner completes PhysioNet credentialing, CITI training and the DUA, then confirms access personally (section 4). |
| B2 | **Yale/Kaggle dataset rights unclear.** | No explicit dataset licence: GitHub has none, Zenodo says "other-open", Kaggle says "Unknown". The Kaggle copy is a third-party re-upload. | Written terms from the authors (corresponding author: R. Andrew Taylor, Yale). Until then: no download, training, embedding or distribution. |
| B3 | **NHAMCS limited to statistical analysis.** | The NCHS data-user agreement allows "statistical analysis or reporting purposes" only. | Use for research statistics only. Any individual-patient triage use needs written clarification from NCHS. |
| B4 | **No clinical or local validation.** | All candidates are US data. | Out of scope for this academic prototype. Never claim it. |

**Conclusion:** the recommended path is **MIMIC-IV-ED**, which is blocked on B1. Until B1 is cleared, ABEHA keeps the existing synthetic, single-patient risk model unchanged.

## 1. Dataset comparison

| Criterion | **A. MIMIC-IV-ED v2.2** | **B. Yale "Hospital Triage and Patient History"** | **C. NHAMCS ED 2018–2022** |
|---|---|---|---|
| Provenance | PhysioNet; Beth Israel Deaconess Medical Center (Boston), an academic tertiary centre. Johnson et al. 2023, DOI 10.13026/5ntk-km72 | Hong, Haimovich & Taylor, *PLOS ONE* 2018 (doi:10.1371/journal.pone.0201016). Yale New Haven Health: 1 academic and 2 community EDs. Data on GitHub `yaleemmlc/admissionprediction` and Zenodo 10.5281/zenodo.1308993. Kaggle `maalona/hospital-triage-and-patient-history-data` is a **third-party re-upload** (2019) | CDC/NCHS national probability survey of US ED visits. Official public-use files, already audited (Phase 7A) |
| Licence / DUA | PhysioNet Credentialed Health Data License 1.5.0 plus Credentialed Health Data Use Agreement 1.5.0 | **Unclear.** Article is CC BY 4.0, which covers the article, *not necessarily the data*. GitHub: no licence. Zenodo: "other-open" with no named licence. Kaggle: "Unknown" | NCHS data-user agreement: statistical reporting and analysis only. No identification, no linkage, no disclosure-method research |
| Access | Individual credentialing, CITI "Data or Specimens Only Research" course, signed DUA | Public download, but rights unclear | Public download (done) |
| Visits | ~425,000 ED stays, 2011–2019 (dates shifted). 22,625 stays withheld as an internal test set in v2.2 | 560,486 adult visits, 202,953 unique patients (Mar 2014 – Jul 2017), 972 variables | 86,864 visits; 58,124 with a valid label |
| **Target** | `triage.acuity`: **ESI 1–5, assigned by a registered nurse** (1 = highest priority) | **Hospital admission vs discharge** (provider disposition). ESI is an **input**, not the target | **`IMMEDR`**: recorded immediacy with which the patient should be seen (1–5). **Not** confirmed ESI |
| Triage-time features | `temperature`, `heartrate`, `resprate`, `o2sat`, `sbp`, `dbp`, `pain` (text, 0–10), free-text `chiefcomplaint`; from `edstays`: gender, race, arrival transport. Age comes from the MIMIC-IV `patients` table | Triage vitals, ESI, chief complaint categories, demographics, arrival information | Six vitals, pain, coded reasons for visit (no free text), demographics, arrival by ambulance, injury flags |
| Historical medical information | Prior hospital encounters in MIMIC-IV `hosp`, usable only with a strict time cut-off before ED arrival (same credentialing) | **Rich**: prior utilisation, past medical history, outpatient medications, prior labs. This was the "history" half of the paper | 24 chronic-condition flags per visit only. No linked prior visits |
| Missingness | Triage fields were originally free text; values that couldn't be converted were removed. Some temperatures may be in Celsius. Needs auditing after access | Reported as processed and imputed by the authors. Needs audit | About 30–36% of labels missing; vitals missing more at the extremes of acuity (Phase 7A) |
| Class balance | Unknown until accessed; ESI 1 is typically rare | Admission rate as published (binary) | Immediate about 1–2% (707 training, 139 hold-out) |
| Representativeness | One US academic centre, Boston | One US health system (Connecticut) | US national sample (weighted) |
| Suitable for training? | **Yes, for an ESI classifier**, once access is confirmed | **No** (rights unclear). Its task also differs | **Statistical research only.** Not for an individually deployed triage model without NCHS clarification |
| Suitable for ABEHA integration? | Possible later, as an offline research artefact under the DUA. Never expose source records | No, until written terms exist | No, for individual triage |

**These targets must not be confused:**
- **ESI acuity** (MIMIC): a nurse's triage level, using an established five-level index.
- **`IMMEDR`** (NHAMCS): recorded immediacy to be seen. Local triage systems vary.
- **Hospital admission** (Yale): a disposition decision made *after* evaluation.
- **Mortality** and **clinical deterioration**: outcomes. **None of these datasets is being used to predict them.**

## 2. Licensing assessment of the Kaggle (Yale) candidate

1. **Who uploaded it:** the Kaggle uploader (Ma'alona Mafaufau, 2019) is not an author of the study, and Kaggle lists the licence as **Unknown**.
2. **The original source:** the authors published `Results/5v_cleandf.RData` (560,486 × 972) on GitHub and Zenodo, asking that research "should cite the original paper".
   - **GitHub:** no licence file, so default copyright applies.
   - **Zenodo:** "other-open", with no named licence text.
3. **The article licence doesn't cover the data:** the CC BY 4.0 licence on the article does **not** automatically license the dataset.
4. **Verdict:** research intent is evident, but there are **no explicit rights to redistribute, embed or deploy**.
   - **Not allowed:** download, train, embed or distribute it for ABEHA until written terms are obtained from the authors.
   - **Kaggle copy:** never use it; the original GitHub/Zenodo source would be the only acceptable one.
5. **Would its task help ABEHA?**
   - **Partly, as a secondary signal only.** Predicting admission estimates *resource need*, not *who must be seen first*. A stable but complex patient may be admitted, while a time-critical patient may be stabilised and discharged.
   - **ABEHA's goal is ER prioritisation**, so admission prediction would be at most an auxiliary indicator ("likely to need a bed"), never the priority rank.
   - **What is useful:** its *history features* (prior utilisation, medications, past medical history) match ABEHA's "assess previous history" design. That is worth revisiting **only if** rights are clarified.

## 3. Use restriction on NHAMCS

- **Allowed:** offline statistical research only, under the NCHS data-user agreement (page dated 17 Sep 2024): "only use the information for statistical analysis or reporting purposes".
  - Examples: describing how vitals relate to recorded immediacy, or class imbalance and missingness.
- **Not allowed:** deploying an NHAMCS-trained model for individual-patient triage in ABEHA without written clarification from NCHS.
- **Prohibited outright:** re-identification, linkage and disclosure.
- **Storage:** the audited files stay in `D:\ABEHA_data\nhamcs`, outside Git, and were not downloaded again.

## 4. MIMIC-IV-ED access status

- **Status: not confirmed.** This machine has no PhysioNet credential files and no MIMIC data, and access cannot be checked on the owner's behalf.
- **No unofficial copies.** No unofficial mirror (including Kaggle copies) was searched for or used.

**Credentialing steps** (the project owner does these personally; credentials must never be shared or put in ABEHA files):
1. Create an account at <https://physionet.org> using an institutional email.
2. Complete the CITI course **"Data or Specimens Only Research"** and upload the completion report to PhysioNet.
3. Apply for **credentialed access** on PhysioNet, giving a reference/supervisor as requested.
4. On <https://physionet.org/content/mimic-iv-ed/2.2/>, sign the **PhysioNet Credentialed Health Data Use Agreement 1.5.0**.
5. Also request **MIMIC-IV** (core `patients` table for age, and `hosp` for history), which uses the same credential.
6. Download the files personally into `D:\ABEHA_data\mimic-iv-ed\` (outside Git) and confirm in writing that access is approved. Phase 7C can start only after that.

DUA obligations to note:
- no sharing of data or credentials;
- no re-identification;
- no sending the data to third-party services, including online AI tools;
- report any discovered PHI to PhysioNet.

## 5. Recommended primary dataset

**MIMIC-IV-ED v2.2**, once access is confirmed.

**Why:**
- its target is genuinely **ESI**, which matches ABEHA's "who to see first";
- it has the triage-time vital signs, pain and free-text chief complaint;
- it is large (~425k stays) with patient IDs for grouped splits;
- the licence is clear for research.

**Fallbacks:**
- NHAMCS for statistical analysis only;
- Yale only after written rights.

**Exact target definition:**
- `triage.acuity` ∈ {1, 2, 3, 4, 5}, kept in the **original direction**: 1 = highest urgency, 5 = lowest.
- It is the triage nurse's ESI assignment at ED arrival.
- Rows with missing or non-integer acuity are excluded, never imputed.
- The model outputs the **probability of each ESI class** and a suggested level. It produces **no 0–100 score**.

## 6. Feature allow-list (triage time only)

| Source | Features | Notes |
|---|---|---|
| `triage` | `temperature`, `heartrate`, `resprate`, `o2sat`, `sbp`, `dbp` | Each gets a missing indicator; physiologic plausibility flags; a Celsius-to-Fahrenheit check for temperature |
| `triage` | `pain` | Text: parse 0–10, plus a category for non-numeric/unknown |
| `triage` | `chiefcomplaint` | Free text. Start with TF-IDF over word and character n-grams; optionally map to complaint categories. No external API |
| `edstays` | `arrival_transport` | Ambulance, walk-in, helicopter, other |
| `edstays` / `patients` | Age (from `anchor_age`), gender | Justified clinically; age is a core ESI input |
| `edstays` | Race | **Not a model input.** Used only for subgroup fairness evaluation |
| MIMIC-IV `hosp` (optional, phase 2) | Counts of prior admissions and prior diagnoses **strictly before** this ED `intime` | Matches ABEHA's "previous history" design. Requires a time-cut-off audit |

## 7. Leakage exclusions

Excluded as model inputs:
- **`edstays`:** `outtime`, `disposition`, `hadm_id` (presence of an admission link), and length of stay.
- **`diagnosis`:** all columns (discharge ICD codes).
- **`medrecon`:** excluded by default. It is recorded during the stay, so timing would need auditing.
- **`pyxis`:** all columns (medications dispensed after triage).
- **`vitalsign`:** all columns (repeated vitals after triage).
- **Post-triage information of any kind:** labs, procedures, imaging and outcomes.
- **Identifiers:** `subject_id` and `stay_id` are used only for **grouping**, never as features.

## 8. Model plan (Phase 7C, after access)

- **Baselines:**
  1. multinomial logistic regression (standardised numeric, one-hot categorical, TF-IDF complaint);
  2. random forest.
- **Candidate:** LightGBM (or XGBoost), with the chief complaint as TF-IDF or a compact category embedding.
- **Class weighting:** applied **on training folds only** where justified. Its effect on calibration is reported, and probabilities are recalibrated (temperature or isotonic) on validation data.
- **Explanations:** SHAP or coefficients per prediction, shown as "factors" in ABEHA's existing style.

## 9. Evaluation plan

**Splits:**
- **Grouped by `subject_id`:** all of a patient's visits fall in one split. Roughly 70% train, 15% validation, 15% **held-out test**, by patient.
- **Test set:** never rebalanced or oversampled.
- **Temporal check:** a secondary check by `anchor_year_group`, since exact dates are shifted.
- **Leakage check:** confirm there is no subject overlap between splits.

**Metrics** (accuracy is never reported alone):

| Metric | Detail |
|---|---|
| **Primary safety metrics** | ESI-1 recall; ESI-1/2 combined high-acuity recall |
| **Macro F1** | Also per-class precision and recall |
| **Undertriage rate** | Predicted level number **greater than** the recorded label (a less urgent level). Reported overall and as **critical undertriage**: recorded 1–2, predicted 3–5 |
| **Overtriage rate** | Predicted level number **less than** the recorded label |
| **Confusion matrix** | 5×5, raw counts and row-normalised |
| **Weighted Cohen's κ** | Quadratic weights |
| **Calibration** | Per-class reliability curves, Brier score, expected calibration error; before and after class weighting and recalibration |
| **Confidence intervals** | 95% intervals by **patient-level bootstrap** (≥1,000 resamples) |
| **Subgroup performance** | Age bands, gender, race, arrival transport: recall, undertriage and calibration per group |

**Acceptance threshold for a demo:** ESI-1/2 recall and the critical-undertriage rate are set before training, with an upper bound on undertriage written into the plan. A model that misses it is not demoed as "triage".

## 10. Hardware and dependencies

- **Data size:** the MIMIC-IV-ED triage and edstays tables are a few hundred thousand rows each (CSV in the tens of MB); MIMIC-IV `hosp` is larger (several GB).
- **Machine:** a laptop with 16 GB RAM and a multi-core CPU is enough. **No GPU** needed for linear, random forest, gradient boosting or TF-IDF models.
- **Environment:** a separate research environment **outside** `ai-service` (as in Phase 7A, `D:\ABEHA_data\.venv-*`): `pandas`, `pyarrow`, `scikit-learn`, `lightgbm` (or `xgboost`), `shap`, `matplotlib`; optionally `polars` or `duckdb` for `hosp`.
- **Production deps unchanged:** `ai-service` is not changed in Phase 7B or 7C.
- **No transformer or LLM models.** No MedGemma, no model-weight downloads, and no sending data to external AI APIs (that would breach the DUA).

## 11. Safety and scope (binding)

- **Research prototype only:** academic. No claim of clinical validation or generalisation to Indian hospitals.
- **Decisions stay human:** the model suggests an ESI level with probabilities and factors; **doctors decide**.
- **No access decisions:** the AI never authorises consent, record access or emergency access.
- **Data stays outside ABEHA:** no source records appear in the app, and raw research data stays outside Git.
- **Unchanged until a reviewed replacement exists:** `ai-service/app/risk.py`, identity matching, the Phase 6B confirmation assessment, the Phase 6C input assessment, the APIs and frontend contracts, Supabase, the Besu contracts and IPFS encryption.

## 12. Risks and unresolved questions

1. **Access (B1):** when, and whether, the owner obtains MIMIC credentialing. Phase 7C depends on it.
2. **Label noise:** ESI is a human judgement with known inter-rater variability. The model learns past nurse behaviour, not "true" urgency.
3. **One-centre bias:** BIDMC case mix (Boston, academic) differs from Indian EDs; there is no local validation.
4. **Free-text quality:** chief complaints are abbreviated and messy, with PHI replaced by "___". Vitals were converted from free text, and some temperatures may be in Celsius.
5. **Rare ESI-1:** confidence intervals will be wide, and per-class recall may be unstable.
6. **Fairness:** race is excluded from inputs but must be evaluated per subgroup; proxies such as arrival mode need monitoring.
7. **Yale terms:** will the authors grant written terms? If so, should history features or the admission signal be added as secondary outputs?
8. **NHAMCS:** whether NCHS would permit any model use beyond statistics. Assume **no**.
9. **ABEHA integration design (future):** how a multi-patient queue would show ESI-class probabilities without implying certainty. This needs a separate approval phase.

## 13. Git status confirmation

- **Branch:** `dev/besu-phase2-verification`. Nothing was staged, committed, stashed, reset or discarded.
- **Only new file:** this report. No data was downloaded in Phase 7B, and the NHAMCS files from Phase 7A were not downloaded again.
- **Unchanged:** the application, Docker, Supabase, Besu and IPFS.

### Sources (checked 9 Nov 2026)
- MIMIC-IV-ED v2.2: <https://physionet.org/content/mimic-iv-ed/2.2/>. Triage documentation: <https://mimic.mit.edu/docs/iv/modules/ed/triage>
- Hong WS, Haimovich AD, Taylor RA (2018), *PLOS ONE* 13(7): e0201016: <https://doi.org/10.1371/journal.pone.0201016>
- Yale data and scripts: <https://github.com/yaleemmlc/admissionprediction>; Zenodo <https://doi.org/10.5281/zenodo.1308993>
- Kaggle re-upload metadata: <https://www.kaggle.com/datasets/maalona/hospital-triage-and-patient-history-data>
- NCHS Data User Agreement: <https://www.cdc.gov/nchs/policy/data-user-agreement.html>
- Phase 7A audit: `docs/PHASE_7A_NHAMCS_DATASET_AUDIT.md`
