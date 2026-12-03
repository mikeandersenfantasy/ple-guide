// Shared page behaviour: menu, scroll reveals, tagline, days to go.
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  document.addEventListener('DOMContentLoaded', function () {
    // Mobile menu
    var toggle = document.querySelector('.nav-toggle'), menu = document.querySelector('.menu');
    if (toggle && menu) {
      var links = [].slice.call(menu.querySelectorAll('a'));
      var step = Math.min(60, Math.floor(400 / Math.max(1, links.length)));
      links.forEach(function (a, i) { a.style.transitionDelay = i * step + 'ms'; });
      var set = function (open) {
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        menu.classList.toggle('open', open);
        links.forEach(function (a) { a.tabIndex = open ? 0 : -1; });
        document.body.style.overflow = open ? 'hidden' : '';
      };
      set(false);
      toggle.addEventListener('click', function () { set(toggle.getAttribute('aria-expanded') !== 'true'); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
    }

    // Section reveals, once each.
    var reveals = [].slice.call(document.querySelectorAll('.reveal'));
    var canWatch = 'IntersectionObserver' in window;
    if (reduce || !canWatch) reveals.forEach(function (el) { el.classList.add('in'); });
    else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
      }, { threshold: 0.12 });
      reveals.forEach(function (el) { io.observe(el); });
    }

    // Tagline: each word lights up as it crosses a line two thirds down the screen.
    [].forEach.call(document.querySelectorAll('[data-tagline]'), function (p) {
      var words = p.textContent.trim().split(/\s+/);
      p.innerHTML = '<span class="sr">' + esc(words.join(' ')) + '</span>' + words.map(function (w) { return '<span class="w" aria-hidden="true">' + esc(w) + '</span>'; }).join(' ');
      var spans = [].slice.call(p.querySelectorAll('.w'));
      if (reduce || !canWatch) { spans.forEach(function (s) { s.classList.add('on'); }); return; }
      var tio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('on'); tio.unobserve(en.target); } });
      }, { rootMargin: '0px 0px -34% 0px', threshold: 1 });
      spans.forEach(function (s, i) { s.style.transitionDelay = (i % 6) * 40 + 'ms'; tio.observe(s); });
    });

    // Days until a show: <span data-days-to="2027-02-06">
    [].forEach.call(document.querySelectorAll('[data-days-to]'), function (el) {
      var p = el.getAttribute('data-days-to').split('-'), now = new Date();
      var days = Math.round((new Date(+p[0], +p[1] - 1, +p[2]) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
      el.textContent = days > 1 ? days + ' days to go' : days === 1 ? 'Tomorrow' : days === 0 ? 'Show day' : 'Results are in';
    });

    [].forEach.call(document.querySelectorAll('[data-year]'), function (el) { el.textContent = new Date().getFullYear(); });
  });
})();
