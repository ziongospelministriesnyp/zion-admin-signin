# Zion Admin 2.0 — Development Foundation

## Safety boundary
This branch is isolated from `main`. Do not deploy it until the Apps Script backend and UI have been reviewed together and tested with Main Admin, Attendance-only, Quotes-only, Events-only, and unassigned accounts.

## Product boundary
Zion Admin remains a dedicated administration application. Zion Main Platform is a separate project. The projects may exchange selected data later through authenticated, narrowly scoped APIs. They must not share database credentials or unrestricted spreadsheet access.

## Current known application areas
- Main Admin and Small Admin authentication
- Church and branch records
- Member records and church memberships
- Small Admin assignments
- Attendance sessions and attendance records
- Quotes and events with approval workflow
- Announcement drafts
- Approvals and audit log

## Upgrade sequence

### A — Security and reliability (first)
1. Obtain the exact currently deployed Apps Script `Code.gs` and manifest from the owner project.
2. Verify every public server function authenticates the Google ID token and authorizes the requested action on the server.
3. Enforce assignment scope as exact (church ID, function) pairs; never combine independent church and function lists.
4. Ensure Small Admin bootstrap data contains only fields and rows needed for the assigned function and church.
5. Add lock-protected writes, input validation, duplicate protection, safe error handling, and request/audit correlation.
6. Test revoked, expired, inactive, unassigned, and cross-church access.

### B — Administration workflows
1. Church and branch lifecycle: view, edit, deactivate/archive, and history.
2. Member lifecycle: profile, membership history, transfer, deactivate/reactivate, duplicate review.
3. Small Admin lifecycle: edit scope, expiry, revoke, and assignment history.
4. Attendance: service/church/event filters, church-name labels, roster, correction history, reports.
5. Quotes, events, announcements: edit, publish/unpublish, archive, approval and scheduling states.
6. Event registrations and check-in.
7. Main Admin reports, exports, and audit search.

### C — Operations and integration readiness
1. Health/configuration diagnostics visible only to Main Admin.
2. Backup/restore and retention procedures.
3. Pagination and batched data access; avoid loading entire tables into every browser session.
4. Versioned API boundary for future Zion Main Platform data exchange.
5. Load and security tests before production migration.

## Database principles
- Keep the existing production spreadsheet and its IDs unchanged during development.
- Do not rename or delete existing tabs/columns without a migration plan.
- Add schema changes only through an explicit, repeatable migration.
- Keep prayer-request content excluded from general administration views unless a separate consent-based workflow is designed.
- Keep student exam records owned by Zion Main Platform/Exams; Zion Admin receives only approved summaries when integration is implemented.

## Acceptance criteria
- Main Admin can perform platform-wide administrative operations.
- Small Admin can access only the exact church/function assignments granted.
- An Attendance-only admin cannot read Quotes or Events data, and vice versa.
- Revoked/expired assignments stop working on the next server authorization check.
- Every sensitive write is validated, confirmed, and audit logged.
- Existing production sign-in remains functional.
- No deployment occurs until regression tests pass.

## Current branch status
This is a planning foundation only. It does not change the production app, Apps Script deployment, spreadsheet, or user records.
