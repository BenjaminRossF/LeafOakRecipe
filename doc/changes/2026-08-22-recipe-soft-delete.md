# Recipe Soft Delete Documentation

**Date:** 2026-08-22

## What changed

Documentation now records the recipe lifecycle contract and the frontend
coordination boundary for soft delete and Undo.

- The intended backend contract is that `ACTIVE` owner DELETE conditionally
  transitions to `PENDING_DELETE` and atomically writes `undoUntil` plus a
  numeric epoch-second TTL cleanup-eligibility timestamp. Deployed behavior is
  unverified.
- The intended Owner Undo contract requires `PENDING_DELETE` and
  `undoUntil > now`, then restores `ACTIVE` and clears lifecycle timestamps;
  deployed behavior is unverified.
- PATCH requires owner plus `ACTIVE`; list queries exclude pending records.
- Duplicate DELETE and concurrent state changes are conflicts. Missing and
  cross-user records are intentionally indistinguishable 404s. Mutation calls
  are not automatically retried, except for the existing one-time 401 token
  refresh path in `HttpRecipeApi`.
- Detail flushes and awaits PATCH before DELETE. Route, auth, list, operation,
  and save epochs let feature callers prevent late responses from crossing
  recipe or session boundaries; IDs reconcile list pages, tombstones, and
  restoration events. The coordinator itself does not observe lazy-component
  destruction.
- The eager `ToastOutlet` presents status, pending, success, error, Undo, and
  Dismiss states. The coordinator owns operation/toast orchestration while
  features own local reconciliation and focus.
- Reserved editor/rail geometry, keyboard focus, 44 px controls, live status
  announcements, and reduced-motion behavior are documented for save, delete,
  undo, and dismiss states.

## Current implementation boundary

The Angular application currently binds `RECIPE_API` to `HttpRecipeApi` and
uses the configured development or production `environment.apiUrl`. The former
numeric-ID mock API is explicitly historical; tests use direct token fakes.
The frontend has no API Gateway, Lambda, DynamoDB, CORS, Cognito authorizer, or
TTL deployment definition in this repository.

## Verification blockers

This change does not claim backend or browser readiness. The following evidence
is still required outside this repository:

- API Gateway type, routes, stage, integrations, unauthenticated OPTIONS,
  exact CloudFront origin allowlist, and gateway-error CORS.
- Cognito issuer, audience/client or scopes, identity source, token type, and
  authorizer attachment on every recipe route.
- Lambda ownership derived only from validated `sub`; conditional-write and
  400/404/409 behavior under concurrent requests.
- DynamoDB TTL attribute enablement and epoch-second/expiry behavior.
- IAM permissions, deployed stage URL, frontend build/version mapping, and
  authenticated browser evidence for owner success, 401, cross-user 404,
  expired Undo, concurrency, PATCH race, and timeout reconciliation.

The local checks below validate documentation and the frontend repository only;
they cannot close those deployment or browser blockers.
