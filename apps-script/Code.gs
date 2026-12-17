/**
 * Zion Multi-Church Admin — SECONDARY project only.
 * Development database: set DB_ID to a copied TEST spreadsheet before running setupCheck().
 * Deploy using zion.tech.nyp@gmail.com.
 *
 * Architecture:
 * GitHub Pages -> Apps Script bridge -> Google Sheets
 *
 * Optimizations:
 * - Short-lived ScriptCache for table reads.
 * - Cache invalidation after writes.
 * - Role-based bootstrap loading.
 * - No external paid services.
 *
 * Authentication update:
 * - The GitHub sign-in page submits the Google ID token to doPost().
 * - The token is not placed in the URL fragment or query string.
 */

const DB_ID = '1TUxbcFAeRccCLh4-xlMy5rEVtokf_KZZ4GJMn6UZ4aI'; // Owner-authorized 2027 Zion Admin database.
const APP_NAME = 'Zion Multi-Church Admin';
const CACHE_SECONDS = 15;
const CACHE_PREFIX = 'ZION_ADMIN_TABLE_V2_';
const DEFAULT_SUNDAY_YEAR = 2027;
const DEFAULT_SUNDAY_SESSION_NAME = 'Sunday Worship Service';

const TABLES = {
  Platform_Config: ['Setting_Key','Setting_Value','Description','Updated_At','Updated_By'],
  Churches: ['Church_ID','Church_Name','Branch_Name','Address','City','State','Country','Time_Zone','Date_Format','Status','Created_At','Created_By'],
  Members: ['Member_ID','Full_Name','Email','Phone','Status','Contact_Consent','Created_At','Updated_At'],
  Member_Churches: ['Membership_ID','Member_ID','Church_ID','Ministry_ID','Membership_Status','Effective_From','Effective_To','Assigned_By','Created_At'],
  Ministries: ['Ministry_ID','Church_ID','Ministry_Name','Description','Leader_Member_ID','Status','Created_At'],
  Admin_Assignments: ['Assignment_ID','Member_ID','Church_ID','Role','Function','Start_Date','End_Date','Status','Appointed_By','Created_At'],
  Attendance_Sessions: ['Session_ID','Church_ID','Service_or_Event','Session_Type','Session_Date','Opened_By','Opened_At','Closed_By','Closed_At','Status'],
  Attendance_Records: ['Attendance_ID','Session_ID','Member_ID','Attendance_Status','Absence_Reason','Other_Note','Marked_By','Marked_At','Last_Corrected_By','Correction_Reason','Updated_At'],
  Quotes: ['Quote_ID','Church_ID','Quote_Text','Reference_or_Author','Theme','Language','Publish_Date','Audience','Status','Created_By','Created_At','Reviewed_By','Reviewed_At','Updated_At'],
  Events: ['Event_ID','Church_ID','Event_Title','Description','Start_At','End_At','Venue','Audience','Capacity','Registration_Status','Status','Created_By','Approval_Status','Reviewed_By','Reviewed_At','Created_At'],
  Event_Registrations: ['Registration_ID','Event_ID','Member_ID','RSVP_Status','Check_In_Status','Checked_In_By','Checked_In_At','Registered_At'],
  Announcements: ['Announcement_ID','Church_ID','Title','Message','Audience','Scheduled_At','Status','Created_By','Approved_By','Sent_At','Created_At'],
  Approvals: ['Approval_ID','Item_Type','Item_ID','Church_ID','Submitted_By','Submitted_At','Decision','Reviewed_By','Reviewed_At','Review_Notes'],
  Prayer_Requests: ['Request_ID','Member_ID','Church_ID','Request_Text','Visibility','Consent_To_Share','Status','Submitted_At','Assigned_To','Resolved_At'],
  Audit_Log: ['Log_ID','Actor_ID','Actor_Email','Actor_Role','Action','Entity_Type','Entity_ID','Church_ID','Before_Summary','After_Summary','Timestamp','Request_ID']
};


/* =========================================================
   SETUP CHECK
========================================================= */

function setupCheck() {
  const spreadsheet = db_();
  const missing = Object.keys(TABLES).filter(
    name => !spreadsheet.getSheetByName(name)
  );
  const cfg = getConfig_();

  const result = {
    spreadsheetTitle: spreadsheet.getName(),
    spreadsheetId: DB_ID,
    missingTabs: missing,
    mainAdminEmail: cfg.MAIN_ADMIN_EMAIL || '',
    googleClientIdConfigured: Boolean(
      String(cfg.GOOGLE_CLIENT_ID || '').trim()
    ),
    approvalMode: cfg.APPROVAL_MODE || 'ON',
    timeZone: spreadsheet.getSpreadsheetTimeZone(),
    cacheSeconds: CACHE_SECONDS
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}


/* =========================================================
   GITHUB PAGES BRIDGE
========================================================= */

/**
 * GET is retained for opening/testing the Web App directly.
 * Normal user sign-in should POST the ID token to doPost().
 */
function doGet() {
  return HtmlService.createHtmlOutput(bridgeHtml_(''))
    .setTitle(APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Receives the Google ID token as a standard HTML form POST field.
 * The token is not placed in the URL, browser history, or query string.
 */
function doPost(e) {
  const idToken = e && e.parameter
    ? String(e.parameter.id_token || '')
    : '';

  return HtmlService.createHtmlOutput(bridgeHtml_(idToken))
    .setTitle(APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // Allow the trusted GitHub Pages host to display this bridge in its iframe.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function bridgeHtml_(idToken) {
  // A Google ID token is a compact JWT. JSON encoding makes it a valid JS
  // string literal; escaping '<' prevents accidental HTML/script termination.
  const safeIdToken = JSON.stringify(String(idToken || ''))
    .replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Zion Multi-Church Admin</title>
  <style>
    html,body{
      margin:0;width:100%;height:100%;overflow:hidden;
      font-family:Arial,sans-serif
    }
    iframe{width:100%;height:100%;border:0}
  </style>
</head>
<body>
  <iframe id="zionApp"
    title="Zion Multi-Church Admin"></iframe>

<script>
  const APP_ORIGIN = 'https://ziongospelministriesnyp.github.io';
  const APP_URL = APP_ORIGIN + '/zion-admin-signin/app/';
  const frame = document.getElementById('zionApp');
  const ID_TOKEN = ${safeIdToken};

  let bootstrapLoading = false;
  let bootstrapComplete = false;

  function send(type, payload) {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage(
      Object.assign({type:type}, payload || {}),
      APP_ORIGIN
    );
  }

  function loadBootstrap() {
    if (!ID_TOKEN) {
      send('ZION_AUTH_REQUIRED', {
        message:'Please sign in through the Zion Google sign-in page.'
      });
      return;
    }

    if (bootstrapLoading || bootstrapComplete) return;
    bootstrapLoading = true;

    // Fail visibly if the Apps Script client bridge is unavailable instead
    // of leaving the dashboard on its loading screen forever.
    if (typeof google === 'undefined' ||
        !google.script ||
        !google.script.run) {
      bootstrapLoading = false;
      send('ZION_ERROR', {
        message:'The Apps Script bridge did not initialize. Reload the Zion sign-in page and try again.'
      });
      return;
    }

    try {
      google.script.run
        .withSuccessHandler(function(data) {
          bootstrapLoading = false;
          bootstrapComplete = true;
          send('ZION_BOOTSTRAP', {data:data});
        })
        .withFailureHandler(function(error) {
          bootstrapLoading = false;
          send('ZION_ERROR', {
            message:error && error.message
              ? error.message : String(error)
          });
        })
        .getAdminBootstrap(ID_TOKEN);
    } catch (error) {
      bootstrapLoading = false;
      send('ZION_ERROR', {
        message:error && error.message
          ? error.message : String(error)
      });
    }
  }

  function runAction(message) {
    if (!ID_TOKEN) {
      send('ZION_RESULT', {
        id:message.id,
        ok:false,
        error:'Your sign-in has expired. Please sign in again.'
      });
      return;
    }

    const args = message.args && typeof message.args === 'object'
      ? message.args : {};

    // The dashboard asks the user to review/confirm before sending a write.
    // The backend still performs authorization and confirmation validation.
    const confirmed = true;

    const runner = google.script.run
      .withSuccessHandler(function(data) {
        send('ZION_RESULT', {
          id:message.id,
          ok:true,
          data:data
        });
      })
      .withFailureHandler(function(error) {
        send('ZION_RESULT', {
          id:message.id,
          ok:false,
          error:error && error.message
            ? error.message : String(error)
        });
      });

    switch (message.action) {
      case 'createChurch':
        runner.createChurch(args, confirmed, ID_TOKEN); break;

      case 'updateChurch': runner.updateChurch(args, confirmed, ID_TOKEN); break;
      case 'setChurchStatus': runner.setChurchStatus(args, confirmed, ID_TOKEN); break;
      case 'updateMember': runner.updateMember(args, confirmed, ID_TOKEN); break;
      case 'setMemberStatus': runner.setMemberStatus(args, confirmed, ID_TOKEN); break;
      case 'updateSmallAdminAssignment': runner.updateSmallAdminAssignment(args, confirmed, ID_TOKEN); break;
      case 'updateQuote': runner.updateQuote(args, confirmed, ID_TOKEN); break;
      case 'setQuoteStatus': runner.setQuoteStatus(args, confirmed, ID_TOKEN); break;
      case 'updateEvent': runner.updateEvent(args, confirmed, ID_TOKEN); break;
      case 'setEventStatus': runner.setEventStatus(args, confirmed, ID_TOKEN); break;
      case 'updateAnnouncement': runner.updateAnnouncement(args, confirmed, ID_TOKEN); break;
      case 'setAnnouncementStatus': runner.setAnnouncementStatus(args, confirmed, ID_TOKEN); break;
      case 'registerEventMember': runner.registerEventMember(args, confirmed, ID_TOKEN); break;
      case 'setEventRegistrationStatus': runner.setEventRegistrationStatus(args, confirmed, ID_TOKEN); break;
      case 'checkInEventRegistration': runner.checkInEventRegistration(args, confirmed, ID_TOKEN); break;
      case 'getAdminDiagnostics': runner.getAdminDiagnostics(ID_TOKEN); break;

      case 'createMember':
        runner.createMember(args, confirmed, ID_TOKEN); break;

      case 'assignMemberToChurch':
        runner.assignMemberToChurch(args, confirmed, ID_TOKEN); break;

      case 'transferMember':
        runner.transferMember(args, confirmed, ID_TOKEN); break;

      case 'assignSmallAdmin':
        runner.assignSmallAdmin(args, confirmed, ID_TOKEN); break;

      case 'revokeSmallAdminAssignment':
        runner.revokeSmallAdminAssignment(args, confirmed, ID_TOKEN); break;

      case 'createQuote':
        runner.createQuote(args, confirmed, ID_TOKEN); break;

      case 'createEvent':
        runner.createEvent(args, confirmed, ID_TOKEN); break;

      case 'createAnnouncement':
        runner.createAnnouncement(args, confirmed, ID_TOKEN); break;

      case 'openAttendanceSession':
        runner.openAttendanceSession(args, confirmed, ID_TOKEN); break;

      case 'closeAttendanceSession':
        runner.closeAttendanceSession(args, confirmed, ID_TOKEN); break;

      case 'saveAttendance':
        runner.saveAttendance(args, confirmed, ID_TOKEN); break;

      case 'reviewApproval':
        runner.reviewApproval(args, confirmed, ID_TOKEN); break;

      default:
        send('ZION_RESULT', {
          id:message.id,
          ok:false,
          error:'This action is not permitted by the application bridge.'
        });
    }
  }

  window.addEventListener('message', function(event) {
    if (event.origin !== APP_ORIGIN) return;
    if (event.source !== frame.contentWindow) return;

    const message = event.data || {};

    if (message.type === 'ZION_READY') {
      loadBootstrap();
    }

    if (message.type === 'ZION_CALL') {
      if (typeof message.id !== 'string' ||
          typeof message.action !== 'string') return;

      runAction(message);
    }
  });

  // Attach the load listener before navigating the child iframe. This makes
  // bootstrap independent of the one-shot ZION_READY message and avoids a
  // race where that message could arrive before this bridge was listening.
  frame.addEventListener('load', function() {
    loadBootstrap();
  });

  frame.src = APP_URL;
</script>
</body>
</html>`;
}


/* =========================================================
   PUBLIC CONFIGURATION
========================================================= */

function getPublicConfig() {
  const cfg = getConfig_();

  return {
    appName: APP_NAME,
    googleClientId: String(cfg.GOOGLE_CLIENT_ID || '').trim()
  };
}



/* =========================================================
   DEFAULT SUNDAY ATTENDANCE SCHEDULE — 2027
========================================================= */

function sundayDatesForYear_(year) {
  const date = new Date(Date.UTC(year, 0, 1));
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));

  const dates = [];
  while (date.getUTCFullYear() === year) {
    dates.push(date.toISOString().slice(0, 10));
    date.setUTCDate(date.getUTCDate() + 7);
  }
  return dates;
}

/**
 * Creates one default Sunday worship session for every Sunday in 2027.
 * Existing Service sessions on the same church/date are preserved.
 * Callers must already hold the script write lock.
 */
function ensureDefaultSundaySessionsForChurches_(churches, actor) {
  const activeChurches = (churches || []).filter(church =>
    church && church.Status !== 'Inactive' && church.Church_ID
  );
  if (!activeChurches.length) return 0;

  const sundayDates = sundayDatesForYear_(DEFAULT_SUNDAY_YEAR);
  const today = today_();
  const existingKeys = new Set(
    readTable_('Attendance_Sessions')
      .filter(session => String(session.Session_Type || '') === 'Service')
      .map(session =>
        String(session.Church_ID) + '|' +
        String(session.Session_Date || '').slice(0, 10)
      )
  );

  const createdRows = [];
  const createdByChurch = new Map();
  const createdAt = now_();

  activeChurches.forEach(church => {
    const churchId = String(church.Church_ID);
    let count = 0;

    sundayDates.forEach(sessionDate => {
      const key = churchId + '|' + sessionDate;
      if (existingKeys.has(key)) return;

      const isDue = sessionDate <= today;
      createdRows.push({
        Session_ID: uid_('SES'),
        Church_ID: churchId,
        Service_or_Event: DEFAULT_SUNDAY_SESSION_NAME,
        Session_Type: 'Service',
        Session_Date: sessionDate,
        Opened_By: isDue ? actor.email : '',
        Opened_At: isDue ? createdAt : '',
        Closed_By: '',
        Closed_At: '',
        Status: isDue ? 'Open' : 'Scheduled'
      });

      existingKeys.add(key);
      count++;
    });

    if (count) createdByChurch.set(churchId, count);
  });

  if (!createdRows.length) return 0;

  appendRecords_('Attendance_Sessions', createdRows);

  createdByChurch.forEach((count, churchId) => {
    audit_(
      actor,
      'GENERATE_DEFAULT_SUNDAY_SESSIONS',
      'Attendance_Sessions',
      String(DEFAULT_SUNDAY_YEAR),
      '',
      {
        year: DEFAULT_SUNDAY_YEAR,
        created: count,
        sessionName: DEFAULT_SUNDAY_SESSION_NAME
      },
      churchId
    );
  });

  return createdRows.length;
}

/**
 * Activates scheduled default Sunday sessions on or after their date.
 * Small Admins can activate only churches with an Attendance assignment.
 */
function activateDueSundaySessions_(churchIds, actor) {
  const allowedIds = churchIds
    ? new Set(churchIds.map(String))
    : null;
  const today = today_();
  const rows = readTable_('Attendance_Sessions');
  const activatedByChurch = new Map();

  rows.forEach(session => {
    if (session.Status !== 'Scheduled' ||
        session.Session_Type !== 'Service' ||
        session.Service_or_Event !== DEFAULT_SUNDAY_SESSION_NAME) return;

    const churchId = String(session.Church_ID || '');
    if (allowedIds && !allowedIds.has(churchId)) return;

    const sessionDate = String(session.Session_Date || '').slice(0, 10);
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(sessionDate) ||
        sessionDate > today) return;

    const updated = Object.assign({}, session, {
      Status: 'Open',
      Opened_By: actor.email,
      Opened_At: now_()
    });
    updateRecord_('Attendance_Sessions', 'Session_ID', session.Session_ID, updated);
    activatedByChurch.set(churchId, (activatedByChurch.get(churchId) || 0) + 1);
  });

  activatedByChurch.forEach((count, churchId) => {
    audit_(
      actor,
      'ACTIVATE_DEFAULT_SUNDAY_SESSIONS',
      'Attendance_Sessions',
      String(DEFAULT_SUNDAY_YEAR),
      {status:'Scheduled'},
      {status:'Open', activated:count},
      churchId
    );
  });

  return [...activatedByChurch.values()].reduce((total, count) => total + count, 0);
}

/**
 * Runs on bootstrap. Main Admin prepares every active church; Small Admins
 * prepare only churches for which they have an Attendance assignment.
 */
function prepareDefaultSundayAttendance_(actor) {
  const attendanceChurchIds = actor.isMain
    ? null
    : [...new Set((actor.assignmentScopes || [])
        .filter(scope => scope.functionName === 'Attendance')
        .map(scope => String(scope.churchId)))];

  if (!actor.isMain && !attendanceChurchIds.length) return {created:0, activated:0};

  return withWriteLock_('PREPARE_DEFAULT_SUNDAY_ATTENDANCE', function() {
    const allowed = attendanceChurchIds ? new Set(attendanceChurchIds) : null;
    const churches = readTable_('Churches').filter(church =>
      church.Status !== 'Inactive' &&
      (!allowed || allowed.has(String(church.Church_ID)))
    );

    const created = ensureDefaultSundaySessionsForChurches_(churches, actor);
    const activated = activateDueSundaySessions_(attendanceChurchIds, actor);
    return {created:created, activated:activated};
  });
}

/* =========================================================
   ROLE-BASED DASHBOARD DATA
========================================================= */

function getAdminBootstrap(idToken) {
  const actor = requireActor_(idToken);
  prepareDefaultSundayAttendance_(actor);
  const isMain = actor.isMain;
  const scopes = actor.assignmentScopes || [];

  const churchIds = isMain
    ? null
    : [...new Set(scopes.map(x => x.churchId))];

  const churchIdsFor = function(fn) {
    return isMain
      ? null
      : [...new Set(scopes.filter(x => x.functionName === fn).map(x => x.churchId))];
  };

  const canAttendance = isMain || scopes.some(x => x.functionName === 'Attendance');
  const canQuotes = isMain || scopes.some(x => x.functionName === 'Quotes');
  const canEvents = isMain || scopes.some(x => x.functionName === 'Events');

  const attendanceChurchIds = churchIdsFor('Attendance');
  const quoteChurchIds = churchIdsFor('Quotes');
  const eventChurchIds = churchIdsFor('Events');

  // A Small Admin sees only churches assigned to at least one permitted function.
  const churches = scopeRows_(readTable_('Churches'), 'Church_ID', churchIds);

  // Attendance data is restricted to Attendance assignments, not merely any assigned church.
  const memberships = canAttendance
    ? scopeRows_(readTable_('Member_Churches'), 'Church_ID', attendanceChurchIds)
    : [];

  const memberIds = new Set(memberships.map(x => x.Member_ID));
  let members = [];

  if (isMain) {
    members = readTable_('Members');
  } else if (canAttendance) {
    members = readTable_('Members')
      .filter(x => memberIds.has(x.Member_ID))
      .map(x => ({
        Member_ID: x.Member_ID,
        Full_Name: x.Full_Name,
        Status: x.Status
      }));
  }

  // Ministry and membership details are shown to Small Admins only where Attendance is assigned.
  const ministries = isMain
    ? readTable_('Ministries')
    : canAttendance
      ? scopeRows_(readTable_('Ministries'), 'Church_ID', attendanceChurchIds)
      : [];

  const attendanceSessions = canAttendance
    ? scopeRows_(readTable_('Attendance_Sessions'), 'Church_ID', attendanceChurchIds)
    : [];

  const sessionIds = new Set(attendanceSessions.map(x => x.Session_ID));
  const attendanceRecords = isMain
    ? readTable_('Attendance_Records')
    : canAttendance
      ? readTable_('Attendance_Records').filter(x => sessionIds.has(x.Session_ID))
      : [];

  const quotes = canQuotes
    ? scopeRows_(readTable_('Quotes'), 'Church_ID', quoteChurchIds)
    : [];

  const events = canEvents
    ? scopeRows_(readTable_('Events'), 'Church_ID', eventChurchIds)
    : [];

  let eventRegistrations = [];
  if (isMain) {
    eventRegistrations = readTable_('Event_Registrations');
  } else if (canEvents) {
    const allowedEventIds = new Set(events.map(x => x.Event_ID));
    eventRegistrations = readTable_('Event_Registrations')
      .filter(x => allowedEventIds.has(x.Event_ID));
  }

  const rawAssignments = isMain ? readTable_('Admin_Assignments') : [];
  const memberNameById = isMain
    ? new Map(readTable_('Members').map(x => [x.Member_ID, x.Full_Name]))
    : new Map();
  const churchNameById = new Map(churches.map(x => [x.Church_ID,
    x.Church_Name + (x.Branch_Name ? ' — ' + x.Branch_Name : '')
  ]));
  const assignments = isMain
    ? rawAssignments.map(x => Object.assign({}, x, {
        Member_Name: memberNameById.get(x.Member_ID) || '',
        Church_Name: churchNameById.get(x.Church_ID) || ''
      }))
    : [];

  const announcements = isMain ? readTable_('Announcements') : [];
  const approvals = isMain ? readTable_('Approvals') : [];
  const auditLog = isMain ? readTable_('Audit_Log').slice(-250).reverse() : [];

  return {
    appName: APP_NAME,
    actor: {
      email: actor.email,
      memberId: actor.memberId || '',
      role: isMain ? 'MAIN_ADMIN' : 'SMALL_ADMIN',
      functions: actor.functions,
      churchIds: churchIds || [],
      assignmentScopes: scopes
    },
    summary: {
      churches: churches.filter(x => x.Status !== 'Inactive').length,
      members: members.filter(x => x.Status !== 'Inactive').length,
      upcomingEvents: events.filter(x => x.Status !== 'Cancelled' && isFuture_(x.Start_At)).length,
      pendingApprovals: isMain ? approvals.filter(x => x.Decision === 'Pending').length : 0
    },
    Churches: churches,
    Members: members,
    Member_Churches: memberships,
    Ministries: ministries,
    Admin_Assignments: assignments,
    Attendance_Sessions: attendanceSessions,
    Attendance_Records: attendanceRecords,
    Quotes: quotes,
    Events: events,
    Event_Registrations: eventRegistrations,
    Announcements: announcements,
    Approvals: approvals,
    Audit_Log: auditLog
  };
}


/* =========================================================
   CHURCH MANAGEMENT
========================================================= */

function createChurchUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const name = required_(p.churchName, 'Church name');
  const id = uid_('CH');

  const row = {
    Church_ID: id,
    Church_Name: name,
    Branch_Name: p.branchName || '',
    Address: p.address || '',
    City: p.city || '',
    State: p.state || '',
    Country: p.country || '',
    Time_Zone: p.timeZone || '',
    Date_Format: p.dateFormat || '',
    Status: 'Active',
    Created_At: now_(),
    Created_By: actor.email
  };

  appendRecord_('Churches', row);
  audit_(actor, 'CREATE_CHURCH', 'Churches', id, '', row, id);
  ensureDefaultSundaySessionsForChurches_([row], actor);

  return {ok:true, id:id};
}


/* =========================================================
   MEMBER MANAGEMENT
========================================================= */

function createMemberUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const name = required_(p.fullName, 'Full name');
  const email = required_(p.email, 'Email').toLowerCase();

  if (readTable_('Members').some(
    x => String(x.Email || '').toLowerCase() === email
  )) {
    throw new Error('A member with this email already exists.');
  }

  if (p.churchId && !readTable_('Churches').some(
    x => x.Church_ID === p.churchId && x.Status !== 'Inactive'
  )) {
    throw new Error('The selected church was not found or is inactive.');
  }

  const id = uid_('MEM');

  const row = {
    Member_ID: id,
    Full_Name: name,
    Email: email,
    Phone: p.phone || '',
    Status: 'Active',
    Contact_Consent: p.contactConsent === 'Yes' ? 'Yes' : 'No',
    Created_At: now_(),
    Updated_At: now_()
  };

  appendRecord_('Members', row);
  audit_(actor, 'CREATE_MEMBER', 'Members', id, '', row, '');

  if (p.churchId) {
    assignMemberToChurchUnlocked_({
      memberId: id,
      churchId: p.churchId,
      ministryId: p.ministryId || '',
      effectiveDate: p.effectiveDate || today_()
    }, true, idToken);
  }

  return {ok:true, id:id};
}


function assignMemberToChurchUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const memberId = required_(p.memberId, 'Member');
  const churchId = required_(p.churchId, 'Church');

  if (!readTable_('Members').some(
    x => x.Member_ID === memberId && x.Status !== 'Inactive'
  )) {
    throw new Error('Active member not found.');
  }

  if (!readTable_('Churches').some(
    x => x.Church_ID === churchId && x.Status !== 'Inactive'
  )) {
    throw new Error('Active church not found.');
  }

  const active = readTable_('Member_Churches').filter(
    x => x.Member_ID === memberId &&
         x.Church_ID === churchId &&
         x.Membership_Status === 'Active'
  );

  if (active.length) {
    throw new Error('This member is already active in the selected church.');
  }

  const row = {
    Membership_ID: uid_('MEMCH'),
    Member_ID: memberId,
    Church_ID: churchId,
    Ministry_ID: p.ministryId || '',
    Membership_Status: 'Active',
    Effective_From: p.effectiveDate || today_(),
    Effective_To: '',
    Assigned_By: actor.email,
    Created_At: now_()
  };

  appendRecord_('Member_Churches', row);

  audit_(
    actor,
    'ASSIGN_MEMBER_TO_CHURCH',
    'Member_Churches',
    row.Membership_ID,
    '',
    row,
    churchId
  );

  return {ok:true, id:row.Membership_ID};
}


function transferMemberUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const memberId = required_(p.memberId, 'Member');
  const fromChurch = required_(p.fromChurchId, 'Current church');
  const toChurch = required_(p.toChurchId, 'Target church');

  if (fromChurch === toChurch) {
    throw new Error('The target church must be different from the current church.');
  }

  const effective = p.effectiveDate || today_();
  const rows = readTable_('Member_Churches');

  const old = rows.find(
    x => x.Member_ID === memberId &&
         x.Church_ID === fromChurch &&
         x.Membership_Status === 'Active'
  );

  if (!old) {
    throw new Error('No active membership was found in the selected current church.');
  }

  if (!readTable_('Churches').some(
    x => x.Church_ID === toChurch && x.Status !== 'Inactive'
  )) {
    throw new Error('Target church not found or inactive.');
  }

  if (rows.some(
    x => x.Member_ID === memberId &&
         x.Church_ID === toChurch &&
         x.Membership_Status === 'Active'
  )) {
    throw new Error('The member is already active in the target church.');
  }

  const before = Object.assign({}, old);

  const closed = Object.assign({}, old, {
    Membership_Status: 'Transferred',
    Effective_To: effective
  });

  updateRecord_(
    'Member_Churches',
    'Membership_ID',
    old.Membership_ID,
    closed
  );

  const next = {
    Membership_ID: uid_('MEMCH'),
    Member_ID: memberId,
    Church_ID: toChurch,
    Ministry_ID: p.ministryId || '',
    Membership_Status: 'Active',
    Effective_From: effective,
    Effective_To: '',
    Assigned_By: actor.email,
    Created_At: now_()
  };

  appendRecord_('Member_Churches', next);

  audit_(
    actor,
    'TRANSFER_MEMBER',
    'Member_Churches',
    next.Membership_ID,
    {from:before},
    {to:next},
    toChurch
  );

  return {ok:true, id:next.Membership_ID};
}


/* =========================================================
   SMALL ADMIN MANAGEMENT
========================================================= */

function assignSmallAdminUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const memberId = required_(p.memberId, 'Member');
  const churchId = required_(p.churchId, 'Church');
  const fn = required_(p.functionName, 'Function');

  if (!['Attendance','Quotes','Events'].includes(fn)) {
    throw new Error('Choose Attendance, Quotes, or Events.');
  }

  const member = readTable_('Members').find(x =>
    x.Member_ID === memberId && x.Status !== 'Inactive'
  );
  if (!member) throw new Error('The selected member was not found or is inactive.');

  const church = readTable_('Churches').find(x =>
    x.Church_ID === churchId && x.Status !== 'Inactive'
  );
  if (!church) throw new Error('The selected church was not found or is inactive.');

  const start = dateOnly_(p.startDate || today_(), 'Start date');
  const end = p.endDate ? dateOnly_(p.endDate, 'End date') : '';
  if (end && end < start) {
    throw new Error('End date cannot be earlier than the start date.');
  }

  const duplicate = readTable_('Admin_Assignments').some(x => {
    if (x.Member_ID !== memberId || x.Church_ID !== churchId ||
        x.Function !== fn || x.Role !== 'SMALL_ADMIN' || x.Status !== 'Active') {
      return false;
    }
    const existingStart = x.Start_Date ? String(x.Start_Date).slice(0,10) : '';
    const existingEnd = x.End_Date ? String(x.End_Date).slice(0,10) : '';
    const overlapsNewWindow = (!end || !existingStart || existingStart <= end) &&
      (!existingEnd || existingEnd >= start);
    return overlapsNewWindow;
  });
  if (duplicate) {
    throw new Error('This member already has an active ' + fn + ' assignment for this church. Revoke the old assignment before creating another.');
  }

  const row = {
    Assignment_ID: uid_('ASG'),
    Member_ID: memberId,
    Church_ID: churchId,
    Role: 'SMALL_ADMIN',
    Function: fn,
    Start_Date: start,
    End_Date: end,
    Status: 'Active',
    Appointed_By: actor.email,
    Created_At: now_()
  };

  appendRecord_('Admin_Assignments', row);
  audit_(actor, 'APPOINT_SMALL_ADMIN', 'Admin_Assignments', row.Assignment_ID, '', row, churchId);

  return {ok:true, id:row.Assignment_ID};
}


function revokeSmallAdminAssignmentUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const assignmentId = required_(p.assignmentId, 'Small Admin assignment');
  const assignment = readTable_('Admin_Assignments').find(x =>
    x.Assignment_ID === assignmentId
  );

  if (!assignment) throw new Error('Small Admin assignment was not found.');
  if (assignment.Status !== 'Active') {
    throw new Error('This assignment is already inactive or revoked.');
  }

  const before = Object.assign({}, assignment);
  const after = Object.assign({}, assignment, {
    Status: 'Revoked'
  });

  updateRecord_('Admin_Assignments', 'Assignment_ID', assignmentId, after);
  audit_(actor, 'REVOKE_SMALL_ADMIN', 'Admin_Assignments', assignmentId, before, after, assignment.Church_ID);

  return {ok:true, id:assignmentId, status:'Revoked'};
}


/* =========================================================
   QUOTES
========================================================= */

function createQuoteUnlocked_(p, confirmed, idToken) {
  const actor = requireActor_(idToken);
  requireConfirmation_(confirmed);

  const churchId = required_(p.churchId, 'Church');
  requireChurchFunction_(actor, churchId, 'Quotes');

  const config = getConfig_();

  const pending =
    !actor.isMain &&
    String(config.APPROVAL_MODE || 'ON').toUpperCase() === 'ON';

  const repeatDays = Math.max(
    0,
    Number(config.QUOTE_REPEAT_WINDOW_DAYS || 90)
  );

  const cutoff = new Date(
    Date.now() - repeatDays * 24 * 60 * 60 * 1000
  );

  const normalizedQuote = required_(
    p.quoteText,
    'Quote text'
  ).trim().toLowerCase();

  const repeated = readTable_('Quotes').some(q =>
    q.Church_ID === churchId &&
    String(q.Quote_Text || '').trim().toLowerCase() === normalizedQuote &&
    q.Publish_Date &&
    new Date(q.Publish_Date) >= cutoff &&
    q.Status !== 'Rejected'
  );

  if (repeated) {
    throw new Error(
      'This church has already used the same quote within the configured repeat window.'
    );
  }

  const id = uid_('QUO');

  const row = {
    Quote_ID: id,
    Church_ID: churchId,
    Quote_Text: required_(p.quoteText, 'Quote text'),
    Reference_or_Author: required_(p.reference, 'Reference or author'),
    Theme: p.theme || '',
    Language: required_(p.language, 'Language'),
    Publish_Date: required_(p.publishDate, 'Publish date'),
    Audience: p.audience || 'Church',
    Status: pending ? 'Pending' : 'Scheduled',
    Created_By: actor.email,
    Created_At: now_(),
    Reviewed_By: actor.isMain ? actor.email : '',
    Reviewed_At: actor.isMain ? now_() : '',
    Updated_At: now_()
  };

  appendRecord_('Quotes', row);

  if (pending) {
    appendRecord_('Approvals', {
      Approval_ID: uid_('APR'),
      Item_Type: 'Quote',
      Item_ID: id,
      Church_ID: churchId,
      Submitted_By: actor.email,
      Submitted_At: now_(),
      Decision: 'Pending',
      Reviewed_By: '',
      Reviewed_At: '',
      Review_Notes: ''
    });
  }

  audit_(actor, 'CREATE_QUOTE', 'Quotes', id, '', row, churchId);

  return {ok:true, id:id, status:row.Status};
}


/* =========================================================
   EVENTS
========================================================= */

function createEventUnlocked_(p, confirmed, idToken) {
  const actor = requireActor_(idToken);
  requireConfirmation_(confirmed);

  const churchId = required_(p.churchId, 'Church');
  requireChurchFunction_(actor, churchId, 'Events');

  const config = getConfig_();

  const pending =
    !actor.isMain &&
    String(config.APPROVAL_MODE || 'ON').toUpperCase() === 'ON';

  const id = uid_('EVT');

  const row = {
    Event_ID: id,
    Church_ID: churchId,
    Event_Title: required_(p.title, 'Event title'),
    Description: p.description || '',
    Start_At: required_(p.startAt, 'Start date and time'),
    End_At: p.endAt || '',
    Venue: p.venue || '',
    Audience: p.audience || 'Church',
    Capacity: p.capacity || '',
    Registration_Status: p.registrationStatus || 'Open',
    Status: pending ? 'Pending' : 'Published',
    Created_By: actor.email,
    Approval_Status: pending ? 'Pending' : 'Approved',
    Reviewed_By: actor.isMain ? actor.email : '',
    Reviewed_At: actor.isMain ? now_() : '',
    Created_At: now_()
  };

  appendRecord_('Events', row);

  if (pending) {
    appendRecord_('Approvals', {
      Approval_ID: uid_('APR'),
      Item_Type: 'Event',
      Item_ID: id,
      Church_ID: churchId,
      Submitted_By: actor.email,
      Submitted_At: now_(),
      Decision: 'Pending',
      Reviewed_By: '',
      Reviewed_At: '',
      Review_Notes: ''
    });
  }

  audit_(actor, 'CREATE_EVENT', 'Events', id, '', row, churchId);

  return {ok:true, id:id, status:row.Status};
}


/* =========================================================
   ANNOUNCEMENTS
========================================================= */

function createAnnouncementUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const churchId = required_(p.churchId, 'Church');

  if (!readTable_('Churches').some(
    x => x.Church_ID === churchId && x.Status !== 'Inactive'
  )) {
    throw new Error('Church not found or inactive.');
  }

  const schedule = required_(
    p.scheduledAt,
    'Scheduled date and time'
  );

  const row = {
    Announcement_ID: uid_('ANN'),
    Church_ID: churchId,
    Title: required_(p.title, 'Title'),
    Message: required_(p.message, 'Message'),
    Audience: p.audience || 'Church',
    Scheduled_At: schedule,
    Status: 'Draft',
    Created_By: actor.email,
    Approved_By: '',
    Sent_At: '',
    Created_At: now_()
  };

  appendRecord_('Announcements', row);

  audit_(
    actor,
    'CREATE_ANNOUNCEMENT_DRAFT',
    'Announcements',
    row.Announcement_ID,
    '',
    row,
    churchId
  );

  return {
    ok:true,
    id:row.Announcement_ID,
    status:row.Status
  };
}


/* =========================================================
   ATTENDANCE
========================================================= */

function openAttendanceSessionUnlocked_(p, confirmed, idToken) {
  const actor = requireActor_(idToken);
  requireConfirmation_(confirmed);

  const churchId = required_(p.churchId, 'Church');
  requireChurchFunction_(actor, churchId, 'Attendance');

  const row = {
    Session_ID: uid_('SES'),
    Church_ID: churchId,
    Service_or_Event: required_(p.name, 'Service or event'),
    Session_Type: p.sessionType || 'Service',
    Session_Date: required_(p.sessionDate, 'Date'),
    Opened_By: actor.email,
    Opened_At: now_(),
    Closed_By: '',
    Closed_At: '',
    Status: 'Open'
  };

  appendRecord_('Attendance_Sessions', row);

  audit_(
    actor,
    'OPEN_ATTENDANCE_SESSION',
    'Attendance_Sessions',
    row.Session_ID,
    '',
    row,
    churchId
  );

  return {ok:true, id:row.Session_ID};
}


function closeAttendanceSessionUnlocked_(p, confirmed, idToken) {
  const actor = requireActor_(idToken);
  requireConfirmation_(confirmed);

  const sessionId = required_(
    p.sessionId,
    'Attendance session'
  );

  const session = readTable_('Attendance_Sessions').find(
    x => x.Session_ID === sessionId
  );

  if (!session || session.Status !== 'Open') {
    throw new Error('Open attendance session not found.');
  }

  requireChurchFunction_(actor, session.Church_ID, 'Attendance');

  const before = Object.assign({}, session);

  const after = Object.assign({}, session, {
    Status: 'Closed',
    Closed_By: actor.email,
    Closed_At: now_()
  });

  updateRecord_(
    'Attendance_Sessions',
    'Session_ID',
    sessionId,
    after
  );

  audit_(
    actor,
    'CLOSE_ATTENDANCE_SESSION',
    'Attendance_Sessions',
    sessionId,
    before,
    after,
    session.Church_ID
  );

  return {ok:true, id:sessionId};
}


function saveAttendanceUnlocked_(p, confirmed, idToken) {
  const actor = requireActor_(idToken);
  requireConfirmation_(confirmed);

  const sessionId = required_(
    p.sessionId,
    'Attendance session'
  );

  const session = readTable_('Attendance_Sessions').find(
    x => x.Session_ID === sessionId
  );

  if (!session || session.Status !== 'Open') {
    throw new Error('Attendance session not found or already closed.');
  }

  requireChurchFunction_(actor, session.Church_ID, 'Attendance');

  if (!Array.isArray(p.records) || !p.records.length) {
    throw new Error('No attendance records were supplied.');
  }

  const memberships = readTable_('Member_Churches').filter(
    x => x.Church_ID === session.Church_ID &&
         x.Membership_Status === 'Active'
  );

  const allowed = new Set(
    memberships.map(x => x.Member_ID)
  );

  const existing = readTable_('Attendance_Records');
  const valid = ['Present','Absent','Late','Excused'];

  p.records.forEach(item => {
    if (!allowed.has(item.memberId)) {
      throw new Error('A selected member is not active in this church.');
    }

    if (!valid.includes(item.status)) {
      throw new Error('Invalid attendance status.');
    }

    const prior = existing.find(
      x => x.Session_ID === sessionId &&
           x.Member_ID === item.memberId
    );

    if (prior) {
      const before = Object.assign({}, prior);

      const row = Object.assign({}, prior, {
        Attendance_Status: item.status,
        Absence_Reason: item.status === 'Absent'
          ? (item.reason || 'Not provided') : '',
        Other_Note: item.note || '',
        Last_Corrected_By: actor.email,
        Correction_Reason: item.correctionReason || 'Attendance update',
        Updated_At: now_()
      });

      updateRecord_(
        'Attendance_Records',
        'Attendance_ID',
        prior.Attendance_ID,
        row
      );

      audit_(
        actor,
        'CORRECT_ATTENDANCE',
        'Attendance_Records',
        prior.Attendance_ID,
        before,
        row,
        session.Church_ID
      );

    } else {
      const row = {
        Attendance_ID: uid_('ATT'),
        Session_ID: sessionId,
        Member_ID: item.memberId,
        Attendance_Status: item.status,
        Absence_Reason: item.status === 'Absent'
          ? (item.reason || 'Not provided') : '',
        Other_Note: item.note || '',
        Marked_By: actor.email,
        Marked_At: now_(),
        Last_Corrected_By: '',
        Correction_Reason: '',
        Updated_At: now_()
      };

      appendRecord_('Attendance_Records', row);

      audit_(
        actor,
        'MARK_ATTENDANCE',
        'Attendance_Records',
        row.Attendance_ID,
        '',
        row,
        session.Church_ID
      );
    }
  });

  return {
    ok:true,
    saved:p.records.length
  };
}


/* =========================================================
   APPROVALS
========================================================= */

function reviewApprovalUnlocked_(p, confirmed, idToken) {
  const actor = requireMain_(idToken);
  requireConfirmation_(confirmed);

  const approvalId = required_(
    p.approvalId,
    'Approval'
  );

  const approval = readTable_('Approvals').find(
    x => x.Approval_ID === approvalId
  );

  if (!approval || approval.Decision !== 'Pending') {
    throw new Error('Pending approval not found.');
  }

  const decision = required_(p.decision, 'Decision');

  if (!['Approved','Rejected'].includes(decision)) {
    throw new Error('Decision must be Approved or Rejected.');
  }

  const before = Object.assign({}, approval);

  const updated = Object.assign({}, approval, {
    Decision: decision,
    Reviewed_By: actor.email,
    Reviewed_At: now_(),
    Review_Notes: p.notes || ''
  });

  updateRecord_(
    'Approvals',
    'Approval_ID',
    approvalId,
    updated
  );

  if (approval.Item_Type === 'Quote') {
    updateFields_(
      'Quotes',
      'Quote_ID',
      approval.Item_ID,
      {
        Status: decision === 'Approved' ? 'Scheduled' : 'Rejected',
        Reviewed_By: actor.email,
        Reviewed_At: now_(),
        Updated_At: now_()
      }
    );
  }

  if (approval.Item_Type === 'Event') {
    updateFields_(
      'Events',
      'Event_ID',
      approval.Item_ID,
      {
        Status: decision === 'Approved' ? 'Published' : 'Rejected',
        Approval_Status: decision,
        Reviewed_By: actor.email,
        Reviewed_At: now_()
      }
    );
  }

  audit_(
    actor,
    'REVIEW_APPROVAL',
    'Approvals',
    approvalId,
    before,
    updated,
    approval.Church_ID
  );

  return {ok:true, decision:decision};
}


/* =========================================================
   GOOGLE SIGN-IN AND AUTHORIZATION
========================================================= */

function verifyGoogleIdToken_(idToken) {
  const token = required_(idToken, 'Google sign-in token');
  const cfg = getConfig_();

  const clientId = String(
    cfg.GOOGLE_CLIENT_ID || ''
  ).trim();

  if (!clientId ||
      clientId.indexOf('.apps.googleusercontent.com') < 0) {
    throw new Error(
      'Google sign-in is not configured. Add the OAuth Web Client ID to Platform_Config → GOOGLE_CLIENT_ID.'
    );
  }

  const response = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' +
      encodeURIComponent(token),
    {muteHttpExceptions:true}
  );

  if (response.getResponseCode() !== 200) {
    throw new Error(
      'Google sign-in token is invalid or expired. Sign in again.'
    );
  }

  const info = JSON.parse(response.getContentText());

  if (String(info.aud || '') !== clientId) {
    throw new Error(
      'Google sign-in client does not match this Zion platform.'
    );
  }

  if (![
    'accounts.google.com',
    'https://accounts.google.com'
  ].includes(String(info.iss || ''))) {
    throw new Error('Google sign-in token issuer is not valid.');
  }

  if (!String(info.sub || '').trim()) {
    throw new Error('Google sign-in token has no account subject.');
  }

  if (String(info.email_verified || '').toLowerCase() !== 'true') {
    throw new Error('The Google account email is not verified.');
  }

  if (Number(info.exp || 0) <= Math.floor(Date.now() / 1000)) {
    throw new Error('Google sign-in token has expired. Sign in again.');
  }

  const email = String(info.email || '').trim().toLowerCase();

  if (!email) {
    throw new Error('Google did not provide a verified email address.');
  }

  return email;
}


function requireActor_(idToken) {
  const email = verifyGoogleIdToken_(idToken);
  const cfg = getConfig_();
  const mainEmail = String(cfg.MAIN_ADMIN_EMAIL || '').trim().toLowerCase();

  if (mainEmail && email === mainEmail) {
    return {
      email: email,
      isMain: true,
      memberId: '',
      churchIds: [],
      functions: ['Attendance','Quotes','Events','Main Admin'],
      assignmentScopes: []
    };
  }

  const member = readTable_('Members').find(x =>
    String(x.Email || '').trim().toLowerCase() === email &&
    x.Status !== 'Inactive'
  );
  if (!member) {
    throw new Error('This Google account is not registered as an active platform member. Contact the Main Admin.');
  }

  const today = today_();
  const activeChurchIds = new Set(readTable_('Churches')
    .filter(x => x.Status !== 'Inactive')
    .map(x => String(x.Church_ID)));
  const validFunctions = ['Attendance','Quotes','Events'];

  // Keep each permission as an inseparable Church_ID + Function pair.
  // Never combine church IDs and function names into independent allow-lists.
  const activeAssignments = readTable_('Admin_Assignments').filter(x => {
    const start = x.Start_Date ? String(x.Start_Date).slice(0,10) : '';
    const end = x.End_Date ? String(x.End_Date).slice(0,10) : '';
    return x.Member_ID === member.Member_ID &&
      x.Role === 'SMALL_ADMIN' &&
      x.Status === 'Active' &&
      validFunctions.includes(x.Function) &&
      activeChurchIds.has(String(x.Church_ID)) &&
      (!start || start <= today) &&
      (!end || end >= today);
  });

  const assignmentScopes = activeAssignments.map(x => ({
    assignmentId: String(x.Assignment_ID),
    churchId: String(x.Church_ID),
    functionName: String(x.Function)
  }));

  if (!assignmentScopes.length) {
    throw new Error('No active Small Admin assignment was found for this account. Contact the Main Admin.');
  }

  return {
    email: email,
    isMain: false,
    memberId: member.Member_ID,
    churchIds: [...new Set(assignmentScopes.map(x => x.churchId))],
    functions: [...new Set(assignmentScopes.map(x => x.functionName))],
    assignmentScopes: assignmentScopes
  };
}


function requireMain_(idToken) {
  const actor = requireActor_(idToken);
  if (!actor.isMain) {
    throw new Error('Only the verified Main Admin can perform this action.');
  }
  return actor;
}


function requireChurchFunction_(actor, churchId, fn) {
  if (actor.isMain) return;

  const allowed = (actor.assignmentScopes || []).some(x =>
    String(x.churchId) === String(churchId) &&
    x.functionName === fn
  );

  if (!allowed) {
    throw new Error('Access denied: you are not assigned the ' + fn + ' function for this church. Contact the Main Admin.');
  }
}


function requireConfirmation_(confirmed) {
  if (confirmed !== true) {
    throw new Error(
      'Confirmation is required before changing platform data.'
    );
  }
}


/* =========================================================
   OPTIMIZED DATABASE READS
========================================================= */

function readTable_(name) {
  if (!TABLES[name]) {
    throw new Error('Unknown table: ' + name);
  }

  const cache = CacheService.getScriptCache();
  const cacheKey = CACHE_PREFIX + name;

  // Try the short-lived cache first.
  try {
    const cached = cache.get(cacheKey);

    if (cached) {
      return JSON.parse(cached);
    }
  } catch (e) {
    // If cache data is invalid, read the sheet normally.
  }

  const sh = db_().getSheetByName(name);

  if (!sh) {
    throw new Error('Missing database tab: ' + name);
  }

  const values = sh.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map(String);

  const rows = values
    .slice(1)
    .filter(r => r.some(v => v !== '' && v !== null))
    .map(r => {
      const obj = {};

      headers.forEach((header, index) => {
        obj[header] = normalize_(r[index]);
      });

      return obj;
    });

  // Apps Script cache entries have a size limit.
  // Skip caching oversized tables rather than failing the request.
  try {
    const serialized = JSON.stringify(rows);

    if (serialized.length < 90000) {
      cache.put(cacheKey, serialized, CACHE_SECONDS);
    }
  } catch (e) {
    // Cache failure must never prevent normal database access.
  }

  return rows;
}


/* =========================================================
   DATABASE WRITES AND CACHE INVALIDATION
========================================================= */

function invalidateTableCache_(name) {
  try {
    CacheService.getScriptCache().remove(
      CACHE_PREFIX + name
    );
  } catch (e) {
    // A cache failure must not prevent a database write.
  }
}


function appendRecord_(name, obj) {
  if (!TABLES[name]) {
    throw new Error('Unknown table: ' + name);
  }

  const sh = db_().getSheetByName(name);

  if (!sh) {
    throw new Error('Missing database tab: ' + name);
  }

  const headers = TABLES[name];

  sh.appendRow(
    headers.map(h => obj[h] === undefined ? '' : obj[h])
  );

  invalidateTableCache_(name);
}


function updateRecord_(name, key, id, obj) {
  if (!TABLES[name]) {
    throw new Error('Unknown table: ' + name);
  }

  const sh = db_().getSheetByName(name);

  if (!sh) {
    throw new Error('Missing database tab: ' + name);
  }

  const values = sh.getDataRange().getValues();

  if (!values.length) {
    throw new Error('The table has no header row: ' + name);
  }

  const headers = values[0].map(String);
  const idx = headers.indexOf(key);

  if (idx < 0) {
    throw new Error('Missing key column ' + key);
  }

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idx]) === String(id)) {
      sh.getRange(
        r + 1,
        1,
        1,
        headers.length
      ).setValues([
        headers.map(h =>
          obj[h] === undefined ? '' : obj[h]
        )
      ]);

      invalidateTableCache_(name);
      return;
    }
  }

  throw new Error('Record not found: ' + id);
}


function updateFields_(name, key, id, patch) {
  const rows = readTable_(name);

  const row = rows.find(
    x => String(x[key]) === String(id)
  );

  if (!row) {
    throw new Error('Record not found: ' + id);
  }

  updateRecord_(
    name,
    key,
    id,
    Object.assign({}, row, patch)
  );
}


/* =========================================================
   COMMON HELPERS
========================================================= */

function scopeRows_(rows, field, ids) {
  return !ids
    ? rows
    : rows.filter(x => ids.includes(x[field]));
}


function getConfig_() {
  const out = {};

  readTable_('Platform_Config').forEach(x => {
    out[x.Setting_Key] = x.Setting_Value;
  });

  return out;
}


function audit_(actor, action, type, id, before, after, churchId) {
  appendRecord_('Audit_Log', {
    Log_ID: uid_('LOG'),
    Actor_ID: actor.memberId || actor.email,
    Actor_Email: actor.email,
    Actor_Role: actor.isMain ? 'MAIN_ADMIN' : 'SMALL_ADMIN',
    Action: action,
    Entity_Type: type,
    Entity_ID: id,
    Church_ID: churchId || '',
    Before_Summary: JSON.stringify(before || ''),
    After_Summary: JSON.stringify(after || ''),
    Timestamp: now_(),
    Request_ID: uid_('REQ')
  });
}


function db_() {
  return SpreadsheetApp.openById(DB_ID);
}


function uid_(prefix) {
  return prefix + '_' +
    Utilities.getUuid()
      .replace(/-/g, '')
      .slice(0, 12)
      .toUpperCase();
}


function now_() {
  return new Date();
}


function today_() {
  return Utilities.formatDate(
    new Date(),
    'Asia/Kolkata',
    'yyyy-MM-dd'
  );
}


function isFuture_(value) {
  if (!value) return false;

  const date = value instanceof Date
    ? value
    : new Date(value);

  return !isNaN(date.getTime()) &&
    date.getTime() >= Date.now();
}


function normalize_(value) {
  return value instanceof Date
    ? Utilities.formatDate(
        value,
        'Asia/Kolkata',
        "yyyy-MM-dd'T'HH:mm:ss"
      )
    : value;
}


function dateOnly_(value, label) {
  const result = value instanceof Date
    ? Utilities.formatDate(value, 'Asia/Kolkata', 'yyyy-MM-dd')
    : String(value == null ? '' : value).trim().slice(0,10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    throw new Error((label || 'Date') + ' must be a valid date in YYYY-MM-DD format.');
  }

  const parsed = new Date(result + 'T00:00:00Z');
  if (isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== result) {
    throw new Error((label || 'Date') + ' is not a valid calendar date.');
  }
  return result;
}


function required_(value, label) {
  const result = String(
    value === undefined || value === null
      ? ''
      : value
  ).trim();

  if (!result) {
    throw new Error(label + ' is required.');
  }

  return result;
}

/* =========================================================
   ZION ADMIN 2.0 — WRITE SAFETY AND LIFECYCLE API
   Existing spreadsheet IDs, tabs and columns are preserved.
========================================================= */
function withWriteLock_(actionName,callback){
  const lock=LockService.getScriptLock();
  try{lock.waitLock(30000);}catch(e){throw new Error('Zion is processing another update. Please retry this action.');}
  try{invalidateWriteReadCaches_();const result=callback();SpreadsheetApp.flush();return result;}
  finally{lock.releaseLock();}
}
function invalidateWriteReadCaches_(){
  ['Churches','Members','Member_Churches','Ministries','Admin_Assignments','Attendance_Sessions','Attendance_Records','Quotes','Events','Event_Registrations','Announcements','Approvals','Audit_Log'].forEach(invalidateTableCache_);
}
function appendRecords_(name,objects){
  if(!TABLES[name])throw new Error('Unknown table: '+name);
  if(!Array.isArray(objects)||!objects.length)return 0;
  const sh=db_().getSheetByName(name);if(!sh)throw new Error('Missing database tab: '+name);
  const headers=TABLES[name],start=sh.getLastRow()+1,values=objects.map(o=>headers.map(h=>o[h]===undefined?'':o[h]));
  sh.getRange(start,1,values.length,headers.length).setValues(values);invalidateTableCache_(name);return values.length;
}
function safeText_(v,label,max,required){
  const s=String(v==null?'':v).trim();if(required&&!s)throw new Error(label+' is required.');
  if(s.length>max)throw new Error(label+' is too long (maximum '+max+' characters).');return s;
}
function findById_(table,key,id,label){
  const row=readTable_(table).find(x=>String(x[key])===String(id));if(!row)throw new Error((label||'Record')+' was not found.');return row;
}
function validateActiveChurch_(id){
  const row=readTable_('Churches').find(x=>String(x.Church_ID)===String(id)&&x.Status==='Active');
  if(!row)throw new Error('The selected church was not found or is inactive.');return row;
}
function validateDateTimeOrder_(a,b){
  if(!a||!b)return;const start=new Date(a).getTime(),end=new Date(b).getTime();
  if(!isFinite(start)||!isFinite(end))throw new Error('Enter valid start and end dates.');
  if(end<start)throw new Error('End date/time cannot be earlier than start date/time.');
}

/* All original mutating endpoints now execute inside one script-wide lock. */
function createChurch(p,c,t){return withWriteLock_('createChurch',()=>createChurchUnlocked_(p,c,t));}
function createMember(p,c,t){return withWriteLock_('createMember',()=>createMemberUnlocked_(p,c,t));}
function assignMemberToChurch(p,c,t){return withWriteLock_('assignMemberToChurch',()=>assignMemberToChurchUnlocked_(p,c,t));}
function transferMember(p,c,t){return withWriteLock_('transferMember',()=>transferMemberUnlocked_(p,c,t));}
function assignSmallAdmin(p,c,t){return withWriteLock_('assignSmallAdmin',()=>assignSmallAdminUnlocked_(p,c,t));}
function revokeSmallAdminAssignment(p,c,t){return withWriteLock_('revokeSmallAdminAssignment',()=>revokeSmallAdminAssignmentUnlocked_(p,c,t));}
function createQuote(p,c,t){return withWriteLock_('createQuote',()=>createQuoteUnlocked_(p,c,t));}
function createEvent(p,c,t){return withWriteLock_('createEvent',()=>createEventUnlocked_(p,c,t));}
function createAnnouncement(p,c,t){return withWriteLock_('createAnnouncement',()=>createAnnouncementUnlocked_(p,c,t));}
function openAttendanceSession(p,c,t){return withWriteLock_('openAttendanceSession',()=>openAttendanceSessionUnlocked_(p,c,t));}
function closeAttendanceSession(p,c,t){return withWriteLock_('closeAttendanceSession',()=>closeAttendanceSessionUnlocked_(p,c,t));}
function reviewApproval(p,c,t){return withWriteLock_('reviewApproval',()=>reviewApprovalUnlocked_(p,c,t));}

/* Full-batch validation + batched writes avoid duplicate marks and reduce Sheets calls. */
function saveAttendance(p,confirmed,idToken){
 return withWriteLock_('saveAttendance',function(){
  const actor=requireActor_(idToken);requireConfirmation_(confirmed);
  const sessionId=required_(p&&p.sessionId,'Attendance session'),session=findById_('Attendance_Sessions','Session_ID',sessionId,'Attendance session');
  if(session.Status!=='Open')throw new Error('Attendance session not found or already closed.');
  requireChurchFunction_(actor,session.Church_ID,'Attendance');
  if(!Array.isArray(p.records)||!p.records.length)throw new Error('No attendance records were supplied.');
  if(p.records.length>300)throw new Error('A single attendance save is limited to 300 members.');
  const valid=['Present','Absent','Late','Excused'],seen=new Set();
  p.records.forEach(item=>{
   const memberId=required_(item&&item.memberId,'Member');
   if(seen.has(memberId))throw new Error('The attendance request contains the same member more than once.');
   seen.add(memberId);if(!valid.includes(item.status))throw new Error('Invalid attendance status for member '+memberId+'.');
   if(String(item.reason||'').length>300||String(item.note||'').length>1000)throw new Error('An attendance reason or note is too long.');
  });
  const allowed=new Set(readTable_('Member_Churches').filter(x=>String(x.Church_ID)===String(session.Church_ID)&&x.Membership_Status==='Active').map(x=>String(x.Member_ID)));
  p.records.forEach(item=>{if(!allowed.has(String(item.memberId)))throw new Error('A selected member is not active in this church.');});
  const sh=db_().getSheetByName('Attendance_Records');if(!sh)throw new Error('Missing database tab: Attendance_Records');
  const grid=sh.getDataRange().getValues();if(!grid.length)throw new Error('Attendance_Records has no header row.');
  const headers=grid[0].map(String),ixS=headers.indexOf('Session_ID'),ixM=headers.indexOf('Member_ID'),ixI=headers.indexOf('Attendance_ID');
  if([ixS,ixM,ixI].some(x=>x<0))throw new Error('Attendance_Records is missing required columns.');
  const prior=new Map();
  for(let i=1;i<grid.length;i++)if(String(grid[i][ixS])===String(sessionId)&&!prior.has(String(grid[i][ixM])))prior.set(String(grid[i][ixM]),{row:i+1,values:grid[i]});
  const edits=[],inserts=[],logs=[],stamp=now_();
  p.records.forEach(item=>{
   const old=prior.get(String(item.memberId));
   if(old){
    const before={};headers.forEach((h,i)=>before[h]=normalize_(old.values[i]));
    const after=Object.assign({},before,{Attendance_Status:item.status,Absence_Reason:item.status==='Absent'?(item.reason||'Not provided'):'',Other_Note:item.note||'',Last_Corrected_By:actor.email,Correction_Reason:item.correctionReason||'Attendance update',Updated_At:stamp});
    edits.push({row:old.row,values:headers.map(h=>after[h]===undefined?'':after[h])});
    logs.push({Log_ID:uid_('LOG'),Actor_ID:actor.memberId||actor.email,Actor_Email:actor.email,Actor_Role:actor.isMain?'MAIN_ADMIN':'SMALL_ADMIN',Action:'CORRECT_ATTENDANCE',Entity_Type:'Attendance_Records',Entity_ID:before.Attendance_ID,Church_ID:session.Church_ID,Before_Summary:JSON.stringify({status:before.Attendance_Status}),After_Summary:JSON.stringify({status:after.Attendance_Status}),Timestamp:stamp,Request_ID:uid_('REQ')});
   }else{
    const row={Attendance_ID:uid_('ATT'),Session_ID:sessionId,Member_ID:item.memberId,Attendance_Status:item.status,Absence_Reason:item.status==='Absent'?(item.reason||'Not provided'):'',Other_Note:item.note||'',Marked_By:actor.email,Marked_At:stamp,Last_Corrected_By:'',Correction_Reason:'',Updated_At:stamp};
    inserts.push(row);logs.push({Log_ID:uid_('LOG'),Actor_ID:actor.memberId||actor.email,Actor_Email:actor.email,Actor_Role:actor.isMain?'MAIN_ADMIN':'SMALL_ADMIN',Action:'MARK_ATTENDANCE',Entity_Type:'Attendance_Records',Entity_ID:row.Attendance_ID,Church_ID:session.Church_ID,Before_Summary:'',After_Summary:JSON.stringify({memberId:item.memberId,status:item.status}),Timestamp:stamp,Request_ID:uid_('REQ')});
   }
  });
  edits.sort((a,b)=>a.row-b.row);let i=0;
  while(i<edits.length){let j=i+1;while(j<edits.length&&edits[j].row===edits[j-1].row+1)j++;const block=edits.slice(i,j);sh.getRange(block[0].row,1,block.length,headers.length).setValues(block.map(x=>x.values));i=j;}
  if(inserts.length)appendRecords_('Attendance_Records',inserts);
  if(logs.length)appendRecords_('Audit_Log',logs);
  invalidateTableCache_('Attendance_Records');invalidateTableCache_('Audit_Log');
  return {ok:true,saved:p.records.length,created:inserts.length,updated:edits.length};
 });
}

/* Main Admin church/member lifecycle. Soft deactivation preserves history. */
function updateChurch(p,c,t){return withWriteLock_('updateChurch',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.churchId,'Church'),before=findById_('Churches','Church_ID',id,'Church');
 const after=Object.assign({},before,{Church_Name:safeText_(p.churchName,'Church name',160,true),Branch_Name:safeText_(p.branchName,'Branch name',120,false),Address:safeText_(p.address,'Address',500,false),City:safeText_(p.city,'City',100,false),State:safeText_(p.state,'State',100,false),Country:safeText_(p.country,'Country',100,false),Time_Zone:safeText_(p.timeZone,'Time zone',80,false),Date_Format:safeText_(p.dateFormat,'Date format',40,false)});
 updateRecord_('Churches','Church_ID',id,after);audit_(actor,'UPDATE_CHURCH','Churches',id,{name:before.Church_Name},{name:after.Church_Name},id);return {ok:true,id:id};
});}
function setChurchStatus(p,c,t){return withWriteLock_('setChurchStatus',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.churchId,'Church'),status=required_(p.status,'Status');
 if(!['Active','Inactive'].includes(status))throw new Error('Church status must be Active or Inactive.');
 const before=findById_('Churches','Church_ID',id,'Church');if(before.Status===status)throw new Error('The church already has that status.');
 updateRecord_('Churches','Church_ID',id,Object.assign({},before,{Status:status}));audit_(actor,'SET_CHURCH_STATUS','Churches',id,{status:before.Status},{status:status},id);return {ok:true,id:id,status:status};
});}
function updateMember(p,c,t){return withWriteLock_('updateMember',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.memberId,'Member'),before=findById_('Members','Member_ID',id,'Member');
 const name=safeText_(p.fullName,'Full name',160,true),email=safeText_(p.email,'Email',254,true).toLowerCase();
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))throw new Error('Enter a valid email address.');
 if(readTable_('Members').some(x=>String(x.Member_ID)!==id&&String(x.Email||'').toLowerCase()===email))throw new Error('Another member already uses this email address.');
 const consent=String(p.contactConsent||'No');if(!['Yes','No'].includes(consent))throw new Error('Contact consent must be Yes or No.');
 const after=Object.assign({},before,{Full_Name:name,Email:email,Phone:safeText_(p.phone,'Phone',40,false),Contact_Consent:consent,Updated_At:now_()});
 updateRecord_('Members','Member_ID',id,after);audit_(actor,'UPDATE_MEMBER','Members',id,{name:before.Full_Name,emailChanged:before.Email!==after.Email},{name:after.Full_Name,emailChanged:before.Email!==after.Email},'');return {ok:true,id:id};
});}
function setMemberStatus(p,c,t){return withWriteLock_('setMemberStatus',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.memberId,'Member'),status=required_(p.status,'Status');
 if(!['Active','Inactive'].includes(status))throw new Error('Member status must be Active or Inactive.');
 const before=findById_('Members','Member_ID',id,'Member');if(before.Status===status)throw new Error('The member already has that status.');
 updateRecord_('Members','Member_ID',id,Object.assign({},before,{Status:status,Updated_At:now_()}));audit_(actor,'SET_MEMBER_STATUS','Members',id,{status:before.Status},{status:status},'');return {ok:true,id:id,status:status};
});}
function updateSmallAdminAssignment(p,c,t){return withWriteLock_('updateSmallAdminAssignment',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.assignmentId,'Assignment'),before=findById_('Admin_Assignments','Assignment_ID',id,'Assignment');
 if(before.Status!=='Active')throw new Error('Only active assignments can be edited.');
 const memberId=required_(p.memberId||before.Member_ID,'Member'),churchId=required_(p.churchId||before.Church_ID,'Church'),fn=required_(p.functionName||before.Function,'Function');
 if(!['Attendance','Quotes','Events'].includes(fn))throw new Error('Choose Attendance, Quotes, or Events.');
 if(!readTable_('Members').some(x=>x.Member_ID===memberId&&x.Status==='Active'))throw new Error('The selected member is not active.');validateActiveChurch_(churchId);
 const start=dateOnly_(p.startDate||before.Start_Date||today_(),'Start date'),end=p.endDate?dateOnly_(p.endDate,'End date'):'';
 if(end&&end<start)throw new Error('End date cannot be earlier than start date.');
 const overlap=readTable_('Admin_Assignments').some(x=>{if(x.Assignment_ID===id||x.Member_ID!==memberId||x.Church_ID!==churchId||x.Function!==fn||x.Role!=='SMALL_ADMIN'||x.Status!=='Active')return false;const xs=x.Start_Date?String(x.Start_Date).slice(0,10):'',xe=x.End_Date?String(x.End_Date).slice(0,10):'';return (!end||!xs||xs<=end)&&(!xe||xe>=start);});
 if(overlap)throw new Error('This would overlap another active assignment for the same member, church and function.');
 const after=Object.assign({},before,{Member_ID:memberId,Church_ID:churchId,Function:fn,Start_Date:start,End_Date:end});
 updateRecord_('Admin_Assignments','Assignment_ID',id,after);audit_(actor,'UPDATE_SMALL_ADMIN_ASSIGNMENT','Admin_Assignments',id,{churchId:before.Church_ID,functionName:before.Function},{churchId:churchId,functionName:fn},churchId);return {ok:true,id:id};
});}

/* Main Admin content lifecycle. Pending items must pass through approvals first. */
function updateQuote(p,c,t){return withWriteLock_('updateQuote',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.quoteId,'Quote'),before=findById_('Quotes','Quote_ID',id,'Quote');
 if(before.Status==='Pending')throw new Error('Review the pending quote through Approvals before editing it.');
 const after=Object.assign({},before,{Quote_Text:safeText_(p.quoteText,'Quote text',5000,true),Reference_or_Author:safeText_(p.reference,'Reference or author',300,true),Theme:safeText_(p.theme,'Theme',120,false),Language:safeText_(p.language,'Language',12,true),Publish_Date:dateOnly_(p.publishDate,'Publish date'),Audience:safeText_(p.audience||'Church','Audience',120,false),Updated_At:now_()});
 updateRecord_('Quotes','Quote_ID',id,after);audit_(actor,'UPDATE_QUOTE','Quotes',id,{status:before.Status},{status:after.Status},before.Church_ID);return {ok:true,id:id};
});}
function setQuoteStatus(p,c,t){return withWriteLock_('setQuoteStatus',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.quoteId,'Quote'),status=required_(p.status,'Status');
 if(!['Draft','Scheduled','Published','Archived'].includes(status))throw new Error('Unsupported quote status.');
 const before=findById_('Quotes','Quote_ID',id,'Quote');if(before.Status==='Pending')throw new Error('A pending quote must be processed in Approvals first.');
 updateRecord_('Quotes','Quote_ID',id,Object.assign({},before,{Status:status,Updated_At:now_()}));audit_(actor,'SET_QUOTE_STATUS','Quotes',id,{status:before.Status},{status:status},before.Church_ID);return {ok:true,id:id,status:status};
});}
function updateEvent(p,c,t){return withWriteLock_('updateEvent',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.eventId,'Event'),before=findById_('Events','Event_ID',id,'Event');
 if(before.Status==='Pending'||before.Approval_Status==='Pending')throw new Error('Review the pending event through Approvals before editing it.');
 const start=required_(p.startAt,'Start date and time'),end=p.endAt||'';validateDateTimeOrder_(start,end);
 const capacity=p.capacity===''||p.capacity==null?'':Number(p.capacity);if(capacity!==''&&(!isFinite(capacity)||capacity<1||Math.floor(capacity)!==capacity))throw new Error('Capacity must be a positive whole number.');
 const registration=String(p.registrationStatus||'Open');if(!['Open','Closed','Waitlist'].includes(registration))throw new Error('Unsupported registration status.');
 const after=Object.assign({},before,{Event_Title:safeText_(p.title,'Event title',200,true),Description:safeText_(p.description,'Description',5000,false),Start_At:start,End_At:end,Venue:safeText_(p.venue,'Venue',300,false),Audience:safeText_(p.audience||'Church','Audience',120,false),Capacity:capacity,Registration_Status:registration});
 updateRecord_('Events','Event_ID',id,after);audit_(actor,'UPDATE_EVENT','Events',id,{title:before.Event_Title,start:before.Start_At},{title:after.Event_Title,start:after.Start_At},before.Church_ID);return {ok:true,id:id};
});}
function setEventStatus(p,c,t){return withWriteLock_('setEventStatus',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.eventId,'Event'),status=required_(p.status,'Status');
 if(!['Draft','Published','Cancelled','Archived'].includes(status))throw new Error('Unsupported event status.');
 const before=findById_('Events','Event_ID',id,'Event');if(before.Status==='Pending'||before.Approval_Status==='Pending')throw new Error('A pending event must be reviewed in Approvals first.');
 const after=Object.assign({},before,{Status:status});if(status==='Published'){after.Approval_Status='Approved';after.Reviewed_By=actor.email;after.Reviewed_At=now_();}
 updateRecord_('Events','Event_ID',id,after);audit_(actor,'SET_EVENT_STATUS','Events',id,{status:before.Status},{status:status},before.Church_ID);return {ok:true,id:id,status:status};
});}
function updateAnnouncement(p,c,t){return withWriteLock_('updateAnnouncement',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.announcementId,'Announcement'),before=findById_('Announcements','Announcement_ID',id,'Announcement');
 if(before.Status==='Sent'||before.Sent_At)throw new Error('A sent announcement cannot be edited.');
 const after=Object.assign({},before,{Title:safeText_(p.title,'Title',200,true),Message:safeText_(p.message,'Message',10000,true),Audience:safeText_(p.audience||'Church','Audience',120,false),Scheduled_At:required_(p.scheduledAt,'Scheduled date and time')});
 updateRecord_('Announcements','Announcement_ID',id,after);audit_(actor,'UPDATE_ANNOUNCEMENT','Announcements',id,{status:before.Status,title:before.Title},{status:after.Status,title:after.Title},before.Church_ID);return {ok:true,id:id};
});}
function setAnnouncementStatus(p,c,t){return withWriteLock_('setAnnouncementStatus',function(){
 const actor=requireMain_(t);requireConfirmation_(c);const id=required_(p.announcementId,'Announcement'),status=required_(p.status,'Status');
 if(!['Draft','Scheduled','Cancelled','Archived'].includes(status))throw new Error('Unsupported announcement status.');
 const before=findById_('Announcements','Announcement_ID',id,'Announcement');if(before.Status==='Sent'||before.Sent_At)throw new Error('A sent announcement cannot be changed.');
 updateRecord_('Announcements','Announcement_ID',id,Object.assign({},before,{Status:status}));audit_(actor,'SET_ANNOUNCEMENT_STATUS','Announcements',id,{status:before.Status},{status:status},before.Church_ID);return {ok:true,id:id,status:status};
});}

/* Event registration and check-in are scoped to the event's exact church/function. */
function registerEventMember(p,c,t){return withWriteLock_('registerEventMember',function(){
 const actor=requireActor_(t);requireConfirmation_(c);const eventId=required_(p.eventId,'Event'),memberId=required_(p.memberId,'Member'),event=findById_('Events','Event_ID',eventId,'Event');
 requireChurchFunction_(actor,event.Church_ID,'Events');if(event.Status!=='Published')throw new Error('Only published events accept registrations.');
 if(!['Open','Waitlist'].includes(event.Registration_Status))throw new Error('Registration is closed for this event.');
 if(!readTable_('Member_Churches').some(x=>x.Member_ID===memberId&&x.Church_ID===event.Church_ID&&x.Membership_Status==='Active'))throw new Error('The selected member is not active in this church.');
 const rows=readTable_('Event_Registrations').filter(x=>x.Event_ID===eventId);if(rows.some(x=>x.Member_ID===memberId&&x.RSVP_Status!=='Cancelled'))throw new Error('This member is already registered for this event.');
 const capacity=Number(event.Capacity||0),used=rows.filter(x=>x.RSVP_Status==='Registered'||x.RSVP_Status==='Going').length,status=capacity>0&&used>=capacity?'Waitlist':'Registered';
 const row={Registration_ID:uid_('REG'),Event_ID:eventId,Member_ID:memberId,RSVP_Status:status,Check_In_Status:'Not checked in',Checked_In_By:'',Checked_In_At:'',Registered_At:now_()};
 appendRecord_('Event_Registrations',row);audit_(actor,'REGISTER_EVENT_MEMBER','Event_Registrations',row.Registration_ID,'',{eventId:eventId,memberId:memberId,status:status},event.Church_ID);return {ok:true,id:row.Registration_ID,status:status};
});}
function setEventRegistrationStatus(p,c,t){return withWriteLock_('setEventRegistrationStatus',function(){
 const actor=requireActor_(t);requireConfirmation_(c);const id=required_(p.registrationId,'Registration'),before=findById_('Event_Registrations','Registration_ID',id,'Registration'),event=findById_('Events','Event_ID',before.Event_ID,'Event');
 requireChurchFunction_(actor,event.Church_ID,'Events');const status=required_(p.status,'Registration status');
 if(!['Registered','Going','Cancelled','Waitlist'].includes(status))throw new Error('Unsupported registration status.');
 if(before.Check_In_Status==='Checked in'&&status==='Cancelled')throw new Error('A checked-in registration cannot be cancelled.');
 if((status==='Registered'||status==='Going')&&(before.RSVP_Status==='Waitlist'||before.RSVP_Status==='Cancelled')&&Number(event.Capacity||0)>0){
  const used=readTable_('Event_Registrations').filter(x=>x.Event_ID===event.Event_ID&&x.Registration_ID!==id&&(x.RSVP_Status==='Registered'||x.RSVP_Status==='Going')).length;
  if(used>=Number(event.Capacity))throw new Error('The event is at capacity. Keep this registration on the waitlist.');
 }
 updateRecord_('Event_Registrations','Registration_ID',id,Object.assign({},before,{RSVP_Status:status}));audit_(actor,'SET_EVENT_REGISTRATION_STATUS','Event_Registrations',id,{status:before.RSVP_Status},{status:status},event.Church_ID);return {ok:true,id:id,status:status};
});}
function checkInEventRegistration(p,c,t){return withWriteLock_('checkInEventRegistration',function(){
 const actor=requireActor_(t);requireConfirmation_(c);const id=required_(p.registrationId,'Registration'),before=findById_('Event_Registrations','Registration_ID',id,'Registration'),event=findById_('Events','Event_ID',before.Event_ID,'Event');
 requireChurchFunction_(actor,event.Church_ID,'Events');if(before.RSVP_Status==='Cancelled'||before.RSVP_Status==='Waitlist')throw new Error('This registration is not eligible for check-in.');
 if(before.Check_In_Status==='Checked in')throw new Error('This registration has already been checked in.');
 const after=Object.assign({},before,{Check_In_Status:'Checked in',Checked_In_By:actor.email,Checked_In_At:now_()});
 updateRecord_('Event_Registrations','Registration_ID',id,after);audit_(actor,'CHECK_IN_EVENT_REGISTRATION','Event_Registrations',id,{status:before.Check_In_Status},{status:after.Check_In_Status},event.Church_ID);return {ok:true,id:id,status:'Checked in'};
});}

function getAdminDiagnostics(idToken){
 const actor=requireMain_(idToken),ss=db_(),result={appName:APP_NAME,spreadsheetId:DB_ID,timeZone:ss.getSpreadsheetTimeZone(),cacheSeconds:CACHE_SECONDS,tables:{}};
 Object.keys(TABLES).forEach(name=>{const sh=ss.getSheetByName(name);result.tables[name]=sh?Math.max(0,sh.getLastRow()-1):null;});
 result.generatedAt=now_().toISOString();return result;
}
