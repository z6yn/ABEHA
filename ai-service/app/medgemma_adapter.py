"""Phase 7I: OPTIONAL, isolated MedGemma adapter for history summaries — LOCAL inference only.

Disabled by default. Never loaded at ABEHA startup and never imports torch/transformers unless enabled AND the
pinned weights are already present in the local cache (outside Git). Downloads are never attempted at runtime
(HF_HUB_OFFLINE / local_files_only). No remote inference endpoint is used. Paths and credentials are never
returned to callers. Dependencies live in ai-service/medgemma/requirements-medgemma.txt, NOT the service's
requirements.txt. Prompts contain only the synthetic fixture lines and are never logged.

Configuration (server-side environment):
  ABEHA_MEDGEMMA_ENABLED   "true" to enable (default: disabled)
  ABEHA_MEDGEMMA_CACHE_DIR default D:/ABEHA_data/hf-cache (Hugging Face cache directory)
  ABEHA_MEDGEMMA_DEVICE    "cpu" (default) or "cuda"
"""
import importlib.util
import json
import os
from dataclasses import dataclass
from pathlib import Path

MODEL_ID = "google/medgemma-1.5-4b-it"
MODEL_REVISION = "91850547d9f0b2fdd21aa7c5f4f3d1a8a52c243b"  # pinned commit (HF model metadata, 9 Nov 2026)
DEFAULT_CACHE_DIR = "D:/ABEHA_data/hf-cache"
MAX_NEW_TOKENS = 1536


@dataclass(frozen=True)
class AdapterStatus:
    enabled: bool
    ready: bool
    model_id: str
    revision: str
    inference_mode: str
    reason: str  # short, path-free explanation for operators/UI


def _weights_present(cache_dir: Path) -> bool:
    """True only if the pinned revision snapshot (config + both safetensors shards) is already cached locally."""
    snapshot = cache_dir / "models--google--medgemma-1.5-4b-it" / "snapshots" / MODEL_REVISION
    needed = ["config.json", "model-00001-of-00002.safetensors", "model-00002-of-00002.safetensors", "tokenizer.json"]
    return all((snapshot / name).exists() for name in needed)


class MedGemmaAdapter:
    def __init__(self, env=None):
        env = os.environ if env is None else env
        self.enabled = env.get("ABEHA_MEDGEMMA_ENABLED", "").lower() == "true"
        self.cache_dir = Path(env.get("ABEHA_MEDGEMMA_CACHE_DIR", DEFAULT_CACHE_DIR))
        self.device = "cuda" if env.get("ABEHA_MEDGEMMA_DEVICE") == "cuda" else "cpu"
        self._pipeline = None

    def status(self) -> AdapterStatus:
        mode = f"local_transformers_{self.device}"
        if not self.enabled:
            return AdapterStatus(False, False, MODEL_ID, MODEL_REVISION, mode, "MedGemma is disabled (default)")
        if importlib.util.find_spec("torch") is None or importlib.util.find_spec("transformers") is None:
            return AdapterStatus(True, False, MODEL_ID, MODEL_REVISION, mode, "Isolated MedGemma dependencies are not installed")
        if not _weights_present(self.cache_dir):
            return AdapterStatus(True, False, MODEL_ID, MODEL_REVISION, mode,
                                 "Pinned MedGemma weights are not in the local cache (gated model; access not configured)")
        return AdapterStatus(True, True, MODEL_ID, MODEL_REVISION, mode, "Ready for local inference")

    def _load(self):
        if self._pipeline is None:
            os.environ["HF_HUB_OFFLINE"] = "1"  # never download at runtime
            import torch  # noqa: PLC0415 — deliberately lazy
            from transformers import pipeline  # noqa: PLC0415
            self._pipeline = pipeline("image-text-to-text", model=MODEL_ID, revision=MODEL_REVISION,
                                      model_kwargs={"cache_dir": str(self.cache_dir), "local_files_only": True},
                                      torch_dtype=torch.bfloat16, device=self.device)
        return self._pipeline

    def generate(self, patient) -> str:
        """Returns the model's raw text (expected: one JSON object). Caller validates and grounds it."""
        pipe = self._load()
        messages = [{"role": "system", "content": [{"type": "text", "text": SYSTEM_PROMPT}]},
                    {"role": "user", "content": [{"type": "text", "text": build_prompt(patient)}]}]
        out = pipe(text=messages, max_new_tokens=MAX_NEW_TOKENS, do_sample=False)
        return out[0]["generated_text"][-1]["content"]


SYSTEM_PROMPT = (
    "You extract medical HISTORY from the provided synthetic documents for a doctor to verify. Return ONE JSON object "
    "and nothing else. Every finding must copy an exact quote from the cited document line, with that document's "
    "source_id, doc_id, page and date. Use status 'historical' for anything documented in the past, 'unknown' if "
    "unclear, 'conflicting' if documents disagree. Never use 'current_verified'. Never invent values, medications, "
    "diagnoses, allergies or dates. List missing_information only from the allowed categories when truly absent. "
    "Do not give treatment advice. Do not give confidence percentages.")


def build_prompt(patient) -> str:
    from .history import MISSING_CHECKS  # noqa: PLC0415
    docs = [{"source_id": s["source_id"], "doc_id": s["doc_id"], "page": s["page"], "date": s["date"],
             "title": s["title"], "lines": s["lines"]} for s in patient["sources"]]
    schema_hint = {
        "document_summary": [{"source_id": "SRC-01", "key_points": ["<finding>"]}],
        "historical_conditions": ["<finding>"], "medication_history": ["<finding>"], "allergies": ["<finding>"],
        "important_findings": ["<finding>"], "missing_information": list(MISSING_CHECKS),
        "conflicting_information": [{"description": "...", "quotes": ["<finding>", "<finding>"]}],
        "<finding>": {"finding": "...", "detail": "...", "status": "historical|unknown|conflicting", "source_id": "SRC-01",
                      "source_doc_id": "...", "source_page": 1, "document_date": "YYYY-MM-DD", "quote": "exact text"},
    }
    return "SCHEMA:\n" + json.dumps(schema_hint) + "\nDOCUMENTS:\n" + json.dumps(docs, ensure_ascii=False)
