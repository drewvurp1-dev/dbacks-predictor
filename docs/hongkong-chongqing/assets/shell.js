/* Shared shell behaviour:
   1. the slide-in sidebar nav
   2. light scrollytelling — reveal-on-scroll, cover-hero fade, app-bar melt

   Progressive enhancement — with no JS, the hub still links every day, every
   day page keeps its bottom prev/next bar, and all content is visible. */
(function () {
  var body = document.body;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── 1. sidebar drawer ──────────────────────────────────────────── */
  (function () {
    var drawer = document.getElementById('drawer');
    var scrim = document.getElementById('scrim');
    var toggle = document.getElementById('navToggle');
    if (!drawer || !scrim || !toggle) return;

    function open() {
      drawer.classList.add('open');
      scrim.classList.add('open');
      body.classList.add('no-scroll');
      toggle.setAttribute('aria-expanded', 'true');
    }
    function close() {
      drawer.classList.remove('open');
      scrim.classList.remove('open');
      body.classList.remove('no-scroll');
      toggle.setAttribute('aria-expanded', 'false');
    }
    toggle.addEventListener('click', function () {
      drawer.classList.contains('open') ? close() : open();
    });
    scrim.addEventListener('click', close);
    drawer.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    var here = (location.pathname.split('/').pop() || 'index.html');
    var links = drawer.querySelectorAll('nav a');
    for (var i = 0; i < links.length; i++) {
      var href = links[i].getAttribute('href') || '';
      if (href === here || (here === '' && href === 'index.html')) {
        links[i].setAttribute('aria-current', 'page');
      }
    }
  })();

  /* ── 2. reveal content as it scrolls into view ──────────────────── */
  (function () {
    var els = document.querySelectorAll('.reveal');
    if (!els.length) return;
    if (reduce || !('IntersectionObserver' in window)) {
      for (var i = 0; i < els.length; i++) els[i].classList.add('in');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    els.forEach(function (el) { io.observe(el); });
  })();

  /* ── 3. cover hero: fade the title on scroll, melt the chrome ────── */
  (function () {
    var hero = document.querySelector('.hero--full');
    if (!hero) return;

    body.classList.add('at-hero');

    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var p = Math.min(1, Math.max(0, window.scrollY / (hero.offsetHeight || 1)));

        /* The chrome melts away while the artwork owns the screen.
           This is driven off scroll position rather than an
           IntersectionObserver on purpose: IO delivers BATCHED entries,
           and a fast or momentum scroll crosses several thresholds in
           one callback. Reading a single entry out of that batch applies
           stale state, which left `at-hero` stuck on — so the bottom nav
           stayed pushed out of place even once the hero was long gone. */
        body.classList.toggle('at-hero', p < 0.5);

        if (!reduce) {
          hero.style.setProperty('--hero-scroll', p.toFixed(3));
          // also on :root, so fixed layers outside the hero (a full-screen
          // background, a blur overlay) can drive off the same progress
          document.documentElement.style.setProperty('--hero-scroll', p.toFixed(3));
        }
        ticking = false;
      });
    }
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll, { passive: true });
    /* A backgrounded tab never runs requestAnimationFrame, so a scroll
       that lands right before you switch away leaves `ticking` latched
       and the handler dead for good. Clear it and re-sync on return. */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { ticking = false; onScroll(); }
    });
    onScroll();
  })();

  /* ── 4. currency converter — floating button + pop-up ─────────────
     HKD / CNY / MOP / USD, the four currencies this trip touches.
     Rates are per 1 USD. The baked-in fallback (Dec 27, 2026) keeps
     it working offline / behind the Great Firewall with no VPN; when
     the network allows, a fresh rate is fetched once and cached for
     12 hours in localStorage. */
  (function () {
    var FALLBACK = { USD: 1, HKD: 7.838, CNY: 6.682, MOP: 8.073 };
    var FALLBACK_DATE = 'Dec 27, 2026';
    var CUR = [
      { code: 'HKD', sym: 'HK$', name: 'Hong Kong $' },
      { code: 'CNY', sym: '¥',   name: 'Yuan' },
      { code: 'MOP', sym: 'MOP$', name: 'Pataca' },
      { code: 'USD', sym: 'US$', name: 'US $' }
    ];
    var rates = FALLBACK, ratesDate = FALLBACK_DATE, live = false;

    try {
      var cached = JSON.parse(localStorage.getItem('hkfx-rates') || 'null');
      if (cached && cached.rates && Date.now() - cached.at < 12 * 3600 * 1000) {
        rates = cached.rates; ratesDate = cached.date; live = true;
      }
    } catch (e) { /* private mode etc. — fallback rates still work */ }

    /* Default to the money in your pocket on this page: Hong Kong days
       HKD, Macao day MOP, Guilin/Chongqing days CNY. The hub and
       calendar go by today's date instead. */
    function defaultCurrency() {
      var page = (location.pathname.split('/').pop() || 'index.html');
      var m = page.match(/^day-(\d+)\.html$/);
      if (m) {
        var d = parseInt(m[1], 10);
        return d <= 2 ? 'HKD' : d === 3 ? 'MOP' : 'CNY';
      }
      var now = new Date(), md = (now.getMonth() + 1) * 100 + now.getDate();
      if (md === 1227) return 'MOP';
      if (md >= 1228 || md <= 104) return 'CNY';
      return 'HKD';
    }

    var saved = {};
    try { saved = JSON.parse(localStorage.getItem('hkfx-state') || '{}'); } catch (e) {}
    var from = CUR.some(function (c) { return c.code === saved.from; }) ? saved.from : defaultCurrency();
    var amount = (typeof saved.amount === 'string' && saved.amount !== '') ? saved.amount : '100';

    var fab = document.createElement('button');
    fab.className = 'fx-fab';
    fab.type = 'button';
    fab.textContent = '$⇄¥';
    fab.setAttribute('aria-label', 'Currency converter');
    fab.setAttribute('aria-expanded', 'false');

    var panel = document.createElement('div');
    panel.className = 'fx-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Currency converter');
    panel.innerHTML =
      '<div class="fx-head"><span class="fx-title">Currency converter</span>' +
      '<button class="fx-close" type="button" aria-label="Close converter">×</button></div>' +
      '<div class="fx-amount-row"><span class="fx-symbol"></span>' +
      '<input class="fx-amount" type="text" inputmode="decimal" autocomplete="off" aria-label="Amount"></div>' +
      '<div class="fx-pills"></div>' +
      '<div class="fx-results"></div>' +
      '<p class="fx-note"></p>';

    document.body.appendChild(panel);
    document.body.appendChild(fab);

    var input = panel.querySelector('.fx-amount');
    var symbolEl = panel.querySelector('.fx-symbol');
    var pillsEl = panel.querySelector('.fx-pills');
    var resultsEl = panel.querySelector('.fx-results');
    var noteEl = panel.querySelector('.fx-note');
    input.value = amount;

    var pillBtns = {};
    CUR.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fx-pill';
      b.textContent = c.code;
      b.setAttribute('aria-pressed', c.code === from ? 'true' : 'false');
      b.addEventListener('click', function () { from = c.code; render(); input.focus(); input.select(); });
      pillsEl.appendChild(b);
      pillBtns[c.code] = b;
    });

    function fmt(n) {
      return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function render() {
      var cur = CUR.filter(function (c) { return c.code === from; })[0];
      symbolEl.textContent = cur.sym;
      CUR.forEach(function (c) { pillBtns[c.code].setAttribute('aria-pressed', c.code === from ? 'true' : 'false'); });
      var n = parseFloat(String(input.value).replace(/,/g, ''));
      if (!isFinite(n) || n < 0) n = 0;
      var usd = n / rates[from];
      resultsEl.innerHTML = '';
      CUR.filter(function (c) { return c.code !== from; }).forEach(function (c) {
        var row = document.createElement('div');
        row.className = 'fx-row' + (c.code === 'USD' ? ' fx-usd' : '');
        row.innerHTML = '<span class="fx-cur">' + c.name + '</span>' +
          '<span class="fx-val">' + c.sym + fmt(usd * rates[c.code]) + '</span>';
        resultsEl.appendChild(row);
      });
      noteEl.textContent = 'Mid-market rates ' + ratesDate +
        (live ? ' · refreshed online' : ' · saved rates, refreshes when online') +
        '. Card/Alipay rates run a little worse.';
      try { localStorage.setItem('hkfx-state', JSON.stringify({ from: from, amount: input.value })); } catch (e) {}
    }

    function openPanel() {
      panel.classList.add('open');
      fab.setAttribute('aria-expanded', 'true');
      render();
      refreshRates();
      setTimeout(function () { input.focus(); input.select(); }, 60);
    }
    function closePanel() {
      panel.classList.remove('open');
      fab.setAttribute('aria-expanded', 'false');
    }
    fab.addEventListener('click', function () {
      panel.classList.contains('open') ? closePanel() : openPanel();
    });
    panel.querySelector('.fx-close').addEventListener('click', closePanel);
    document.addEventListener('click', function (e) {
      if (panel.classList.contains('open') && !panel.contains(e.target) && e.target !== fab) closePanel();
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePanel(); });
    input.addEventListener('input', render);

    var refreshing = false;
    function refreshRates() {
      if (live || refreshing || !window.fetch) return;
      refreshing = true;
      fetch('https://open.er-api.com/v6/latest/USD')
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d.rates) return;
          var fresh = { USD: 1 };
          CUR.forEach(function (c) { if (d.rates[c.code]) fresh[c.code] = d.rates[c.code]; });
          if (Object.keys(fresh).length < 4) return;
          rates = fresh; live = true;
          ratesDate = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
          try { localStorage.setItem('hkfx-rates', JSON.stringify({ rates: rates, date: ratesDate, at: Date.now() })); } catch (e) {}
          render();
        })
        .catch(function () { /* offline / blocked — fallback rates stay */ })
        .then(function () { refreshing = false; });
    }
  })();
})();
