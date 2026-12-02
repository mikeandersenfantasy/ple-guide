/**
 * WWE PLE Guide — Multi-event picks API
 *
 * One Google Sheet, one tab per event, one results tab per event.
 *
 * Sheet tab naming convention:
 *   "<event>"          → picks tab (e.g. "wm42", "backlash2026", "rr2027")
 *   "<event>-results"  → results tab (e.g. "wm42-results", "backlash2026-results")
 *
 * Two storage modes per tab:
 *   • Flat column-per-match (legacy WM42 mode) — used when payload has no
 *     "format" field. Picks tab columns: Name | Saved | <matchId1> | <matchId2> | ...
 *     Results tab columns: MatchID | Winner.
 *   • JSON blob mode — used when payload.format === "json" (any new event).
 *     Picks tab columns: Name | Saved | PicksJSON. Results tab: A1 = "ResultsJSON",
 *     A2 = JSON string. Works for any payload shape.
 *
 * The mode is determined per-tab by what's in the header row, so the WM42
 * tab keeps working in flat mode while every new event uses JSON mode.
 *
 * Adding a new event: point the page at ?event=<new-event>&format=json. No
 * Apps Script edits required — tabs are auto-created on first save.
 *
 * Backwards compatible: requests without "event" default to "wm42".
 *
 * Added December 2026 (Royal Rumble scorecards). All optional, older pages keep working:
 *   • Admin PIN on the server. Set Script Property ADMIN_PIN (Project Settings →
 *     Script Properties). Once set, results can only be saved with that PIN.
 *   • Server-side lock. If an event's results JSON has "lockAt", picks saved
 *     after that time are refused with { status: 'locked' }.
 *   • Hidden cards. If results JSON has "hidePicks": true, other people's picks
 *     are not sent to the browser until lockAt has passed. action=mine returns
 *     your own card when the name and PIN match.
 *   • action=wiki pulls a Royal Rumble entry and elimination table from Wikipedia.
 */

var DEFAULT_EVENT = 'wm42';
var JSON_PICKS_HEADERS = ['Name', 'Saved', 'PicksJSON'];

function doGet(e) {
  var action = e.parameter.action || 'load';
  var callback = e.parameter.callback || '';
  var event = sanitizeEvent(e.parameter.event);

  if (action === 'save') {
    var dataStr = e.parameter.data || '{}';
    var payload = JSON.parse(decodeURIComponent(dataStr));
    if (!payload.event) payload.event = event;
    var result = handleSave(payload);
    return jsonpResponse(result || { status: 'ok' }, callback);
  }

  if (action === 'admin') {
    return jsonpResponse(adminStatus((e.parameter.pin || '').toString()), callback);
  }

  if (action === 'mine') {
    return jsonpResponse(loadMine(event, (e.parameter.name || '').toString(), (e.parameter.pin || '').toString()), callback);
  }

  if (action === 'wiki') {
    return jsonpResponse(fetchRumbleFromWikipedia((e.parameter.page || '').toString()), callback);
  }

  if (action === 'verify') {
    var name = (e.parameter.name || '').toString();
    var pin = (e.parameter.pin || '').toString();
    return jsonpResponse({ ok: verifyPin(event, name, pin) }, callback);
  }

  return jsonpResponse(loadEvent(event), callback);
}

function doPost(e) {
  var payload = JSON.parse(e.postData.contents);
  if (!payload.event) payload.event = DEFAULT_EVENT;
  var result = handleSave(payload);
  return ContentService.createTextOutput(JSON.stringify(result || { status: 'ok' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonpResponse(obj, callback) {
  var json = JSON.stringify(obj);
  var output = callback ? callback + '(' + json + ')' : json;
  return ContentService.createTextOutput(output)
    .setMimeType(callback ? ContentService.MimeType.JAVASCRIPT : ContentService.MimeType.JSON);
}

// ── ADMIN PIN (kept on the server, never in page source) ─────────────
function getAdminPin() {
  return (PropertiesService.getScriptProperties().getProperty('ADMIN_PIN') || '').toString();
}

function adminStatus(pin) {
  var real = getAdminPin();
  if (!real) return { ok: true, configured: false };
  return { ok: pin === real, configured: true };
}

// ── EVENT RESULTS BLOB (JSON mode only) ──────────────────────────────
function readResultsJson(event) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(event + '-results');
  if (!sheet) return {};
  var data = sheet.getDataRange().getValues();
  if (!data.length || data[0][0] !== 'ResultsJSON') return {};
  try { return data[1] && data[1][0] ? JSON.parse(data[1][0]) : {}; } catch (err) { return {}; }
}

function isLocked(resultsJson) {
  if (!resultsJson || !resultsJson.lockAt) return false;
  var t = new Date(resultsJson.lockAt).getTime();
  return !isNaN(t) && Date.now() >= t;
}

function loadMine(event, name, pin) {
  if (!name || !pin || !verifyPin(event, name, pin)) return { ok: false };
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(event);
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] && data[i][0].toString().toLowerCase() === name.toLowerCase()) {
      var blob = {};
      try { blob = JSON.parse(data[i][2] || '{}'); } catch (err) { blob = {}; }
      return { ok: true, name: data[i][0], saved: data[i][1], picks: stripInternalKeys(blob) };
    }
  }
  return { ok: false };
}

// ── WIKIPEDIA: Royal Rumble entry and elimination tables ─────────────
// Only pages titled "Royal_Rumble_(YYYY)" are allowed, so this cannot be used to fetch anything else.
function fetchRumbleFromWikipedia(page) {
  page = page.replace(/ /g, '_');
  if (!/^Royal_Rumble_\(\d{4}\)$/.test(page)) return { ok: false, error: 'bad-page' };
  var res = UrlFetchApp.fetch('https://en.wikipedia.org/w/index.php?title=' + encodeURIComponent(page) + '&action=raw', { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'http-' + res.getResponseCode() };
  var parsed = parseRumbleWikitext(res.getContentText());
  parsed.ok = !!(parsed.mens.length || parsed.womens.length);
  parsed.page = page;
  return parsed;
}

function cleanWikiCell(cell) {
  var s = String(cell || '');
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '');
  s = s.replace(/\{\{sort\|[^|}]*\|([^}]*)\}\}/gi, '$1').replace(/\{\{efn[\s\S]*?\}\}/gi, '').replace(/\{\{[^}]*\}\}/g, '');
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]+>/g, '');
  return s.replace(/^\s*\|+/, '').replace(/\s+/g, ' ').trim();
}

function parseRumbleWikitext(text) {
  var out = { mens: [], womens: [] };
  var re = /={2,4}\s*(Men's|Women's)[^=\n]*entrances and eliminations\s*={2,4}([\s\S]*?)(?=\n={2,4}[^=]|$)/gi;
  var m;
  while ((m = re.exec(text)) !== null) {
    var key = /^women/i.test(m[1]) ? 'womens' : 'mens';
    var start = m[2].indexOf('{|');
    var end = m[2].indexOf('\n|}', start);
    if (start < 0) continue;
    var table = m[2].slice(start, end < 0 ? m[2].length : end);
    var rows = table.split(/\n\|-[^\n]*/).slice(1);
    for (var r = 0; r < rows.length; r++) {
      var body = rows[r].replace(/\n\s*\|(?!\|)/g, '||').replace(/^[\s|]+/, '');
      if (/^\s*!/.test(rows[r])) continue;
      var cells = body.split('||').map(cleanWikiCell);
      if (cells.length < 7) continue;
      var draw = parseInt(cells[0], 10);
      if (isNaN(draw)) continue;
      var winner = /winner/i.test(cells[4]);
      var tm = /(\d+):(\d+)(?::(\d+))?/.exec(cells[5]);
      var secs = tm ? (tm[3] ? (+tm[1]) * 3600 + (+tm[2]) * 60 + (+tm[3]) : (+tm[1]) * 60 + (+tm[2])) : null;
      out[key].push({
        draw: draw,
        name: cells[1],
        status: cells[2],
        order: winner ? null : (parseInt(cells[3], 10) || null),
        by: winner ? [] : cells[4].split(/\s*(?:,|&| and )\s*/).filter(function(x) { return x; }),
        seconds: secs,
        elims: parseInt(cells[6], 10) || 0,
        winner: winner
      });
    }
    out[key].sort(function(a, b) { return a.draw - b.draw; });
  }
  return out;
}

function sanitizeEvent(raw) {
  var v = (raw || DEFAULT_EVENT).toString().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  return v || DEFAULT_EVENT;
}

function hashPin(event, name, pin) {
  if (!pin) return '';
  var raw = event + ':' + name.toLowerCase() + ':' + pin;
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw);
  return Utilities.base64Encode(bytes);
}

function verifyPin(event, name, pin) {
  if (!name || !pin) return false;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(event);
  if (!sheet) return false;
  var data = sheet.getDataRange().getValues();
  var headers = data[0] || [];
  if (headers[2] !== 'PicksJSON') return false;
  for (var i = 1; i < data.length; i++) {
    if (!data[i][0]) continue;
    if (data[i][0].toString().toLowerCase() === name.toLowerCase()) {
      var blob = {};
      try { blob = JSON.parse(data[i][2] || '{}'); } catch (err) { return false; }
      if (!blob.__pinHash) return true; // legacy / unset → first claim wins
      return blob.__pinHash === hashPin(event, name, pin);
    }
  }
  return false;
}

function stripInternalKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  var out = {};
  Object.keys(obj).forEach(function(k) {
    if (k.indexOf('__') !== 0) out[k] = obj[k];
  });
  return out;
}

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    if (headers && headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
  }
  return sheet;
}

function loadEvent(event) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var picksSheet = ss.getSheetByName(event);
  var pickers = [];
  var hasPin = {};
  if (picksSheet) {
    var data = picksSheet.getDataRange().getValues();
    var headers = data[0] || [];
    var jsonMode = headers[2] === 'PicksJSON';
    for (var i = 1; i < data.length; i++) {
      if (!data[i][0]) continue;
      if (jsonMode) {
        var raw = {};
        try { raw = JSON.parse(data[i][2] || '{}'); } catch (err) { raw = {}; }
        if (raw.__pinHash) hasPin[String(data[i][0]).toLowerCase()] = true;
        pickers.push({ name: data[i][0], saved: data[i][1], picks: stripInternalKeys(raw) });
      } else {
        var flat = {};
        for (var c = 2; c < headers.length; c++) {
          if (headers[c] && data[i][c]) flat[headers[c]] = data[i][c];
        }
        pickers.push({ name: data[i][0], saved: data[i][1], picks: flat });
      }
    }
  }

  var resultsSheet = ss.getSheetByName(event + '-results');
  var results = {};
  if (resultsSheet) {
    var rData = resultsSheet.getDataRange().getValues();
    var rHeaders = rData[0] || [];
    if (rHeaders[0] === 'ResultsJSON') {
      var raw = rData[1] && rData[1][0];
      try { results = raw ? JSON.parse(raw) : {}; } catch (err) { results = {}; }
    } else {
      for (var j = 1; j < rData.length; j++) {
        if (rData[j][0] && rData[j][1]) results[rData[j][0]] = rData[j][1];
      }
    }
  }

  var hidden = false;
  if (results && results.hidePicks && !isLocked(results)) {
    hidden = true;
    pickers = pickers.map(function(p) { return { name: p.name, saved: p.saved, picks: {} }; });
  }

  return { pickers: pickers, results: results, event: event, hasPin: hasPin, picksHidden: hidden, serverTime: new Date().toISOString(), adminPinSet: !!getAdminPin() };
}

function handleSave(payload) {
  var event = sanitizeEvent(payload.event);
  var jsonMode = payload.format === 'json';

  if (payload.type === 'picks') {
    var sheet = getOrCreateSheet(event, jsonMode ? JSON_PICKS_HEADERS : ['Name', 'Saved']);
    var data = sheet.getDataRange().getValues();
    var headers = data[0] || [];

    if (jsonMode) {
      if (isLocked(readResultsJson(event))) return { status: 'locked' };
      if (headers[0] !== 'Name' || headers[1] !== 'Saved' || headers[2] !== 'PicksJSON') {
        sheet.clear();
        sheet.getRange(1, 1, 1, JSON_PICKS_HEADERS.length).setValues([JSON_PICKS_HEADERS]);
        data = sheet.getDataRange().getValues();
      }
      // PIN claim enforcement: if a row already exists for this name with a pinHash,
      // the incoming save MUST present a matching pin. Otherwise reject.
      var existingRowIdx = -1;
      var existingBlob = null;
      for (var i = 1; i < data.length; i++) {
        if (data[i][0] && data[i][0].toString().toLowerCase() === payload.name.toLowerCase()) {
          existingRowIdx = i;
          try { existingBlob = JSON.parse(data[i][2] || '{}'); } catch (err) { existingBlob = {}; }
          break;
        }
      }
      var incomingPin = (payload.pin || '').toString();
      var newHash = incomingPin ? hashPin(event, payload.name, incomingPin) : '';
      if (existingBlob && existingBlob.__pinHash) {
        if (newHash !== existingBlob.__pinHash) {
          return { status: 'pin-mismatch' };
        }
      }
      // Build picks blob: copy any non-internal keys from payload.picks, then attach pinHash
      var picksObj = stripInternalKeys(payload.picks || {});
      if (newHash) picksObj.__pinHash = newHash;
      else if (existingBlob && existingBlob.__pinHash) picksObj.__pinHash = existingBlob.__pinHash;
      var json = JSON.stringify(picksObj);
      var jsonRow = [payload.name, payload.saved, json];
      if (existingRowIdx >= 0) {
        sheet.getRange(existingRowIdx + 1, 1, 1, jsonRow.length).setValues([jsonRow]);
      } else {
        sheet.appendRow(jsonRow);
      }
      return { status: 'ok' };
    }

    // ── Flat column-per-match mode (legacy WM42) ───────────────────
    var picks = payload.picks || {};
    var matchIds = Object.keys(picks);

    if (headers.length < 2) {
      headers = ['Name', 'Saved'];
      sheet.getRange(1, 1, 1, 2).setValues([headers]);
    }

    var allMatchIds = [];
    for (var h = 2; h < headers.length; h++) {
      if (headers[h] && allMatchIds.indexOf(headers[h]) === -1) allMatchIds.push(headers[h]);
    }
    matchIds.forEach(function(mid) {
      if (allMatchIds.indexOf(mid) === -1) allMatchIds.push(mid);
    });

    var newHeaders = ['Name', 'Saved'].concat(allMatchIds);
    if (newHeaders.length !== headers.length) {
      sheet.getRange(1, 1, 1, newHeaders.length).setValues([newHeaders]);
      headers = newHeaders;
      data = sheet.getDataRange().getValues();
    } else {
      headers = newHeaders;
    }

    var row = [payload.name, payload.saved];
    for (var c2 = 2; c2 < headers.length; c2++) {
      var matchId2 = headers[c2];
      row.push(picks[matchId2] || '');
    }

    var found = false;
    for (var k = 1; k < data.length; k++) {
      if (data[k][0] && data[k][0].toString().toLowerCase() === payload.name.toLowerCase()) {
        sheet.getRange(k + 1, 1, 1, row.length).setValues([row]);
        found = true;
        break;
      }
    }
    if (!found) sheet.appendRow(row);
    return;
  }

  if (payload.type === 'results') {
    var realPin = getAdminPin();
    if (realPin && (payload.adminPin || '').toString() !== realPin) return { status: 'admin-pin' };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var resultsSheet = ss.getSheetByName(event + '-results');
    if (!resultsSheet) {
      resultsSheet = ss.insertSheet(event + '-results');
      if (jsonMode) resultsSheet.getRange(1, 1).setValue('ResultsJSON');
      else resultsSheet.getRange(1, 1, 1, 2).setValues([['MatchID', 'Winner']]);
    }

    if (jsonMode) {
      resultsSheet.clear();
      resultsSheet.getRange(1, 1).setValue('ResultsJSON');
      resultsSheet.getRange(2, 1).setValue(JSON.stringify(payload.results || {}));
      return { status: 'ok' };
    }

    var lastRow = resultsSheet.getLastRow();
    if (lastRow > 1) resultsSheet.getRange(2, 1, lastRow - 1, 2).clearContent();
    var rrows = [];
    Object.keys(payload.results || {}).forEach(function(rk) {
      rrows.push([rk, payload.results[rk]]);
    });
    if (rrows.length > 0) resultsSheet.getRange(2, 1, rrows.length, 2).setValues(rrows);
  }
}
