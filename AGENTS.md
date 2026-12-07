<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

<!-- BEGIN:pedicule-project -->

## Pedicule

Build on this existing Next.js, shadcn, Drizzle and Neon starter. Phase 1 implementation is authorized. Keep dependency changes tied to that implementation.

Product decisions and build order are in `docs/project-setup.md`. Read that file before implementing auth, onboarding, monitoring, connections or the SEO agent.

### Database changes

Follow the owner's Nura conventions: application code lives in `src/`; the shared Neon/Drizzle client is `src/db/client.ts`, table definitions are `src/db/schema.ts`, and migration files live in `src/db/migrations/`. Read `process.env.DATABASE_URL` directly with a missing-variable check. The root Drizzle config loads Next.js environment files using `@next/env`. Do not add URL rewriting, alternate connection variables or a custom configuration layer without a concrete requirement.

For an authorized schema change, generate and review versioned migration SQL when needed. Run these commands in the owner's required order, stopping if the first command fails:

```sh
npx drizzle-kit migrate
npx drizzle-kit push
```

Use the configured Neon target. Skill or documentation changes do not require database commands. Keep database credentials in ignored environment files.

### Auth and onboarding

Use Better Auth with Google for app sign-in. During the first onboarding, prompt for separate Composio connections to Search Console, Google Analytics and GitHub, then select the properties and website repository. The Google reporting connection may use the same Google account as sign-in. Verify resource access before marking a connection ready. Persist onboarding so interrupted OAuth flows can resume.

Use one owner workspace per account initially. Keep each owner's connected accounts, selected resources, projects and jobs isolated. Repository access permits preparation of reviewable work; publication follows the owner's approval of the concrete change.

### Agent skills

Project-local developer skills live in `.agents/skills/`; source revisions, hashes and local adaptations are recorded in `.agents/skill-sources.json`. Use the design references through `docs/project-setup.md`, retaining the server-backed Next.js application and existing shadcn components. Select one leading design workflow per task.

Matt Pocock's colliding names are `matt-tdd` and `matt-teach`; Pstack retains `tdd` and `teach`. Explicit-invocation skills stay explicit. Resolve required models and tools against the active harness when invoking a skill. These developer skills are separate from the customer-facing SEO agent's versioned runtime instructions.

Issue tracker: GitHub Issues in `karthiknadar1204/pedicule`; see `docs/agents/issue-tracker.md`. Triage vocabulary is in `docs/agents/triage-labels.md`. Domain documentation uses one root glossary and `docs/adr/`; see `docs/agents/domain.md`.

<!-- END:pedicule-project -->
