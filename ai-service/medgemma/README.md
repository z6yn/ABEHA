# Optional MedGemma adapter (Phase 7I)

`app/medgemma_adapter.py` can generate history summaries with `google/medgemma-1.5-4b-it` **locally**. It is
**disabled by default** and nothing in it loads at ABEHA startup. Whatever it returns is checked by the strict
grounding validator in `app/history_summary.py`. If MedGemma is disabled, not ready, fails, or returns anything
ungrounded, ABEHA uses the deterministic rule-based extractor and labels the result `rule_based_fallback`.

- **Model:** `google/medgemma-1.5-4b-it`, revision pinned to `91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b`. It is
  gated: you must accept the Health AI Developer Foundations terms on Hugging Face.
- **Inference:** local only. The adapter sets `HF_HUB_OFFLINE=1` and `local_files_only=True` and never downloads
  at runtime. No hosted inference endpoint is used.
- **Weights cache:** outside Git (default `D:/ABEHA_data/hf-cache`).
- **Hardware:** one of the following.
  - A CUDA GPU with ≥ 10 GB VRAM for BF16, or ≥ 6 GB for 4-bit. 4-bit (bitsandbytes) needs CUDA.
  - A CPU-only machine with ≥ 16 GB free RAM, which will be slow.
  - The current development laptop (Intel UHD graphics, 7.7 GB RAM) does **not** meet either.

## Enable on suitable hardware (manual, by the project owner)

1. Accept the model terms on Hugging Face with your own account, then sign in locally. Never commit the token:

   ```bash
   huggingface-cli login
   ```

2. Create a separate environment and install the optional dependencies:

   ```bash
   python -m venv D:/ABEHA_data/.venv-medgemma
   D:/ABEHA_data/.venv-medgemma/Scripts/pip install -r ai-service/medgemma/requirements-medgemma.txt
   ```

3. Download the pinned revision into the cache:

   ```bash
   huggingface-cli download google/medgemma-1.5-4b-it --revision 91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b --cache-dir D:/ABEHA_data/hf-cache
   ```

4. Start the AI service from that environment with these set:
   - `ABEHA_MEDGEMMA_ENABLED=true`
   - `ABEHA_MEDGEMMA_CACHE_DIR=D:/ABEHA_data/hf-cache`
   - `ABEHA_MEDGEMMA_DEVICE=cuda` (only on a CUDA GPU)

5. Check `GET /api/v1/history/model-status`. It reports readiness without exposing paths.

Synthetic fixtures only. Never point this at real patient documents.
