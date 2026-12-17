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


## E. New lifecycle APIs
- Edit church profile fields; verify Church_ID and historical references do not change.
- Deactivate a church; verify its Small Admin assignment no longer authorizes access.
- Reactivate the church; verify a still-valid assignment works again.
- Edit member name/email/phone/consent; verify duplicate email is rejected.
- Deactivate a member; verify sign-in is rejected even if assignment rows remain active.
- Reactivate a member and verify valid assignments work again.
- Edit an active Small Admin assignment; verify date range and overlap checks.
- Verify revoked assignments cannot be edited.
- Edit quote/event/announcement as Main Admin; verify before/after audit entries.
- Verify pending quote/event records must be processed by Approvals before edit/status changes.
- Verify announcement status changes do not send email, SMS or push messages.

## F. Event registration workflows
- Register an active church member for a published event with open registration.
- Reject duplicate non-cancelled registration for the same member/event.
- Reject registration for a member who is not actively linked to the event's church.
- Verify capacity places additional registrations on Waitlist.
- Verify registration manager cannot move a waitlisted row to Registered/Going when capacity is full.
- Verify cancelled and waitlisted registrations cannot check in.
- Verify repeated check-in is rejected.
- Verify Events-only Small Admin can manage registrations only for event church/function assignments.
- Verify Attendance-only and Quotes-only Small Admins cannot call registration/check-in endpoints.

## G. Development deployment safety
- Confirm development Code.gs DB_ID is exactly the owner-authorized 2027 Admin spreadsheet ID.
- Confirm the intended 2027 secondary Apps Script project is the one receiving the new source, and record the current deployed version before publishing.
- Confirm the GitHub Pages frontend and Apps Script backend are updated as a coordinated release; do not change the live frontend before the backend version is ready.
