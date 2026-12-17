# Zion Admin 2.0 — Backend Review of Supplied Code.gs

Review scope: the Code.gs and appsscript.json pasted by the project owner in this conversation. This is a static code review; no live Apps Script deployment or spreadsheet was modified or tested.

## What is already implemented well
- Google ID tokens are checked server-side, including audience, issuer, verified email, subject and expiry.
- Main Admin is identified from the configured Main Admin email.
- Small Admin assignments are represented as exact church/function pairs.
- Server-side `requireChurchFunction_` checks the exact (Church_ID, Function) pair for writes.
- The general bootstrap excludes Prayer_Requests.
- Small Admin bootstrap data is reduced by assigned function and church.
- Table reads use a short-lived ScriptCache; successful write helpers invalidate the corresponding table cache.
- Create/revoke/attendance/approval actions are audit logged.

## Priority risks to address before production growth

### P0 — Serialize multi-step writes
There is no LockService protection around write workflows. Two simultaneous requests can both pass a duplicate check before either appends the new row. This particularly affects member email uniqueness, overlapping Small Admin assignments and attendance records. Add a script/document lock around each complete write transaction, not just around individual `appendRow` calls.

### P0 — Validate attendance request uniqueness and size
`saveAttendance` accepts an arbitrary records array. Duplicate member IDs in one request can produce repeated records because the existing-record list is read once before the loop. Validate unique member IDs, cap the batch size to the actual eligible roster, reject unknown fields/statuses, and write in a controlled batch.

### P1 — Avoid partial workflows
`createMember` writes the member row and then separately assigns a church membership. If the second operation fails, the member can remain without the intended membership. Similar multi-row operations can partially complete if a later write or audit append fails. Introduce transaction-like validation-first workflows, explicit operation IDs, and recovery-safe audit records.

### P1 — Reduce repeated full-table scans
`readTable_` reads each entire worksheet with `getDataRange().getValues()`. ScriptCache reduces repeated reads briefly, but the first uncached request and bootstrap can still load large tables. Add paginated server queries and bounded report endpoints as tables grow. Do not make the browser download the complete audit log or every registration.

### P1 — Cache verified token metadata carefully
`verifyGoogleIdToken_` calls Google's tokeninfo endpoint on each server action. This adds network latency and consumes external-request quota. Consider caching only a digest-keyed verified identity record for a short period bounded by the token expiry. Never cache or log the raw ID token. Continue to load current member status and assignment scope on each authorization check.

### P2 — Add lifecycle operations
The supplied API creates churches/members/quotes/events/announcements and supports membership transfer, assignment revocation, attendance close and approval decisions. It does not yet provide complete edit/archive/deactivate/history workflows for all these modules. Add explicit update/archive actions with server-side authorization and before/after audit summaries.

### P2 — Add API versioning and error correlation
The bridge currently dispatches a fixed set of action names. Add a versioned API contract, consistent structured error codes, request IDs and bounded diagnostics. Do not expose stack traces, tokens, or private spreadsheet details to the browser.

## Manifest review
The supplied manifest uses V8, Asia/Kolkata, spreadsheet and external-request scopes, executes as the deploying account, and allows anonymous web-app entry. Anonymous entry is not equivalent to anonymous data access here because each data method verifies a Google ID token. Keep all data methods server-authorized; do not rely on the frontend or iframe message checks as the security boundary.

## Safe implementation order
1. Create a separate test spreadsheet and test Apps Script deployment.
2. Implement locks, attendance validation/deduplication and validation-first writes.
3. Add server-side pagination/bounded reports.
4. Add lifecycle operations and matching UI.
5. Test Main Admin, Attendance-only, Quotes-only, Events-only, expired/revoked, inactive and unassigned users.
6. Only then publish a new production Apps Script deployment.

## Explicitly not changed
This review did not change the live Apps Script project, manifest, production spreadsheet, OAuth client, deployment, or Main branch.
