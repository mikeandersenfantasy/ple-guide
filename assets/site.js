// Shared page behaviour: menu drawer, dialogs, countdown, scroll reveals, tagline.
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var all = function (sel) { return [].slice.call(document.querySelectorAll(sel)); };

  document.addEventListener('DOMContentLoaded', function () {
    // Menu drawer on phones. One nav in the page; the same list slides in.
    var toggle = document.querySelector('.nav-toggle'), nav = document.getElementById('site-nav'), scrim = document.querySelector('.scrim');
    if (toggle && nav) {
      var set = function (open) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        nav.classList.toggle('open', open);
        if (scrim) scrim.classList.toggle('open', open);
        document.body.style.overflow = open ? 'hidden' : '';
      };
      toggle.addEventListener('click', function () { set(toggle.getAttribute('aria-expanded') !== 'true'); });
      if (scrim) scrim.addEventListener('click', function () { set(false); });
      nav.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) set(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
    }

    // Dialogs: <button data-dialog="id"> opens <dialog id="id">; [data-close] or a tap outside closes it.
    all('[data-dialog]').forEach(function (b) {
      b.addEventListener('click', function () { var d = document.getElementById(b.getAttribute('data-dialog')); if (d && d.showModal) d.showModal(); });
    });
    all('dialog.sheet').forEach(function (d) {
      d.addEventListener('click', function (e) { if (e.target === d || (e.target.closest && e.target.closest('[data-close]'))) d.close(); });
    });

    // Live countdown: <div data-countdown="2027-02-06T00:00:00"> with <b data-cd="d|h|m|s">
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var tick = function () {
      all('[data-countdown]').forEach(function (el) {
        var left = Math.max(0, Math.floor((new Date(el.getAttribute('data-countdown')).getTime() - Date.now()) / 1000));
        var v = { d: Math.floor(left / 86400), h: Math.floor((left % 86400) / 3600), m: Math.floor((left % 3600) / 60), s: left % 60 };
        ['d', 'h', 'm', 's'].forEach(function (k) { var b = el.querySelector('[data-cd="' + k + '"]'); if (b) b.textContent = pad(v[k]); });
        var lab = el.querySelector('[data-cd-label]');
        if (lab) lab.textContent = left ? (el.getAttribute('data-countdown-label') || 'Show day in') : 'It is show day';
      });
    };
    if (document.querySelector('[data-countdown]')) { tick(); setInterval(tick, 1000); }

    // Section reveals, once each.
    var reveals = all('.reveal'), canWatch = 'IntersectionObserver' in window;
    if (reduce || !canWatch) reveals.forEach(function (el) { el.classList.add('in'); });
    else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
      }, { threshold: 0.12 });
      reveals.forEach(function (el) { io.observe(el); });
    }

    // Tagline: each word lights up as it crosses a line two thirds down the screen.
    all('[data-tagline]').forEach(function (p) {
      var words = p.textContent.trim().split(/\s+/);
      p.innerHTML = '<span class="sr">' + esc(words.join(' ')) + '</span>' + words.map(function (w) { return '<span class="w" aria-hidden="true">' + esc(w) + '</span>'; }).join(' ');
      var spans = [].slice.call(p.querySelectorAll('.w'));
      if (reduce || !canWatch) { spans.forEach(function (s) { s.classList.add('on'); }); return; }
      var tio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('on'); tio.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -34% 0px', threshold: 1 });
      spans.forEach(function (s, i) { s.style.transitionDelay = (i % 6) * 40 + 'ms'; tio.observe(s); });
    });

    all('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
  });
})();
