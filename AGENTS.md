# AGENTS.md

Repository guidelines for AI coding agents working on `hakoniwa`.

## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues for `niracler/hakoniwa` via `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at repo root). See `docs/agents/domain.md`.

## Positioning & Privacy Boundary

- `hakoniwa` is a personal open-source project for the author's Home Assistant dashboard and read-only public showcase. Keep `hacs.json` minimal for personal custom-repository installs; do not add general-purpose HACS distribution boilerplate.
- Keep **Personal Diorama** layouts, coordinates, private HA domains, and personal photos exclusively in `*.local.ts` and `public/local-assets/` (ignored by `.gitignore` and excluded by `tsconfig.json`). Commit only **Sample Diorama** data.

## Git & PR Conventions

- Use Conventional Commits (`feat(ui): ...`, `fix(scene): ...`, `docs: ...`, `test: ...`).
- Keep every PR self-contained: include only code, scripts, and `GLOSSARY.md` terms introduced in that PR.
- Every PR that introduces or changes visual rendering, layout, or UI styling (such as 3D/2D views or **Hakoniwa Card** visuals) must attach actual rendered screenshots or recordings to the PR description for design review; non-visual PRs include runnable verification output.
- Keep `main` green via Pull Requests (squash or rebase merge only; never push directly to `main`, merge PRs, or publish releases without explicit user approval).
