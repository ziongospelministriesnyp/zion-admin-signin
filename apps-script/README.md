# Zion Admin 2.0 — Apps Script test deployment

This folder contains the complete Apps Script backend and manifest for the Zion Admin 2.0 development branch.

## Important: do not connect this branch to the live database

The development `Code.gs` intentionally uses:

```js
const DB_ID = 'REPLACE_WITH_TEST_SPREADSHEET_ID';
```

Before running `setupCheck()`, create a separate test copy of the Zion Multi-Church Admin spreadsheet:

1. Open the current Admin spreadsheet.
2. Use **File → Make a copy** and name it `Zion Multi-Church Admin — TEST`.
3. Keep sharing restricted to the Main Admin and trusted testers.
4. Copy the new spreadsheet ID from its URL.
5. In the development Apps Script `Code.gs`, replace only the placeholder DB_ID with the copied TEST spreadsheet ID.
6. Confirm `setupCheck()` reports the copied spreadsheet ID and `missingTabs: []`.

Do not use the live spreadsheet ID in this development deployment.

## Create the test Apps Script project

1. Create a separate Apps Script project named `Zion Admin 2.0 — TEST`.
2. Replace its `Code.gs` with this folder's complete `Code.gs`.
3. Replace its manifest with `appsscript.json`.
4. Set the test spreadsheet ID as described above.
5. Run `setupCheck()` and authorize the scopes.
6. Deploy only as a test Web App; do not change the production deployment.

The existing GitHub Pages frontend points to the current production Apps Script bridge URL. Do not merge or publish the new frontend until its bridge URL is configured for the test deployment and all role tests pass.

## What changed in this milestone

### Write safety
- All existing state-changing handlers are wrapped in a script-wide lock.
- The lock is held across validation, data writes and audit writes.
- Write operations invalidate short-lived table caches before checking for duplicates.
- Attendance saves reject duplicate member IDs in one request, reject invalid statuses and oversized batches, validate active church membership and write new marks/audit records in batches.

### Lifecycle APIs
- Edit church details and activate/deactivate a church.
- Edit member contact/profile details and activate/deactivate a member.
- Edit an active Small Admin assignment's church, function and date range.
- Edit quotes and publish/archive them.
- Edit events and publish/cancel/archive them.
- Edit announcements and schedule/cancel/archive their status. This does not send messages.
- Register an active member for a published event, change registration state and check in an attendee.
- Read-only Main Admin diagnostics return table row counts and basic configuration.

### Security rules
- Main Admin-only lifecycle operations continue to call `requireMain_`.
- Event registration and check-in require the exact Events function assignment for the event's church.
- Existing Small Admin bootstrap scoping and server-side Google ID-token verification remain in place.
- No prayer-request text is exposed through the general Admin bootstrap.
- No integration with Zion Main Platform is added.

## Required tests before production

Use separate Google accounts and the TEST spreadsheet. Follow `docs/ZION_ADMIN_2_TEST_PLAN.md`.

At minimum verify Main Admin, Attendance-only, Quotes-only, Events-only, expired/revoked assignment and unassigned account behavior. Test simultaneous duplicate assignment attempts and duplicate attendance requests.

## Promotion to production

Do not copy this Code.gs or merge the frontend into `main` until tests pass. Production promotion must be a separate reviewed change that intentionally restores the real production spreadsheet ID and updates the production Apps Script deployment.
