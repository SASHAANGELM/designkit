# Agent instructions — framework repository

Read README.md, docs/PRD.md, and docs/TECHNICAL_DESIGN.md before coding. Read docs/MOTION.md before changing animation, playback, or video. Track implementation work and verification gates in the [Designkit Linear project](https://linear.app/plutform/project/designkit-687a18389d96).

- Implement and verify one slice at a time. Keep the main branch runnable after each slice.
- Code is source of truth. Studio is optional and read-only regarding source. No cloud, accounts, telemetry, external AI services, or proprietary runtime. Motion and video are authored in code and rendered locally. Studio plays them and does not edit them.
- Use TypeScript strict mode, standard React DOM/CSS and one shared render path. Avoid custom rendering engines, duplicate React installations, unnecessary abstractions and dependencies.
- Prefer simple typed APIs, clear diagnostics, deterministic defaults and cross-platform paths. Never silently overwrite user files or publish packages.
- Animate Studio canvas movement and zoom by default through the shared transition, including page navigation and fitting. Apply the initial fit immediately, keep direct drag and wheel gestures responsive, and respect reduced motion.
- Treat design repositories as trusted executable code; validate export paths and local endpoint inputs. Do not disable browser sandbox by default.
- Check actual dependency versions/licenses and official API docs before using them. Lock dependencies. Do not claim unsupported features or test results.
- Write unit/integration tests alongside each slice. Run build/typecheck/tests and real export smoke tests; inspect generated sample images when tools allow it. Record commands, results and blockers.
- Document deviations in docs/DECISIONS.md with rationale and implications. Ask before changing core product constraints; use reasonable defaults for minor choices.
- At each milestone, report completed requirements, changed files, tests run, known limitations and next step. Do not publish or deploy without explicit approval.
