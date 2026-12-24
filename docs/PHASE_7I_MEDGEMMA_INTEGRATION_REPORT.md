# Phase 7I: MedGemma Medical-History AI Integration

- **Date:** 9 Nov 2026.
- **Branch:** `dev/besu-phase2-verification`.
- **Scope:** academic prototype using the five synthetic Alice documents only. Not a clinical product.

> **Summary of the three modes**
>
> | Mode | What it is | Status in this phase |
> |---|---|---|
> | **Live MedGemma inference** | The model actually running | **Not performed.** The model was not downloaded or loaded (section 1) |
> | **Mocked model tests** | 29 Python tests where an injected test generator stands in for MedGemma (`inference_mode: "injected_test_generator"`) | They test parsing, schema, grounding and fallback. They are **not** evidence of live inference |
> | **Rule-based fallback** | What the running app returns | Labelled `rule_based_fallback` with reason `disabled` and `llm_used: false`; never shown as AI-generated |

## 1. Hardware and model-access results (rechecked 9 Nov 2026)

| Check | Result |
|---|---|
| GPU / VRAM | Intel UHD Graphics only (128 MB reported); **no NVIDIA GPU, no CUDA** (`nvidia-smi` absent) |
| RAM | 7.7 GB total, **0.8 GB free** at check time |
| CPU | Intel i5-1235U, 10 cores / 12 threads |
| Disk | C: 9.9 GB free; D: 217 GB free |
| Python | 3.12.14 (ai-service venv) |
| PyTorch / CUDA | PyTorch **not installed**; CUDA unavailable |
| Hugging Face auth | No token file and no `HF_TOKEN` / `HUGGING_FACE_HUB_TOKEN` (presence checked only; nothing displayed) |
| Model terms accepted | Cannot be confirmed without an authenticated account. The model is **gated** (`gated: auto`) |
| Model metadata (public, read-only) | `google/medgemma-1.5-4b-it`; pipeline `image-text-to-text`; licence "other" (Health AI Developer Foundations terms); two BF16 safetensors shards; latest commit `91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b` |

**Conclusion: local inference is not feasible here.**
- **4-bit:** about 3.4 GB of weights, but bitsandbytes 4-bit needs CUDA.
- **BF16:** about 8.6 GB of weights, more than the total RAM.
- **CPU FP32:** would need about 16 GB of RAM.
- **Access:** the gated weights also need an authenticated account that has accepted the terms.

**What was not done:**
- No weights downloaded.
- No PyTorch or Transformers installed.
- No remote inference API used.
- No generic model substituted.

**Did MedGemma load?** **No.**
- **Model revision:** pinned to `91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b`.
- **Inference time and memory:** not applicable, since no inference was executed.

## 2. What was built

### Isolated, optional adapter: `ai-service/app/medgemma_adapter.py`

- **Off by default:** enabled only with `ABEHA_MEDGEMMA_ENABLED=true`. It is never loaded at ABEHA startup; only its configuration is read.
- **Lazy loading:** imports `torch` and `transformers` only when enabled **and** the pinned snapshot (config, both shards, tokenizer) is already in the local cache. A test confirms neither module is imported when disabled.
- **Cache outside Git:** default `D:/ABEHA_data/hf-cache`.
- **Local only:** `HF_HUB_OFFLINE=1` and `local_files_only=True`, so it never downloads at runtime. No hosted endpoints.
- **Status without secrets:** `status()` reports enabled / ready / mode / reason **without paths or credentials**.
- **Prompt:** the synthetic source lines plus a JSON schema hint. It forbids `current_verified`, invented values, recommendations and confidence numbers. Prompts and documents are never logged.
- **Separate dependencies:** `ai-service/medgemma/requirements-medgemma.txt` (not installed). `ai-service/requirements.txt` is unchanged.
- **Setup guide:** `ai-service/medgemma/README.md` has manual steps for suitable hardware: own Hugging Face login, a separate virtual environment, and a pinned-revision download to the external cache.

### Grounded summary and selection: `ai-service/app/history_summary.py`

**Strict Pydantic contract.** Extra fields are forbidden (so invented confidence fields are rejected). Sections:
- `document_summary`
- `historical_conditions`
- `medication_history`
- `allergies`
- `important_findings`
- `missing_information` (fixed categories only)
- `conflicting_information`
- `source_references` (server-generated, never taken from the model)
- `human_review_required` (always `true`)
- `model_metadata` (engine, `llm_used`, model ID, revision, inference mode, fallback reason, rejection reasons)
- `treatment_recommendations` (must be empty)
- a fixed disclaimer: *historical … requires doctor verification*

**Every finding carries:** finding name, extracted detail, status (`historical`, `unknown`, `conflicting`, or `current_verified`, which is always rejected), source ID, document ID, page, document date, verbatim quote, and verification status.

**There is no free-text summary.** Even the per-document overview is made of grounded findings.

**Independent grounding (`validate_summary`), checked on the server against the original fixture lines.** It reuses the Phase 7 history fixture, `TEMPLATE_WORDS` and `MISSING_CHECKS`. A finding is rejected if:
- its source is unknown;
- its document ID differs from the source;
- its page differs;
- its date differs;
- its quote isn't found **verbatim** in that source;
- its finding or detail uses words that aren't in the quoted line (an unsupported claim);
- its status is `current_verified`;
- it's a medication with a status other than historical or unknown;
- it's a conflict without two different quotes;
- it's a document-summary point citing another source;
- it claims something is missing when that information is actually documented.

Rejection reasons name **only the problem**, never the model's words. A test caught and fixed an early version that echoed them.

**Selection logic:**
1. If MedGemma is enabled and ready, generate.
2. Parse with `model_validate_json` (strict).
3. Ground every finding independently.
4. Accept only if **all** findings pass.
5. Otherwise use the unchanged Phase 7 extractor, labelled `rule_based_fallback`, with `fallback_reason` set to one of `disabled`, `not_ready`, `inference_failed`, `invalid_json`, `schema_invalid` or `grounding_failed`.

The fallback itself also passes the same grounding gate. Rule-based output is never labelled MedGemma, and an ungrounded statement is never returned.

## 3. API and UI changes

**FastAPI** (`ai-service/app/main.py`, additive):
- `GET /api/v1/history/{reference}/summary`: the grounded summary.
- `GET /api/v1/history-model/status`: path-free adapter status.
- The existing `/api/v1/history`, `/{reference}`, queue, identity and risk endpoints are unchanged.

**Next.js:**
- **Contract:** `lib/emergency-demo.ts` gains a strict Zod `historySummarySchema` with cross-field rules:
  - a MedGemma result must name `google/medgemma-1.5-4b-it`, a 40-hex revision and a local mode;
  - a fallback must have `llm_used: false`, no model ID or revision, and a reason;
  - every finding must be `source_quote_verified` and cite a listed source;
  - no `current_verified`;
  - no conflicting medication status;
  - no recommendations, no invented categories, no extra fields.
- **Client:** `services/emergency/demo-history.ts` gains `fetchHistorySummary`, with a 180-second timeout for any future local inference.
- **Route:** `GET /api/demo/history?reference=…&view=summary`. Same doctor/admin guard; unknown view or missing reference returns 400; a contract violation returns 503 with nothing passed through.
- **Page:** `/doctor/history` (`components/emergency/HistoryHighlightsPanel.tsx`) now shows:
  - a **model status** badge: "Rule-based fallback (not AI-generated)" plus the reason, or "MedGemma (local) · rev …";
  - the human-verification status;
  - a summary overview per source document;
  - historical conditions, allergies, medication history ("not a current medication list"), and important findings;
  - missing information;
  - conflicting information with both quotes;
  - source records.

  Each finding shows its status, "Quote verified · doctor review pending", source document, doc ID, page, date and the original quotation. Design unchanged; no other dashboards were touched.

## 4. Source-grounding results

- **Rule-based fallback on the five synthetic Alice documents:** 3 conditions, 6 medications, 1 allergy, 8 important findings, 5 missing categories, 1 conflict. **All findings pass the independent grounding gate.**
- **Mocked model outputs:** every one of these was rejected, and none of its text appeared in the response:
  - fabricated quotes;
  - invalid document IDs;
  - unknown sources;
  - wrong pages;
  - unsupported dates;
  - unsupported claims (e.g. adding "warfarin");
  - `current_verified` or conflicting medication status;
  - duplicate-quote conflicts;
  - cross-source key points;
  - invented "missing" items.

## 5. Fallback behaviour (as running)

`/api/v1/history-model/status` reports `enabled: false, ready: false, reason: "MedGemma is disabled (default)"`. The summary returns `engine: rule_based_fallback, llm_used: false, fallback_reason: disabled`, and the UI shows "Rule-based fallback (not AI-generated) · MedGemma is disabled in this environment".

## 6. Tests and exact results

| Run | Result | Log |
|---|---|---|
| Focused Python (MedGemma summary, history, history validation, baseline, contract fixture) | 60 passed | — |
| **Full Python** (`ai-service`) | **243 passed**, 1 library deprecation warning. Includes **29 mocked** MedGemma tests | `docs/evidence/test-results/phase7i-ai-service-pytest.txt` |
| Focused Jest (`phase7i-history-summary`, `phase7-history`) | 30 passed | — |
| **Full Jest** (safe subset, sequential) | **35/35 suites, 701/701 tests** | `phase7i-jest-safe.txt` |
| `tsc --noEmit` | 0 errors | `phase7i-typecheck-lint.txt` |
| `npm run lint` | 0 errors; the same 3 pre-existing warnings in untouched files | `phase7i-typecheck-lint.txt` |
| Browser walkthrough (`scratch/phase7i_capture.mjs`, real doctor demo-login) | **7/7 checks PASS**: fallback label shown and no MedGemma label; all sections present; each finding shows a verified quote, document, page and date; human-verification status shown; no recommendation wording; unknown view → 400 | Screenshots `docs/evidence/screenshots/phase7i/P7I-01…03.png` |

**Mocked tests cover:**
- model loading and failure;
- missing Hugging Face access and missing weights (not ready, no paths exposed);
- disabled flag (also proves no `torch` import);
- invalid JSON and incorrect schema, including missing source references and invented confidence;
- fabricated quotes, invalid document IDs, incorrect pages and unsupported dates;
- conflicting conditions (accepted with both quotes);
- historical medications never current;
- missing information not invented;
- fallback operation, with no ungrounded result returned;
- the existing rule-based extraction unchanged (matches the committed Phase 7 fixture).

**Jest covers:** the contract accepting correct fallback and correctly labelled MedGemma results, and rejecting 11 mislabelled or unverified variants (including a generic model posing as MedGemma); doctor-only access (patient, staff and emergency personnel get 403; unauthenticated gets 401); and safe 400 / 503 responses.

**Excluded Jest suites (scope):**
- `supabase-auth-flow`: creates and deletes accounts.
- `outbox-postgres-persistence`: writes outbox rows.

**Process note, not a test failure:** my first attempt to start the Jest run happened in parallel with pytest, and its relative paths failed before any test ran. Jest was rerun alone and passed.

## 7. Existing AI preservation comparison

| Check | Result |
|---|---|
| SHA-256 before and after: `identity.py`, `risk.py`, `confirmation.py` (6B), `risk_inputs.py` (6C), `schemas.py`, `data/demo.json`, the baseline fixture, `lib/ai-demo.ts`, `services/ai/demo-service.ts` | **All UNCHANGED** |
| Not edited this phase: `ai-service/app/history.py` (rule-based extractor), `queue.py` (7C queue), `requirements.txt` | Unchanged |
| Not touched: queue persistence (7H, migration 007), OTP rules, synthetic authorization, Supabase consent/RLS, encryption, Besu, Pinata | Unchanged |
| Database | No migrations; no Docker or database actions |
| Baseline-equality tests (identity and risk outputs for all four demo cases) | Pass, inside the 243 |
| Regenerated fixture `tests/fixtures/phase7-ai-contracts.json` | Earlier keys byte-for-byte as before (the queue and history drift tests pass); only the summary and model-status keys were added |

## 8. Privacy and security limitations

- **Synthetic data only:** the five transcribed Alice documents. No real records, no database or IPFS access from the model path, and no decryption.
- **Local only:** no public Hugging Face inference. The status endpoint exposes no paths or credentials, and nothing is sent to the browser except validated findings.
- **Authorization:** the existing authenticated doctor/admin guard is reused. Consent and RLS are not bypassed. Real encrypted records were not used and would only ever be reachable through the existing authorized backend workflow.
- **Grounding limits:** grounding is lexical. It proves every word of a finding appears in the quoted source line; it can't judge clinical correctness or catch subtle misinterpretation. Doctor verification stays mandatory.
- **Untested prompt:** the prompt has never been run against the real model, so live output quality and JSON reliability are unknown. With the current strict policy, any imperfect live output falls back entirely.

## 9. Remaining blockers

1. **Hardware:** a CUDA GPU (≥ 6 GB VRAM for 4-bit, ≥ 10 GB for BF16), or a CPU machine with ≥ 16 GB free RAM.
2. **Access:** the project owner must accept the Health AI Developer Foundations terms on Hugging Face and run `huggingface-cli login` themselves. Credentials are never stored in the repository.
3. **Isolated environment:** install `ai-service/medgemma/requirements-medgemma.txt` into a separate venv, then download revision `91850547…` to the external cache.
4. **Live validation:** run the existing tests plus a live run on the five synthetic documents, recording inference time, memory and grounding pass rate, before setting `ABEHA_MEDGEMMA_ENABLED=true` anywhere.

## 10. Files changed

**New:**
- `ai-service/app/history_summary.py`
- `ai-service/app/medgemma_adapter.py`
- `ai-service/medgemma/requirements-medgemma.txt`
- `ai-service/medgemma/README.md`
- `ai-service/tests/test_medgemma_summary.py`
- `tests/unit/phase7i-history-summary.test.ts`
- `scratch/phase7i_capture.mjs`
- `docs/evidence/test-results/phase7i-*`
- `docs/evidence/screenshots/phase7i/*`
- this report

**Modified:**
- `ai-service/app/main.py`: two new GET endpoints; adapter configured, not loaded.
- `ai-service/evaluation/phase7_contract_fixtures.py`: adds summary and status keys.
- `tests/fixtures/phase7-ai-contracts.json`: regenerated.
- `lib/emergency-demo.ts`: summary Zod contract.
- `services/emergency/demo-history.ts`: `fetchHistorySummary` and a per-call timeout.
- `app/api/demo/history/route.ts`: `view=summary`.
- `components/emergency/HistoryHighlightsPanel.tsx`: summary UI with model status.

**Git:** nothing staged, committed, pushed, stashed, reset or cleaned (the staged diff is empty). All earlier work is preserved.
