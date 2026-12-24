# AI-assisted development workflow

Keep `CLAUDE.md` and `AGENTS.md` as short entrypoints. Put durable project facts in the existing reference docs and open them only for tasks that need them. Update the relevant source of truth instead of repeating the same rule in several files.

## Prompt template

```text
Task: [one change]
Relevant area: [file, route, service, or module]
Current behavior: [what happens now]
Expected behavior: [specific acceptance criteria]
Constraints: [security, compatibility, or scope limits]
Validation: [checks to run, or “do not run checks”]
```

If you do not know the exact file, name the feature and ask for a brief repository search before implementation. Avoid asking for broad rewrites such as “fix the whole app.”

## Reduce repeated context

- Start a fresh conversation when switching to a separate feature or investigation; continue the same thread while completing one coherent task.
- Front-load acceptance criteria, constraints, and relevant paths. Link to a reference file instead of pasting its full contents.
- Ask for the smallest change that satisfies the task. Handle independent features in separate tasks.
- Include exact errors, reproduction steps, and the command that produced an error when debugging.
- Ask for a concise handoff: changed files, validation performed, and unresolved issue. Do not ask for a full repository recap unless needed.
- Keep project facts current. Remove stale plans and duplicate instructions rather than adding another long prompt or guide.

## Example

```text
Task: Fix the emergency access expiry check.
Relevant area: `services/emergency/` and its API tests.
Expected behavior: expired grants are denied and the denial is audited.
Constraints: preserve current schema; do not change other emergency flows.
Validation: run the focused emergency authorization tests and type check.
```
