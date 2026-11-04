# Project guidance

- Read `README.md`, `docs/architecture.md` and the relevant usage document before changes.
- Keep Python pipeline logic in `src/videoremake`, CLI orchestration in `scripts`, and drawing/motion logic in `remotion/src`.
- Real model runs, cached example reconstruction, fixture tests and editorial production are distinct. Never present one as another.
- Preserve original videos and model outputs. Use new directories for different inputs/configurations and separately edited storyboards.
- The current requested production direction is 2D science cartoon animation. The Newton composition is a specific six-chapter example, not a generic animation engine.
- Do not commit weights, media runs, virtual environments, credentials, server identities or `.local` records. Public examples must use portable paths.
- GPU scheduling defaults to 120-second polling and at least 120 seconds of observed idle grace, followed by a locked recheck. Shared runs require task-specific authorization. Never interrupt other users or change active worker code.
- Check Python with Ruff and pytest; check Remotion with Prettier, its tests and TypeScript. For visual changes, render representative frames and inspect an actual animation segment.
- Keep README, interfaces, example instructions and validation records aligned with code. Private local history is not publication documentation.
