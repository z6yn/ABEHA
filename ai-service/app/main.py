import re
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .history import REFERENCE_PATTERN, HistoryHighlights, PatientSummary, extract_history, list_patients, load_history
from .history_summary import HistorySummary, summarize
from .medgemma_adapter import MedGemmaAdapter
from .identity import load_patients, match_identity
from .queue import QueueResponse, build_queue, load_queue
from .risk import assess_risk, train_model, validate_model
from .schemas import IdentityRequest, IdentityResponse, RiskRequest, RiskResponse

MAX_BODY_BYTES = 4096


def failure(status, code, message):
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}},
                        headers={"Cache-Control": "no-store"})


def create_app(model_factory=train_model, patient_loader=load_patients, queue_loader=load_queue,
               history_loader=load_history, medgemma_factory=MedGemmaAdapter):
    @asynccontextmanager
    async def lifespan(app):
        app.state.patients = None
        app.state.model = None
        try:
            app.state.patients = patient_loader()
        except Exception:
            pass  # Health marks unavailable; never expose dataset paths or exception contents.
        try:
            app.state.model = model_factory()
            validate_model(app.state.model)
        except Exception:
            app.state.model = None  # No silent rule-based fallback or false healthy status.
        app.state.queue = None
        app.state.history = None
        try:
            app.state.queue = queue_loader()
        except Exception:
            pass
        try:
            app.state.history = history_loader()
        except Exception:
            pass
        # Reads configuration only; the model is never loaded at startup.
        app.state.medgemma = medgemma_factory()
        yield

    app = FastAPI(title="ABEHA Synthetic AI MVP", version="0.1.0", lifespan=lifespan)

    @app.middleware("http")
    async def bounded_body(request: Request, call_next):
        if request.method == "POST":
            body = bytearray()
            async for chunk in request.stream():
                body.extend(chunk)
                if len(body) > MAX_BODY_BYTES:
                    return failure(413, "BODY_TOO_LARGE", "Maximum request size is 4096 bytes")
            # Reuse the bounded body for FastAPI validation, including chunked requests.
            request._body = bytes(body)
        try:
            response = await call_next(request)
            response.headers["Cache-Control"] = "no-store"
            return response
        except Exception:
            return failure(500, "INTERNAL_ERROR", "AI processing failed; no access was authorized")

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request, exc):
        # Pydantic's default error contains submitted input; deliberately omit it.
        return failure(422, "INVALID_INPUT", "Invalid synthetic input; check the documented fields and limits")

    @app.get("/health")
    def health():
        ready = app.state.model is not None and bool(app.state.patients)
        return JSONResponse(status_code=200 if ready else 503, content={
            "status": "ready" if ready else "unavailable", "synthetic_only": True,
            "identity_ready": bool(app.state.patients), "risk_ready": app.state.model is not None})

    @app.post("/api/v1/identity/match", response_model=IdentityResponse,
              description="Ranks synthetic candidates by similarity (not probability) and separately assesses "
                          "whether a strong identifier supports the top candidate. Results are never identity "
                          "verification or authorization; a human must review them before any consequential action.")
    def identity(query: IdentityRequest):
        if not app.state.patients:
            return failure(503, "DATASET_UNAVAILABLE", "Synthetic identity dataset is unavailable")
        return match_identity(query, app.state.patients)

    @app.post("/api/v1/risk/assess", response_model=RiskResponse,
              description="Synthetic-model priority score (not a diagnosis or probability) with a separate "
                          "input_assessment of input suitability. Optional heart_rate_context is reported, never "
                          "imputed, and not used in the score. Human clinical assessment is always required.")
    def risk(query: RiskRequest):
        if app.state.model is None:
            return failure(503, "MODEL_UNAVAILABLE", "Synthetic risk model is unavailable")
        try:
            return assess_risk(query, app.state.model)
        except Exception:
            return failure(503, "MODEL_UNAVAILABLE", "Synthetic risk model could not produce a result")

    @app.get("/api/v1/queue/synthetic", response_model=QueueResponse,
             description="Synthetic ED arrivals scored by the unchanged risk model and ordered by synthetic score "
                         "(highest first). An experimental suggestion only: not ESI, not clinically validated; "
                         "clinician decisions are kept outside this service and are never overwritten.")
    def queue():
        if app.state.model is None or not app.state.queue:
            return failure(503, "QUEUE_UNAVAILABLE", "Synthetic queue is unavailable")
        return build_queue(app.state.queue, app.state.model)

    @app.get("/api/v1/history", response_model=list[PatientSummary])
    def history_patients():
        if not app.state.history:
            return failure(503, "HISTORY_UNAVAILABLE", "Synthetic history dataset is unavailable")
        return list_patients(app.state.history)

    @app.get("/api/v1/history/{reference}", response_model=HistoryHighlights,
             description="Deterministic, source-linked extraction of historical highlights from synthetic documents. "
                         "Not an LLM; historical and unverified until a doctor verifies; no recommendations.")
    def history(reference: str):
        if not app.state.history:
            return failure(503, "HISTORY_UNAVAILABLE", "Synthetic history dataset is unavailable")
        if not re.fullmatch(REFERENCE_PATTERN, reference) or reference not in app.state.history:
            return failure(404, "NOT_FOUND", "Unknown synthetic history reference")
        return extract_history(app.state.history[reference])

    @app.get("/api/v1/history-model/status",
             description="Optional MedGemma adapter status (no paths or credentials). Disabled by default.")
    def history_model_status():
        s = app.state.medgemma.status()
        return {"model_id": s.model_id, "revision": s.revision, "enabled": s.enabled, "ready": s.ready,
                "inference_mode": s.inference_mode, "reason": s.reason, "local_only": True}

    @app.get("/api/v1/history/{reference}/summary", response_model=HistorySummary,
             description="Source-grounded history summary: MedGemma only if enabled, healthy and fully grounded; "
                         "otherwise the deterministic extractor, labelled rule_based_fallback. Historical only; "
                         "doctor verification required; no recommendations.")
    def history_summary(reference: str):
        if not app.state.history:
            return failure(503, "HISTORY_UNAVAILABLE", "Synthetic history dataset is unavailable")
        if not re.fullmatch(REFERENCE_PATTERN, reference) or reference not in app.state.history:
            return failure(404, "NOT_FOUND", "Unknown synthetic history reference")
        return summarize(app.state.history[reference], app.state.medgemma)

    return app


app = create_app()
