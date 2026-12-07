// Rastreamento partilhado: Pixel da Meta, pixel Utmify e parâmetros UTM.
// Os IDs vêm do painel Xpertty (/api/config).
(function () {
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src', 'sck', 'fbclid'];

  // Guarda as UTMs da primeira visita para enviar com o pedido
  try {
    var qs = new URLSearchParams(location.search);
    var saved = JSON.parse(localStorage.getItem('xp_utm') || '{}');
    var changed = false;
    UTM_KEYS.forEach(function (k) { if (qs.get(k)) { saved[k] = qs.get(k); changed = true; } });
    if (changed) localStorage.setItem('xp_utm', JSON.stringify(saved));
  } catch (e) {}

  window.xpUtm = function () {
    var out = {};
    try { out = JSON.parse(localStorage.getItem('xp_utm') || '{}'); } catch (e) {}
    var qs = new URLSearchParams(location.search);
    UTM_KEYS.forEach(function (k) { if (qs.get(k)) out[k] = qs.get(k); });
    return out;
  };

  window.xpCookie = function (name) {
    var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  };

  var queue = [];
  window.xpTrack = function (event, data, opts) {
    if (window.fbq) window.fbq('track', event, data || {}, opts || {});
    else queue.push([event, data, opts]);
  };

  window.xpConfig = fetch('/api/config').then(function (r) { return r.json(); }).catch(function () { return null; });

  window.xpConfig.then(function (cfg) {
    if (!cfg || !cfg.tracking) return;
    var t = cfg.tracking;
    if (t.metaPixelId) {
      !function (f, b, e, v, n, t2, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t2 = b.createElement(e); t2.async = !0; t2.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t2, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
      window.fbq('init', t.metaPixelId);
      window.fbq('track', 'PageView');
      queue.forEach(function (q) { window.fbq('track', q[0], q[1] || {}, q[2] || {}); });
      queue = [];
    }
    if (t.utmifyPixelId) {
      window.pixelId = t.utmifyPixelId;
      var s = document.createElement('script');
      s.src = 'https://cdn.utmify.com.br/scripts/pixel/pixel.js';
      s.async = true; s.defer = true;
      document.head.appendChild(s);
    }
  });
})();
