# Project memory

Status and hand-off notes. Update this file at the end of each work session.

## Status (2026-10-21, after the improvements round)

**Improvements round (done, PRs #32 to #39):**

- Mock API: a non-JSON 404 means a request slipped past a restarted service worker; the API client re-attaches the tab (`MOCK_ACTIVATE`) and retries once (#32).
- Requests: residents cancel a New request (#33, new `cancelled` status, `isOpenStatus`/`OPEN_STATUSES`); residents and coordinators reopen within 7 days with a reason (#35, `canStillReopen`, 409 `REOPEN_WINDOW_CLOSED`). The API client keeps the problem `code`, so only `INVALID_TRANSITION` says "It changed since you opened it".
- Errors: route error boundaries (`(workspace)/error.tsx` keeps the shell, `error.tsx`, `global-error.tsx`) all report through `src/lib/report-error.ts` (#34). Next 16 passes `retry`, not `reset`.
- Nav: unread message count on the Messages link, named from its visible content (#36; axe rejects an aria-label that doesn't contain the badge text).
- House rules: `GET /api/rules` and a filterable "Full house rules" card; cited sources link to their section (#37). The assistant is rate limited to 10 questions per person per minute, 429 with `Retry-After` (#38).
- Refactor: workflow dialogs split into `components/workflow/` (#39).
- Undo start (2.5): the "marked in progress" toast has Undo, which calls `POST /requests/:id/undo-start` (permission `request:start`). `canUndoStart()` in `requests/schema.ts` is the shared rule: the latest event must be the same user's `started`, at most `UNDO_START_SECONDS` (60) ago, else 409 `UNDO_WINDOW_CLOSED`. It goes back to Scheduled with a `start_undone` event and isn't in `TRANSITIONS`, so no button is offered for it.
- Repo: `main` is protected by the "protect main" ruleset (PR required, CI checks required). PR titles and merge subjects are sentence case; commit messages stay lowercase.

## Status (2026-10-19, after QA round 1)

**Foundation done:**

- Scaffold, strict TS, ESLint + Prettier, and CI (quality → unit + e2e + storybook, plus CodeQL and disabled Sonar/Black Duck jobs). Dependabot is intentionally off so every commit is authored by a person; dependency updates are done manually through PRs.
- Design tokens (light/dark) and the component library in `src/components/ui` with stories and tests.
- Demo sign-in (seeded people grouped by role), session cookie, `proxy.ts` gating, `permissions.ts`, and the workspace shell (nav, building switcher, user menu with theme, reset and sign out, plus a no-access page).
- MSW mock API: session, buildings, demo reset, and requests list/detail with isolation. The full spec seed is loaded and re-timed to now.
- Docs: CLAUDE.md, TESTING.md, ADRs 0001-0003, and the Claude skills `new-feature` and `qa`.
- Deployed: https://kenn-keyway.vercel.app (Vercel project `keyway`, git-connected, production branch `main`).

**Phase 2, engineer B (done):**

- Messages (stories 3.1-3.5): `/messages` inbox (unread counts, last-message preview) and `/messages/[requestId]`. Optimistic send via an outbox reducer (`features/messages/outbox.ts`): "Sending…", then sent, or "Not sent" + Retry, a toast and the text restored. `?fail=messages` arms a one-shot 500 (`mocks/demo-failures.ts`). 5s polling (paused when hidden), mark-as-read, polite live region. Reusable `MessageThread` and `MessageThreadLink` for the request detail page.
- House rules (4.1-4.3): `features/house-rules/retrieval.ts` (BM25 per house-rules.md, plus one extra guard: the top passage must match at least half the question's terms, so "pay my rent online" doesn't match the laundry rule's "pay"). `/api/assistant` is a real Next route (no MSW handler): it checks the session cookie and `rules:ask`, answers with retrieval, and uses Claude (`claude-sonnet-5-5`, 8s timeout, citations validated) only when `ANTHROPIC_API_KEY` is set, falling back to retrieval on any error. In Vitest, `src/test/assistant-route.ts` routes the endpoint to the handler.
- E2E: `messages.cy.ts` (E2E-4), `house-rules.cy.ts` (E2E-5), `isolation.cy.ts` (E2E-2, API 404s and building switch across requests, threads and rules).

**Phase 2, engineer A (done):**

- Requests (2.1-2.7): resident submit form (E2E-1; photo preview drawn on a canvas, never uploaded), queue with status/urgency/category filters, search and sort kept in the URL (staff default to open requests), overdue badges, and a detail page with timeline, embedded `MessageThread` and only the next valid workflow steps (E2E-3), optimistic with rollback toasts. A coordinator deep link into another covered building switches to it. Endpoints: `POST /requests`, `POST /requests/:id/{triage|assign|schedule|start|resolve}`, `GET /vendors`. Schedule rules (building-local hours) live in `requests/schema.ts`, shared by the form and the API. E2E-2 now also checks the "Request not found" page.
- Manager dashboard (5.1): `GET /api/dashboard` computed by `dashboard/metrics.ts`; KPI tiles and four bar charts, each with a "Show table" toggle.

**QA round 1 (done, PRs #21 and #22):**

- Security: same-origin `?next` only (open redirect), security headers and no `x-powered-by`, the theme script is a plain literal and CodeQL ignores the generated MSW worker (0 open alerts), the Claude module is `server-only` and strips `<`/`>` from questions, malformed JSON returns 422, a corrupt stored db reseeds.
- Behaviour: switching building on a record page no longer reverts (the deep-link auto-switch runs once per request, and the switcher goes to the list page); the dashboard is labelled "All buildings" and hides the switcher; vendors are fetched only for the active building; message send cancels an in-flight poll; workflow steps patch only list fields into list caches; new timeline events record the previous status.
- UI: header fits at 375px, dashboard tables fit at 1280px and scroll in their card on phones, every time is shown in the building's time zone with its abbreviation, seed visit windows stay on whole hours, focus moves to the page h1 after client-side navigation, one `id="main"`, `EmptyState` heading levels, staff wording for "I don't know".
- Tests: handler tests split per handler file, Cypress axe runs in light and dark (serious/critical only), dead code removed (tabs, `api.patch`, unused exports).
- Docs: `PRODUCTION-READINESS.md`, `docs/application-flow.md`, `docs/code-tour.md`.

- Dashboard date range (5.2): `?days=7|14|30` on `GET /api/dashboard` (shared `dashboardQuerySchema`, 422 otherwise), `weekly` became `period` in the contract, `RangePicker` (radio group) keeps the range in the URL via `useDashboardRange`, long ranges label about seven chart ticks.

- Demo mode (ADR 0005): `NEXT_PUBLIC_DEMO_MODE=off` hides the people picker (SSO panel via `NEXT_PUBLIC_SSO_URL` instead) and makes MSW 404 `GET /demo/people` and `POST /session`; on by default, picker badged "Demo accounts · fake data".

- Coordinator reassignment (1.5): `GET /buildings/coverage` and `POST /buildings/:id/coordinator { fromId, toId }`, manager only (`building:assign-coordinator`). `reassignmentConflict()` in `buildings/schema.ts` is the shared rule (409 `NOT_ASSIGNED`, `ALREADY_ASSIGNED`, `LAST_BUILDING`: a coordinator keeps at least one building so they can still sign in). The building's open requests move to the new coordinator; closed ones and existing chats keep the old one. The losing coordinator's session falls back to their first building on the next fetch. UI: `CoordinatorCoverage` card under the dashboard.

- Dashboard CSV export (5.4): every `ChartPanel` has a "Download CSV" icon button (`Download <title> as CSV`) that saves its table rows, client side, so no contract change. `src/lib/csv.ts` builds RFC 4180 CSV (CRLF, quoting, a `'` before formula-like text) and saves it with a UTF-8 BOM; table cells are now `string | number`. Cypress reads the file from `cypress/downloads` (git-ignored).

- Web Vitals: `WebVitals` in the root layout sends LCP, INP and CLS through `src/lib/web-vitals.ts` (same plug-in shape as `reportError`). Paths are reduced to route shapes (`/requests/[id]`), and nothing is sent unless `NEXT_PUBLIC_VITALS_URL` is set.

**Next:**

- The queue already renders as cards below `md` (6.4).
- Hardening: a full Content-Security-Policy with nonces (needs the inline theme script and MSW worker handled), a signed server session, a shared store for the assistant's rate limit, code-splitting MSW out of the production bundle, bundle and Web Vitals budgets, plugging error tracking into `reportError`.

## How to resume

1. `cd ~/dev/personal/keyway && git checkout main && git pull && npm install`
2. Read `CLAUDE.md`, then `docs/spec/user-stories.md` for the next story.
3. `npm run dev`, sign in as a role, and look around. Use `npm run check` before every PR.
4. Use the `new-feature` skill to build and the `qa` skill to review.

## Gotchas

- Chrome stops idle service workers, and the restarted MSW worker forgets the tab. A "Not Found" (capital F) error means a request skipped the mock API and hit Next; `api-client` now re-attaches and retries once.
- Port 3000 may already be taken on this machine by another local server, so e2e uses port 3100 (`npm run start:e2e`).
- Next 16 with `cacheComponents`: keep request-time reads (cookies) out of server components. Workspace pages are client components fed by TanStack Query.
- Don't add a default `title` to root metadata: it would override the per-page "Page · Building · Keyway" `<title>` that `PageHeader` renders.
- The theme script sits in `<body>`, because Cypress injects into `<head>` and a head script causes a hydration mismatch.
- Cache Components keeps visited pages mounted but hidden, so Cypress `findByLabelText` can match a hidden page's field; prefer `findByRole` (it skips hidden elements).
- `msw/browser` is aliased to a stub for server bundles in `next.config.ts`.
- Storybook's `fn()` spies don't type-check against Vitest 5 mocks, so stories don't put `fn()` in `args` that tests override.
