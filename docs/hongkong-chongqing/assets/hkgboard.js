/* Live HKG departures board — North America only.
   Source: Hong Kong International Airport's public flight-information feed, mirrored into this
   site as assets/hkg-data/<date>.json by the "HKG board data mirror" GitHub Action
   (.github/scripts/fetch_hkg_board.py). The browser cannot read the airport feed directly —
   it 403s every cross-origin request — so the board reads the same-origin mirrored copy,
   which is already trimmed to North America departures. The mirrored format matches the
   feed: [{ date, arrival, cargo, list: [{ time, flight:[{no,airline}], status,
   destination:[IATA], terminal, aisle, gate, ... }] }]. Field names are read defensively;
   if the mirrored data is missing or stale, the board says so and links to the official
   departures page. */
(function () {
  'use strict';
  var root = document.getElementById('hkgBoard');
  if (!root) return;

  var TRIP_DATE = '2027-01-04';
  var DATA_BASE = 'assets/hkg-data/';
  var OFFICIAL = 'https://www.hongkongairport.com/en/flights/departures/passenger.page';
  var REFRESH_MS = 2 * 60 * 1000;

  // IATA -> [city, country]. Only North American destinations are shown.
  var NA = {
    ANC:['Anchorage','US'], ATL:['Atlanta','US'], BOS:['Boston','US'], DFW:['Dallas–Fort Worth','US'],
    DEN:['Denver','US'], DTW:['Detroit','US'], EWR:['Newark','US'], HNL:['Honolulu','US'],
    IAD:['Washington Dulles','US'], IAH:['Houston','US'], JFK:['New York JFK','US'], LAS:['Las Vegas','US'],
    LAX:['Los Angeles','US'], MIA:['Miami','US'], MSP:['Minneapolis','US'], ORD:['Chicago O\'Hare','US'],
    PDX:['Portland','US'], PHX:['Phoenix','US'], SAN:['San Diego','US'], SEA:['Seattle','US'],
    SFO:['San Francisco','US'], SJC:['San Jose','US'], SLC:['Salt Lake City','US'],
    YVR:['Vancouver','CA'], YYZ:['Toronto','CA'], YUL:['Montréal','CA'], YYC:['Calgary','CA'],
    MEX:['Mexico City','MX']
  };
  var AIRLINES = { CPA:'Cathay Pacific', CX:'Cathay Pacific', UAL:'United', UA:'United', DAL:'Delta', DL:'Delta',
    ACA:'Air Canada', AC:'Air Canada', AAL:'American', AA:'American', HKE:'HK Express', UO:'HK Express',
    HKA:'Hong Kong Airlines', HX:'Hong Kong Airlines', EVA:'EVA Air', BR:'EVA Air', CAL:'China Airlines', CI:'China Airlines' };

  var state = { which: 'trip', filter: 'ALL', rows: [], fetchedAt: null, error: null, loading: false, stale: false };
  var timer = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hkToday() { // today's date in Hong Kong time (UTC+8), as YYYY-MM-DD
    var d = new Date(Date.now() + 8 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function dateFor(which) { return which === 'trip' ? TRIP_DATE : hkToday(); }
  function pretty(date) {
    var p = date.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function statusClass(s) {
    var t = (s || '').toLowerCase();
    if (/cancel/.test(t)) return 'bad';
    if (/delay|late|est\b|expected/.test(t)) return 'late';
    if (/board|final|gate open|gate clos|closing|check/.test(t)) return 'go';
    if (/dep|airborne|left/.test(t)) return 'done';
    if (/on time|ontime|sched/.test(t)) return 'ok';
    return '';
  }

  function normalise(json) {
    var out = [];
    (Array.isArray(json) ? json : [json]).forEach(function (day) {
      var list = day && day.list ? day.list : (Array.isArray(day) ? day : []);
      list.forEach(function (f) {
        var dests = [].concat(f.destination || f.dest || []);
        var code = null;
        for (var i = 0; i < dests.length; i++) { var c = String(dests[i]).toUpperCase().trim(); if (NA[c]) { code = c; break; } }
        if (!code) return;
        var fl = [].concat(f.flight || []);
        var main = fl[0] || {};
        var nos = fl.map(function (x) { return x.no; }).filter(Boolean);
        var carrier = String(main.airline || (main.no || '').replace(/\s*\d.*$/, '')).toUpperCase();
        out.push({
          time: String(f.time || ''), code: code, city: NA[code][0], country: NA[code][1],
          no: nos[0] || '', codeshares: nos.slice(1), airline: AIRLINES[carrier] || carrier || '',
          status: String(f.status || '').trim(), terminal: f.terminal ? String(f.terminal) : '',
          aisle: f.aisle ? String(f.aisle) : '', gate: f.gate ? String(f.gate) : '', stand: f.stand ? String(f.stand) : ''
        });
      });
    });
    out.sort(function (a, b) { return a.time < b.time ? -1 : a.time > b.time ? 1 : 0; });
    return out;
  }

  function cacheKey(date) { return 'hkg-board-v1:' + date; }
  function load() {
    var date = dateFor(state.which);
    state.loading = true; state.error = null; draw();
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var t = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
    return fetch(DATA_BASE + encodeURIComponent(date) + '.json?t=' + Date.now(), { signal: ctl ? ctl.signal : undefined, cache: 'no-store' })
      .then(function (r) { if (t) clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json().catch(function () { throw new Error('unexpected response from the airport'); }); })
      .then(function (json) {
        state.rows = normalise(json); state.fetchedAt = new Date(); state.stale = false; state.loading = false;
        try { localStorage.setItem(cacheKey(date), JSON.stringify({ t: Date.now(), rows: state.rows })); } catch (e) {}
        draw();
      })
      .catch(function (err) {
        if (t) clearTimeout(t);
        var why = err && err.name === 'AbortError' ? 'timed out'
          : (err && /HTTP 404/.test(err.message) ? 'the mirrored data for that date has not been published yet'
          : (err && /Failed to fetch|NetworkError|Load failed/i.test(err.message) ? 'no connection' : (err && err.message) || 'failed'));
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(cacheKey(date)) || 'null'); } catch (e) {}
        if (saved && saved.rows) { state.rows = saved.rows; state.fetchedAt = new Date(saved.t); state.stale = true; }
        else { state.rows = []; state.fetchedAt = null; state.stale = false; }
        state.error = why; state.loading = false; draw();
      });
  }

  function chipRow(counts) {
    var wrap = el('div', 'hb-chips');
    var codes = Object.keys(counts).sort();
    function chip(label, val) {
      var b = el('button', 'hb-chip', label); b.type = 'button';
      b.setAttribute('aria-pressed', String(state.filter === val));
      b.addEventListener('click', function () { state.filter = val; draw(); });
      wrap.appendChild(b);
    }
    chip('All (' + state.rows.length + ')', 'ALL');
    codes.forEach(function (c) { chip(c + ' (' + counts[c] + ')', c); });
    return wrap;
  }

  function draw() {
    root.textContent = '';
    var card = el('div', 'hb');
    var top = el('div', 'hb-top');
    var seg = el('div', 'hb-seg');
    [['trip', 'Jan 4'], ['today', 'Today (preview)']].forEach(function (p) {
      var b = el('button', null, p[1]); b.type = 'button';
      b.setAttribute('aria-pressed', String(state.which === p[0]));
      b.addEventListener('click', function () { state.which = p[0]; state.filter = 'ALL'; load(); });
      seg.appendChild(b);
    });
    top.appendChild(seg);
    var rf = el('button', 'hb-refresh', state.loading ? 'Loading…' : 'Refresh'); rf.type = 'button';
    rf.addEventListener('click', load); top.appendChild(rf);
    var date = dateFor(state.which);
    var meta = pretty(date) + ' · Hong Kong time';
    if (state.fetchedAt) meta += ' · ' + (state.stale ? 'saved copy from ' : 'updated ') + pad(state.fetchedAt.getHours()) + ':' + pad(state.fetchedAt.getMinutes());
    top.appendChild(el('div', 'hb-meta', meta));
    card.appendChild(top);

    if (state.error) {
      var err = el('div', 'hb-err');
      err.appendChild(document.createTextNode('Couldn’t load the live board (' + state.error + '). '));
      err.appendChild(document.createTextNode(state.stale ? 'Showing the last saved copy below. ' : ''));
      var a = el('a', null, 'Open the official HKG departures board'); a.href = OFFICIAL; a.target = '_blank'; a.rel = 'noopener';
      err.appendChild(a); err.appendChild(document.createTextNode('.'));
      card.appendChild(err);
    }

    var rows = state.rows;
    if (rows.length) {
      var counts = {}; rows.forEach(function (r) { counts[r.code] = (counts[r.code] || 0) + 1; });
      if (state.filter !== 'ALL' && !counts[state.filter]) state.filter = 'ALL';
      card.appendChild(chipRow(counts));
      var ul = el('ul', 'hb-list');
      rows.filter(function (r) { return state.filter === 'ALL' || r.code === state.filter; }).forEach(function (r) {
        var li = el('li', 'hb-row');
        li.appendChild(el('div', 'hb-time', r.time));
        var main = el('div', 'hb-main');
        main.appendChild(el('div', 'hb-dest', r.city + ' (' + r.code + ')'));
        var sub = (r.airline ? r.airline + ' ' : '') + r.no + (r.codeshares.length ? ' · also ' + r.codeshares.join(', ') : '');
        main.appendChild(el('div', 'hb-sub', sub));
        li.appendChild(main);
        var right = el('div', 'hb-right');
        var g = el('div', 'hb-gate');
        if (r.gate) { g.appendChild(document.createTextNode('Gate ')); g.appendChild(el('b', null, r.gate)); }
        else g.appendChild(document.createTextNode('Gate TBA'));
        right.appendChild(g);
        var loc = [r.terminal ? 'T' + String(r.terminal).replace(/^T/i, '') : '', r.aisle ? 'Check-in ' + r.aisle : ''].filter(Boolean).join(' · ');
        if (loc) right.appendChild(el('div', 'hb-sub', loc));
        if (r.status) right.appendChild(el('div', 'hb-status ' + statusClass(r.status), r.status));
        li.appendChild(right);
        ul.appendChild(li);
      });
      card.appendChild(ul);
    } else if (!state.error && !state.loading) {
      card.appendChild(el('div', 'hb-empty', state.which === 'trip'
        ? 'No North America departures listed for Jan 4 yet. The airport only publishes about two weeks ahead, and the mirrored copy appears once it does — check back then, or tap "Today (preview)" to see how the board works.'
        : 'No North America departures listed for today.'));
    } else if (state.loading && !rows.length) {
      card.appendChild(el('div', 'hb-empty', 'Loading departures…'));
    }

    var foot = el('div', 'hb-foot');
    foot.appendChild(document.createTextNode('Data from Hong Kong International Airport, mirrored into this site by a scheduled job (about every 20 minutes) and re-read every 2 minutes while this page is open. Times, gates and status can change; always confirm on the airport screens and with your airline. Standby loads are not shown here. '));
    var o = el('a', null, 'Official board'); o.href = OFFICIAL; o.target = '_blank'; o.rel = 'noopener';
    foot.appendChild(o); foot.appendChild(document.createTextNode('.'));
    card.appendChild(foot);
    root.appendChild(card);
  }

  // Jan 4 is the default once it is within a day or two; before that, preview today so the board is visibly working.
  function pickDefault() {
    var t = Date.parse(TRIP_DATE + 'T00:00:00+08:00'), n = Date.now();
    state.which = (t - n) < 36 * 3600 * 1000 ? 'trip' : 'today';
  }
  function schedule() {
    clearInterval(timer);
    timer = setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
  }
  pickDefault(); draw(); load(); schedule();
  document.addEventListener('visibilitychange', function () { if (!document.hidden && state.fetchedAt && Date.now() - state.fetchedAt > REFRESH_MS) load(); });
})();
