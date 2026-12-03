/* Where the scorecard gets its event details and keeps picks.
   For now: event details come from data/<event>/event.json and the card
   stays on the player's device. The shared picks backend plugs in here. */
(function () {
  window.createPicksApi = function () {
    var EV = window.RUMBLE_EVENT || {};
    var empty = { pickers: [], results: {}, picksHidden: true };
    return {
      canSave: false,
      load: function (cb) {
        if (!EV.eventUrl || !window.fetch) return cb(empty);
        fetch(EV.eventUrl, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (ev) {
          cb({ pickers: [], picksHidden: true, suggest: ev.suggest, results: { announced: ev.announced || {}, lockAt: ev.lockAt || '' } });
        }).catch(function () { cb(empty); });
      },
      savePicksPost: function (payload, cb) { cb({ error: 'Saving is not open yet' }); },
      mine: function (name, pin, cb) { cb({ ok: false }); }
    };
  };
})();
