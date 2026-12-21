/**
 * HAMpa -> Heilsugögn (Google Sheets & Drive) samstilling.
 *
 * Uppsetning (tekur ~1 mínútu):
 * 1. Opnaðu Heilsuskrá á Google Sheets:
 *    Extensions -> Apps Script
 * 2. Límdu þennan kóða inn í Code.gs og vistaðu.
 * 3. Farðu í Project Settings -> Script Properties og bættu við:
 *    Property: SYNC_TOKEN
 *    Value:    <veldu þitt eigið leyniorð, t.d. 20+ stafir>
 * 4. Smelltu á Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Afritaðu Web app URL og límdu ásamt SYNC_TOKEN í HAMpa -> Stillingar -> Samstilling við Heilsugögn.
 */

var SPREADSHEET_ID = '1jUO7e87u3l8gzFEqyBdiZP4tFu3SZ2kk1m6xs6EGEPI';
var DRIVE_FOLDER_ID = '1Viq6oBqxglwEe_D_I1KG1bIiQyhGE9Ym';
var BACKUP_FILENAME = 'HAMpa_afrit.json';

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function doGet() {
  return jsonResponse({ ok: true, service: 'HAMpa Heilsugögn Sync' });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '';
    if (!raw) {
      return jsonResponse({ ok: false, error: 'Engin gögn bárust.' });
    }

    var payload = JSON.parse(raw);
    var expectedToken =
      PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN') || '';

    if (!expectedToken) {
      return jsonResponse({
        ok: false,
        error: 'SYNC_TOKEN vantar í Script Properties í Apps Script.',
      });
    }

    if (!payload.token || payload.token !== expectedToken) {
      return jsonResponse({
        ok: false,
        error: 'Rangur samstillingarlykill (SYNC_TOKEN).',
      });
    }

    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);

    if (Array.isArray(payload.feedRows)) {
      upsertFeedRows_(ss, payload.feedRows);
    }

    if (Array.isArray(payload.dailySummaries)) {
      upsertDailySummaries_(ss, payload.dailySummaries);
    }

    if (payload.backup) {
      saveDriveBackup_(payload.backup);
    }

    if (
      payload.screenTimeMinutes !== undefined ||
      payload.lateNightScreenMinutes !== undefined ||
      payload.weightKg !== undefined
    ) {
      upsertDeviceMetrics_(ss, payload);
    }

    return jsonResponse({
      ok: true,
      syncedAt: new Date().toISOString(),
      feedCount: Array.isArray(payload.feedRows) ? payload.feedRows.length : 0,
      dailyCount: Array.isArray(payload.dailySummaries)
        ? payload.dailySummaries.length
        : 0,
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function upsertDeviceMetrics_(ss, payload) {
  var sheet = ss.getSheetByName('Dagleg_skraning');
  if (!sheet) return;

  var dateKey =
    payload.dateKey ||
    Utilities.formatDate(new Date(), 'Atlantic/Reykjavik', 'yyyy-MM-dd');

  var lastRow = sheet.getLastRow();
  var targetRow = null;
  if (lastRow >= 2) {
    var existingDates = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingDates.length; i++) {
      var rawDate = existingDates[i][0];
      var key =
        rawDate instanceof Date
          ? Utilities.formatDate(rawDate, 'Atlantic/Reykjavik', 'yyyy-MM-dd')
          : String(rawDate || '').trim().slice(0, 10);
      if (key === dateKey) {
        targetRow = i + 2;
        break;
      }
    }
  }

  if (!targetRow) {
    targetRow = sheet.getLastRow() + 1;
    sheet.getRange(targetRow, 1).setValue(dateKey);
  }

  // Column K (11): Þyngd (kg)
  if (payload.weightKg !== undefined && payload.weightKg !== '') {
    sheet.getRange(targetRow, 11).setValue(Number(payload.weightKg));
  }
  // Column W (23): Skjátími (mín)
  if (payload.screenTimeMinutes !== undefined && payload.screenTimeMinutes !== '') {
    sheet.getRange(targetRow, 23).setValue(Number(payload.screenTimeMinutes));
  }
  // Column X (24): Kvöldskjátími >22 (mín)
  if (
    payload.lateNightScreenMinutes !== undefined &&
    payload.lateNightScreenMinutes !== ''
  ) {
    sheet
      .getRange(targetRow, 24)
      .setValue(Number(payload.lateNightScreenMinutes));
  }
}

function upsertFeedRows_(ss, feedRows) {
  var sheet = ss.getSheetByName('HAMpa_faerslur');
  if (!sheet) return;

  var lastRow = sheet.getLastRow();
  var idToRow = {};
  if (lastRow >= 2) {
    var existingIds = sheet.getRange(2, 8, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingIds.length; i++) {
      var idVal = String(existingIds[i][0] || '').trim();
      if (idVal) idToRow[idVal] = i + 2;
    }
  }

  var toAppend = [];
  for (var j = 0; j < feedRows.length; j++) {
    var r = feedRows[j];
    var rowValues = [
      r.dateKey || '',
      r.time || '',
      r.kind || '',
      r.emotions || '',
      r.moodEnergy || '',
      r.habits || '',
      r.note || '',
      r.hampaId || '',
    ];
    if (r.hampaId && idToRow[r.hampaId]) {
      sheet.getRange(idToRow[r.hampaId], 1, 1, 8).setValues([rowValues]);
    } else {
      toAppend.push(rowValues);
    }
  }

  if (toAppend.length > 0) {
    sheet
      .getRange(sheet.getLastRow() + 1, 1, toAppend.length, 8)
      .setValues(toAppend);
  }
}

function upsertDailySummaries_(ss, summaries) {
  var sheet = ss.getSheetByName('Dagleg_skraning');
  if (!sheet) return;

  var lastRow = sheet.getLastRow();
  var dateToRow = {};
  if (lastRow >= 2) {
    var existingDates = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < existingDates.length; i++) {
      var rawDate = existingDates[i][0];
      var key =
        rawDate instanceof Date
          ? Utilities.formatDate(rawDate, 'Atlantic/Reykjavik', 'yyyy-MM-dd')
          : String(rawDate || '').trim().slice(0, 10);
      if (key) dateToRow[key] = i + 2;
    }
  }

  for (var j = 0; j < summaries.length; j++) {
    var s = summaries[j];
    if (!s.dateKey) continue;

    // Columns L..T (columns 12..20) — leaves Garmin (A..K) and AI eval (U..V) intact
    var mentalCols = [
      s.morningMood === '' || s.morningMood === undefined ? '' : s.morningMood,
      s.morningEnergy === '' || s.morningEnergy === undefined
        ? ''
        : s.morningEnergy,
      s.eveningMood === '' || s.eveningMood === undefined ? '' : s.eveningMood,
      s.interest === '' || s.interest === undefined ? '' : s.interest,
      s.medsAndVitD || '',
      s.eveningPhone || '',
      s.eveningEating || '',
      s.hampaEmotionsAndNotes || '',
      s.thoughtRecordCount === '' || s.thoughtRecordCount === undefined
        ? ''
        : s.thoughtRecordCount,
    ];

    var targetRow = dateToRow[s.dateKey];
    if (targetRow) {
      sheet.getRange(targetRow, 12, 1, 9).setValues([mentalCols]);
    } else {
      var newRow = [s.dateKey, '', '', '', '', '', '', '', '', '', ''].concat(
        mentalCols,
      );
      var nextIdx = sheet.getLastRow() + 1;
      sheet.getRange(nextIdx, 1, 1, newRow.length).setValues([newRow]);
      dateToRow[s.dateKey] = nextIdx;
    }
  }
}

function saveDriveBackup_(backupObj) {
  var folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var json = JSON.stringify(backupObj, null, 2);
  var files = folder.getFilesByName(BACKUP_FILENAME);
  if (files.hasNext()) {
    var existing = files.next();
    existing.setContent(json);
  } else {
    folder.createFile(BACKUP_FILENAME, json, MimeType.PLAIN_TEXT);
  }
}
