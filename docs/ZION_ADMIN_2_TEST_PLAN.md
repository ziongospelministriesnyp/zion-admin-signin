# Zion Admin 2.0 — Regression Test Plan

Run these tests only on a non-production copy of the spreadsheet and an Apps Script test deployment. Do not point a development deployment at the live database.

## A. Authentication and authorization
- Main Admin signs in and sees platform-wide administration.
- Unregistered Google account is denied.
- Inactive member account is denied.
- Small Admin with no active assignments is denied.
- Assignment outside its start/end date is denied.
- Revoked assignment is denied immediately after cache/session refresh.
- An Attendance-only Small Admin cannot retrieve Quotes or Events.
- A Quotes-only Small Admin cannot retrieve Attendance rosters or Events.
- An Events-only Small Admin cannot retrieve Attendance rosters or Quotes.
- A Small Admin with Attendance on Church A and Quotes on Church B cannot cross those exact church/function pairs.
- Main Admin-only actions reject Small Admin calls even when invoked directly, bypassing the UI.

## B. Data integrity and write behavior
- Duplicate member email is rejected.
- Duplicate active member/church assignment is rejected.
- Overlapping duplicate Small Admin assignment is rejected.
- End date earlier than start date is rejected.
- Attendance cannot be marked for an inactive/non-member record.
- Duplicate attendance rows in one request are rejected or safely deduplicated.
- Two concurrent requests cannot create duplicate assignments, attendance marks, or approvals.
- Every successful create/update/revoke/review is audit logged.
- Failed writes do not leave a partially updated workflow without an audit/recovery path.

## C. Frontend regression
- Sign-in bridge handshake completes.
- Dashboard loads for Main Admin and each Small Admin function.
- Church names appear in place of raw Church IDs in general tables.
- Attendance categories show All, Services, Church and Events; church filter and search work.
- Reports & Insights is visible only to Main Admin.
- Report zeros display as 0, not a dash.
- Church-wise report values reconcile with source attendance sessions and marks.
- Mobile layout remains usable.
- Existing create, mark, close, approve and revoke workflows remain functional.

## D. Deployment gate
Do not merge or deploy to production until:
1. All security tests pass with separate Google accounts.
2. Apps Script backend and HTML bridge action names match.
3. Test database schema is verified.
4. Main Admin and Small Admin smoke tests pass.
5. A rollback copy of the current Code.gs, manifest, frontend and spreadsheet exists.

## Notes on report semantics
- Attendance marks count member-session records, not unique people.
- Church report attendance totals include saved marks only.
- Event and quote totals include all statuses unless the report label states otherwise.
