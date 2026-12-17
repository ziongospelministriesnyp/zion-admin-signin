# Zion Admin 2.0 — Apps Script setup

This folder contains the complete Apps Script backend and manifest for the Zion Admin 2.0 development branch.

## Authorized database

The owner has explicitly authorized this development branch to use the existing 2027 Zion Multi-Church Admin secondary spreadsheet:

`1TUxbcFAeRccCLh4-xlMy5rEVtokf_KZZ4GJMn6UZ4aI`

The project is currently not running with admins assigned. This branch is therefore prepared to use that database when the new backend is installed and deployed.

## Install the development backend

1. Open the separate Apps Script project used for the Zion Admin secondary backend.
2. Save a copy of its current `Code.gs` and manifest for rollback.
3. Replace `Code.gs` with this branch's complete `Code.gs`.
4. Confirm the `DB_ID` constant matches the authorized spreadsheet ID above.
5. Replace the manifest with this folder's `appsscript.json` only if the existing manifest needs to match the included V8 configuration.
6. Run `setupCheck()` and confirm the spreadsheet title, exact spreadsheet ID, and `missingTabs: []`.
7. Deploy a new Web App version, keeping the intended execution and access settings.

## Important deployment boundary

The GitHub Pages production frontend currently calls the existing Apps Script Web App URL. The new backend source is committed in the development branch, but it has **not** been installed into Apps Script or deployed. Do not merge/publish the new frontend until the backend is installed, deployed, and the bridge is tested.

If you install this source in the intended 2027 Apps Script project and deploy a new version, it will read/write the authorized 2027 secondary spreadsheet. No other Zion Main Platform database is involved.

## Included improvements

### Write safety
- Script-wide lock around the existing state-changing actions.
- Attendance batch validation, duplicate-member rejection, batch-size limit and batched writes/audit entries.
- Cache invalidation before write validation so duplicate checks are not based on stale cached rows.

### Administration lifecycle
- Edit and deactivate/reactivate churches.
- Edit and deactivate/reactivate members.
- Edit and revoke Small Admin assignments.
- Edit quotes and control their publish/archive state.
- Edit events and control publish/cancel/archive state.
- Edit announcements and control draft/scheduled/cancelled/archive state. These actions do not send messages.
- Event registration, capacity/waitlist checks, registration status changes and check-in.
- Main Admin-only, read-only database diagnostics.

### Security
- Existing Google ID-token validation remains server-side.
- Small Admin authorization remains scoped to exact church/function pairs.
- Main Admin-only operations continue to require `requireMain_`.
- Event registration and check-in require the Events assignment for that exact church.
- Prayer request text remains excluded from the general Admin bootstrap.

## Test plan

Run the role and workflow checks in `docs/ZION_ADMIN_2_TEST_PLAN.md`. Test Main Admin, Attendance-only, Quotes-only and Events-only users, as well as unassigned, inactive, expired and revoked users.

The JavaScript source and frontend have passed static syntax checks. This is not a substitute for running `setupCheck()`, deploying the Web App, and testing real Google accounts and spreadsheet writes.
