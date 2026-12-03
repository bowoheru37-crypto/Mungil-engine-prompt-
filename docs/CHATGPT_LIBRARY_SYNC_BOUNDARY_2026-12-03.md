# ChatGPT Library / GitHub Workspace Synchronization Boundary — 2026-12-03

## Purpose

Record the verified relationship between the ChatGPT Library TypeScript workspace and the separate React/Vite website prompt-generator repository. This note prevents a partial source reconstruction from being mislabeled as a merged release.

## ChatGPT Library source lineage

- RUN33 is the latest full consolidated Library ZIP located in this audit.
- RUN34–RUN42 exist as sequential supplemental source patch archives.
- RUN43 is a reconstructed consolidation from RUN33 plus RUN34–RUN42.
- RUN45 is the latest documented working patch surfaced in Library. It improves session-unique seeded game variation, preserves explicit prompt requirements, and expands curated knowledge retrieval.
- RUN45 reports 412/412 focused tests, strict compilation with the available TypeScript 5.8.3 compiler, and generated HTML script syntax checks.
- RUN45 is not a complete ZIP release. Its production mirrors were unchanged; the locked TypeScript 5.9.3 toolchain, full app build, browser/Playwright tests and physical Android/WebView tests were pending.
- RUN46 exists as a supplemental prompt-parser/knowledge patch archive. Its audit reports 412 focused tests across script, runtime and AssetVault suites; full application build and locked-toolchain validation remain pending.
- RUN45/RUN46 source changes must not be assumed to exist in the React/Vite source tree without an explicit source-level port and tests.

## GitHub website prompt-generator branch

Repository: `bowoheru37-crypto/Mungil-engine-prompt-`

Branch: `feature/foundation-hardening-20261203`

Pull request: #1 — foundation hardening, prompt fidelity, security and mobile loading.

The branch contains a separate React/Vite implementation. Its reported successful GitHub Actions run includes locked dependency installation, production dependency audit, TypeScript validation, engine/prompt tests and production build. The PR description records 57/57 tests on the latest successful run.

## Required separation

The ChatGPT Library RUN45/RUN46 workspace and this React/Vite repository are separate source streams. Do not overwrite one with the other, copy incompatible modules wholesale, or claim Studio/PWA/Android runtime mirrors were synchronized.

## Release gates still open

- Browser Playwright/E2E and interaction regression.
- Server security/penetration tests, including OAuth replay, CSRF, rate limits and payload bounds.
- Full cross-source requirement reconciliation and capability contract checks.
- Real Android/WebView startup, memory, frame pacing, thermal and lifecycle profiling.
- Production 3D renderer, vehicle dynamics, multi-level progression and multiplayer remain outside the verified runtime capability set.

## Backup policy

A GitHub source backup is generated from the exact checked-out branch commit using Git's tracked source archive. It includes a commit manifest and per-file SHA-256 manifest. It is a snapshot of this repository branch only, not a fabricated merge with the separate ChatGPT Library RUN45 workspace.
