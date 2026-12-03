/**
 * Shared multi-event picks client.
 *
 * Usage on any event picks page:
 *
 *   <script src="<path>/js/picks-api.js"></script>
 *   <script>
 *     var api = createPicksApi('backlash2026'); // unique event key
 *     api.savePicks({ name, saved, picks, pin }, cb);   // pin enforces identity claim
 *     api.saveResults({ results }, cb);
 *     api.verifyPin(name, pin, function(res) { res.ok; });
 *     api.load(function(data) { data.pickers; data.results; data.hasPin; });
 *   </script>
 *
 * Every event uses the same Apps Script Web App URL. The "event" key
 * decides which sheet tab is read/written, and tabs are auto-created
 * on first save. Picks and results are stored as JSON blobs so any
 * payload shape works.
 *
 * PIN claim system:
 *   On the first save for a name, the picks page passes a 4-digit pin.
 *   The server stores a salted SHA-256 hash inside the picks blob.
 *   Future saves for that name MUST present a matching pin or the
 *   server returns { status: 'pin-mismatch' } and refuses to overwrite.
 *   load responses include data.hasPin = { '<lowercased name>': true } so
 *   the client knows which entries are claimed.
 */
(function(global) {
  var API_URL = 'https://script.google.com/macros/s/AKfycbyuaTPvpsYHObAOmYSWwmr-o-QiqZenJeaF7IoCFDXcpybzM38KCClYiUoXchvQ3ZedCw/exec';
  global.PICKS_API_URL = API_URL;

  function jsonpRequest(url, callback, timeoutMs) {
    var script = document.createElement('script');
    var cbName = '_pa_cb_' + Math.random().toString(36).slice(2) + '_' + Date.now();
    var done = false;
    global[cbName] = function(data) {
      if (done) return; done = true;
      callback(data);
      try { delete global[cbName]; } catch (e) { global[cbName] = null; }
      if (script.parentNode) script.parentNode.removeChild(script);
    };
    script.onerror = function() {
      if (done) return; done = true;
      if (script.parentNode) script.parentNode.removeChild(script);
      callback({ error: 'network' });
    };
    setTimeout(function() {
      if (done) return; done = true;
      global[cbName] = function() {};
      callback({ error: 'timeout' });
    }, timeoutMs || 8000);
    var sep = url.indexOf('?') === -1 ? '?' : '&';
    script.src = url + sep + 'callback=' + cbName + '&t=' + Date.now();
    document.head.appendChild(script);
  }

  global.createPicksApi = function(eventKey, opts) {
    opts = opts || {};
    // Pass { format: '' } or { format: null } to opt OUT of JSON storage mode
    // (e.g. for the legacy WM42 column-per-match sheet). Default is JSON mode.
    var format = ('format' in opts) ? opts.format : 'json';
    var ev = encodeURIComponent(eventKey);

    function save(payload, callback) {
      payload = payload || {};
      payload.event = eventKey;
      if (format) payload.format = format;
      var encoded = encodeURIComponent(JSON.stringify(payload));
      var url = API_URL + '?action=save&event=' + ev + '&data=' + encoded;
      jsonpRequest(url, function(data) {
        if (callback) callback(data || {});
      }, 10000);
    }

    return {
      eventKey: eventKey,
      apiUrl: API_URL,
      savePicks: function(data, cb) {
        data = data || {};
        data.type = 'picks';
        save(data, cb);
      },
      saveResults: function(data, cb) {
        data = data || {};
        data.type = 'results';
        save(data, cb);
      },
      load: function(cb) {
        var url = API_URL + '?action=load&event=' + ev;
        jsonpRequest(url, function(data) {
          cb(data && !data.error ? data : { pickers: [], results: {}, hasPin: {}, error: data && data.error });
        });
      },
      // Own card, even while other cards are hidden before the lock. Needs the name's PIN.
      mine: function(name, pin, cb) {
        var url = API_URL + '?action=mine&event=' + ev + '&name=' + encodeURIComponent(name) + '&pin=' + encodeURIComponent(pin);
        jsonpRequest(url, function(data) { cb(data && !data.error ? data : { ok: false, error: data && data.error }); });
      },
      // Checks the commissioner PIN against the one stored on the server.
      admin: function(pin, cb) {
        var url = API_URL + '?action=admin&pin=' + encodeURIComponent(pin);
        jsonpRequest(url, function(data) { cb(data && !data.error ? data : { ok: false, error: data && data.error }); });
      },
      // Royal Rumble entry and elimination tables from Wikipedia, e.g. page = 'Royal_Rumble_(2027)'.
      wiki: function(page, cb) {
        var url = API_URL + '?action=wiki&page=' + encodeURIComponent(page);
        jsonpRequest(url, function(data) { cb(data && !data.error ? data : { ok: false, error: data && data.error }); }, 20000);
      },
      // A full Rumble card (60 names) is too long for a URL, so it goes by POST.
      // The reply cannot be read from another site: confirm with mine(name, pin).
      savePicksPost: function(data, cb) {
        data = data || {};
        data.type = 'picks'; data.event = eventKey;
        if (format) data.format = format;
        try {
          fetch(API_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) })
            .then(function() { if (cb) cb({ sent: true }); })
            .catch(function() { if (cb) cb({ error: 'network' }); });
        } catch (e) { if (cb) cb({ error: 'network' }); }
      },
      // Large results (a full Rumble log) do not fit in a URL, so they go by POST.
      // The reply cannot be read from another site, so the caller confirms with load().
      saveResultsPost: function(data, cb) {
        data = data || {};
        data.type = 'results'; data.event = eventKey;
        if (format) data.format = format;
        try {
          fetch(API_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) })
            .then(function() { if (cb) cb({ sent: true }); })
            .catch(function() { if (cb) cb({ error: 'network' }); });
        } catch (e) { if (cb) cb({ error: 'network' }); }
      },
      verifyPin: function(name, pin, cb) {
        var url = API_URL + '?action=verify&event=' + ev + '&name=' + encodeURIComponent(name) + '&pin=' + encodeURIComponent(pin);
        jsonpRequest(url, function(data) {
          cb(data && !data.error ? data : { ok: false, error: data && data.error });
        });
      }
    };
  };
})(window);
