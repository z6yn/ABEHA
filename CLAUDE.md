# ABEHA

Academic prototype for emergency healthcare record access, inspired by ABDM. Optimize for a small, secure, working demo; do not imply production or real healthcare/government integration.

## Always follow

- Use synthetic data only. Never use real patient, Aadhaar, or ABHA data.
- AI provides explainable decision support, never diagnosis or treatment.
- Encrypt medical files before IPFS. Keep raw records off-chain; use blockchain for audit events and references/hashes.
- Emergency access is role-restricted, authorized, temporary, auditable, and expirable.
- Keep secrets server-side and out of git. Preserve the existing architecture; avoid unrelated edits and needless dependencies.

## Work efficiently

Use the task description and relevant code as the starting context. Read only the references needed for the requested change; do not load all project docs. Keep the change scoped, validate it with relevant checks, and report what you actually ran.

## Reference map

- `PRODUCT_SPEC.md`: scope, users, and requirements
- `ARCHITECTURE.md`: service boundaries and data placement
- `DEMO_SCENARIO.md`: priority end-to-end demo
- `CURRENT_IMPLEMENTATION_STATUS.md` and relevant `docs/` report: current state
- `docs/AI_WORKFLOW.md`: prompt patterns and context-saving practices

For full repository instructions, see `AGENTS.md`. Open it when you need detailed workflow or security guidance.
