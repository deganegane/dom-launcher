/* Dom — Apple TV style launcher for rooted LG webOS TVs */
(function () {
  'use strict';

  var APP_ID = 'com.deganegane.dom';
  var HB_EXEC = 'luna://org.webosbrew.hbchannel.service/exec';
  var AM = 'luna://com.webos.applicationManager';
  var STREMIO_API = 'https://api.strem.io/api/';
  var DEMO = typeof window.PalmServiceBridge === 'undefined';
  // layouts: classic = 5-column grid; the others put apps in one row (a dock)
  // classic = 5-column grid; the others change both the look and how the remote moves
  var LAYOUTS = {
    classic:  { name: 'Klasično' },
    sidebar:  { name: 'Bočni izbornik', mode: 'list', enter: 'right', cardAxis: 'grid3', listView: 780 },
    bento:    { name: 'Bento', mode: 'dock', scale: 0.873, view: 1938, enter: 'up', cardAxis: 'v', fallback: true },
    carousel: { name: 'Karusel', mode: 'carousel', enter: 'down', cardAxis: 'h', cardView: 1692, maxCards: 6 },
    ambient:  { name: 'Ambijent', mode: 'dock', scale: 0.8, view: 1965, enter: 'up', cardAxis: 'h', cardView: 1692 },
    traka:    { name: 'Traka', mode: 'dock', scale: 0.72, view: 2440, enter: 'down', cardAxis: 'h', cardView: 1728, tabs: true },
    konzola:  { name: 'Konzola', mode: 'dock', scale: 0.49, view: 1920, step: 226, enter: 'down', cardAxis: 'h', cardView: 1728 },
    harmonika: { name: 'Harmonika', mode: 'accordion', enter: 'down', cardAxis: 'h', cardView: 1728, boxed: true },
    // everything there is to continue, from every app, in one row above a small row of apps
    police:   { name: 'Police', mode: 'dock', scale: 0.6, view: 2880, enter: 'up', cardAxis: 'h', cardView: 1728, allCards: true },
    // an old set's channel list: numbers, scan lines, the picture of the focused channel
    retro:    { name: 'Retro TV', mode: 'list', enter: 'right', cardAxis: 'v', listView: 700 },
    // page 100 of the teletext: no pictures, blocky colours, channel numbers
    teletekst: { name: 'Teletekst', mode: 'list', enter: 'right', cardAxis: 'v', listView: 620 },
    // clean, modern: lots of room, one row at a time (the cards take the apps' place)
    minimal:  { name: 'Minimal', mode: 'dock', scale: 0.62, view: 2787, enter: 'up', cardAxis: 'h', cardView: 1728 },
    // a big rounded hero card, what to continue under it, small apps at the bottom
    kartice:  { name: 'Kartice', mode: 'dock', scale: 0.56, view: 3086, enter: 'up', cardAxis: 'h', cardView: 1728, boxed: true },
    // the apps stand on the rim of a big wheel that turns; the focused one at the top
    orbita:   { name: 'Orbita', mode: 'arc', enter: 'up', cardAxis: 'h', cardView: 1728 },
    // a big clock that stands behind the mountains of the picture; what to continue on glass, the apps on a glass bar
    dubina:   { name: 'Dubina', mode: 'dock', scale: 0.62, view: 2580, enter: 'up', cardAxis: 'h', cardView: 1760, allCards: true, ownRow: true },
    // a dashboard: clock, five-day forecast, time in front of the screen today, what to continue, all the apps
    widgeti:  { name: 'Widgeti', cols: 4, noScroll: true, enter: 'left', cardAxis: 'v', boxed: true, allCards: true, widgets: true },
    // posters under a marquee; going into the posters closes the screen to a letterbox
    kino:     { name: 'Kino', mode: 'dock', scale: 0.5, view: 3456, enter: 'up', cardAxis: 'h', cardView: 1728, allCards: true, posters: true },
    // a newspaper: masthead, the apps as sections, a headline, articles
    novine:   { name: 'Novine', mode: 'dock', scale: 1, view: 1776, enter: 'down', cardAxis: 'h', cardView: 1776, boxed: true, allCards: true }
  };
  LAYOUTS.bento.boxed = true;
  var LAYOUT_ORDER = ['classic', 'sidebar', 'bento', 'carousel', 'ambient', 'traka', 'konzola', 'harmonika', 'police', 'retro', 'teletekst', 'minimal', 'kartice', 'dubina', 'orbita', 'widgeti', 'kino', 'novine'];
  function L() { return LAYOUTS[S.layout] || LAYOUTS.classic; }
  function cols() { var m = L().mode; return m === 'list' ? 1 : (m ? Math.max(1, S.list.length) : (L().cols || 5)); }
  var ROW_H = 180 + 92;
  var SETTINGS_KEY = '__settings';
  var RENAME = { 'YouTube AdFree': 'YouTube', 'PS5 Game Console': 'PlayStation' };   // shown name instead of the app's own
  function shownName(t) {
    if (RENAME[t]) return RENAME[t];
    if (/^youtube\s*ad[\s-]*free$/i.test(t || '')) return 'YouTube';
    if (/^(ps\s?[45]|playstation(\s?[45])?)(\s+game)?(\s+console)?$/i.test(t || '')) return 'PlayStation';
    var m = /^(.{3,}?)\s+[-\u2013\u2014|:]\s+\S/.exec(t || '');   // "Name - what it does" -> "Name"
    return m && (t || '').length > 18 ? m[1] : t;
  }

  var KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 461, BKSP: 8, ESC: 27 };

  function $(s) { return document.querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('dom.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('dom.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ================= luna / shell ================= */
  var bridges = [];
  function lunaDirect(uri, params, timeout) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var b = new window.PalmServiceBridge();
      bridges.push(b);
      function finish() { done = true; var i = bridges.indexOf(b); if (i >= 0) bridges.splice(i, 1); }
      var t = setTimeout(function () { if (!done) { finish(); reject(new Error('Timeout: ' + uri)); } }, timeout || 5000);
      b.onservicecallback = function (msg) {
        if (done) return;
        clearTimeout(t); finish();
        try { b.cancel(); } catch (e2) {}
        var r; try { r = JSON.parse(msg); } catch (e) { return reject(e); }
        if (r.returnValue === false) reject(new Error(r.errorText || ('Greška: ' + uri)));
        else resolve(r);
      };
      b.call(uri, JSON.stringify(params || {}));
    });
  }
  function shq(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'"; }
  function exec(cmd, timeout) {
    return lunaDirect(HB_EXEC, { command: cmd }, timeout || 20000).then(function (r) {
      if (typeof r.stdoutString === 'string') return r.stdoutString;
      if (r.stdoutBytes) { try { return atob(r.stdoutBytes); } catch (e) {} }
      return '';
    });
  }
  // Try the call directly; if the sandbox denies it, run it as root through Homebrew Channel.
  var needsRoot = {};   // calls the sandbox denied once go straight to the root shell next time
  function luna(uri, params) {
    if (DEMO) return Promise.reject(new Error('demo'));
    var viaRoot = function () {
      return exec('luna-send -n 1 -w 8000 ' + uri + ' ' + shq(JSON.stringify(params || {}))).then(function (out) {
        var r = JSON.parse(out.trim());
        if (r.returnValue === false) throw new Error(r.errorText || 'Greška');
        return r;
      });
    };
    if (needsRoot[uri]) return viaRoot();
    return lunaDirect(uri, params).catch(function () { needsRoot[uri] = true; return viaRoot(); });
  }
  function postJSON(url, body) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .catch(function (err) {
        if (DEMO) throw err;
        return exec('curl -s -m 20 -X POST -H ' + shq('content-type: application/json') +
          ' --data ' + shq(JSON.stringify(body)) + ' ' + shq(url)).then(function (out) { return JSON.parse(out); });
      });
  }

  /* ================= state ================= */
  var S = {
    apps: [],                 // all launch points
    list: [],                 // visible tiles, in order (+ settings tile)
    order: store.get('order', []),
    hidden: store.get('hidden', []),
    cw: store.get('cw', []),  // stremio continue watching
    layout: store.get('layout', 'classic'),
    authKey: store.get('authKey', ''),
    stremioUser: store.get('stremioUser', ''),
    zone: 'grid',             // grid | shelf | tabs | settings
    idx: 0, card: 0, tab: 0, moving: false,
    wall: store.get('wall', null) || { on: false, src: 'bing', mins: 5, paused: false },
    crt: store.get('crt', true),   // old-TV effect when the TV is switched off
    saverMins: store.get('saverMins', 0),      // screensaver after this many idle minutes (0 = off)
    autoOrder: store.get('autoOrder', false),  // false | 'uses' (most used first) | 'time' (most used at this time of day)
    uses: store.get('uses', {}),
    usesH: store.get('usesH', {}),             // launches per app in four parts of the day
    oled: store.get('oled', true),             // pixel shift and dimming against burn-in
    night: store.get('night', 'off'),          // off | late (22-6 h) | sun (sunset to sunrise)
    nightSleep: store.get('nightSleep', false),// late at night, starting something sets a 90 min sleep timer
    ha: store.get('ha', { on: false, url: '', token: '', play: '', back: '' }),
    kids: store.get('kids', { on: false, apps: [], limit: 0, used: { d: '', s: 0 }, leftAt: 0 }),
    notify: store.get('notify', false),        // new-episode notices from the background agent
    accent: store.get('accent', true),         // focus and progress take the colour of the picture
    surface: store.get('surface', 'std'),      // std | black (OLED black panels) | glass (see-through, blurred)
    kenburns: store.get('kenburns', true),     // backgrounds drift and zoom very slowly
    season: store.get('season', true),         // snow in December
    fallfx: store.get('fallfx', true),         // rain splashing on the tiles, snow settling on them (fallfx.js)
    lite: store.get('lite', false),            // no blur, shine, tilt, drift or snow: less work for the TV
    wxfx: store.get('wxfx', 'anim'),           // weather over the backgrounds: off | static | anim
    wxfxFixed: store.get('wxfxFixed', ''),     // '' = from the forecast, else this effect all the time
    autoClose: store.get('autoClose', 0),      // minutes after which an app nobody went back to is closed (0 = never)
    pin: store.get('pin', ''),
    sleepMins: 0, version: '',
    lastStremio: 0
  };
  if (S.autoOrder === true) S.autoOrder = 'uses';
  if (DEMO && !S.authKey) S.cw = demoCW();

  var stage = $('#stage');

  /* ================= apps ================= */
  function fileUrl(p) {
    if (!p) return '';
    if (/^(https?|file|data):/.test(p)) return p;
    if (p.charAt(0) === '/') return 'file://' + p;
    return p;
  }
  var INSTALLED = { map: null, sig: '', at: 0 };
  function loadApps() {
    if (DEMO) return Promise.resolve(demoApps());
    // LG also puts "recommended" apps on the home screen: an icon that only opens the store to download
    // the app. Only launch points of apps that are really installed are shown (when the list can be had).
    // listApps is a big answer (every app with all its details): asked again only when the launch points change
    var lpsP = luna(AM + '/listLaunchPoints', {});
    var installed = lpsP.then(function (r) {
      var sig = (r.launchPoints || []).map(function (lp) { return lp.id; }).sort().join(',');
      if (INSTALLED.map && INSTALLED.sig === sig && Date.now() - INSTALLED.at < 6 * 3600000) return INSTALLED.map;
      return luna(AM + '/listApps', {}).then(function (r2) {
        var m = {};
        (r2.apps || []).forEach(function (a) { if (a && a.id && a.type !== 'stub' && a.installed !== false) m[a.id] = 1; });
        m = Object.keys(m).length > 5 ? m : null;
        INSTALLED = { map: m, sig: sig, at: Date.now() };
        return m;
      });
    }).catch(function () { return null; });
    return Promise.all([lpsP, installed]).then(function (res) {
      var r = res[0], have = res[1], stubs = [];
      var out = (r.launchPoints || []).filter(function (lp) {
        if (lp.id === APP_ID || lp.id === 'com.webos.app.home') return false;
        if (have && !have[lp.id]) { stubs.push(lp.title || lp.id); return false; }
        return true;
      });
      S.stubs = stubs;   // shown under Settings > Apps
      return out;
    }).then(function (lps) {
      return lps.map(function (lp) {
        return {
          key: lp.launchPointId || lp.id,
          id: lp.id,
          title: shownName(lp.title) || lp.id,
          title0: lp.title || lp.id,   // custom icons and backgrounds are still found by the original name
          iconPath: lp.extraLargeIcon || lp.largeIcon || lp.mediumLargeIcon || lp.icon || '',
          bgPath: lp.bgImage || '',
          icon: '',
          color: lp.iconColor || lp.bgColor || '',
          bg: '',
          params: lp.params || {}
        };
      });
    }).then(cacheAssets);
  }

  // The web sandbox can't read other apps' folders (Store apps live in root-only cryptofs),
  // so copy icons/backgrounds into our own app folder as root, then load them by relative path.
  // Copying icons and pictures is only needed when the apps or the own-picture folders changed;
  // on an ordinary return to Dom only the snapshots are looked at (a much shorter root command).
  var ASSETS = { sig: '', dirs: '', lines: '', at: 0 };
  function cacheAssets(apps, full) {
    var appDir = decodeURIComponent(location.pathname).replace(/\/[^\/]*$/, '');
    var sig = apps.map(function (a) { return [a.key, a.iconPath, a.bgPath, a.title0].join('|'); }).join('\n');
    if (sig !== ASSETS.sig || Date.now() - ASSETS.at > 30 * 60000) full = true;
    var cmds = ['D=' + shq(appDir + '/cache'), 'mkdir -p "$D"'], copy = [];
    function plan(app, field, src, suffix) {
      if (!src) return;
      if (/^https?:|^data:/.test(src)) { app[field] = src; return; }
      src = src.replace(/^file:\/\//, '');
      var ext = (/\.(png|jpe?g|webp|gif)$/i.exec(src) || ['', 'png'])[1].toLowerCase();
      var name = (app.key + suffix).replace(/[^A-Za-z0-9._-]/g, '_') + '.' + ext;
      copy.push('[ "$D/' + name + '" -nt ' + shq(src) + ' ] || cp -f ' + shq(src) + ' "$D/' + name + '" 2>/dev/null');
      app[field] = 'cache/' + name;
      app[field + 'Direct'] = 'file://' + src;
    }
    apps.forEach(function (a) { plan(a, 'icon', a.iconPath, ''); plan(a, 'bg', a.bgPath, '_bg'); });
    // own pictures: /home/root/dom-backgrounds/<app id or title>.jpg|png
    copy.push('B=/home/root/dom-backgrounds');
    apps.forEach(function (a) {
      var base = a.key.replace(/[^A-Za-z0-9._-]/g, '_') + '_custom';
      var names = [a.id, a.title0, a.title].filter(function (n, i, all) { return n && all.indexOf(n) === i; }).map(shq).join(' ');
      copy.push('for n in ' + names + '; do for e in jpg jpeg png webp; do if [ -f "$B/$n.$e" ]; then { [ "$D/' + base + '.$e" -nt "$B/$n.$e" ] || cp -f "$B/$n.$e" "$D/' + base + '.$e"; } && echo "CUSTOM|' + a.key.replace(/[|'"\\$`]/g, '') + '|' + base + '.$e"; break 2; fi; done; done');
    });
    // own icons: /home/root/dom-icons/<app id or title>.png|jpg|webp
    copy.push('I=/home/root/dom-icons');
    apps.forEach(function (a) {
      var base = a.key.replace(/[^A-Za-z0-9._-]/g, '_') + '_icon';
      var names = [a.id, a.title0, a.title].filter(function (n, i, all) { return n && all.indexOf(n) === i; }).map(shq).join(' ');
      copy.push('for n in ' + names + '; do for e in png jpg jpeg webp; do if [ -f "$I/$n.$e" ]; then { [ "$D/' + base + '.$e" -nt "$I/$n.$e" ] || cp -f "$I/$n.$e" "$D/' + base + '.$e"; } && echo "ICON|' + a.key.replace(/[|'"\\$`]/g, '') + '|' + base + '.$e|$(date -r "$I/$n.$e" +%s)"; break 2; fi; done; done');
    });
    // last frame of what was watched in each app, captured by dom-homeguard.sh
    cmds.push('H=/home/root/dom-shots');
    apps.forEach(function (a) {
      if (!/^[A-Za-z0-9._-]+$/.test(a.id)) return;
      var name = a.key.replace(/[^A-Za-z0-9._-]/g, '_') + '_shot.jpg';
      cmds.push('if [ -f "$H/' + a.id + '.jpg" ]; then [ "$D/' + name + '" -nt "$H/' + a.id + '.jpg" ] || cp -f "$H/' + a.id + '.jpg" "$D/' + name +
        '"; echo "SHOT|' + a.key.replace(/[|'"\\$`]/g, '') + '|' + name + '|$(date -r "$H/' + a.id + '.jpg" +%s)"; fi');
    });
    cmds.push('[ -f /home/root/dom-disabled ] && echo DISABLED');
    // a picture added to or removed from the own-picture folders changes the folder's time
    cmds.push('echo "DIRS|$(date -r /home/root/dom-backgrounds +%s 2>/dev/null)|$(date -r /home/root/dom-icons +%s 2>/dev/null)"');
    cmds.push('echo ok');
    if (full) cmds = cmds.slice(0, 2).concat(copy, cmds.slice(2));
    return exec(cmds.join('; '), 30000).then(function (out) {
      var dirs = (/^DIRS\|.*$/m.exec(out || '') || [''])[0];
      if (!full && dirs !== ASSETS.dirs) return cacheAssets(apps, true);
      if (full) {
        ASSETS = { sig: sig, dirs: dirs, at: Date.now(),
                   lines: (out || '').split('\n').filter(function (l) { return /^(CUSTOM|ICON)\|/.test(l.trim()); }).join('\n') };
      } else out = ASSETS.lines + '\n' + out;
      S.disabled = /^DISABLED$/m.test(out || '');
      var byKey = {};
      apps.forEach(function (a) { byKey[a.key.replace(/[|'"\\$`]/g, '')] = a; });
      (out || '').split('\n').forEach(function (line) {
        var m = /^CUSTOM\|(.*)\|(.*)$/.exec(line.trim());
        if (m && byKey[m[1]]) { byKey[m[1]].bg = 'cache/' + m[2]; byKey[m[1]].custom = true; }
        var ic = /^ICON\|(.*)\|(.*)\|(\d*)$/.exec(line.trim());
        if (ic && byKey[ic[1]]) { byKey[ic[1]].customIcon = 'cache/' + ic[2] + '?t=' + ic[3]; }
        var sh = /^SHOT\|(.*)\|(.*)\|(\d*)$/.exec(line.trim());
        if (sh && byKey[sh[1]]) byKey[sh[1]].shot = 'cache/' + sh[2] + '?t=' + sh[3];
      });
      apps.forEach(function (a) { if (a.customIcon) { a.fallbackIcon = a.icon; a.icon = a.customIcon; a.iconDirect = ''; } });
      return apps;
    }).catch(function () {
      // no root service: fall back to direct paths (works for system apps on some firmwares)
      apps.forEach(function (a) { a.icon = a.iconDirect || a.icon; a.bg = a.bgDirect || a.bg; });
      return apps;
    });
  }
  function isStremio(a) { return a && (/stremio/i.test(a.id) || /stremio/i.test(a.title)); }
  function stremioApp() { for (var i = 0; i < S.apps.length; i++) if (isStremio(S.apps[i])) return S.apps[i]; return null; }

  function buildList() {
    var byKey = {};
    S.apps.forEach(function (a) { byKey[a.key] = a; });
    var out = [];
    S.order.forEach(function (k) { if (byKey[k]) { out.push(byKey[k]); delete byKey[k]; } });
    // new apps: Stremio first, then the TV's own order
    var rest = S.apps.filter(function (a) { return byKey[a.key]; });
    rest.sort(function (a, b) { return (isStremio(b) ? 1 : 0) - (isStremio(a) ? 1 : 0); });
    out = out.concat(rest).filter(function (a) { return S.hidden.indexOf(a.key) < 0; });
    if (S.kids.on) out = out.filter(function (a) { return S.kids.apps.indexOf(a.key) >= 0; });
    if (S.autoOrder) {   // most used first (now, or at this time of day); equal scores keep their manual order
      var b = dayPart(), score = function (k) {
        return S.autoOrder === 'time' ? ((S.usesH[k] || [])[b] || 0) * 3 + (S.uses[k] || 0) * 0.3 : (S.uses[k] || 0);
      };
      out = out.map(function (a, i) { return [a, i]; }).sort(function (x, y) { return (score(y[0].key) - score(x[0].key)) || (x[1] - y[1]); }).map(function (x) { return x[0]; });
    }
    out.push({ key: SETTINGS_KEY, title: 'Postavke' });
    S.list = out;
    if (S.idx >= S.list.length) S.idx = S.list.length - 1;
  }
  // 0 morning (5-12), 1 afternoon (12-18), 2 evening (18-23), 3 night
  function dayPart(d) { var h = (d || new Date()).getHours(); return h >= 5 && h < 12 ? 0 : (h >= 12 && h < 18 ? 1 : (h >= 18 && h < 23 ? 2 : 3)); }
  function saveOrder() {
    var visibleKeys = S.list.filter(function (a) { return a.key !== SETTINGS_KEY; }).map(function (a) { return a.key; });
    var hiddenKeys = S.order.filter(function (k) { return visibleKeys.indexOf(k) < 0; });
    S.order = visibleKeys.concat(hiddenKeys);
    store.set('order', S.order);
  }

  function launch(app, extraParams) {
    if (!app) return;
    if (S.kids.on && !kidsMayLaunch()) return;
    if (app.key) {
      S.uses[app.key] = (S.uses[app.key] || 0) + 1; store.set('uses', S.uses);
      var hu = S.usesH[app.key] || [0, 0, 0, 0]; hu[dayPart()]++; S.usesH[app.key] = hu; store.set('usesH', S.usesH);
    }
    nightSleepCheck();
    haCall(S.ha.play, 'play');
    if (S.kids.on) kidsLeaving();
    if (DEMO) { toast('Pokrećem: ' + app.title); return; }
    var params = {};
    var k;
    for (k in app.params) params[k] = app.params[k];
    if (extraParams) for (k in extraParams) params[k] = extraParams[k];
    leaving();
    luna(AM + '/launch', { id: app.id, params: params }).catch(function (e) { fadeIn(true); toast('Ne mogu pokrenuti ' + app.title + ': ' + e.message); });
  }

  /* ================= stremio ================= */
  function imdbOf(id) { var m = /^(tt\d+)/.exec(id || ''); return m ? m[1] : ''; }
  function mapItem(it) {
    var st = it.state || {};
    var imdb = imdbOf(it._id);
    var season = 0, episode = 0;
    var vm = /:(\d+):(\d+)$/.exec(st.video_id || '');
    if (vm) { season = +vm[1]; episode = +vm[2]; }
    return {
      id: it._id, type: it.type, name: it.name, poster: it.poster || '',
      videoId: st.video_id || '', season: season, episode: episode,
      offset: st.timeOffset || 0, duration: st.duration || 0,
      backdrop: imdb ? 'https://images.metahub.space/background/large/' + imdb + '/img' : (it.poster || ''),
      thumb: imdb ? (season ? 'https://episodes.metahub.space/' + imdb + '/' + season + '/' + episode + '/w780.jpg'
                            : 'https://images.metahub.space/background/medium/' + imdb + '/img') : (it.poster || ''),
      thumbFallback: imdb ? 'https://images.metahub.space/background/medium/' + imdb + '/img' : (it.poster || ''),
      logo: imdb ? 'https://images.metahub.space/logo/medium/' + imdb + '/img' : ''
    };
  }
  // Same rules as Stremio's own Continue Watching row (stremio-core
  // continue_watching_preview): items with progress OR a new-episode
  // notification, newest first by notification release date, else by _mtime.
  var CINEMETA = 'https://v3-cinemeta.strem.io/meta/';
  var metaCache = store.get('metaCache', {});
  function getJSON(u) {
    return fetch(u).then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .catch(function (err) {
        if (DEMO) throw err;
        return exec('curl -s -m 15 ' + shq(u)).then(function (out) { return JSON.parse(out); });
      });
  }
  function seriesVideos(id) {
    var c = metaCache[id];
    if (c && Date.now() - c.t < 6 * 3600 * 1000) return Promise.resolve(c.v);
    return getJSON(CINEMETA + 'series/' + id + '.json').then(function (r) {
      var v = ((r.meta && r.meta.videos) || []).filter(function (x) { return x.released && x.season > 0; })
        .map(function (x) { return { id: x.id, s: x.season, e: x.episode || x.number, r: Date.parse(x.released) }; })
        .sort(function (a, b) { return b.r - a.r; }).slice(0, 40);
      metaCache[id] = { t: Date.now(), v: v };
      store.set('metaCache', metaCache);
      return v;
    }).catch(function () { return []; });
  }
  function buildContinueWatching(all) {
    var now = Date.now();
    var lib = all.filter(function (it) { return it.type !== 'other' && it.state && !/^yt_id|^live/.test(it._id); });
    var inCW = function (it) { return (!it.removed || it.temp) && it.state.timeOffset > 0; };
    // series that may have a new episode since last watched
    var notifCands = lib.filter(function (it) {
      return it.type === 'series' && !it.removed && !it.temp && !it.state.noNotif && /^tt\d+$/.test(it._id) && it.state.lastWatched;
    }).sort(function (a, b) { return Date.parse(b._mtime || 0) - Date.parse(a._mtime || 0); }).slice(0, 20);
    return Promise.all(notifCands.map(function (it) {
      var since = Date.parse(it.state.lastWatched);
      return seriesVideos(it._id).then(function (videos) {
        var fresh = videos.filter(function (v) { return v.r > since && v.r <= now; });
        if (!fresh.length) return null;
        fresh.sort(function (a, b) { return b.r - a.r; });
        return { id: it._id, newest: fresh[0] };
      });
    })).then(function (res) {
      // drop cached metadata of series that are no longer candidates
      var keep = {}; notifCands.forEach(function (it) { keep[it._id] = 1; });
      Object.keys(metaCache).forEach(function (k) { if (!keep[k]) delete metaCache[k]; });
      var notif = {};
      res.forEach(function (n) { if (n) notif[n.id] = n.newest; });
      var list = lib.filter(function (it) { return inCW(it) || notif[it._id]; }).map(function (it) {
        var n = notif[it._id];
        var item = mapItem(it);
        item.sortTime = n ? n.r : Date.parse(it._mtime || 0);
        if (n && !(it.state.timeOffset > 0)) {
          // no progress: show the new episode
          item.isNew = true; item.season = n.s; item.episode = n.e; item.videoId = n.id;
          var imdb = imdbOf(it._id);
          item.thumb = 'https://episodes.metahub.space/' + imdb + '/' + n.s + '/' + n.e + '/w780.jpg';
        }
        return item;
      });
      list.sort(function (a, b) { return b.sortTime - a.sortTime; });
      return list.slice(0, 10);
    });
  }

  // fetch all artwork up front so moving between cards is instant
  // small pictures for every card, the big backdrop only for the first few (memory is short on a TV)
  var preloaded = {}, preloadedN = 0;
  function preloadCW(items) {
    if (preloadedN > 160) { preloaded = {}; preloadedN = 0; }
    items.forEach(function (it, i) {
      [i < 3 ? it.backdrop : '', it.logo, it.thumb].forEach(function (u) {
        if (!u || preloaded[u]) return;
        var im = new Image(); im.src = u; preloaded[u] = im; preloadedN++;
      });
    });
  }

  /* ---------- real backdrops for cards that apps publish (those only carry a small picture) ---------- */
  var hdArt = store.get('hdArt', {});   // normalised title -> imdb id, or the time of a lookup that found nothing
  var hdBusy = {};
  function normTitle(t) { return String(t || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function hdUrl(name) {
    var v = hdArt[normTitle(name)];
    return typeof v === 'string' && v ? 'https://images.metahub.space/background/large/' + v + '/img' : '';
  }
  function hdLookup(name) {
    var k = normTitle(name), v = hdArt[k];
    if (!k) return Promise.resolve('');
    if (typeof v === 'string') return Promise.resolve(v);
    if (typeof v === 'number' && Date.now() - v < 7 * 24 * 3600 * 1000) return Promise.resolve('');   // looked recently, nothing there
    if (hdBusy[k]) return hdBusy[k];
    var q = function (type) {
      return getJSON('https://v3-cinemeta.strem.io/catalog/' + type + '/top/search=' + encodeURIComponent(name) + '.json')
        .then(function (r) { return (r && r.metas) || []; }, function () { return null; });
    };
    hdBusy[k] = Promise.all([q('series'), q('movie')]).then(function (rs) {
      delete hdBusy[k];
      if (rs[0] === null && rs[1] === null) return '';   // offline: do not remember this as a miss
      // only an exact title counts; between a series and a film of the same name, the newer one
      var best = null;
      rs.forEach(function (list) {
        (list || []).some(function (m) {
          if (normTitle(m.name) !== k || !/^tt\d+$/.test(m.id || '')) return false;
          var y = parseInt(String(m.releaseInfo || m.year || '').slice(0, 4), 10) || 0;
          if (!best || y > best.y) best = { id: m.id, y: y };
          return true;
        });
      });
      if (Object.keys(hdArt).length > 400) hdArt = {};
      hdArt[k] = best ? best.id : Date.now();
      store.set('hdArt', hdArt);
      return best ? best.id : '';
    });
    return hdBusy[k];
  }
  function hdWarm(items) {   // one after another, so a fresh row does not fire twenty requests at once
    items.slice(0, 8).reduce(function (p, it) { return p.then(function () { return hdLookup(it.name); }); }, Promise.resolve())
      .then(function () { preloadCW(items.slice(0, 3).map(function (it) { return { backdrop: hdUrl(it.name) }; })); });
  }

  /* ---------- "continue watching" rows that apps publish to LG Home ---------- */
  S.appRows = store.get('appRows', {});
  var lastAppRows = 0;
  function refreshAppContents(force) {
    if (DEMO) return Promise.resolve();
    if (!force && Date.now() - lastAppRows < 20000) return Promise.resolve();
    lastAppRows = Date.now();
    return luna('luna://com.webos.service.applicationmanager/getAllContents', {}).then(function (r) {
      var rows = {};
      (r.allContents || []).forEach(function (x) {
        var appId = String(x.launchPointId || '').replace(/_default$/, '');
        var isCW = function (c) { return /continue|nastavi|resume/i.test(c.category || ''); };
        var all = (x.contents || []).filter(function (c) { return c.titleText && c.image && c.image.url; });
        var cw = all.filter(isCW);
        if (!cw.length) return;   // only apps with a real Continue Watching row
        // what you're watching first, then the app's own picks to fill the row
        var items = cw.concat(all.filter(function (c) { return !isCW(c); })).slice(0, 10).map(function (c) {
          var img = c.image.url;
          var oc = c.onClick || {};
          return { kind: 'app', id: c.contentId, name: c.titleText, category: c.category, thumb: img, backdrop: img,
                   kicker: isCW(c) ? 'Nastavi gledati' : 'Preporučeno za tebe',
                   appId: oc.targetAppId || appId, contentTarget: oc.contentId || '', launchParam: oc.launchParam || '' };
        });
        rows[appId] = items;
      });
      var sig = function (o) { return JSON.stringify(Object.keys(o).sort().map(function (k) { return [k, o[k].map(function (i) { return i.name + '|' + i.kicker; })]; })); };
      var changed = sig(rows) !== sig(S.appRows);
      S.appRows = rows;   // always keep the fresh launch parameters (they expire)
      store.set('appRows', rows);
      Object.keys(rows).forEach(function (k) { preloadCW(rows[k]); hdWarm(rows[k]); });
      if (changed) { S.cardsFor = null; updateShelf(true); }
    }).catch(function (e) { console.log('appContents', e); });
  }
  function shelfItems(a) {
    if (!a || a.key === SETTINGS_KEY || S.kids.on) return [];
    // Dubina: the focused app's own row (Netflix' picks and so on), everything to continue when it has none
    if (L().ownRow && !isStremio(a) && (S.appRows[a.id] || []).length) return S.appRows[a.id].slice(0, 14);
    if (L().allCards) return allContinue();
    var items = isStremio(a) ? S.cw : (S.appRows[a.id] || []);
    if (!items.length && L().fallback) items = S.cw;   // keep the row filled with what you're watching
    var mx = L().maxCards;
    return mx ? items.slice(0, mx) : items;
  }
  // Police: what you were watching in every app, Stremio first
  function allContinue() {
    var out = S.cw.slice();
    Object.keys(S.appRows).forEach(function (k) {
      S.appRows[k].forEach(function (it) { if (it.kicker === 'Nastavi gledati') out.push(it); });
    });
    return out.slice(0, 14);
  }
  function itemApp(item) {
    if (item.kind !== 'app') return stremioApp();
    for (var i = 0; i < S.apps.length; i++) if (S.apps[i].id === item.appId) return S.apps[i];
    return null;
  }
  function activateItem(item) {
    if (!item) return;
    if (item.kind !== 'app') return playCW(item);
    var app = null;
    S.apps.forEach(function (x) { if (!app && x.id === item.appId) app = x; });
    var params = {};
    if (item.launchParam && typeof item.launchParam === 'object') for (var k in item.launchParam) params[k] = item.launchParam[k];
    else if (item.launchParam) params.contentTarget = item.launchParam;
    if (item.contentTarget) params.contentTarget = item.contentTarget;
    launch(app || { id: item.appId, title: item.name, params: {} }, params);
  }

  function refreshStremio(force) {
    if (!S.authKey) return Promise.resolve();
    var now = Date.now();
    if (!force && now - S.lastStremio < 20000) return Promise.resolve();
    S.lastStremio = now;
    return postJSON(STREMIO_API + 'datastoreGet', { authKey: S.authKey, collection: 'libraryItem', ids: [], all: true })
      .then(function (r) {
        if (r.error) throw new Error(r.error.message || 'Stremio greška');
        return buildContinueWatching(r.result || []);
      })
      .then(function (items) {
        if (JSON.stringify(items) === JSON.stringify(S.cw)) return;
        S.cw = items;
        store.set('cw', items);
        preloadCW(items);
        S.cardsFor = null;
        updateShelf(true);
      })
      .catch(function (e) { console.log('stremio', e); });
  }
  function stremioLogin(email, password) {
    return postJSON(STREMIO_API + 'login', { type: 'Login', email: email, password: password, facebook: false })
      .then(function (r) {
        if (r.error || !r.result) throw new Error((r.error && r.error.message) || 'Prijava nije uspjela');
        S.authKey = r.result.authKey;
        S.stremioUser = (r.result.user && r.result.user.email) || email;
        store.set('authKey', S.authKey);
        store.set('stremioUser', S.stremioUser);
        return refreshStremio(true);
      });
  }
  function playCW(item) {
    var app = stremioApp();
    if (!app) { toast('Stremio nije instaliran'); return; }
    // Stremio deep link format: stremio:///detail/{type}/{id}/{videoId}, ids unencoded (tt123:1:2)
    var path = 'detail/' + item.type + '/' + item.id + (item.videoId ? '/' + item.videoId : '');
    var index = Math.max(0, S.cw.indexOf(item));
    if (DEMO) { launch(app, { contentTarget: 'stremio:///' + path }); return; }
    // Stremio on webOS ignores deep links, so start it fresh (focus lands on its
    // Continue Watching row) and let dom-keys.js press the remote buttons to the item.
    toast('Otvaram ' + item.name + '…');
    nightSleepCheck();
    haCall(S.ha.play, 'play');
    setTimeout(leaving, 600);
    exec('luna-send -n 1 luna://com.webos.service.applicationManager/closeByAppId ' + shq(JSON.stringify({ id: app.id })) + ' >/dev/null 2>&1; sleep 0.5; ' +
         'luna-send -n 1 luna://com.webos.applicationManager/launch ' + shq(JSON.stringify({ id: app.id, params: { contentTarget: 'stremio:///' + path } })) + ' >/dev/null 2>&1; ' +
         'N=$(command -v node || echo /usr/bin/node); nohup "$N" /home/root/dom-keys.js play ' + index + ' > /tmp/dom-keys.log 2>&1 &', 15000)
      .catch(function () { launch(app, { contentTarget: 'stremio:///' + path }); });
  }
  function remaining(item) {
    if (!item.duration) return '';
    var min = Math.max(0, Math.round((item.duration - item.offset) / 60000));
    if (min >= 60) return 'Još ' + Math.floor(min / 60) + ' h ' + (min % 60) + ' min';
    return 'Još ' + min + ' min';
  }
  function itemSub(item) {
    var parts = [];
    if (item.isNew) parts.push('Nova epizoda');
    if (item.season) parts.push('S' + item.season + ' · E' + item.episode);
    var r = remaining(item);
    if (r) parts.push(r);
    return parts.join('   ·   ');
  }

  /* ================= rendering ================= */
  var gearSvg = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';

  // game consoles on HDMI: brand-coloured tile with a generic controller drawing
  var CONSOLES = [
    { re: /ps5|ps4|playstation/i, rgb: [0, 112, 209], from: '#1f6fd6', to: '#062a6e' },
    { re: /xbox/i, rgb: [16, 124, 16], from: '#2f9a2f', to: '#0b3d0b' },
    { re: /nintendo|switch/i, rgb: [230, 0, 18], from: '#e8323f', to: '#6e0710' }
  ];
  function consoleOf(a) {
    var t = (a.title || '') + ' ' + (a.id || '');
    for (var i = 0; i < CONSOLES.length; i++) if (CONSOLES[i].re.test(t)) return CONSOLES[i];
    return null;
  }
  var padSvg = '<svg class="tile-pad" viewBox="0 0 120 72" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round">' +
    '<path d="M30 8h60c14 0 22 10 26 26l3 16c2 12-10 20-19 11l-9-9H29l-9 9c-9 9-21 1-19-11l3-16C8 18 16 8 30 8z"/>' +
    '<path d="M33 24v16M25 32h16" stroke-linecap="round"/>' +
    '<circle cx="84" cy="26" r="3.5" fill="#fff" stroke="none"/><circle cx="94" cy="34" r="3.5" fill="#fff" stroke="none"/>' +
    '<circle cx="74" cy="34" r="3.5" fill="#fff" stroke="none"/><circle cx="84" cy="42" r="3.5" fill="#fff" stroke="none"/></svg>';

  function tileHtml(a) {
    if (a.key === SETTINGS_KEY) {
      return '<div class="tile-art">' + gearSvg + '<div class="tile-sheen"></div></div><div class="tile-label">Postavke</div>';
    }
    var con = consoleOf(a);
    if (con) {
      // own icon (e.g. a white logo) sits on the brand gradient; otherwise a generic controller
      var mark = a.customIcon ? '<img class="tile-conicon" src="' + esc(a.customIcon) + '" alt="">' : padSvg;
      return '<div class="tile-art"><div class="tile-fill" style="background:linear-gradient(150deg,' + con.from + ',' + con.to + ')"></div>' +
        mark + '<div class="tile-gloss"></div><div class="tile-sheen"></div></div><div class="tile-label">' + esc(a.title) + '</div>';
    }
    // Stremio with a custom (white) sign: brand gradient + sign + name
    if (a.customIcon && isStremio(a)) {
      return '<div class="tile-art"><div class="tile-fill" style="background:linear-gradient(160deg,#7b5cf5,#2a4fd6)"></div>' +
        '<div class="tile-brand"><img src="' + esc(a.customIcon) + '" alt=""><span>Stremio</span></div>' +
        '<div class="tile-gloss"></div><div class="tile-sheen"></div></div><div class="tile-label">' + esc(a.title) + '</div>';
    }
    var look = iconLooks[iconKey(a.icon)];
    var fill = look && look.color ? look.color : (a.color || '#3a3a3c');
    var art = '<div class="tile-fill" style="background:' + esc(fill) + '"></div>';
    if (a.icon) art += '<img class="tile-icon" src="' + esc(a.icon) + '" alt="">';
    else art += '<div class="tile-letter">' + esc((a.title || '?').charAt(0)) + '</div>';
    return '<div class="tile-art">' + art + '<div class="tile-gloss"></div><div class="tile-sheen"></div></div><div class="tile-label">' + esc(a.title) + '</div>';
  }

  /* ---------- icon look: make small webOS icons fill the tile like Apple TV art ---------- */
  var iconLooks = store.get('iconLooks3', {});
  // most saturated colour in the icon (the brand colour), or null for grey icons
  function accentOf(d) {
    var list = [];
    for (var k = 0; k < d.length; k += 4) {
      if (d[k + 3] < 200) continue;
      var r = d[k], g = d[k + 1], b = d[k + 2];
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx < 40) continue;
      list.push([(mx - mn) / mx * (mx / 255), r, g, b]);
    }
    if (!list.length) return null;
    list.sort(function (x, y) { return y[0] - x[0]; });
    var top = list.slice(0, Math.max(3, Math.round(list.length * 0.1)));
    if (top[0][0] < 0.3) return null;
    var c = [0, 0, 0];
    top.forEach(function (t) { c[0] += t[1]; c[1] += t[2]; c[2] += t[3]; });
    return 'rgb(' + c.map(function (v) { return Math.round(v / top.length); }).join(',') + ')';
  }
  function iconKey(src) { return (src || '').replace(/\?.*$/, ''); }
  function analyzeIcon(img) {
    try {
      var n = 64, c = document.createElement('canvas');
      c.width = c.height = n;
      var x = c.getContext('2d');
      x.drawImage(img, 0, 0, n, n);
      var d = x.getImageData(0, 0, n, n).data;
      var px = [], transp = 0, tot = 0;
      for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
        var ring = Math.min(i, j, n - 1 - i, n - 1 - j);
        if (ring !== 1) continue;                // outermost ring: background, not the logo
        var ci = Math.min(i, n - 1 - i), cj = Math.min(j, n - 1 - j);
        if (ci < 9 && cj < 9) continue;          // skip rounded corners
        var k = (j * n + i) * 4; tot++;
        if (d[k + 3] < 200) { transp++; continue; }
        px.push([d[k], d[k + 1], d[k + 2]]);
      }
      var ar = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      if (!px.length || transp / tot > 0.25) return { mode: 'trans', accent: accentOf(d), box: contentBox(d, n, null), ar: ar };
      var m = [0, 0, 0];
      px.forEach(function (p) { m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; });
      m = m.map(function (v) { return Math.round(v / px.length); });
      var spread = 0;
      px.forEach(function (p) { spread += Math.abs(p[0] - m[0]) + Math.abs(p[1] - m[1]) + Math.abs(p[2] - m[2]); });
      spread /= px.length;
      var accent = accentOf(d);
      if (spread > 60) return { mode: 'photo', accent: accent };  // picture icon: fill the tile with it
      return { mode: 'solid', color: 'rgb(' + m.join(',') + ')', accent: accent, box: contentBox(d, n, m), ar: ar };
    } catch (e) { return null; }                  // canvas blocked: keep defaults
  }
  // bounding box of the actual logo (pixels that differ from the background), as fractions
  function analyzeViaBlob(src, cb) {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', src, true);
      xhr.responseType = 'blob';
      xhr.onload = function () {
        if (!xhr.response || !(xhr.status === 0 || xhr.status === 200)) return cb(null);
        var u = URL.createObjectURL(xhr.response), im = new Image();
        im.onload = function () { var l = analyzeIcon(im); URL.revokeObjectURL(u); cb(l); };
        im.onerror = function () { URL.revokeObjectURL(u); cb(null); };
        im.src = u;
      };
      xhr.onerror = function () { cb(null); };
      xhr.send();
    } catch (e) { cb(null); }
  }
  function contentBox(d, n, bg) {
    var x0 = n, y0 = n, x1 = -1, y1 = -1;
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var k = (y * n + x) * 4, on;
      if (bg) on = d[k + 3] > 60 && Math.abs(d[k] - bg[0]) + Math.abs(d[k + 1] - bg[1]) + Math.abs(d[k + 2] - bg[2]) > 60;
      else on = d[k + 3] > 60;
      if (on) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    return { x: x0 / n, y: y0 / n, w: (x1 - x0 + 1) / n, h: (y1 - y0 + 1) / n };
  }
  // every logo gets about the same visual size: fit its content into LOGO_W x LOGO_H, centred
  var TILE_W = 300, TILE_H = 180, LOGO_W = 196, LOGO_H = 100;
  function applyLook(el, look) {
    if (!look) return;
    el.classList.remove('m-solid', 'm-photo', 'm-trans');
    el.classList.add('m-' + look.mode);
    if (look.color) el.querySelector('.tile-fill').style.background = look.color;
    var img = el.querySelector('.tile-icon');
    if (!img || !look.box || !look.ar || look.mode === 'photo') return;
    var b = look.box, ar = look.ar;
    // image drawn W x H (H = W / ar); content is b.w*W wide and b.h*H tall
    var W = Math.min(LOGO_W / b.w, (LOGO_H / b.h) * ar, 900);
    var H = W / ar;
    img.style.width = Math.round(W) + 'px';
    img.style.height = Math.round(H) + 'px';
    img.style.margin = '0';
    img.style.left = Math.round(TILE_W / 2 - (b.x + b.w / 2) * W) + 'px';
    img.style.top = Math.round(TILE_H / 2 - (b.y + b.h / 2) * H) + 'px';
  }
  var saveLooksTimer;
  var gridSig = '';
  function tileSig(list) {
    return JSON.stringify(list.map(function (a) { return [a.key, a.title, a.icon, a.color, a.customIcon || '']; }));
  }
  function renderGrid() {
    gridSig = tileSig(S.list);
    var g = $('#grid');
    g.innerHTML = '';
    S.list.forEach(function (a, i) {
      var el = document.createElement('div');
      el.className = 'tile' + (a.key === SETTINGS_KEY ? ' tile-settings' : '');
      el.innerHTML = tileHtml(a);
      el.addEventListener('mouseenter', function () { if (!pointerMoved()) return; if (!S.moving && S.zone !== 'settings') { S.zone = 'grid'; setIdx(i); } });
      el.addEventListener('mousemove', function (ev) { tiltFromPointer(el, ev); });
      el.addEventListener('mouseleave', function () { resetTilt(el); });
      el.addEventListener('click', function () { if (S.zone === 'settings') return; S.zone = 'grid'; setIdx(i); activate(); });
      var img = el.querySelector('.tile-icon');
      if (img) {
        applyLook(el, iconLooks[iconKey(a.icon)] || (a.color ? { mode: 'solid' } : { mode: 'trans' }));
        img.onload = function () {
          var src = img.getAttribute('src'), k = iconKey(src), old = iconLooks[k];
          if (old && old.src === src) return;   // already analysed this exact file
          var done = function (look) {
            // canvas unavailable: custom icons carry their own background, show them edge to edge
            if (!look && a.customIcon) look = { mode: 'photo' };
            if (!look) return;
            look.src = src;
            applyLook(el, look);
            iconLooks[k] = look;
            clearTimeout(saveLooksTimer);
            saveLooksTimer = setTimeout(function () { store.set('iconLooks3', iconLooks); }, 1500);
            // the ambient background uses the icon's colour: refresh it if this tile is focused
            var cur = S.list[S.idx];
            if (cur && cur.key === a.key && (!old || old.accent !== look.accent || old.color !== look.color)) { shelfKey = ''; bgKey = ''; updateShelf(); }
          };
          var look = analyzeIcon(img);
          if (look) return done(look);
          // file:// images taint the canvas on the TV; a blob: copy of the same file doesn't
          analyzeViaBlob(img.getAttribute('src'), done);
        };
        img.onerror = function () {
          // broken custom icon -> the app's own icon
          if (a.fallbackIcon && img.getAttribute('src') !== a.fallbackIcon) { img.src = a.fallbackIcon; return; }
          if (a.iconDirect && img.src.indexOf('file:') !== 0) { img.src = a.iconDirect; return; }
          var l = document.createElement('div'); l.className = 'tile-letter'; l.textContent = (a.title || '?').charAt(0);
          img.parentNode.replaceChild(l, img);
        };
      }
      g.appendChild(el);
    });
    applyFocus();
  }
  function renderCards() {
    var c = $('#cards');
    c.innerHTML = '';
    var cur = S.list[S.idx];
    var items = shelfItems(cur);
    S.cardsFor = cur ? cur.key : null;
    // the heading over the row says what it is (Dubina)
    var kinds = {}; items.forEach(function (it) { kinds[it.kicker || 'Nastavi gledati'] = 1; });
    var ks = Object.keys(kinds);
    c.setAttribute('data-h', ks.length === 1 ? ks[0] : (ks.length ? 'Nastavi gledati · Preporučeno' : ''));
    items.forEach(function (item, i) {
      var el = document.createElement('div');
      el.className = 'card';
      var pct = item.duration ? Math.min(100, Math.round(item.offset / item.duration * 100)) : 0;
      var ia = L().allCards ? itemApp(item) : null;
      el.innerHTML = '<div class="card-title">' + esc(item.name) + (item.season ? ' · S' + item.season + 'E' + item.episode : '') + '</div>' +
        '<div class="card-bar"><div style="width:' + pct + '%"></div></div>' +
        (ia && ia.icon ? '<img class="card-app" src="' + esc(ia.icon) + '" alt="">' : '');
      setImage(el, L().posters ? [item.poster, item.kind === 'app' ? item.thumb : '', item.thumbFallback] : [item.thumb, item.thumbFallback, item.poster]);
      el.addEventListener('mouseenter', function () { if (!pointerMoved()) return; if (S.zone !== 'settings' && !S.moving) { S.zone = 'shelf'; S.card = i; applyFocus(); updateShelf(); } });
      // look the item up at click time: launch parameters are refreshed in the background
      el.addEventListener('click', function () { if (S.zone !== 'settings' && !S.moving) activateItem(shelfItems(S.list[S.idx])[i]); });
      c.appendChild(el);
    });
    if (S.card >= items.length) S.card = Math.max(0, items.length - 1);
  }
  // first URL that actually loads (synchronously when it's already preloaded)
  function firstImage(urls, cb) {
    urls = urls.filter(Boolean);
    var p = urls.length && preloaded[urls[0]];
    if (p && p.complete && p.naturalWidth > 0) return cb(urls[0]);
    (function next(i) {
      if (i >= urls.length) return cb(null);
      var im = new Image();
      im.onload = function () { cb(urls[i]); };
      im.onerror = function () { next(i + 1); };
      im.src = urls[i];
    })(0);
  }
  function setImage(el, urls) {
    firstImage(urls, function (u) { if (u) el.style.backgroundImage = 'url("' + u + '")'; });
  }

  /* ---------- background ---------- */
  var bgFront = 'A', bgKey = '';
  function setBackground(key, urls, fb) {
    if (key === bgKey) return;
    bgKey = key;
    firstImage(urls, function (u) {
      if (bgKey !== key) return;   // a newer background was requested meanwhile
      var back = bgFront === 'A' ? 'B' : 'A';
      var layer = $('#bg' + back), img = layer.querySelector('.bg-img');
      img.className = 'bg-img' + (u && fb && (fb.soft || fb.softUrl === u) ? ' soft' : '');
      img.style.backgroundImage = u ? 'url("' + u + '")' : ((fb && fb.ambient) || '');
      img.__amb = u ? '' : ((fb && fb.ambient) || ''); img.__col = u ? '' : ((fb && fb.color) || '#0b0b0d');
      img.style.backgroundColor = u ? '#111' : ((fb && fb.color) || '#0b0b0d');
      layer.classList.add('on');
      $('#bg' + bgFront).classList.remove('on');
      bgFront = back;
      glassSync();
      var bl = $('#bgblur');
      bl.style.backgroundImage = img.style.backgroundImage;
      bl.style.backgroundColor = img.style.backgroundColor;
    });
  }

  /* ---------- ambient background for apps without artwork ---------- */
  function toRgb(c) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c || '');
    if (m) return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
    m = /rgba?\((\d+)\D+(\d+)\D+(\d+)/.exec(c || '');
    return m ? [+m[1], +m[2], +m[3]] : null;
  }
  function brandColor(a) {
    var con = consoleOf(a);
    if (con) return con.rgb.slice();
    var look = iconLooks[iconKey(a.icon)] || {};
    return toRgb(look.accent) || toRgb(look.color) || toRgb(a.color) || [72, 72, 80];
  }
  function ambientFor(a) {
    var c = brandColor(a);
    // keep very light colours (white tiles) from washing out the screen
    var lum = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
    if (lum > 0.7) c = c.map(function (v) { return Math.round(v * 0.55); });
    var dark = c.map(function (v) { return Math.round(v * 0.22); });
    function rgba(x, al) { return 'rgba(' + x[0] + ',' + x[1] + ',' + x[2] + ',' + al + ')'; }
    var str = [
      'radial-gradient(ellipse 55% 75% at 78% 18%, ' + rgba(c, 0.85) + ' 0%, ' + rgba(c, 0) + ' 70%)',
      'radial-gradient(ellipse 45% 55% at 30% 0%, ' + rgba(c, 0.35) + ' 0%, ' + rgba(c, 0) + ' 70%)',
      'radial-gradient(ellipse 70% 60% at 10% 90%, ' + rgba(dark, 0.9) + ' 0%, rgba(0,0,0,0) 70%)',
      'linear-gradient(160deg, rgb(' + dark.join(',') + ') 0%, #050506 75%)'
    ].join(', ');
    AMBIENT[str] = [c, dark];   // the same picture can be drawn on a canvas (rain on the glass)
    return str;
  }
  var AMBIENT = {};
  // the ambient background, painted the way the CSS above paints it
  function ambientCanvas(c, dark, flat) {
    var W = 960, H = 540, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    if (flat) { g.fillStyle = flat; g.fillRect(0, 0, W, H); return cv; }
    var rgba = function (x, al) { return 'rgba(' + x[0] + ',' + x[1] + ',' + x[2] + ',' + al + ')'; };
    var dx = Math.sin(160 * Math.PI / 180), dy = -Math.cos(160 * Math.PI / 180), len = Math.abs(W * dx) + Math.abs(H * dy);
    var lg = g.createLinearGradient(W / 2 - dx * len / 2, H / 2 - dy * len / 2, W / 2 + dx * len / 2, H / 2 + dy * len / 2);
    lg.addColorStop(0, 'rgb(' + dark.join(',') + ')'); lg.addColorStop(0.75, '#050506'); lg.addColorStop(1, '#050506');
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    // CSS paints the first gradient on top: draw them back to front
    [[0.10, 0.90, 0.70, 0.60, dark, 0.9], [0.30, 0.00, 0.45, 0.55, c, 0.35], [0.78, 0.18, 0.55, 0.75, c, 0.85]].forEach(function (e) {
      g.save(); g.translate(e[0] * W, e[1] * H); g.scale(e[2] * W, e[3] * H);
      var rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      rg.addColorStop(0, rgba(e[4], e[5])); rg.addColorStop(0.7, rgba(e[4], 0)); rg.addColorStop(1, rgba(e[4], 0));
      g.fillStyle = rg; g.fillRect(-2, -2, 4, 4);
      g.restore();
    });
    return cv;
  }

  /* ---------- top shelf ---------- */
  var shelfTimer = null, shelfKey = '';
  function updateShelf(force) {
    clearTimeout(shelfTimer);
    shelfTimer = setTimeout(function () { drawShelf(force); }, S.zone === 'shelf' ? 30 : 120);
  }
  function drawShelf(force) {
    var a = S.list[S.idx];
    var shelf = $('#shelf');
    var items = shelfItems(a);
    var showCards = items.length > 0;
    if (a && S.cardsFor !== a.key) { renderCards(); applyFocus(); }
    if (S.zone === 'shelf' && !showCards) { S.zone = 'grid'; applyFocus(); }
    shelf.classList.toggle('has-cards', showCards);

    var key, info;
    if (showCards) {
      var item = items[S.zone === 'shelf' ? Math.min(S.card, items.length - 1) : 0];
      if (item.kind === 'app') {
        var hd = hdUrl(item.name);
        key = 'appcw:' + item.appId + ':' + item.id + (hd ? ':hd' : '');
        info = { kicker: item.kicker || 'Nastavi gledati', title: item.name, sub: '', progress: -1,
                 bg: [hd, item.backdrop], fb: { color: '#202024', softUrl: item.backdrop } };
        if (!hd) hdLookup(item.name).then(function (id) { if (id) { shelfKey = ''; updateShelf(true); } });
      } else {
      key = 'cw:' + item.id + ':' + item.videoId;
      info = {
        kicker: 'Nastavi gledati', title: item.name, logo: item.logo, sub: itemSub(item),
        progress: item.duration ? item.offset / item.duration : -1,
        bg: [item.backdrop, item.poster], fb: { color: '#202024' }
      };
      }
    }
    // Police: while on the apps, the top shows the app, not the first card
    if (L().allCards && S.zone !== 'shelf') info = null;
    // Karusel: while on the apps, the big line names the app; the art waits for the card row
    if (S.layout === 'carousel' && S.zone !== 'shelf' && a && a.key !== SETTINGS_KEY) {
      var first = showCards ? items[0] : null;
      key = 'car:' + a.key;
      info = { kicker: '', title: a.title, progress: -1, bg: [], fb: { ambient: ambientFor(a) },
               sub: first ? 'Nastavi gledati: ' + first.name + (first.season ? ' · S' + first.season + ' · E' + first.episode : '') : '' };
    } else if (info) {
      // already set from the card row
    } else if (a && a.key === SETTINGS_KEY) {
      key = 'settings';
      info = { kicker: '', title: 'Postavke', sub: 'Stremio račun, skrivanje aplikacija i ostalo', progress: -1, bg: [], fb: { color: '#26262a' } };
    } else if (a) {
      key = 'app:' + a.key + (consoleOf(a) || S.wall.on ? '' : (a.shot || ''));
      var sub = isStremio(a) ? (S.authKey ? 'Nema ničega za nastaviti' : 'Prijavi se u Postavkama za "Nastavi gledati"') : '';
      info = { kicker: '', title: a.title, sub: sub, progress: -1, bg: consoleOf(a) ? [a.custom ? a.bg : ''] : [S.wall.on ? '' : a.shot, a.bg], fb: { ambient: ambientFor(a) } };
    } else return;

    if (key === shelfKey && !force) return;
    shelfKey = key;
    accentFrom(a);
    setBackground(key, info.bg, info.fb);

    var box = $('#shelf-info');
    box.classList.add('swap');
    setTimeout(function () {
      $('#shelf-kicker').textContent = info.kicker || '';
      var t = $('#shelf-title'), logo = $('#shelf-logo');
      t.textContent = info.title || '';
      t.classList.remove('hide');
      logo.classList.remove('ok');
      if (info.logo) {
        logo.onload = function () { if (shelfKey === key) { logo.classList.add('ok'); t.classList.add('hide'); } };
        logo.onerror = function () { logo.classList.remove('ok'); t.classList.remove('hide'); };
        logo.src = info.logo;
      } else logo.removeAttribute('src');
      $('#shelf-sub').textContent = info.sub || '';
      var p = $('#shelf-progress');
      p.classList.toggle('on', info.progress >= 0);
      p.firstElementChild.style.width = Math.round(Math.max(0, info.progress) * 100) + '%';
      box.classList.remove('swap');
    }, 110);
  }

  /* ---------- focus ---------- */
  function rowOf(i) { return Math.floor(i / cols()); }
  function applyFocus() {
    if (FALL.kind) window.DOM_FALL.poke();
    var tiles = document.querySelectorAll('.tile');
    for (var i = 0; i < tiles.length; i++) {
      tiles[i].classList.toggle('focus', S.zone === 'grid' && i === S.idx);
      tiles[i].classList.toggle('moving', S.moving && i === S.idx);
    }
    var cards = document.querySelectorAll('.card');
    for (var j = 0; j < cards.length; j++) cards[j].classList.toggle('focus', S.zone === 'shelf' && j === S.card);
    var lay = L(), r = rowOf(S.idx);
    var tabEls = document.querySelectorAll('#tabs .tab');
    for (var tb = 0; tb < tabEls.length; tb++) tabEls[tb].classList.toggle('focus', S.zone === 'tabs' && tb === S.tab);
    // card row/column/grid: keep the focused card on screen
    var cardsEl = $('#cards'), ax = lay.cardAxis || 'h';
    if (ax === 'h') {
      var cstep = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : 302;
      var cview = lay.cardView || 1692, cvis = Math.max(1, Math.floor((cview + 30) / cstep));
      var cmax = Math.max(0, cards.length * cstep - 30 - cview);
      var cx = S.zone === 'shelf' ? Math.min(cmax, Math.max(0, S.card - (cvis - 1)) * cstep) : 0;
      cardsEl.style.transform = 'translateX(' + (-cx) + 'px)';
    } else {
      var per = ax === 'grid3' ? 3 : 1;
      var rstep = cards.length > per ? cards[per].offsetTop - cards[0].offsetTop : 0;
      var row = Math.floor(S.card / per), cy = S.zone === 'shelf' ? Math.max(0, row - 1) * rstep : 0;
      cardsEl.style.transform = 'translateY(' + (-cy) + 'px)';
    }
    var grid = $('#grid');
    if (lay.mode === 'list') {
      var lstep = tiles.length > 1 ? tiles[1].offsetTop - tiles[0].offsetTop : 101;
      var lvis = Math.max(1, Math.floor(lay.listView / lstep));
      var ly = Math.min(Math.max(0, tiles.length * lstep - lay.listView), Math.max(0, S.idx - (lvis - 2)) * lstep);
      grid.style.transform = 'translateY(' + (-ly) + 'px)';
    } else if (lay.mode === 'carousel') {
      // focused app big in the middle, neighbours turned away in 3D
      var OFF = [0, 420, 690, 880], SC = [1.6, 1, 0.74, 0.6], OP = [1, 0.85, 0.45, 0];
      for (var t = 0; t < tiles.length; t++) {
        var d = t - S.idx, ad = Math.min(3, Math.abs(d)), art = tiles[t].querySelector('.tile-art');
        tiles[t].style.left = (810 + (d < 0 ? -1 : 1) * OFF[ad]) + 'px';
        tiles[t].style.opacity = OP[ad];
        tiles[t].style.zIndex = 10 - ad;
        art.style.setProperty('--s', SC[ad]);
        art.style.setProperty('--ry', d === 0 ? '0deg' : (d > 0 ? '-30deg' : '30deg'));
      }
      grid.style.transform = 'none';
    } else if (lay.mode === 'arc') {
      // positions on a circle whose top is the focused app; the wheel turns as the focus moves
      var RAD = 1500, STEP = 10.5, CX = 960, CY = 790 + RAD;
      for (var q = 0; q < tiles.length; q++) {
        var dq = q - S.idx, ang = dq * STEP * Math.PI / 180, far = Math.abs(dq);
        tiles[q].style.left = Math.round(CX + RAD * Math.sin(ang) - 150) + 'px';
        tiles[q].style.top = Math.round(CY - RAD * Math.cos(ang) - 90) + 'px';
        tiles[q].style.opacity = far > 4 ? 0 : (1 - far * 0.17).toFixed(2);
        tiles[q].style.zIndex = 20 - far;
        var aq = tiles[q].querySelector('.tile-art');
        aq.style.setProperty('--s', dq === 0 ? 1.25 : Math.max(0.6, 0.9 - far * 0.07).toFixed(2));
        tiles[q].style.transform = 'rotate(' + (dq * STEP).toFixed(1) + 'deg)';
      }
      grid.style.transform = 'none';
    } else if (lay.mode === 'accordion') {
      // the focused app is a wide panel, the others are narrow strips; the art sits under the panel
      var ASTEP = 168, AWIDE = 888, AVIEW = 1728;
      var atotal = AWIDE + Math.max(0, tiles.length - 1) * ASTEP;
      var atx = Math.max(0, Math.min(atotal - AVIEW, S.idx * ASTEP - 2 * ASTEP));
      grid.style.transform = 'translateX(' + (-atx) + 'px)';
      stage.style.setProperty('--acc-x', (96 + S.idx * ASTEP - atx) + 'px');
    } else if (lay.mode === 'dock') {
      var step = lay.step || (tiles.length > 1 ? tiles[1].offsetLeft - tiles[0].offsetLeft : 348);
      var gap = step - (tiles[0] ? tiles[0].offsetWidth : 300);
      var vis = Math.max(1, Math.floor((lay.view + gap) / step));
      var gmax = Math.max(0, tiles.length * step - gap - lay.view);
      grid.style.transform = 'translateX(' + (-Math.min(gmax, Math.max(0, S.idx - (vis - 1)) * step)) + 'px)';
    } else {
      var y = (S.zone === 'shelf' || r === 0 || lay.noScroll) ? 0 : (430 - 640 - r * ROW_H);
      grid.style.transform = 'translateY(' + y + 'px)';
    }
    stage.classList.toggle('scrolled', !lay.mode && !lay.noScroll && S.zone !== 'shelf' && r > 0);
    if (stage.classList.contains('zone-shelf') !== (S.zone === 'shelf')) glassSync();
    stage.classList.toggle('zone-shelf', S.zone === 'shelf');
    var osd = $('#osd'), cur = S.list[S.idx];
    if (osd) osd.textContent = cur && cur.key !== SETTINGS_KEY ? (S.layout === 'teletekst' ? 'P' + (100 + S.idx + 1) : 'P' + ('0' + (S.idx + 1)).slice(-2)) : '';
    stage.classList.toggle('zone-tabs', S.zone === 'tabs');
    stage.classList.toggle('moving-mode', S.moving);
  }
  function setIdx(i, dir) {
    i = Math.max(0, Math.min(S.list.length - 1, i));
    var changed = i !== S.idx;
    S.idx = i;
    applyFocus();
    if (dir) nudge(dir);
    if (changed || S.zone === 'grid') updateShelf();
  }

  /* ---------- parallax tilt ---------- */
  function focusedTileEl() { return document.querySelectorAll('.tile')[S.idx]; }
  function nudge(dir) {
    if (S.lite) return;
    if (S.layout === 'carousel' || S.layout === 'sidebar' || S.layout === 'harmonika') return;
    var el = focusedTileEl();
    if (!el) return;
    var art = el.querySelector('.tile-art');
    var rx = dir === 'up' ? 6 : dir === 'down' ? -6 : 0;
    var ry = dir === 'left' ? -7 : dir === 'right' ? 7 : 0;
    art.style.setProperty('--rx', rx + 'deg');
    art.style.setProperty('--ry', ry + 'deg');
    el.style.setProperty('--gx', (50 + ry * 6) + '%');
    el.querySelector('.tile-sheen').style.setProperty('--gx', (50 + ry * 6) + '%');
    el.querySelector('.tile-sheen').style.setProperty('--gy', (rx > 0 ? -20 : rx < 0 ? 40 : 0) + '%');
    clearTimeout(el._t);
    el._t = setTimeout(function () { art.style.setProperty('--rx', '0deg'); art.style.setProperty('--ry', '0deg'); }, 260);
  }
  function tiltFromPointer(el, ev) {
    if (S.lite) return;
    if (S.layout === 'carousel' || S.layout === 'sidebar' || S.layout === 'harmonika') return;
    if (!el.classList.contains('focus')) return;
    var r = el.getBoundingClientRect();
    var px = (ev.clientX - r.left) / r.width - 0.5, py = (ev.clientY - r.top) / r.height - 0.5;
    var art = el.querySelector('.tile-art');
    clearTimeout(el._t);
    art.style.setProperty('--rx', (-py * 12).toFixed(1) + 'deg');
    art.style.setProperty('--ry', (px * 14).toFixed(1) + 'deg');
    var sh = el.querySelector('.tile-sheen');
    sh.style.setProperty('--gx', ((px + 0.5) * 100).toFixed(0) + '%');
    sh.style.setProperty('--gy', ((py + 0.5) * 100 - 30).toFixed(0) + '%');
  }
  function resetTilt(el) {
    if (S.layout === 'carousel' || S.layout === 'sidebar' || S.layout === 'harmonika') return;
    var art = el.querySelector('.tile-art');
    art.style.setProperty('--rx', '0deg'); art.style.setProperty('--ry', '0deg');
  }

  /* ================= actions ================= */
  function activate() {
    var a = S.list[S.idx];
    if (!a) return;
    if (a.key === SETTINGS_KEY) openSettings();
    else launch(a);
  }
  function startMove() {
    var a = S.list[S.idx];
    if (a && a.key === SETTINGS_KEY) { openRun(); return; }   // holding OK on Settings: open apps
    if (!a) return;
    if (S.autoOrder) { toast('Uključen je automatski redoslijed. Isključi ga u Postavkama za ručno slaganje.'); return; }
    S.moving = true;
    applyFocus();
  }
  function endMove() {
    S.moving = false;
    saveOrder();
    applyFocus();
  }
  function moveTile(delta) {
    var to = S.idx + delta;
    var last = S.list.length - 2; // settings tile stays last
    if (to < 0 || to > last) return;
    var a = S.list.splice(S.idx, 1)[0];
    S.list.splice(to, 0, a);
    S.idx = to;
    renderGrid();
  }

  /* ================= keys ================= */
  var okTimer = null, okHeld = false, okLong = false;
  function onKeyDown(e) {
    var k = e.keyCode;
    lastInput = Date.now(); undim();
    // the weather holds still while the remote is used: the TV's graphics go to the focus, the tiles, the background
    if (GLASS.on && window.DOM_RAIN && window.DOM_RAIN.hold) window.DOM_RAIN.hold(650);
    if (FALL.kind && window.DOM_FALL) window.DOM_FALL.poke();   // the tiles are about to move: the snow on them follows closely
    if (SAVER.on) { saverOff(); if (e.preventDefault) e.preventDefault(); return; }
    if (crtAt) { crtRestore(); if (e.preventDefault) e.preventDefault(); return; }
    if (S.zone === 'pin') { pinKey(e); return; }
    if (S.zone !== 'settings' && consoleKey(e)) return;
    if (stage.classList.contains('out')) { fadeIn(true); if (e.preventDefault) e.preventDefault(); return; }
    if (S.zone === 'settings') { settingsKey(e); return; }
    if (k === 403 && !S.moving) { openRun(); if (e.preventDefault) e.preventDefault(); return; }   // red button: open apps
    if (k === 404 && !S.moving) { openSettings(); if (e.preventDefault) e.preventDefault(); return; }   // green button: Settings
    // 1-9 on the remote: that app straight away, like a channel
    var num = k >= 49 && k <= 57 ? k - 48 : (k >= 97 && k <= 105 ? k - 96 : 0);
    if (num && !S.moving) {
      var apps = S.list.filter(function (x) { return x.key !== SETTINGS_KEY; });
      if (apps[num - 1]) { S.zone = 'grid'; setIdx(S.list.indexOf(apps[num - 1])); toast('Kanal ' + num + ' · ' + apps[num - 1].title); launch(apps[num - 1]); }
      if (e.preventDefault) e.preventDefault();
      return;
    }
    // remotes with media or colour keys: play/pause or yellow keeps the wallpaper, fast-forward or blue shows the next one
    if (S.wall.on && (k === 415 || k === 19 || k === 10252 || k === 405)) { wallTogglePause(); e.preventDefault(); return; }
    if (S.wall.on && (k === 417 || k === 406)) { wallNext(true); e.preventDefault(); return; }
    if (S.zone === 'tabs' && k !== KEY.OK) {
      var tn = document.querySelectorAll('#tabs .tab').length;
      if (k === KEY.LEFT) S.tab = Math.max(0, S.tab - 1);
      else if (k === KEY.RIGHT) S.tab = Math.min(tn - 1, S.tab + 1);
      else if (k === KEY.DOWN || k === KEY.BACK || k === KEY.ESC || k === KEY.BKSP) S.zone = 'grid';
      else return;
      e.preventDefault(); applyFocus(); return;
    }
    if (k === KEY.OK) {
      e.preventDefault();
      if (okHeld) return; // auto-repeat
      okHeld = true; okLong = false;
      if (S.zone === 'grid' && !S.moving) {
        okTimer = setTimeout(function () { okLong = true; startMove(); }, 700);
      }
      return;
    }
    if (S.moving) {
      e.preventDefault();
      if (k === KEY.LEFT) moveTile(-1);
      else if (k === KEY.RIGHT) moveTile(1);
      else if (k === KEY.UP) moveTile(-cols());
      else if (k === KEY.DOWN) moveTile(cols());
      else if (k === KEY.BACK || k === KEY.ESC || k === KEY.BKSP) endMove();
      return;
    }
    if (S.zone === 'grid') {
      var COLS = cols(), col = S.idx % COLS;
      var ek = { up: KEY.UP, down: KEY.DOWN, right: KEY.RIGHT, left: KEY.LEFT }[L().enter || 'up'];
      if (L().tabs && k === KEY.UP) { S.zone = 'tabs'; S.tab = 0; applyFocus(); e.preventDefault(); return; }
      if (k === ek && (ek !== KEY.UP || rowOf(S.idx) === 0) && (ek !== KEY.LEFT || col === 0) && shelfItems(S.list[S.idx]).length) {
        S.zone = 'shelf'; S.card = 0; applyFocus(); updateShelf(); e.preventDefault(); return;
      }
      if (k === KEY.LEFT && col > 0) setIdx(S.idx - 1, 'left');
      else if (k === KEY.RIGHT && col < COLS - 1 && S.idx + 1 < S.list.length) setIdx(S.idx + 1, 'right');
      else if (k === KEY.DOWN) {
        if (S.idx + COLS < S.list.length) setIdx(S.idx + COLS, 'down');
        else if (rowOf(S.list.length - 1) > rowOf(S.idx)) setIdx(S.list.length - 1, 'down');
        else nudge('down');
      } else if (k === KEY.UP) {
        if (rowOf(S.idx) > 0) setIdx(S.idx - COLS, 'up');
        else if (shelfItems(S.list[S.idx]).length) { S.zone = 'shelf'; S.card = 0; applyFocus(); updateShelf(); }
        else nudge('up');
      } else if (k === KEY.BACK || k === KEY.ESC || k === KEY.BKSP) { S.zone = 'grid'; setIdx(0); }
      else return;
      e.preventDefault();
      return;
    }
    if (S.zone === 'shelf') {
      var n = shelfItems(S.list[S.idx]).length, c = S.card, ax = L().cardAxis || 'h', out = false, to = c;
      var exitKey = { up: KEY.DOWN, down: KEY.UP, right: KEY.LEFT, left: KEY.RIGHT }[L().enter || 'up'];
      if (k === KEY.BACK || k === KEY.ESC || k === KEY.BKSP) out = true;
      else if (ax === 'h') {
        // a row entered from the left: Left on the first card goes back to the apps
        if (k === KEY.LEFT) { if (c === 0 && exitKey === KEY.LEFT) out = true; else to = c - 1; }
        else if (k === KEY.RIGHT) to = c + 1;
        else if (k === exitKey) out = true; else return;
      } else if (ax === 'v') {
        if (k === KEY.UP) to = c - 1;
        else if (k === KEY.DOWN) { if (c < n - 1) to = c + 1; else out = true; }
        else if (k === (exitKey === KEY.RIGHT ? KEY.RIGHT : KEY.LEFT)) out = true; else return;
      } else {   // grid of 3 columns
        if (k === KEY.LEFT) { if (c % 3) to = c - 1; else out = true; }
        else if (k === KEY.RIGHT) { if (c % 3 < 2) to = c + 1; }
        else if (k === KEY.UP) to = c - 3; else if (k === KEY.DOWN) to = c + 3; else return;
      }
      e.preventDefault();
      if (out) { S.zone = 'grid'; applyFocus(); updateShelf(); return; }
      if (to >= 0 && to < n && to !== c) { S.card = to; applyFocus(); updateShelf(); }
    }
  }
  document.addEventListener('keydown', onKeyDown);

  // Magic Remote scroll wheel: one notch = one step up/down (throttled)
  var wheelAcc = 0, wheelLast = 0;
  // ignore hover caused by content scrolling under a still pointer
  var lastMouseMove = 0;
  document.addEventListener('mousemove', function () { lastMouseMove = Date.now(); lastInput = Date.now(); undim(); if (SAVER.on) saverOff(); }, true);
  function pointerMoved() { return Date.now() - lastMouseMove < 150; }
  document.addEventListener('wheel', function (e) {
    e.preventDefault();
    if (S.moving) return;
    wheelAcc += e.deltaY;
    var now = Date.now();
    if (Math.abs(wheelAcc) < 30 || now - wheelLast < 160) return;
    var k = wheelAcc > 0 ? KEY.DOWN : KEY.UP;
    wheelAcc = 0; wheelLast = now;
    if (S.zone === 'shelf' && k === KEY.UP) return;
    if (S.zone === 'settings') { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); settingsKey({ keyCode: k, preventDefault: function () {} }); return; }
    onKeyDown({ keyCode: k, preventDefault: function () {} });
  }, { passive: false });
  document.addEventListener('keyup', function (e) {
    if (e.keyCode !== KEY.OK) return;
    if (!okHeld) return;               // press began elsewhere (e.g. in Settings, or before we were shown)
    okHeld = false;
    if (S.zone === 'settings' || S.zone === 'pin') return;
    clearTimeout(okTimer);
    if (okLong) return;
    if (S.moving) { endMove(); return; }
    if (S.zone === 'grid') activate();
    else if (S.zone === 'shelf') activateItem(shelfItems(S.list[S.idx])[S.card]);
    else if (S.zone === 'tabs') tabAct(S.tab);
  });

  function applyLayout() {
    if (!LAYOUTS[S.layout]) S.layout = 'classic';
    LAYOUT_ORDER.forEach(function (k) { stage.classList.toggle('layout-' + k, S.layout === k); });
    stage.classList.toggle('dock', L().mode === 'dock');
    stage.classList.toggle('boxed', !!L().boxed);
    stage.style.setProperty('--dock-scale', L().scale || 1);
    themeApply();
    $('#grid').style.transform = 'none';
    if (S.list.length) renderGrid();
    S.cardsFor = null; shelfKey = ''; bgKey = '';
    DEPTH.key = null; depthSync(); depthClockDraw();
    if (FALL.mounted) window.DOM_FALL.reset();
    if (S.zone === 'shelf' || S.zone === 'tabs') S.zone = 'grid';
    updateShelf(true);
  }

  /* ================= themes: accent colour, panels, drifting backgrounds, the season ================= */
  // the accent: from the live or drawn landscape when that is the wallpaper, else from the focused app
  function hsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, h = 0, s = 0;
    if (mx !== mn) {
      var d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : (mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
      h /= 6;
    }
    return [h, s, l];
  }
  function rgbOf(h, s, l) {
    var f = function (p, q, t) { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, h + 1 / 3), f(p, q, h), f(p, q, h - 1 / 3)].map(function (v) { return Math.round(v * 255); });
  }
  var accentKey = '';
  function accentFrom(a) {
    if (!S.accent) return;
    var c = S.wall.on && WALL.accent ? toRgb(WALL.accent) : (a && a.key !== SETTINGS_KEY ? brandColor(a) : null);
    if (!c) c = [140, 150, 170];
    var x = hsl(c), grey = x[1] < 0.12;
    // a clear colour that reads on dark pictures, and a pale one to put black text on
    var main = rgbOf(x[0], grey ? 0 : Math.max(0.55, x[1]), 0.62), pale = rgbOf(x[0], grey ? 0 : Math.max(0.5, x[1]), 0.88);
    var key = main.join(',') + '/' + pale.join(',');
    if (key === accentKey) return;
    accentKey = key;
    stage.style.setProperty('--acc', main.join(','));
    stage.style.setProperty('--acc-l', pale.join(','));
  }
  function widgetsRefresh() { if (L().widgets) { statsLoad(false); widgetsRender(); } }
  setInterval(function () { if (!document.hidden) widgetsRefresh(); }, 10 * 60000);
  function themeApply() {
    stage.classList.toggle('accent', !!S.accent);
    stage.classList.toggle('surf-black', S.surface === 'black');
    stage.classList.toggle('surf-glass', S.surface === 'glass');
    stage.classList.toggle('kb', !!S.kenburns && !S.lite);
    stage.classList.toggle('lite', !!S.lite);
    seasonApply();
    wxfxApply();
    widgetsRefresh();
    accentKey = ''; accentFrom(S.list[S.idx]);
  }
  var SURFACES = { std: 'Standardne', black: 'OLED crne', glass: 'Staklo' };
  var SURFACE_ORDER = ['std', 'black', 'glass'];
  // snow from 1 December to 6 January
  function snowSeason() { var d = new Date(), m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 6); }
  function seasonApply() {
    var on = S.season && !S.lite && snowSeason() && S.layout !== 'teletekst', box = $('#season');
    stage.classList.toggle('snow', on);
    if (on && !box.firstChild) {
      var html = '';
      for (var i = 0; i < 46; i++) {
        var sz = 3 + Math.random() * Math.random() * 9, dur = 9 + Math.random() * 14;
        html += '<i style="left:' + (Math.random() * 100).toFixed(1) + '%;width:' + sz.toFixed(1) + 'px;height:' + sz.toFixed(1) + 'px;opacity:' + (0.35 + Math.random() * 0.55).toFixed(2) +
          ';animation-duration:' + dur.toFixed(1) + 's,' + (3 + Math.random() * 4).toFixed(1) + 's;animation-delay:-' + (Math.random() * dur).toFixed(1) + 's,-' + (Math.random() * 4).toFixed(1) + 's"></i>';
      }
      box.innerHTML = html;
    } else if (!on && box.firstChild) box.innerHTML = '';
    fallSync();
  }

  /* ================= rain and snow that land on the tiles (fallfx.js) ================= */
  // Drops splash on the top of the tiles, cards and widgets, snow settles there. The weather's own rain,
  // the snow in December or the weather's snow; only when the weather is animated, never in the light mode.
  var FALL = { mounted: false, kind: '' };
  function fallTargets() {
    var out = [], sels = ['#grid .tile-art', '#cards .card', '#widgets .w-box'];
    for (var j = 0; j < sels.length; j++) { var els = document.querySelectorAll(sels[j]); for (var i = 0; i < els.length; i++) out.push(els[i]); }
    return out;
  }
  function fallSync() {
    var F = window.DOM_FALL, k = '';
    if (!F) return;
    if (S.fallfx && !S.lite && S.layout !== 'teletekst' && S.layout !== 'novine') {
      var w = stage.classList.contains('wfx-anim') && stage.classList.contains('wxfx-on') ? WXFX.kind : '';
      if (w === 'rain' || w === 'drizzle' || w === 'storm' || w === 'snow') k = w;
      else if (stage.classList.contains('snow')) k = 'flurry';
    }
    if (k && !FALL.mounted) { FALL.mounted = F.mount($('#fall'), fallTargets); if (!FALL.mounted) k = ''; }
    FALL.kind = k;
    stage.classList.toggle('fall-on', !!k || FALL.mounted);
    stage.classList.toggle('fall-snow', k === 'snow' || k === 'flurry');
    if (FALL.mounted) F.set(k);
  }

  /* ================= tabs (layout Traka) ================= */
  function tabAct(i) {
    var el = document.querySelectorAll('#tabs .tab')[i];
    if (!el) return;
    if (el.getAttribute('data-tab') === 'settings') openSettings();
    else { S.zone = 'grid'; applyFocus(); }
  }
  (function () {
    var els = document.querySelectorAll('#tabs .tab');
    for (var i = 0; i < els.length; i++) (function (i) {
      els[i].addEventListener('mouseenter', function () { if (!pointerMoved() || S.zone === 'settings' || S.moving) return; S.zone = 'tabs'; S.tab = i; applyFocus(); });
      els[i].addEventListener('click', function () { if (S.zone !== 'settings' && !S.moving) tabAct(i); });
    })(i);
  })();

  /* ================= wallpapers from the internet ================= */
  var WALL_SRC = { bing: 'Fotografija dana (Bing)', spotlight: 'Windows Spotlight', chromecast: 'Chromecast fotografije', art: 'Ilustracije s interneta',
                   vector: 'Crtani krajolici', live: 'Živi krajolik', earth: 'Zemlja iz svemira' };
  var WALL_SRC_ORDER = ['bing', 'spotlight', 'chromecast', 'art', 'vector', 'live', 'earth'];
  var WALL_HOST = { bing: /bing\.com/, spotlight: /msn[.-]com|microsoft[.-]com/, chromecast: /googleusercontent/, art: /wallhaven/, earth: /prettyearth/,
                    vector: /^data:image\/svg/, live: /^data:image\/svg/ };
  if (!WALL_SRC[S.wall.src]) S.wall.src = S.wall.src === 'colors' ? 'vector' : 'bing';   // a source that no longer exists
  var WALL_MINS = [1, 5, 15, 30, 60];
  var WALL = { list: store.get('wallList', []), listSrc: store.get('wallListSrc', ''), listAt: store.get('wallListAt', 0),
               pos: store.get('wallPos', -1), cur: store.get('wallCur', null), front: 'A', shownAt: 0, loading: null };
  function wallSave() { store.set('wall', S.wall); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function plain(s) { return String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }
  function wallFetchBing() {
    // the last two weeks of daily photos, from a few regions (they differ on some days)
    var calls = [];
    ['en-US', 'de-DE', 'ja-JP'].forEach(function (m) {
      [0, 7].forEach(function (i) {
        calls.push(getJSON('https://www.bing.com/HPImageArchive.aspx?format=js&idx=' + i + '&n=8&mkt=' + m).catch(function () { return null; }));
      });
    });
    return Promise.all(calls).then(function (rs) {
      var seen = {}, out = [];
      rs.forEach(function (r) {
        ((r && r.images) || []).forEach(function (im) {
          if (!im.urlbase) return;
          var id = (/OHR\.([^_]+)/.exec(im.urlbase) || [0, im.urlbase])[1];
          if (seen[id]) return;
          seen[id] = 1;
          var m = /^(.*?)\s*\((.*)\)\s*$/.exec(String(im.copyright || ''));
          out.push({ url: 'https://www.bing.com' + im.urlbase + '_1920x1080.jpg', title: m ? m[1] : (im.title || ''), credit: m ? m[2] : '' });
        });
      });
      return out;
    });
  }
  function wallEarth() {
    // satellite pictures from Google Earth View; the list of ids ships with the app, only the pictures come from the net
    return String(window.DOM_EARTHVIEW || '').split(';').map(function (e) {
      var p = e.split('|');
      return { url: 'https://www.gstatic.com/prettyearth/assets/full/' + p[0] + '.jpg',
               title: (p[2] ? p[2] + ', ' : '') + (p[1] || ''), credit: 'Google Earth View' };
    }).filter(function (i) { return /\/\d+\.jpg$/.test(i.url); });
  }
  function wallChromecast() {
    // the Chromecast backdrop photographs; the list ships with the app (chromecast.js), only the pictures come from the net
    return String(window.DOM_CHROMECAST || '').split(';').map(function (e) {
      var p = e.split('|'), name = p[2] || '';
      try { name = decodeURIComponent(name); } catch (err) {}
      // a file name that says what is in the picture becomes its title (PtLomaReef: Pt Loma Reef);
      // camera numbering, short codes and the photographer's own name are left out
      var skip = {}, words = [];
      String(p[3] || '').toLowerCase().split(/\s+/).forEach(function (w) { skip[w] = 1; });
      'by edit edited hdr final web copy pano panorama photo untitled img dsc'.split(' ').forEach(function (w) { skip[w] = 1; });
      name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s\-_+.,()]+/).forEach(function (w) {
        if (w && !/\d/.test(w) && !/^[A-Z]{1,4}$/.test(w) && !skip[w.toLowerCase()]) words.push(w);
      });
      name = words.join(' ');
      if (!/[a-z]{3}/i.test(name)) name = '';
      return { url: 'https://lh' + p[0] + '.googleusercontent.com/' + p[1] + '/s1920-w1920-h1080-c/' + p[2],
               title: name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Fotografija', credit: p[3] ? '© ' + p[3] : 'Chromecast' };
    }).filter(function (i) { return /^https:\/\/lh\d\.googleusercontent\.com\/[^|]+\/[^/|]+$/.test(i.url); });
  }
  function spotItems(rs) {
    var out = [];
    rs.forEach(function (r) {
      ((r && r.batchrsp && r.batchrsp.items) || []).forEach(function (it) {
        var ad;
        try { ad = (typeof it.item === 'string' ? JSON.parse(it.item) : it.item).ad; } catch (e) { return; }
        if (!ad) return;
        var tx = function (v) { return plain(v && typeof v === 'object' ? v.tx : v); };
        var big = ad.landscapeImage && ad.landscapeImage.asset, fhd = ad.image_fullscreen_001_landscape && ad.image_fullscreen_001_landscape.u;
        var url = big || fhd;
        if (!url || !/^https:/.test(url)) return;
        var item = { url: url, title: tx(ad.title) || tx(ad.title_text) || tx(ad.hs1_title_text), credit: tx(ad.copyright) || tx(ad.copyright_text) };
        // the new interface hands out 4K pictures: ask the image server for Full HD, which is all Dom draws, and keep the original in reserve
        if (big && /img-s-msn-com\.akamaized\.net/.test(url) && url.indexOf('?') < 0) { item.alt = url; item.url = url + '?w=1920&h=1080&q=90&m=6'; }
        out.push(item);
      });
    });
    return out;
  }
  function wallFetchSpotlight() {
    // Windows Spotlight (the Windows lock-screen photographs): every call hands out a few at random,
    // so ask a few times and keep adding to the pictures already known
    var v4 = 'https://fd.api.iris.microsoft.com/v4/api/selection?placement=88000820&bcnt=4&locale=en-US&fmt=json&country=';
    var v3 = 'https://arc.msn.com/v3/Delivery/Placement?pid=338387&fmt=json&rafb=0&ua=WindowsShellClient%2F0&cdm=1&disphorzres=1920&dispvertres=1080&lo=80217&pl=en-US&lc=en-US&ctry=';
    var ask = function (base, cs) {
      return Promise.all(cs.map(function (c) { return getJSON(base + c).catch(function () { return null; }); })).then(spotItems);
    };
    return ask(v4, ['US', 'GB', 'DE', 'FR', 'JP', 'AU', 'CA', 'IT']).then(function (out) {
      return out.length ? out : ask(v3, ['us', 'gb', 'de', 'fr', 'jp', 'au']);   // the older interface, in case the new one is gone
    }).then(function (out) {
      if (!out.length) return [];   // nothing new: wallList keeps going with the pictures it has
      var seen = {}, all = [];
      out.concat(WALL.listSrc === 'spotlight' ? WALL.list : []).forEach(function (i) {
        var k = (i.alt || i.url).split('?')[0];
        if (seen[k]) return;
        seen[k] = 1; all.push(i);
      });
      return all.slice(0, 240);
    });
  }

  function wallFetchArt() {
    // illustrated landscapes (flat, vector, minimal) from wallhaven.cc: 16:9, safe-for-work, most favourited first
    var base = 'https://wallhaven.cc/api/v1/search?categories=100&purity=100&ratios=16x9&atleast=1920x1080&sorting=favorites&q=';
    var qs = [['vector landscape', 1], ['vector landscape', 2], ['minimalism landscape illustration', 1], ['minimalism landscape illustration', 2],
              ['flat landscape digital art', 1], ['landscape illustration minimalism digital art', 1], ['low poly landscape', 1], ['firewatch', 1]];
    return Promise.all(qs.map(function (q) {
      return getJSON(base + encodeURIComponent(q[0]) + '&page=' + q[1]).then(function (r) { return (r && r.data) || []; }, function () { return []; });
    })).then(function (rs) {
      var seen = {}, out = [];
      rs.forEach(function (list) {
        list.forEach(function (d) {
          // the TV draws 1920x1080: bigger files only cost memory and time
          if (!d || !d.path || seen[d.id] || d.purity !== 'sfw' || d.dimension_x > 2560 || d.dimension_y > 1600 || d.file_size > 3e6) return;
          seen[d.id] = 1;
          out.push({ url: d.path, title: 'Ilustracija', credit: 'wallhaven.cc/w/' + d.id });
        });
      });
      return out;
    });
  }
  function demoWall() {
    return [['#1d3b6e', '#0b1326'], ['#6e2a1d', '#1b0d0a'], ['#1d6e4b', '#08140f']].map(function (c, i) {
      return { title: 'Demo pozadina ' + (i + 1), credit: 'demo',
               url: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs><rect width="1920" height="1080" fill="url(#g)"/><circle cx="' + (500 + i * 400) + '" cy="380" r="260" fill="rgba(255,255,255,.12)"/></svg>') };
    });
  }
  // Pictures that are gone from their server (old lists such as Chromecast's) are remembered and left out.
  // A failed picture only counts as gone once another one loads soon after, so being offline marks nothing.
  WALL.dead = store.get('wallDead', []); WALL.sus = [];
  function wallKey(i) { return String(i.alt || i.url || '').split('?')[0]; }
  function wallAlive(list) {
    if (!WALL.dead.length) return list;
    var d = {};
    WALL.dead.forEach(function (k) { d[k] = 1; });
    return list.filter(function (i) { return !d[wallKey(i)]; });
  }
  function wallBury(item) {
    var now = Date.now(), add = WALL.sus.filter(function (s) { return now - s.t < 60000; });
    WALL.sus = [];
    if (!add.length) return;
    add.forEach(function (s) { if (WALL.dead.indexOf(s.k) < 0) WALL.dead.push(s.k); });
    WALL.dead = WALL.dead.slice(-600);
    store.set('wallDead', WALL.dead);
    var n = WALL.list.length;
    WALL.list = wallAlive(WALL.list);
    if (WALL.list.length === n) return;
    var i = WALL.list.indexOf(item);
    WALL.pos = i >= 0 ? i : Math.min(WALL.pos, WALL.list.length - 1);
    store.set('wallList', WALL.list); store.set('wallPos', WALL.pos);
  }
  function wallList(force) {
    var fresh = WALL.list.length && WALL.listSrc === S.wall.src && Date.now() - WALL.listAt < 12 * 3600 * 1000;
    if (fresh && !force) return Promise.resolve(WALL.list);
    if (WALL.loading) return WALL.loading;
    var src = S.wall.src;
    if (src === 'earth' || src === 'chromecast') {   // lists that ship with the app
      WALL.list = shuffle(wallAlive(src === 'earth' ? wallEarth() : wallChromecast())); WALL.listSrc = src; WALL.listAt = Date.now(); WALL.pos = -1;
      return WALL.list.length ? Promise.resolve(WALL.list) : Promise.reject(new Error('no list'));
    }
    var f = DEMO ? Promise.resolve(demoWall()) : (src === 'art' ? wallFetchArt() : src === 'spotlight' ? wallFetchSpotlight() : wallFetchBing());
    WALL.loading = f.then(function (list) {
      WALL.loading = null;
      list = wallAlive(list || []);
      if (!list.length) throw new Error('no wallpapers');
      WALL.list = shuffle(list); WALL.listSrc = src; WALL.listAt = Date.now(); WALL.pos = -1;
      store.set('wallList', WALL.list); store.set('wallListSrc', src); store.set('wallListAt', WALL.listAt);
      return WALL.list;
    }, function (e) {
      WALL.loading = null;
      if (WALL.list.length && WALL.listSrc === src) return WALL.list;   // keep going with yesterday's list
      throw e;
    });
    return WALL.loading;
  }
  function wallShow(item) {
    if (!item || !item.url) return;
    var im = new Image();
    im.onload = function () {
      if (item.alt && im.src === item.alt) { item.url = item.alt; delete item.alt; }   // the image server did not resize: the original it is
      if (WALL.sus.length && !/^data:/.test(item.url)) wallBury(item);
      if (!S.wall.on && !SAVER.on) return;
      var back = WALL.front === 'A' ? 'B' : 'A';
      $('#wall' + back).style.backgroundImage = 'url("' + item.url + '")';
      $('#wall' + back).__front = item.front || '';
      $('#wall' + back).classList.add('on');
      var old = $('#wall' + WALL.front);
      old.classList.remove('on');
      setTimeout(function () { if (!old.classList.contains('on')) old.style.backgroundImage = ''; }, 2200);
      WALL.front = back; WALL.failed = 0;
      WALL.accent = item.accent || '';
      glassSync();
      accentFrom(S.list[S.idx]);
      if (!S.wall.on) return;   // a screensaver picture: not remembered as the wallpaper
      WALL.cur = item; WALL.shownAt = Date.now();
      store.set('wallCur', item);
      if (S.zone === 'settings') renderSettings();
    };
    im.onerror = function () {
      if (item.alt && im.src !== item.alt) { im.src = item.alt; return; }
      if (!/^data:/.test(item.url)) WALL.sus.push({ k: wallKey(item), t: Date.now() });
      // skip a picture that does not load, but do not spin through the whole list when offline
      WALL.failed = (WALL.failed || 0) + 1;
      if (WALL.failed <= 3 && !S.wall.paused) wallNext(false);
      else if (WALL.failed === 4) toast('Slike iz ovog izvora se ne učitavaju. Odaberi drugi izvor u Postavkama.');
    };
    im.src = item.url;
  }
  function wallNext(manual) {
    if (S.wall.src === 'vector' || S.wall.src === 'live') {   // drawn on the TV itself (landscapes.js), a new one every time
      if (!window.DOM_LANDSCAPE) return;
      var lo = S.wall.src === 'live' ? liveOpts() : null;
      WALL.liveKey = lo ? lo.mood + '/' + lo.weather : '';
      wallShow(window.DOM_LANDSCAPE(Math.floor(Math.random() * 4294967296), null, lo));
      return;
    }
    wallList(false).then(function (list) {
      WALL.pos = (WALL.pos + 1) % list.length;
      store.set('wallPos', WALL.pos);
      wallShow(list[WALL.pos]);
    }, function () { if (manual) toast('Ne mogu dohvatiti pozadine. Provjeri internet.'); });
  }
  function wallTick() {
    if (!S.wall.on || S.wall.paused || document.hidden) return;
    // the live landscape follows the sky: a new picture as soon as the time of day or the weather changes
    if (S.wall.src === 'live' && WALL.shownAt) { var lo = liveOpts(); if (lo.mood + '/' + lo.weather !== WALL.liveKey) { wallNext(false); return; } }
    if (Date.now() - WALL.shownAt >= S.wall.mins * 60000) wallNext(false);
  }
  function wallTogglePause() {
    S.wall.paused = !S.wall.paused;
    wallSave();
    if (!S.wall.paused) WALL.shownAt = Date.now();
    toast(S.wall.paused ? 'Pozadina zadržana' : 'Izmjena pozadina nastavljena');
    if (S.zone === 'settings') renderSettings();
  }
  function wallApply() {
    stage.classList.toggle('wall-on', !!S.wall.on);
    shelfKey = ''; bgKey = '';
    updateShelf(true);
    if (!S.wall.on) { $('#wallA').classList.remove('on'); $('#wallB').classList.remove('on'); WALL.shownAt = 0; return; }
    var host = WALL_HOST[S.wall.src];
    var mine = WALL.cur && (DEMO || (host && host.test(WALL.cur.url || '')));
    if (mine && !WALL.shownAt && S.wall.src !== 'live') wallShow(WALL.cur);   // the last (or kept) one comes back first
    else if (!WALL.shownAt) wallNext(true);
  }
  setInterval(wallTick, 20000);

  /* ================= old-TV power-off effect ================= */
  // The picture collapses into a line and then a dot. It can only be seen while Dom is what's on screen,
  // and only if the panel is still lit for a moment after the power key.
  var crtAt = 0;
  function crtOff(test) {
    if ((!S.crt && !test) || crtAt || document.hidden) return;
    crtAt = Date.now();
    document.body.classList.add('crt-off');
    if (test) setTimeout(crtRestore, 1600);
  }
  function crtRestore() {
    if (!crtAt) return;
    crtAt = 0;
    document.body.classList.remove('crt-off');
    fadeIn(true);
  }
  var powerBridge = null;
  function watchPower() {
    if (DEMO) return;
    try {
      powerBridge = new window.PalmServiceBridge();
      powerBridge.onservicecallback = function (msg) {
        var r; try { r = JSON.parse(msg); } catch (e) { return; }
        if (!r || r.returnValue === false) return;
        if (/^Request Power Off/.test(r.processing || '')) crtOff(false);
        else if (r.state === 'Active' && !r.processing) crtRestore();
      };
      powerBridge.call('luna://com.webos.service.tvpower/power/getPowerState', JSON.stringify({ subscribe: true }));
    } catch (e) {}
  }

  /* ================= the sun: time of day for the live landscape and the night mode ================= */
  var HOME_POS = { lat: 45.81, lon: 15.98 };   // Zagreb, until a city is set for the weather
  // the sun's height above the horizon in degrees (good to a fraction of a degree, plenty for this)
  function sunAlt(date, lat, lon) {
    var rad = Math.PI / 180, d = date.getTime() / 86400000 - 10957.5;   // days since 1 Jan 2000, noon UTC
    var g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, e = (23.439 - 0.00000036 * d) * rad;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = 18.697374558 + 24.06570982441908 * d;
    var ha = (gmst * 15 + lon) * rad - ra;
    ha = Math.atan2(Math.sin(ha), Math.cos(ha));   // -pi..pi, negative before noon
    var alt = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
    return { alt: alt, morning: ha < 0 };
  }
  function sunNow() { var p = (typeof WX !== 'undefined' && WX.place) || HOME_POS; return sunAlt(new Date(), p.lat, p.lon); }
  function dayPhase() {
    var s = sunNow();
    if (s.alt < -7) return 'night';
    if (s.alt < 9) return s.morning ? 'dawn' : (s.alt < 0 ? 'dusk' : 'sunset');
    return 'day';
  }
  // what the live landscape should look like now: the time of day, and the weather if it is known
  function liveOpts() {
    var w = '', d = WX.place && WX.data;
    if (d && Date.now() - WX.at < 3 * 3600 * 1000) w = { cloud: 'cloud', fog: 'fog', rain: 'rain', snow: 'snow', storm: 'storm' }[wxKind(d.code, d.day)[0]] || '';
    if (S.wxfx !== 'off') w = '';   // the weather effects draw it over the picture instead
    return { mood: dayPhase(), weather: w };
  }

  /* ================= weather over every background: rain, storm, snow, fog, clouds, sun ================= */
  // Textures are drawn once on a canvas; the animation only moves finished layers (cheap for the TV).
  var WXFX = { kind: '', preview: '', until: 0, tex: {}, css: '', seq: 0, cssT: 0 };
  var WXFX_NAMES = { rain: 'kiša', drizzle: 'rosulja', storm: 'oluja', snow: 'snijeg', fog: 'magla', cloud: 'oblačno', part: 'djelomično oblačno', sun: 'sunčano' };
  var WXFX_MODES = { off: 'Isključeni', 'static': 'Statični', anim: 'Animirani' };
  function wxfxKind() {
    if (WXFX.preview && Date.now() < WXFX.until) return WXFX.preview;
    if (S.wxfxFixed && WXFX_NAMES[S.wxfxFixed]) return S.wxfxFixed;   // chosen in Settings, whatever the sky does
    var d = WX.place && WX.data;
    if (!d || Date.now() - WX.at > 3 * 3600 * 1000) return '';
    var c = d.code;
    if (c >= 95) return 'storm';
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
    if (c >= 51 && c <= 57) return 'drizzle';
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
    if (c === 45 || c === 48) return 'fog';
    if (c === 3) return 'cloud';
    if (c === 2) return 'part';
    if ((c === 0 || c === 1) && d.day) return 'sun';
    return '';
  }
  // A texture is drawn on a canvas once, encoded off the main thread (toBlob: toDataURL held up the start of Dom
  // by seconds on the TV) and kept in IndexedDB, so a fresh start of Dom only reads it back.
  // Nothing is drawn in the first moments after Dom appears or while the remote is being used.
  var TEXV = 1, TEXDB = null, TEXQ = [], TEXBUSY = false, TEXT = 0, TEXAT = Date.now() + 1500;
  function tex(key, w, h, draw) { return { key: key + '@' + TEXV, w: w, h: h, draw: draw }; }
  function texDb(cb) {
    if (TEXDB !== null) return cb(TEXDB || null);
    var done = false, fin = function (db) { if (done) return; done = true; TEXDB = db || false; cb(TEXDB || null); };
    try {
      var rq = window.indexedDB.open('dom-tex', 1);
      rq.onupgradeneeded = function () { try { rq.result.createObjectStore('t'); } catch (e) {} };
      rq.onsuccess = function () { fin(rq.result); };
      rq.onerror = function () { fin(null); };
      setTimeout(function () { fin(null); }, 2500);
    } catch (e) { fin(null); }
  }
  function texUrl(t, cb) {
    if (!t) return cb('');
    if (WXFX.tex[t.key] !== undefined) return cb(WXFX.tex[t.key]);
    TEXQ.push([t, cb]);
    texPump();
  }
  function texPump() {
    if (TEXBUSY || !TEXQ.length) return;
    var wait = Math.max(TEXAT - Date.now(), lastInput + 900 - Date.now());
    if (wait > 0 || document.hidden) { clearTimeout(TEXT); TEXT = setTimeout(texPump, Math.max(wait, 400)); return; }
    TEXBUSY = true;
    var t = TEXQ[0][0];
    var finish = function (u) {
      WXFX.tex[t.key] = u;
      TEXQ = TEXQ.filter(function (j) { if (j[0].key === t.key) { j[1](u); return false; } return true; });
      TEXBUSY = false;
      clearTimeout(TEXT); TEXT = setTimeout(texPump, 80);   // one at a time, with room for the UI in between
    };
    texDb(function (db) {
      var draw = function () {
        try {
          var c = document.createElement('canvas'); c.width = t.w; c.height = t.h;
          t.draw(c.getContext('2d'), t.w, t.h, c);
          if (!c.toBlob) return finish(c.toDataURL('image/png'));
          c.toBlob(function (b) {
            if (!b) return finish('');
            if (db) try { db.transaction('t', 'readwrite').objectStore('t').put(b, t.key); } catch (e) {}
            finish(URL.createObjectURL(b));
          }, 'image/png');
        } catch (e) { finish(''); }
      };
      if (!db) return draw();
      try {
        var g = db.transaction('t', 'readonly').objectStore('t').get(t.key);
        g.onsuccess = function () { var b = g.result; if (b && b.size) finish(URL.createObjectURL(b)); else draw(); };
        g.onerror = draw;
      } catch (e) { draw(); }
    });
  }
  function rngFx(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // everything is drawn again across each edge so the tile repeats without a seam
  function wrapDraw(w, h, x, y, fn, reach) {
    if (reach == null) { for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) fn(x + dx * w, y + dy * h); return; }
    // only the copies that actually reach into the tile (most things touch no edge)
    var xs = [0], ys = [0];
    if (x < reach) xs.push(1); if (x > w - reach) xs.push(-1);
    if (y < reach) ys.push(1); if (y > h - reach) ys.push(-1);
    xs.forEach(function (ox) { ys.forEach(function (oy) { fn(x + ox * w, y + oy * h); }); });
  }
  // a soft blur where the canvas supports it (out-of-focus drops and flakes close to the lens)
  function soft(g, px) { try { g.filter = px ? 'blur(' + px + 'px)' : 'none'; } catch (e) {} }

  // rain: thin streaks fading in from the top, as a moving drop looks on a photo (motion blur)
  function rainTex(seed, size, n, minL, maxL, minA, maxA, minW, maxW, blur) {
    return tex('rain' + seed, size, size, function (g, w, h) {
      var r = rngFx(seed);
      soft(g, blur);
      for (var i = 0; i < n; i++) {
        var x = r() * w, y = r() * h, len = minL + r() * (maxL - minL), a = minA + r() * (maxA - minA), lw = minW + r() * (maxW - minW);
        wrapDraw(w, h, x, y, function (px, py) {
          var gr = g.createLinearGradient(px, py, px, py + len);
          gr.addColorStop(0, 'rgba(210,222,240,0)'); gr.addColorStop(0.7, 'rgba(225,234,248,' + (a * 0.8).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(240,246,255,' + a.toFixed(3) + ')');
          g.strokeStyle = gr; g.lineWidth = lw; g.lineCap = 'round';
          g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + len); g.stroke();
        });
      }
    });
  }
  // snow: round flakes, a bright core and a soft edge; the near ones out of focus
  // one snowflake as a camera sees it falling: an irregular clump of crystals, a little smeared by the fall;
  // style 0 a speck far away, 1 a clump (sometimes with crystal arms showing), 2 out of focus right in front
  function flake(g, px, py, rad, a, r, style) {
    var fall = style === 2 ? rad * 0.5 : rad * 0.7;
    for (var m = 0; m < 3; m++) {   // motion blur: the same flake a little higher, fainter
      var oy = -fall * m / 2, am = a * [1, 0.45, 0.2][m];
      if (style === 2) {   // bokeh: a soft disc with a slightly brighter rim, not quite round
        var bg = g.createRadialGradient(px, py + oy, 0, px, py + oy, rad);
        bg.addColorStop(0, 'rgba(255,255,255,' + (am * 0.35).toFixed(3) + ')'); bg.addColorStop(0.78, 'rgba(255,255,255,' + (am * 0.5).toFixed(3) + ')'); bg.addColorStop(1, 'rgba(255,255,255,0)');
        g.save(); g.translate(px, py + oy); g.scale(1, 0.9 + r() * 0.2); g.translate(-px, -py - oy);
        g.fillStyle = bg; g.beginPath(); g.arc(px, py + oy, rad, 0, Math.PI * 2); g.fill(); g.restore();
        continue;
      }
      var blobs = style === 0 ? 2 + Math.floor(r() * 2) : 4 + Math.floor(r() * 6);
      for (var i = 0; i < blobs; i++) {   // a clump: soft crystals around the middle
        var ang = r() * Math.PI * 2, dist = r() * rad * 0.55, br = rad * (0.25 + r() * 0.35);
        var bx = px + Math.cos(ang) * dist, by = py + oy + Math.sin(ang) * dist * 0.85;
        var gr = g.createRadialGradient(bx, by, 0, bx, by, br);
        gr.addColorStop(0, 'rgba(255,255,255,' + am.toFixed(3) + ')'); gr.addColorStop(0.5, 'rgba(248,251,255,' + (am * 0.6).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(240,245,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(bx, by, br, 0, Math.PI * 2); g.fill();
      }
      if (style === 1 && m === 0 && rad > 4 && r() < 0.35) {   // crystal arms catching the light
        g.save(); g.translate(px, py); g.rotate(r() * Math.PI);
        g.strokeStyle = 'rgba(255,255,255,' + (a * 0.55).toFixed(3) + ')'; g.lineWidth = Math.max(0.6, rad * 0.09); g.lineCap = 'round';
        for (var k = 0; k < 6; k++) {
          g.rotate(Math.PI / 3);
          var len = rad * (0.75 + r() * 0.3);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len);
          g.moveTo(0, -len * 0.5); g.lineTo(len * 0.22, -len * 0.7); g.moveTo(0, -len * 0.5); g.lineTo(-len * 0.22, -len * 0.7);
          g.stroke();
        }
        g.restore();
      }
    }
  }
  function snowTex(seed, size, n, minR, maxR, blur, maxA) {
    return tex('snow2' + seed, size, size, function (g, w, h) {
      var r = rngFx(seed), style = blur >= 3 ? 2 : (maxR > 5 ? 1 : 0);
      soft(g, style === 2 ? blur * 0.6 : 0);   // a canvas blur on every stroke is slow: only the few near flakes get it
      for (var i = 0; i < n; i++) {
        var x = r() * w, y = r() * h, rad = minR + r() * r() * (maxR - minR), a = (0.5 + r() * 0.5) * (maxA || 1);
        var st = r() * 1e9;
        wrapDraw(w, h, x, y, function (px, py) { flake(g, px, py, rad, a, rngFx(st), style); }, rad * 2 + 8);
      }
    });
  }
  // fog and clouds: tileable fractal noise (five octaves of smooth value noise), shaped by a vertical profile
  function noiseTex(seed, w, h, rgb, gain, bias, profile) {
    return tex('noise' + seed + rgb, w, h, function (g) {
      var r = rngFx(seed), oct = [], o, x, y;
      for (o = 0; o < 5; o++) {
        var cw = 4 << o, ch = Math.max(2, (4 << o) >> 1), grid = [];
        for (var i = 0; i < cw * ch; i++) grid.push(r());
        oct.push({ cw: cw, ch: ch, g: grid, amp: Math.pow(0.55, o) });
      }
      var img = g.createImageData(w, h), d = img.data, c = rgb.split(',').map(Number), norm = 0;
      oct.forEach(function (q) { norm += q.amp; });
      var sm = function (t) { return t * t * (3 - 2 * t); };
      for (y = 0; y < h; y++) {
        var prof = profile(y / h);
        for (x = 0; x < w; x++) {
          var v = 0;
          for (o = 0; o < oct.length; o++) {
            var q = oct[o], fx = x / w * q.cw, fy = y / h * q.ch, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
            var x1 = (x0 + 1) % q.cw, y1 = (y0 + 1) % q.ch;   // wraps: the tile repeats seamlessly
            var a00 = q.g[y0 * q.cw + x0], a10 = q.g[y0 * q.cw + x1], a01 = q.g[y1 * q.cw + x0], a11 = q.g[y1 * q.cw + x1];
            v += q.amp * ((a00 + (a10 - a00) * tx) + ((a01 + (a11 - a01) * tx) - (a00 + (a10 - a00) * tx)) * ty);
          }
          v = v / norm;
          var al = Math.max(0, Math.min(1, (v - bias) * gain)) * prof;
          var k = (y * w + x) * 4;
          d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = Math.round(al * 255);
        }
      }
      g.putImageData(img, 0, 0);
    });
  }
  // drops on a window: each one shows the light upside down (dark rim at the top, a bright crescent below) and a highlight
  function glassTex() {
    return tex('glass2', 768, 768, function (g, w, h) {
      var r = rngFx(77);
      for (var i = 0; i < 84; i++) {
        var x = r() * w, y = r() * h, rad = 1.5 + Math.pow(r(), 2.2) * 13, tall = 1 + r() * 0.35, run = r() < 0.12;
        wrapDraw(w, h, x, y, function (px, py) {
          g.save(); g.translate(px, py);
          if (run) {   // a drop that has run down and left a thin wet trail
            var tr = g.createLinearGradient(0, -rad * 9, 0, 0);
            tr.addColorStop(0, 'rgba(220,230,240,0)'); tr.addColorStop(1, 'rgba(220,230,240,.12)');
            g.fillStyle = tr; g.fillRect(-rad * 0.35, -rad * 9, rad * 0.7, rad * 9);
          }
          g.scale(1, tall);
          var body = g.createLinearGradient(0, -rad, 0, rad);
          body.addColorStop(0, 'rgba(8,12,20,.42)'); body.addColorStop(0.45, 'rgba(60,70,85,.12)'); body.addColorStop(0.8, 'rgba(235,240,248,.30)'); body.addColorStop(1, 'rgba(255,255,255,.45)');
          g.fillStyle = body; g.beginPath(); g.arc(0, 0, rad, 0, Math.PI * 2); g.fill();
          g.strokeStyle = 'rgba(5,8,14,.35)'; g.lineWidth = Math.max(0.6, rad * 0.12); g.beginPath(); g.arc(0, 0, rad * 0.94, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
          g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(-rad * 0.32, -rad * 0.42, Math.max(0.5, rad * 0.2), Math.max(0.4, rad * 0.13), -0.6, 0, Math.PI * 2); g.fill();
          g.restore();
        });
      }
    });
  }
  // lightning: a jagged main channel with branches, a white core in a blue glow
  function boltTex(seed) {
    return tex('bolt' + seed, 520, 900, function (g, w, h) {
      var r = rngFx(seed);
      function path(x, y, ang, len, width, depth) {
        var pts = [[x, y]], seg = 14 + Math.floor(r() * 8);
        for (var i = 0; i < seg; i++) {
          ang += (r() - 0.5) * 0.9;
          x += Math.sin(ang) * len / seg; y += Math.cos(ang) * len / seg;
          pts.push([x, y]);
          if (depth < 2 && r() < 0.16) path(x, y, ang + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), len * (0.25 + r() * 0.3), width * 0.5, depth + 1);
        }
        [[width * 9, 'rgba(150,175,255,.18)', 18], [width * 3.5, 'rgba(190,210,255,.55)', 8], [width, 'rgba(255,255,255,1)', 0]].forEach(function (p) {
          g.save(); g.shadowColor = 'rgba(160,185,255,.9)'; g.shadowBlur = p[2];
          g.strokeStyle = p[1]; g.lineWidth = p[0]; g.lineJoin = 'round'; g.lineCap = 'round';
          g.beginPath(); pts.forEach(function (pt, i) { if (i) g.lineTo(pt[0], pt[1]); else g.moveTo(pt[0], pt[1]); }); g.stroke();
          g.restore();
        });
      }
      path(w * (0.35 + r() * 0.3), 0, (r() - 0.5) * 0.4, h * 0.95, 2.4, 0);
    });
  }
  var BOLT_N = 0;
  function boltMove() {   // a new bolt somewhere else for every flash
    var el = $('#wxfx .wf-bolt');
    if (!el) return;
    BOLT_N = (BOLT_N + 1) % 4;
    texUrl(boltTex(901 + BOLT_N), function (u) { el.style.backgroundImage = u ? 'url("' + u + '")' : ''; });
    el.style.left = Math.round(8 + Math.random() * 70) + '%';
    el.style.transform = 'scale(' + (0.75 + Math.random() * 0.5).toFixed(2) + ') scaleX(' + (Math.random() < 0.5 ? -1 : 1) + ')';
  }
  function wxfxApply() {
    var mode = S.wxfx === 'anim' && S.lite ? 'static' : S.wxfx;
    var k = mode === 'off' || S.layout === 'teletekst' || S.layout === 'novine' ? '' : wxfxKind();
    stage.classList.toggle('wxfx-on', !!k);
    stage.classList.toggle('wfx-anim', mode === 'anim');
    for (var n in WXFX_NAMES) stage.classList.toggle('wx-' + n, k === n);
    var gl = glassApply(k, mode);
    if (k !== WXFX.kind) {
      WXFX.kind = k; WXFX.css = ''; WXFX.seq++;
      ['.wf-a', '.wf-b', '.wf-c', '.wf-mist', '.wf-glass', '.wf-bolt'].forEach(function (c) { var el = $('#wxfx ' + c); if (el) el.style.backgroundImage = ''; });
    }
    // the CSS sheets only where the WebGL glass does not draw this weather (snow, boxed layouts, no WebGL,
    // a picture it cannot use); while the glass is still loading its picture, look again a little later
    if (k) wxfxCssSoon(gl ? 3000 : 0);
    fallSync();
  }
  function wxfxCssSoon(ms) { clearTimeout(WXFX.cssT); WXFX.cssT = setTimeout(wxfxCss, ms || 0); }
  function wxfxCss() {
    var k = WXFX.kind;
    if (!k || WXFX.css === k || stage.classList.contains('wx-glass')) return;
    if (GLASS.on && GLASS.loading) { wxfxCssSoon(1500); return; }
    WXFX.css = k;
    var seq = WXFX.seq;
    var set = function (sel, t) {
      var el = $(sel);
      if (!el) return;
      if (!t) { el.style.backgroundImage = ''; return; }
      texUrl(t, function (u) { if (seq === WXFX.seq) el.style.backgroundImage = u ? 'url("' + u + '")' : ''; });
    };
    var heavy = k === 'storm', light = k === 'drizzle';
    if (k === 'rain' || k === 'drizzle' || k === 'storm') {
      // far: many fine faint streaks; middle; near: few thick, out-of-focus ones
      set('#wxfx .wf-a', rainTex(11, 512, light ? 63 : (heavy ? 238 : 161), 20, light ? 45 : 70, 0.06, light ? 0.22 : 0.3, 0.6, 1.2, 0));
      set('#wxfx .wf-b', light ? '' : rainTex(21, 768, heavy ? 84 : 49, 70, 170, 0.12, 0.4, 1.2, 2.2, 0.4));
      set('#wxfx .wf-c', light ? '' : rainTex(31, 1024, heavy ? 18 : 10, 180, 380, 0.1, 0.28, 3, 6, 2.5));
      set('#wxfx .wf-mist', noiseTex(41, 512, 256, '200,210,222', 2.6, 0.38, function (t) { return Math.pow(t, 1.6); }));
      set('#wxfx .wf-glass', glassTex());
      if (heavy) boltMove();
    } else if (k === 'snow') {
      set('#wxfx .wf-a', snowTex(51, 512, 294, 0.8, 2.6, 0, 0.85));
      set('#wxfx .wf-b', snowTex(61, 768, 77, 2.2, 6, 0.6, 1));
      set('#wxfx .wf-c', snowTex(71, 1024, 11, 9, 22, 5, 0.7));
      set('#wxfx .wf-mist', noiseTex(81, 512, 256, '235,240,246', 2.2, 0.42, function (t) { return 0.35 + 0.65 * t; }));
    } else if (k === 'fog') {
      set('#wxfx .wf-a', noiseTex(91, 512, 256, '236,239,243', 2.4, 0.3, function (t) { return Math.min(1, t * 1.6); }));
      set('#wxfx .wf-b', noiseTex(101, 512, 256, '246,248,250', 2.8, 0.42, function (t) { return Math.min(1, t * 1.3); }));
    } else if (k === 'cloud') {
      set('#wxfx .wf-a', noiseTex(111, 512, 256, '70,76,88', 2.6, 0.34, function (t) { return Math.max(0, 1 - t * 1.15); }));
      set('#wxfx .wf-b', noiseTex(121, 512, 256, '120,126,138', 3, 0.46, function (t) { return Math.max(0, 1 - t * 1.4); }));
    }
  }
  setInterval(function () { if (WXFX.preview && Date.now() > WXFX.until) { WXFX.preview = ''; wxfxApply(); } }, 5000);
  document.addEventListener('animationiteration', function (e) {
    if (e.animationName !== 'wf-flash') return;
    boltMove();
  }, true);

  /* ---------- rain on the window (rainglass.js, WebGL): the picture behind the glass ---------- */
  var GLASS = { on: false, url: '', ok: false, mounted: false, seq: 0, n: 0 };
  // the glass needs a picture that fills the screen; boxed layouts keep the CSS rain
  function glassFull() {
    if (L().boxed || S.layout === 'teletekst' || S.layout === 'novine') return false;
    var b = $('#bg').getBoundingClientRect(), s = stage.getBoundingClientRect();
    return b.width >= s.width * 0.98 && b.height >= s.height * 0.98;
  }
  // why the glass is (not) on, for Settings and /tmp/dom-glass.log
  function glassWhy(w) {
    if (w === GLASS.why) return;
    GLASS.why = w;
    if (!DEMO && w) exec('echo "$(date +%T) ' + String(w).replace(/["`$\\]/g, '') + '" >> /tmp/dom-glass.log').catch(function () {});
    if (S.zone === 'settings' && SET.only === 'wall') renderSettings();
  }
  function glassApply(k, mode) {
    var rain = k === 'rain' || k === 'drizzle' || k === 'storm', sky = k === 'cloud' || k === 'part' || k === 'fog', want = rain || sky;
    if (want && !window.DOM_RAIN) { want = false; glassWhy('nije učitan rainglass.js'); }
    else if (want && !glassFull()) { want = false; glassWhy('izgled ' + L().name + ' nema sliku preko cijelog ekrana'); }
    if (want && !GLASS.mounted) {
      GLASS.mounted = true;
      if (!window.DOM_RAIN.supported()) { GLASS.ok = false; GLASS.err = 'TV ne daje WebGL'; }
      else { GLASS.ok = window.DOM_RAIN.mount($('#wxfx .wf-gl')); GLASS.err = GLASS.ok ? '' : 'WebGL greška: ' + window.DOM_RAIN.error(); }
      if (GLASS.ok && !DEMO) exec('echo "$(date +%T) WebGL: ' + String(window.DOM_RAIN.renderer()).replace(/["`$\\]/g, '') + '" >> /tmp/dom-glass.log').catch(function () {});
    }
    if (want && !GLASS.ok) { want = false; glassWhy(GLASS.err); }
    if (!want) { if (GLASS.on) { GLASS.on = false; window.DOM_RAIN.stop(); } stage.classList.remove('wx-glass'); if (!rain && !sky) GLASS.why = ''; return false; }
    var d = WX.data || {}, heavy = k === 'storm' || [65, 67, 82].indexOf(d.code) >= 0;
    // grade: saturation, brightness, contrast of the picture under this sky
    var look = {
      drizzle: { grade: [0.8, 0.9, 0.95], sky: 'rain' },
      rain:    { grade: [0.72, 0.84, 0.95], sky: 'rain' },
      heavy:   { grade: [0.62, 0.74, 0.98], sky: 'rain' },
      storm:   { grade: [0.45, 0.48, 1.05], sky: 'storm', lightning: true },
      cloud:   { grade: [0.68, 0.84, 0.84], sky: 'overcast' },
      part:    { grade: [1.03, 1.0, 1.02], sky: 'part' },
      fog:     { grade: [0.85, 1.0, 0.92], sky: '', fog: d.code === 48 ? 1.5 : 1 }
    }[k === 'rain' && heavy ? 'heavy' : k];
    GLASS.on = true;
    $('#wxfx .wf-shade').style.background = getComputedStyle($('#bg-shade')).backgroundImage;
    window.DOM_RAIN.set({ glass: rain, kind: k === 'drizzle' ? 'drizzle' : (heavy ? 'heavy' : 'rain'), sky: look.sky, fog: look.fog || 0,
                          lightning: !!look.lightning, animated: mode === 'anim', grade: look.grade });
    glassSync();
    return true;
  }
  // which picture is on screen now: the wallpaper, or the background of what is focused
  function glassSource() {
    var useWall = SAVER.on || (S.wall.on && S.zone !== 'shelf');
    var el = useWall ? $('#wall' + WALL.front) : $('#bg' + bgFront + ' .bg-img');
    // the whole address up to the closing bracket at the very end: a drawn landscape (data: URL) has brackets inside
    var m = el && /^url\("?(.*?)"?\)$/.exec(el.style.backgroundImage || '');
    if (!m && el && !useWall) {   // the app's own colours: drawn on a canvas instead
      var amb = el.__amb && AMBIENT[el.__amb];
      if (amb) return { url: 'amb:' + amb[0].join(',') + '/' + amb[1].join(','), canvas: function () { return ambientCanvas(amb[0], amb[1]); }, align: 0.5 };
      if (el.__col) return { url: 'col:' + el.__col, canvas: function () { return ambientCanvas(null, null, el.__col); }, align: 0.5 };
    }
    if (!m) return null;
    var pos = useWall ? 0.5 : (parseFloat(getComputedStyle(el).backgroundPositionY) || 0) / 100;
    return { url: m[1], align: pos, front: useWall ? el.__front : '', soft: !useWall && /\b(soft|blurred)\b/.test(el.className) };
  }
  var glassTimer = 0;
  function glassSync() {
    depthSync();
    if (!GLASS.on) return;
    clearTimeout(glassTimer);
    glassTimer = setTimeout(function go() {
      // still moving across the apps: the picture of each tile on the way is not worth a trip to the graphics chip
      if (Date.now() - lastInput < 260) { glassTimer = setTimeout(go, 160); return; }
      var src = glassSource();
      if (!src) { stage.classList.remove('wx-glass'); GLASS.url = ''; glassWhy('iza je boja, a ne slika'); wxfxCssSoon(1500); return; }   // a colour, not a picture: the CSS rain instead
      if (src.url === GLASS.url) { stage.classList.add('wx-glass'); return; }
      var seq = ++GLASS.seq;
      GLASS.loading = true;
      (src.canvas ? function (u, cb) { cb(src.canvas()); } : glassImage)(src.url, function (img, why) {
        if (seq !== GLASS.seq || !GLASS.on) return;
        GLASS.loading = false;
        var ok = img && window.DOM_RAIN.image(img, src.align);
        GLASS.url = ok ? src.url : '';
        stage.classList.toggle('wx-glass', !!ok);
        if (!ok) wxfxCssSoon(1500);   // (looked at again then: a picture may have come meanwhile)
        var kind = src.canvas ? 'boja aplikacije' : (/^data:/.test(src.url) ? 'crtež' : (/^https?:/.test(src.url) ? 'internet' : 'datoteka'));
        glassWhy(ok ? 'radi' : (img ? 'slika odbijena (' + kind + '): ' + window.DOM_RAIN.error() : 'slika se ne učitava (' + kind + (why ? ', ' + why : '') + ')'));
      });
    }, 120);
  }
  // WebGL may only read pictures that allow it: local ones go through a blob, ones from the internet
  // are asked for with CORS first, and saved on the TV (by the root service) when that is refused
  function glassImage(url, cb) {
    var open = function (src, revoke) {
      var im = new Image();
      im.onload = function () { cb(im); if (revoke) setTimeout(function () { URL.revokeObjectURL(src); }, 3000); };
      im.onerror = function () { cb(null, 'ne otvara se'); };
      im.src = src;
    };
    var viaBlob = function (u) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', u, true); x.responseType = 'blob';
        x.onload = function () { if (x.response && x.response.size && (x.status === 0 || x.status === 200)) open(URL.createObjectURL(x.response), true); else cb(null, 'prazno, status ' + x.status); };
        x.onerror = function () { cb(null, 'XHR greška'); };
        x.send();
      } catch (e) { cb(null, 'XHR: ' + e.message); }
    };
    if (/^(data|blob):/.test(url)) return open(url);
    if (!/^https?:/.test(url)) return viaBlob(url);
    var im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = function () { cb(im); };
    im.onerror = function () {
      if (DEMO) return cb(null, 'CORS');
      var appDir = decodeURIComponent(location.pathname).replace(/\/[^\/]*$/, ''), name = 'glass' + (GLASS.n++ % 3) + '.jpg';
      exec('curl -s -m 25 -o ' + shq(appDir + '/cache/' + name) + ' ' + shq(url), 30000)
        .then(function () { viaBlob('cache/' + name + '?t=' + Date.now()); }, function (e) { cb(null, 'curl: ' + (e && e.message)); });
    };
    im.src = url;
  }
  var WXFX_TRY = ['rain', 'storm', 'snow', 'fog', 'cloud', 'part', 'sun', 'drizzle'];
  function wxfxTry() {
    var i = WXFX_TRY.indexOf(WXFX.preview);
    WXFX.preview = WXFX_TRY[(i + 1) % WXFX_TRY.length]; WXFX.until = Date.now() + 30000;
    if (S.wxfx === 'off') toast('Efekti su isključeni: uključi ih iznad pa isprobaj.');
    else toast('Efekt: ' + WXFX_NAMES[WXFX.preview] + ' (30 s; OK za sljedeći)');
    wxfxApply(); renderSettings();
  }

  /* ================= Dubina: the clock stands behind what is in front in the picture (depth.js) ================= */
  var DEPTH = { key: null, seq: 0, top: 176, tint: '', text: '', timer: 0, memo: {}, memoN: [] };
  var DC_PAD = 40;   // room above the digits in the clock's canvas
  function depthClockDraw(force) {
    if (S.layout !== 'dubina') return;
    var t = new Date().toLocaleTimeString('hr-HR', { hour: '2-digit', minute: '2-digit' }).replace(/^0/, '');
    var c = $('#depth-clock'), g = c.getContext('2d'), key = t + '/' + DEPTH.tint;
    if (key === DEPTH.text && !force) return;
    DEPTH.text = key;
    g.clearRect(0, 0, c.width, c.height);
    g.font = '600 400px DomClock, ' + getComputedStyle(stage).fontFamily;
    try { g.letterSpacing = '0px'; } catch (e) {}
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    var asc = g.measureText('0').actualBoundingBoxAscent || 290;
    DEPTH.asc = asc; DEPTH.w = g.measureText(t).width;
    var grd = g.createLinearGradient(0, DC_PAD, 0, DC_PAD + asc);
    // white at the top, taking on the colour of the sky lower down and letting the picture show through
    var tn = DEPTH.tint || '236,226,245';
    grd.addColorStop(0, 'rgba(255,255,255,.97)');
    grd.addColorStop(0.45, 'rgba(' + tn + ',.9)');
    grd.addColorStop(1, 'rgba(' + tn + ',.5)');
    g.fillStyle = grd;
    g.shadowColor = 'rgba(0,0,0,.14)'; g.shadowBlur = 36;
    g.fillText(t, 960, DC_PAD + asc);
  }
  // the clock's own tall, narrow font (Antonio, fonts/): drawn again once it has loaded
  try { document.fonts.load('600 400px DomClock').then(function () { DEPTH.text = ''; DEPTH.key = null; depthSync(); depthClockDraw(true); }); } catch (e) {}
  function depthPlace(top, on) {
    DEPTH.top = top;
    $('#depth-clock').style.transform = 'translateY(' + (top - DC_PAD) + 'px)';
    $('#depth-fg').classList.toggle('on', !!on);
  }
  // a new picture behind: find what stands in front of the sky, move the clock so that it hides about a third of it
  function depthSync() {
    if (S.layout !== 'dubina') { DEPTH.key = null; return; }
    clearTimeout(DEPTH.timer);
    DEPTH.timer = setTimeout(function go() {
      if (Date.now() - lastInput < 450) { DEPTH.timer = setTimeout(go, 200); return; }   // finding the sky line takes a while: not while moving
      var src = glassSource(), key = src ? src.url + (src.soft ? '#soft' : '') : '';
      if (key === DEPTH.key) return;
      DEPTH.key = key;
      var seq = ++DEPTH.seq;
      $('#depth-fg').classList.remove('on');
      if (!src || src.canvas || src.soft || !window.DOM_DEPTH) { DEPTH.tint = ''; depthClockDraw(); depthPlace(176, false); return; }
      glassImage(src.url, function (img) {
        if (seq !== DEPTH.seq) return;
        if (!img) { depthPlace(176, false); return; }
        var go = function (front) {
          if (seq !== DEPTH.seq) return;
          try {
            // the line of each picture is worked out once (moving between apps changes the picture)
            var D = window.DOM_DEPTH, sky = DEPTH.memo[key];
            if (!sky) {
              sky = front ? D.fromAlpha(front, src.align) : D.skyline(img, src.align);
              DEPTH.memo[key] = sky; DEPTH.memoN.push(key);
              if (DEPTH.memoN.length > 40) delete DEPTH.memo[DEPTH.memoN.shift()];
            }
            depthClockDraw();
            var w = Math.min(1700, (DEPTH.w || 900) * 0.92), asc = DEPTH.asc || 290, pl = D.place(sky, 960 - w / 2, w, asc, 1920, 1080, 150, Math.max(150, 600 - asc), 0.3);   // never down into the cards
            var ok = (front || (sky.q > 0.3 && pl.jag < 9)) && pl.cover > 0.04 && pl.cover < 0.55;   // a drawn landscape's line is exact
            DEPTH.tint = ok ? D.tint(img, src.align, sky) : '';
            depthClockDraw();
            if (!ok) { depthPlace(176, false); return; }
            var fg = $('#depth-fg'), g = fg.getContext('2d');
            g.clearRect(0, 0, fg.width, fg.height);
            if (front) D.cover(g, front, fg.width, fg.height, src.align);
            else g.drawImage(D.cut(img, src.align, sky, fg.width, fg.height), 0, 0);
            depthPlace(pl.top, true);
          } catch (e) { depthPlace(176, false); }   // a picture the TV will not let us read: the clock stays in front
        };
        if (!src.front) return go(null);
        var fi = new Image();
        fi.onload = function () { go(fi); };
        fi.onerror = function () { go(null); };
        fi.src = src.front;
      });
    }, 200);
  }

  /* ================= OLED care: tiny shifts of the whole picture, dimming when nobody is using it ================= */
  var SHIFT = { x: 0, y: 0 };
  function oledShift() {
    if (!S.oled) { if (SHIFT.x || SHIFT.y) { SHIFT.x = SHIFT.y = 0; fit(); } return; }
    SHIFT.x = Math.round(Math.random() * 10 - 5); SHIFT.y = Math.round(Math.random() * 8 - 4);
    fit();
  }
  setInterval(oledShift, 3 * 60000);
  var IDLE_DIM_MS = 4 * 60000;
  function undim() { if (stage.classList.contains('idle-dim')) stage.classList.remove('idle-dim'); }
  setInterval(function () {
    var idle = Date.now() - lastInput;
    if (S.oled && !SAVER.on && !document.hidden && idle >= IDLE_DIM_MS && (!S.saverMins || idle < S.saverMins * 60000)) stage.classList.add('idle-dim');
  }, 10000);

  /* ================= night: a darker, warmer screen; optionally a sleep timer for late starts ================= */
  var NIGHT_NAMES = { off: 'Isključen', late: 'Od 22 do 6 h', sun: 'Od zalaska do izlaska sunca' };
  var NIGHT_ORDER = ['off', 'late', 'sun'];
  function nightActive() {
    if (S.night === 'late') { var h = new Date().getHours(); return h >= 22 || h < 6; }
    if (S.night === 'sun') return sunNow().alt < -1;
    return false;
  }
  function nightApply() { stage.classList.toggle('night', nightActive()); }
  function nightSleepCheck() {
    var h = new Date().getHours();
    if (!S.nightSleep || S.sleepMins || !(h >= 22 || h < 4)) return;
    sleepTo(90);
    setTimeout(function () { toast('Kasno je: TV će se ugasiti za 90 min. Crvena tipka mijenja tajmer.'); }, 300);
  }

  /* ================= screensaver: only the picture, the clock and the weather ================= */
  var lastInput = Date.now();
  var SAVER = { on: false, timer: null, pic: 0 };
  function saverMove() {
    // the clock wanders so nothing stays in one place on the OLED
    stage.style.setProperty('--sv-x', Math.round(110 + Math.random() * 1100) + 'px');
    stage.style.setProperty('--sv-y', Math.round(110 + Math.random() * 560) + 'px');
  }
  function saverPic() {
    // with wallpapers switched off the screensaver still needs pictures: it draws its own
    if (S.wall.on || !window.DOM_LANDSCAPE) return;
    SAVER.pic = Date.now();
    wallShow(window.DOM_LANDSCAPE(Math.floor(Math.random() * 4294967296), null, liveOpts()));
  }
  function saverOn() {
    if (SAVER.on || document.hidden || crtAt) return;
    if (S.zone === 'pin') pinClose();
    if (S.zone === 'settings') closeSettings();
    if (S.moving) endMove();
    SAVER.on = true; SAVER.since = Date.now();
    glassSync();
    if (FALL.mounted) window.DOM_FALL.pause(true);   // the tiles are hidden; the December snow is the screensaver's own again
    saverMove();
    stage.classList.add('saver');
    saverPic();
    SAVER.timer = setInterval(function () {
      saverMove();
      if (Date.now() - SAVER.since >= 20 * 60000) stage.classList.add('saver-deep');   // nobody is watching: much darker
      if (!S.wall.on && Date.now() - SAVER.pic >= S.wall.mins * 60000) saverPic();
    }, 60000);
  }
  function saverOff() {
    if (!SAVER.on) return;
    SAVER.on = false;
    glassSync();
    if (FALL.mounted) window.DOM_FALL.pause(false);
    clearInterval(SAVER.timer);
    stage.classList.remove('saver'); stage.classList.remove('saver-deep');
    lastInput = Date.now();
    if (!S.wall.on) { $('#wallA').classList.remove('on'); $('#wallB').classList.remove('on'); }
  }
  setInterval(function () {
    if (S.saverMins && !SAVER.on && !document.hidden && Date.now() - lastInput >= S.saverMins * 60000) saverOn();
  }, 10000);
  function pinResetCheck() {   // forgotten PIN: "dom-ctl.sh pinreset" over SSH leaves a flag file
    if (DEMO || !S.pin) return;
    exec('[ -f /home/root/dom-pin-reset ] && rm -f /home/root/dom-pin-reset && echo RESET').then(function (out) {
      if (/RESET/.test(out)) { S.pin = ''; store.set('pin', ''); toast('PIN je uklonjen'); }
    }, function () {});
  }
  function saverSync() {   // the home guard keeps LG's own screensaver away while ours is switched on
    if (!DEMO) exec(S.saverMins ? 'touch /home/root/dom-saver' : 'rm -f /home/root/dom-saver').catch(function () {});
  }

  /* ================= PIN for Settings ================= */
  var PIN = { code: '', pos: 0, cb: null };
  var PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '<', '0', 'x'];
  function pinDraw() {
    var dots = document.querySelectorAll('#pin-dots i');
    for (var i = 0; i < dots.length; i++) dots[i].className = i < PIN.code.length ? 'on' : '';
    var keys = document.querySelectorAll('#pin-keys .pin-key');
    for (var k = 0; k < keys.length; k++) keys[k].classList.toggle('focus', k === PIN.pos);
  }
  function pinAsk(title, cb) {
    PIN.code = ''; PIN.pos = 4; PIN.cb = cb;
    if (S.zone !== 'pin') PIN.back = S.zone === 'settings' ? 'settings' : 'grid';
    $('#pin-title').textContent = title;
    var box = $('#pin-keys');
    if (!box.firstChild) {
      PIN_KEYS.forEach(function (k, i) {
        var el = document.createElement('div');
        el.className = 'pin-key';
        el.textContent = k === '<' ? '⌫' : (k === 'x' ? 'Odustani' : k);
        if (k === 'x') el.classList.add('wide');
        el.addEventListener('mouseenter', function () { if (pointerMoved()) { PIN.pos = i; pinDraw(); } });
        el.addEventListener('click', function () { PIN.pos = i; pinPress(k); });
        box.appendChild(el);
      });
    }
    S.zone = 'pin';
    $('#pinpad').classList.remove('hidden');
    pinDraw();
  }
  function pinClose() {
    $('#pinpad').classList.add('hidden');
    S.zone = PIN.back || 'grid';
    PIN.cb = null;
    if (S.zone === 'grid') applyFocus();
  }
  function pinPress(k) {
    if (k === 'x') { pinClose(); return; }
    if (k === '<') PIN.code = PIN.code.slice(0, -1);
    else if (PIN.code.length < 4) PIN.code += k;
    pinDraw();
    if (PIN.code.length === 4) {
      var code = PIN.code, cb = PIN.cb;
      setTimeout(function () {
        if (S.zone !== 'pin' || PIN.cb !== cb) return;
        if (cb && cb(code) === false) {   // wrong: shake and start over
          PIN.code = '';
          var b = $('#pin-box'); b.classList.remove('bad'); void b.offsetWidth; b.classList.add('bad');
          pinDraw();
        }
      }, 160);
    }
  }
  function pinKey(e) {
    var k = e.keyCode;
    if (k >= 48 && k <= 57) pinPress(String(k - 48));
    else if (k >= 96 && k <= 105) pinPress(String(k - 96));
    else if (k === KEY.LEFT) { if (PIN.pos % 3) PIN.pos--; }
    else if (k === KEY.RIGHT) { if (PIN.pos % 3 < 2) PIN.pos++; }
    else if (k === KEY.UP) { if (PIN.pos >= 3) PIN.pos -= 3; }
    else if (k === KEY.DOWN) { if (PIN.pos < 9) PIN.pos += 3; }
    else if (k === KEY.OK) pinPress(PIN_KEYS[PIN.pos]);
    else if (k === KEY.BACK || k === KEY.ESC) pinClose();
    else if (k === KEY.BKSP) pinPress('<');
    else return;
    if (e.preventDefault) e.preventDefault();
    if (S.zone === 'pin') pinDraw();
  }

  /* ================= update, backup, quick actions ================= */
  var REPO_API = 'https://api.github.com/repos/deganegane/dom-launcher/releases/latest';
  function domUpdate() {
    if (DEMO) { toast('Demo: nadogradnja se ne pokreće'); return; }
    var run = function (note) {
      toast(note);
      exec('/home/root/dom-ctl.sh update', 20000).then(function (out) {
        if (!/STARTED/.test(out || '')) toast('Nadogradnja nije krenula' + (/NOINSTALLER/.test(out || '') ? ': nema /home/root/dom-install.sh, ponovi instalaciju preko SSH-a.' : '.'));
      }, function () { toast('Nadogradnja nije krenula. Ponovi instalaciju preko SSH-a.'); });
    };
    getJSON(REPO_API).then(function (r) {
      var latest = String((r && r.name) || '').replace(/^Dom\s*/, '');
      if (latest && latest === S.version) toast('Imaš najnoviju verziju (' + S.version + ')');
      else run('Skidam verziju ' + (latest || 'najnoviju') + '. Dom će se sam ponovno pokrenuti za minutu.');
    }, function () { run('Ne mogu provjeriti verziju, pokrećem nadogradnju. Dom će se sam ponovno pokrenuti.'); });
  }
  var BACKUP_SKIP = /^dom\.(appsCache|appRows|cw|wallList|wallListSrc|wallListAt|wallPos|wallCur|wxData|wxAt|hdArt|metaCache)$/;
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }
  function domBackup() {
    var data = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (/^dom\./.test(k) && !BACKUP_SKIP.test(k)) data[k] = localStorage.getItem(k);
    }
    if (DEMO) { toast('Demo: spremljeno ' + Object.keys(data).length + ' postavki'); return; }
    exec('/home/root/dom-ctl.sh backup ' + shq(b64(JSON.stringify(data))), 30000).then(function (out) {
      toast(/OK/.test(out) ? 'Spremljeno u /home/root/dom-backup (postavke, ikone, pozadine, uparivanje)' : 'Kopija nije uspjela');
    }, function () { toast('Kopija nije uspjela'); });
  }
  function domRestore() {
    if (DEMO) { toast('Demo: nema kopije'); return; }
    exec('/home/root/dom-ctl.sh restore', 30000).then(function (out) {
      var data; try { data = JSON.parse(out.trim()); } catch (e) { toast('Nema sigurnosne kopije'); return; }
      Object.keys(data).forEach(function (k) { if (/^dom\./.test(k)) localStorage.setItem(k, data[k]); });
      toast('Vraćeno. Ponovno učitavam…');
      setTimeout(function () { location.reload(); }, 1200);
    }, function () { toast('Nema sigurnosne kopije'); });
  }
  var SLEEP_STEPS = [0, 15, 30, 60, 90];
  function sleepTo(mins) {
    S.sleepMins = mins;
    if (!DEMO) exec('/home/root/dom-ctl.sh sleep ' + mins, 15000).catch(function () { toast('Tajmer nije postavljen'); });
  }
  function sleepSet() {
    var next = SLEEP_STEPS[(SLEEP_STEPS.indexOf(S.sleepMins) + 1) % SLEEP_STEPS.length];
    sleepTo(next);
    renderSettings();
    toast(next ? 'TV će se ugasiti za ' + next + ' min' : 'Tajmer za spavanje je isključen');
  }
  var FREE = { busy: false, last: '' };
  function freeMem() {
    if (FREE.busy) return;
    var done = function (out) {
      FREE.busy = false;
      var m = /(\d+) (\d+) (\d+)/.exec(out || '');
      if (!m) { toast('Nije uspjelo'); renderSettings(); return; }
      var gain = Math.max(0, +m[2] - +m[1]);
      FREE.last = m[2] + ' MB slobodno';
      toast('Zatvoreno aplikacija: ' + m[3] + ' · slobodno ' + m[2] + ' MB (+' + gain + ' MB)');
      RUN.at = 0; runLoad();
      renderSettings();
    };
    FREE.busy = true; renderSettings();
    if (DEMO) { setTimeout(function () { done('402 611 3'); }, 400); return; }
    exec('/home/root/dom-ctl.sh freemem', 40000).then(done, function () { done(''); });
  }
  function screenOff() {
    closeSettings();
    if (DEMO) { toast('Demo: ekran bi se ugasio'); return; }
    toast('Gasim ekran. Bilo koja tipka ga vraća.');
    setTimeout(function () { exec('/home/root/dom-ctl.sh screenoff', 15000).catch(function () { toast('Ekran se nije dao ugasiti'); }); }, 900);
  }
  /* ================= open apps: see what is running, close it ================= */
  var RUN = { list: [], at: 0, busy: false };
  var RUN_SKIP = /^com\.webos\.app\.(home|starfish|systemui)|^com\.deganegane\.dom$/;
  function runLoad() {
    var done = function (ids) {
      RUN.busy = false; RUN.at = Date.now();
      RUN.list = ids.filter(function (id) { return !RUN_SKIP.test(id); }).map(function (id) {
        for (var i = 0; i < S.apps.length; i++) if (S.apps[i].id === id) return { id: id, title: S.apps[i].title, icon: S.apps[i].icon };
        return /^com\.webos\./.test(id) ? null : { id: id, title: id, icon: '' };   // unknown system helpers stay out of the list
      }).filter(Boolean);
      if (S.zone === 'settings') renderSettings();
    };
    if (DEMO) { done(RUN.at ? RUN.list.map(function (x) { return x.id; }) : S.apps.slice(1, 5).map(function (a) { return a.id; })); return; }
    RUN.busy = true;
    luna('luna://com.webos.applicationManager/running', {}).then(function (r) { done((r.running || []).map(function (x) { return x.id; })); }, function () { done([]); });
  }
  function runClose(ids) {
    if (DEMO) { RUN.list = RUN.list.filter(function (x) { return ids.indexOf(x.id) < 0; }); renderSettings(); return; }
    RUN.busy = true; renderSettings();
    Promise.all(ids.map(function (id) {
      return luna('luna://com.webos.applicationManager/closeByAppId', { id: id }).catch(function () { return null; });
    })).then(function () { setTimeout(runLoad, 800); });
  }
  function runRows() {
    var rows = [];
    quickRows(rows, true);
    rows.push({ h: 'Otvorene aplikacije' });
    rows.push({ note: RUN.busy ? 'Učitavam…' : (RUN.list.length ? 'OK zatvara aplikaciju i oslobađa memoriju.' : 'Nijedna aplikacija nije otvorena u pozadini.') });
    RUN.list.forEach(function (x) { rows.push({ type: 'btn', name: 'run-' + x.id, label: x.title, icon: x.icon, value: 'Zatvori', act: function () { runClose([x.id]); } }); });
    if (RUN.list.length > 1) rows.push({ type: 'btn', name: 'run-all', label: 'Zatvori sve', act: function () { runClose(RUN.list.map(function (x) { return x.id; })); } });
    return rows;
  }
  // its own view in the Settings panel; holds nothing sensitive, so it opens without the PIN (red button on the remote)
  function openRun() {
    S.zone = 'settings';
    SET.only = 'run'; SET.pos = 0; SET.rows = [];
    runLoad();
    renderSettings();
    $('#settings').classList.remove('hidden');
    applyFocus();
  }
  function quickRows(rows, inRun) {
    rows.push({ h: 'Brze radnje' });
    if (!inRun) rows.push({ type: 'btn', name: 'q-run', label: 'Otvorene aplikacije', value: (RUN.at ? RUN.list.length : '') + '  ›', act: openRun });
    rows.push({ type: 'btn', name: 'q-free', label: 'Oslobodi memoriju', value: FREE.busy ? '…' : (FREE.last || ''), act: freeMem });
    rows.push({ type: 'btn', name: 'q-screen', label: 'Ugasi ekran (zvuk ostaje)', act: screenOff });
    rows.push({ type: 'btn', name: 'q-sleep', label: 'Tajmer za spavanje', value: (S.sleepMins ? S.sleepMins + ' min' : 'Isključen') + '  ›', act: sleepSet });
    avLoad();
    rows.push({ type: 'btn', name: 'q-pic', label: 'Način slike', value: (PIC_NAMES[AV.pic] || AV.pic || '…') + '  ›', act: picCycle });
    rows.push({ type: 'btn', name: 'q-out', label: 'Zvuk', value: (OUT_NAMES[AV.out] || AV.out || '…') + '  ›', act: outCycle });
    if (S.kids.on || S.kids.apps.length) rows.push({ type: 'toggle', name: 'q-kids', label: 'Dječji profil', value: S.kids.on ? 'Uključen' : 'Isključen', off: !S.kids.on, act: kidsToggle });
  }

  /* ================= picture mode and sound output, from the quick menu ================= */
  var AV = { pic: '', pics: null, out: '', loaded: 0 };
  var PIC_NAMES = { filmMaker: 'Filmmaker', cinema: 'Kino', standard: 'Standardno', normal: 'Standardno', game: 'Igre', vivid: 'Živo',
    sports: 'Sport', sport: 'Sport', eco: 'Eco', expert1: 'Stručnjak (svijetla soba)', expert2: 'Stručnjak (tamna soba)', personalized: 'Osobno',
    hdrCinema: 'HDR kino', hdrStandard: 'HDR standardno', hdrVivid: 'HDR živo', hdrFilmMaker: 'HDR Filmmaker', dolbyHdrCinema: 'Dolby Vision kino',
    dolbyHdrStandard: 'Dolby Vision standardno', dolbyHdrVivid: 'Dolby Vision živo' };
  var PIC_PREF = ['filmMaker', 'cinema', 'standard', 'normal', 'game', 'vivid'];
  var OUT_NAMES = { tv_speaker: 'TV zvučnici', external_arc: 'Soundbar (HDMI ARC)', external_optical: 'Optički izlaz', bt_soundbar: 'Bluetooth', headphone: 'Slušalice', tv_external_speaker: 'TV i soundbar' };
  var OUT_ORDER = ['tv_speaker', 'external_arc', 'bt_soundbar', 'external_optical', 'headphone'];
  function avLoad() {
    if (Date.now() - AV.loaded < 15000) return;
    AV.loaded = Date.now();
    if (DEMO) { AV.pic = AV.pic || 'standard'; AV.pics = ['filmMaker', 'cinema', 'standard', 'game', 'vivid']; AV.out = AV.out || 'tv_speaker'; return; }
    var redraw = function () { if (S.zone === 'settings') renderSettings(); };
    luna('luna://com.webos.settingsservice/getSystemSettings', { category: 'picture', keys: ['pictureMode'] })
      .then(function (r) { AV.pic = (r.settings && r.settings.pictureMode) || ''; redraw(); }, function () {});
    luna('luna://com.webos.settingsservice/getSystemSettingDesc', { category: 'picture', keys: ['pictureMode'] }).then(function (r) {
      var v = (r.results && r.results[0] && r.results[0].values) || {};
      var list = (v.arrayExt || []).filter(function (x) { return x && x.visible !== false && x.active !== false; }).map(function (x) { return x.value; });
      if (!list.length && v.array) list = v.array.slice();
      if (list.length) { AV.pics = list; redraw(); }
    }, function () {});
    luna('luna://com.webos.service.apiadapter/audio/getSoundOutput', {})
      .then(function (r) { AV.out = r.soundOutput || ''; redraw(); }, function () {});
  }
  function picCycle() {
    // the handful people switch between first, then whatever else this TV offers
    var all = AV.pics || PIC_PREF, list = PIC_PREF.filter(function (p) { return all.indexOf(p) >= 0; });
    all.forEach(function (p) { if (list.indexOf(p) < 0 && PIC_NAMES[p] && !/^(hdr|dolby)/.test(p)) list.push(p); });
    var next = list[(list.indexOf(AV.pic) + 1) % list.length];
    var prev = AV.pic;
    AV.pic = next; renderSettings();
    if (DEMO) return;
    luna('luna://com.webos.settingsservice/setSystemSettings', { category: 'picture', settings: { pictureMode: next } })
      .catch(function (e) { AV.pic = prev; renderSettings(); toast('Način slike nije promijenjen: ' + e.message); });
  }
  function outCycle() {
    var i0 = OUT_ORDER.indexOf(AV.out), tries = 0;
    (function next(i) {
      var o = OUT_ORDER[(i + 1) % OUT_ORDER.length];
      if (DEMO) { AV.out = o; renderSettings(); return; }
      luna('luna://com.webos.service.apiadapter/audio/changeSoundOutput', { output: o }).then(function () {
        AV.out = o; renderSettings(); toast('Zvuk: ' + OUT_NAMES[o]);
      }, function () {   // not connected: the next one
        if (++tries < OUT_ORDER.length - 1) next(i + 1); else toast('Zvuk se ne da prebaciti');
      });
    })(i0 < 0 ? 0 : i0);
  }

  /* ================= a game console switched on: offer (or make) the switch ================= */
  // dom-agent.js watches the HDMI inputs and pokes Dom with { dom: 'console' } while Dom is on screen
  var CONSOLE_MODES = { off: 'Ništa', ask: 'Pitaj', auto: 'Odmah prebaci' };
  var CONSOLE_ORDER = ['ask', 'auto', 'off'];
  var CONSOLE = { mode: store.get('consoleMode', 'ask'), offer: null, until: 0 };
  function consoleSync() { if (!DEMO) exec('echo ' + CONSOLE.mode + ' > /home/root/dom-console-mode').catch(function () {}); }
  function consoleOffer(d) {
    var appId = String(d.appId || ''), name = shownName(String(d.label || '')) || 'Konzola';
    if (!/^[\w.-]+$/.test(appId)) return;
    CONSOLE.offer = { id: appId, title: name, params: {} };
    CONSOLE.until = Date.now() + 15000;
    // a big card in the middle: OK (pressing the wheel) or a click with the pointer switches, Back says no
    var t = $('#toast');
    toast('', 15000);
    t.classList.add('offer');
    t.innerHTML = '<b>' + esc(name) + ' je upaljen</b><span>Pritisni kotačić na daljinskom (OK) ili klikni ovdje za prebacivanje.<br>Natrag: ostani u Domu.</span>';
  }
  $('#toast').addEventListener('click', function () {
    if (!CONSOLE.offer || Date.now() > CONSOLE.until) return;
    var a = CONSOLE.offer; CONSOLE.offer = null; toastHide(); launch(a);
  });
  function consoleKey(e) {   // true when the key was used for the offer
    if (!CONSOLE.offer || Date.now() > CONSOLE.until) { CONSOLE.offer = null; return false; }
    if (e.keyCode === KEY.OK) { var a = CONSOLE.offer; CONSOLE.offer = null; toastHide(); launch(a); }
    else if (e.keyCode === KEY.BACK || e.keyCode === KEY.ESC) { CONSOLE.offer = null; toastHide(); }
    else return false;
    if (e.preventDefault) e.preventDefault();
    return true;
  }

  /* ================= kids' profile: only chosen apps, an optional daily limit ================= */
  var KIDS_LIMITS = [0, 30, 60, 90, 120, 180];
  function kidsSave() { store.set('kids', S.kids); }
  function kidsToday() {
    var d = new Date().toDateString();
    if (S.kids.used.d !== d) { S.kids.used = { d: d, s: 0 }; }
    return S.kids.used;
  }
  function kidsLeft() { return S.kids.limit ? Math.max(0, S.kids.limit * 60 - kidsToday().s) : Infinity; }
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    if (m === 60) { h++; m = 0; }
    return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
  }
  function kidsMayLaunch() {
    if (kidsLeft() > 0) return true;
    toast('Vrijeme za danas je isteklo. Roditelj može dodati vrijeme u Postavkama.');
    return false;
  }
  function kidsLeaving() {
    S.kids.leftAt = Date.now(); kidsSave();
    var left = kidsLeft();
    // the home guard brings Dom back when the time runs out, whatever is on screen
    if (!DEMO && left !== Infinity) exec('echo ' + Math.round(Date.now() / 1000 + left) + ' > /tmp/dom-kids-deadline').catch(function () {});
  }
  function kidsBack() {
    if (!S.kids.leftAt) return;
    var spent = Math.min(6 * 3600, (Date.now() - S.kids.leftAt) / 1000);
    S.kids.leftAt = 0;
    if (S.kids.on) kidsToday().s += Math.max(0, spent);
    kidsSave();
    if (!DEMO) exec('rm -f /tmp/dom-kids-deadline').catch(function () {});
  }
  function kidsToggle() {
    if (S.kids.on) {   // only a parent switches it off
      pinAsk('PIN za izlaz iz dječjeg profila', function (code) {
        if (code !== S.pin) return false;
        pinClose(); S.kids.on = false; kidsSave(); buildList(); renderGrid(); updateShelf(true); toast('Dječji profil je isključen');
        if (S.zone === 'settings') renderSettings();
        return true;
      });
      return;
    }
    if (!S.pin) { toast('Prvo postavi PIN (Postavke › Sustav), da dijete ne može samo izaći iz profila.'); return; }
    if (!S.kids.apps.length) { toast('Prvo odaberi aplikacije za dijete (Postavke › Dječji profil).'); return; }
    S.kids.on = true; kidsSave();
    closeSettings(); buildList(); setIdx(0); renderGrid(); updateShelf(true);
    toast('Dječji profil je uključen');
  }

  /* ================= Home Assistant: a scene when something starts, another one back home ================= */
  var HA = { played: false };
  function haCall(entities, why) {
    if (!S.ha.on || !S.ha.url || !S.ha.token || !entities) return;
    if (why === 'play') HA.played = true;
    else if (why === 'back') { if (!HA.played) return; HA.played = false; }
    String(entities).split(/[\s,]+/).filter(function (x) { return /^\w+\.\w+$/.test(x); }).forEach(function (ent) {
      var dom = ent.split('.')[0], svc = dom === 'automation' ? 'trigger' : 'turn_on';
      var url = S.ha.url.replace(/\/+$/, '') + '/api/services/' + dom + '/' + svc;
      if (DEMO) { console.log('HA', url, ent); return; }
      // through the root shell: Home Assistant does not answer the TV's browser (CORS)
      exec('curl -s -m 8 -o /dev/null -w "%{http_code}" -X POST -H ' + shq('Authorization: Bearer ' + S.ha.token) +
        ' -H ' + shq('content-type: application/json') + ' --data ' + shq(JSON.stringify({ entity_id: ent })) + ' ' + shq(url), 12000)
        .then(function (code) { if (!/^2/.test(String(code).trim())) toast('Home Assistant (' + ent + '): ' + (String(code).trim() === '401' ? 'pogrešan token' : 'greška ' + (String(code).trim() || 'mreže'))); },
              function () { toast('Home Assistant se ne javlja'); });
    });
  }
  function haSave(o) {
    for (var k in o) if (o.hasOwnProperty(k) && typeof o[k] === typeof S.ha[k]) S.ha[k] = o[k];
    S.ha.url = String(S.ha.url || '').trim();
    if (S.ha.url && !/^https?:\/\//.test(S.ha.url)) S.ha.url = 'http://' + S.ha.url;
    store.set('ha', S.ha);
  }

  /* ================= what has been on screen: from the home guard's log ================= */
  var STATS = { day: null, week: null, at: 0, busy: false };
  function statsLoad(force) {
    if (STATS.busy || (!force && Date.now() - STATS.at < 60000)) return;
    var now = new Date(), d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
    var w0 = Math.round(now.getTime() / 1000 - 7 * 86400);
    var done = function (out) {
      var day = {}, week = {};
      String(out || '').split('\n').forEach(function (l) {
        var m = /^([DW]) (\S+) (\d+)$/.exec(l.trim());
        if (m) (m[1] === 'D' ? day : week)[m[2]] = +m[3];
      });
      STATS.day = day; STATS.week = week; STATS.at = Date.now(); STATS.busy = false;
      if (S.zone === 'settings') renderSettings();
      widgetsRender();
    };
    if (DEMO) { done('D demo.0 5400\nD demo.2 1900\nW demo.0 32000\nW demo.2 15000\nW demo.1 9000\nW demo.9 4000'); return; }
    STATS.busy = true;
    exec('/home/root/dom-ctl.sh stats ' + Math.round(d0) + ' ' + w0, 20000).then(done, function () { done(''); });
  }
  function appName(id) {
    for (var i = 0; i < S.apps.length; i++) if (S.apps[i].id === id) return S.apps[i].title;
    var m = /^com\.webos\.app\.hdmi(\d)/.exec(id);
    if (m) return 'HDMI ' + m[1];
    if (/livetv|tvhotkey/i.test(id)) return 'TV kanali';
    return id;
  }
  function statsSum(map) { var t = 0; for (var k in map) t += map[k]; return t; }
  function statsRows(rows) {
    if (!STATS.at) { rows.push({ note: STATS.busy ? 'Učitavam…' : 'Nema podataka.' }); return; }
    var list = function (map, n) {
      return Object.keys(map).sort(function (a, b) { return map[b] - map[a]; }).filter(function (k) { return map[k] >= 60; }).slice(0, n);
    };
    rows.push({ h: 'Danas · ' + fmtDur(statsSum(STATS.day)) });
    var dl = list(STATS.day, 6);
    if (!dl.length) rows.push({ note: 'Danas još ništa.' });
    dl.forEach(function (k) { rows.push({ type: 'info', label: appName(k), value: fmtDur(STATS.day[k]), icon: appIcon(k) }); });
    rows.push({ h: 'Zadnjih 7 dana · ' + fmtDur(statsSum(STATS.week)) });
    list(STATS.week, 10).forEach(function (k) { rows.push({ type: 'info', label: appName(k), value: fmtDur(STATS.week[k]) + ' · ' + fmtDur(STATS.week[k] / 7) + ' dnevno', icon: appIcon(k) }); });
    rows.push({ note: 'Broji se vrijeme dok je aplikacija na ekranu, bez Doma. Podaci ostaju samo na TV-u.' });
  }
  function appIcon(id) { for (var i = 0; i < S.apps.length; i++) if (S.apps[i].id === id) return S.apps[i].icon; return ''; }

  /* ================= system health: is everything that keeps Dom going actually running ================= */
  var HEALTH = { v: null, busy: false };
  function healthLoad() {
    var done = function (out) {
      var v = { log: [] };
      String(out || '').split('\n').forEach(function (l) {
        if (/^LOG /.test(l)) v.log.push(l.slice(4));
        else { var i = l.indexOf('='); if (i > 0) v[l.slice(0, i)] = l.slice(i + 1).trim(); }
      });
      HEALTH.v = v; HEALTH.busy = false;
      if (S.zone === 'settings') renderSettings();
    };
    if (DEMO) { done('guard=1\nagent=1\nblank=1\nautostart=1\nblock=1\nnode=1\npaired=1\nmem=512\ndisk=1830\nuptime=93600\nprev=1.0.49\nweb=0\nnotify=0\nLOG 21:04:11 foreground: netflix\nLOG 21:40:02 -> launched Dom'); return; }
    HEALTH.busy = true;
    exec('/home/root/dom-ctl.sh health', 20000).then(done, function () { done('error=1'); });
  }
  function healthRows(rows) {
    var v = HEALTH.v;
    if (!v) { rows.push({ note: 'Provjeravam…' }); return; }
    if (v.error) { rows.push({ note: 'Ne mogu pokrenuti provjeru (nema root servisa ili dom-ctl.sh). Ponovi instalaciju preko SSH-a.' }); return; }
    var ok = function (k, label, bad) { rows.push({ type: 'info', label: label, value: v[k] === '1' ? 'U redu' : bad, off: v[k] !== '1' }); };
    ok('guard', 'Home tipka (home guard)', S.disabled ? 'Isključeno u Postavkama' : 'Ne radi');
    ok('agent', 'Pozadinski pomoćnik', v.node === '1' ? 'Ne radi' : 'Nema Node.js');
    ok('autostart', 'Pokretanje nakon paljenja TV-a', 'Nedostaje');
    ok('blank', 'Prazan LG Home', 'Isključen');
    ok('block', 'Blokada LG ažuriranja', 'Nije aktivna');
    ok('paired', 'Uparivanje za tipke (Stremio)', 'Nije upareno');
    rows.push({ type: 'info', label: 'Slobodno memorije', value: (v.mem || '?') + ' MB' });
    rows.push({ type: 'info', label: 'Slobodno mjesta (/home/root)', value: (v.disk || '?') + ' MB' });
    if (v.uptime) rows.push({ type: 'info', label: 'TV radi bez restarta', value: fmtDur(+v.uptime) });
    rows.push({ type: 'btn', name: 'h-restart', label: 'Ponovno pokreni pozadinske servise', act: function () {
      if (DEMO) { toast('Demo'); return; }
      exec('/home/root/dom-ctl.sh restart', 20000).then(function () { toast('Pokrenuto'); setTimeout(healthLoad, 2500); }, function () { toast('Nije uspjelo'); });
    } });
    if (v.prev) rows.push({ type: 'btn', name: 'h-rollback', label: 'Vrati prethodnu verziju', value: v.prev, act: function () {
      if (DEMO) { toast('Demo'); return; }
      toast('Vraćam verziju ' + v.prev + '. Dom će se sam ponovno pokrenuti.');
      exec('/home/root/dom-ctl.sh rollback', 20000).catch(function () { toast('Nije uspjelo'); });
    } });
    if (v.log.length) { rows.push({ h: 'Zašto se pojavio Dom (zadnje)' }); v.log.forEach(function (l) { rows.push({ note: l }); }); }
  }

  /* ================= new-episode notices, also while another app is on screen ================= */
  function notifySync() {
    if (DEMO) return;
    // dom-agent.js reads the Stremio key from this file (root only) and asks api.strem.io every half hour
    var cmd = S.notify && S.authKey
      ? 'umask 077; echo ' + shq(S.authKey) + ' > /home/root/dom-stremio-auth; touch /home/root/dom-notify-on'
      : 'rm -f /home/root/dom-notify-on' + (S.authKey ? '' : ' /home/root/dom-stremio-auth');
    exec(cmd).catch(function () {});
  }
  function autoCloseSync() {
    if (!DEMO) exec(S.autoClose ? 'echo ' + (+S.autoClose) + ' > /home/root/dom-autoclose' : 'rm -f /home/root/dom-autoclose').catch(function () {});
  }
  function notifySet(on) { S.notify = on; store.set('notify', on); notifySync(); }

  /* ================= weather under the clock ================= */
  // Open-Meteo: free for personal use, no key. One request every half hour while Dom is on screen.
  var WX = { place: store.get('wxPlace', null), data: store.get('wxData', null), at: store.get('wxAt', 0), busy: false };
  var WX_ICON = {
    sun:   '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>',
    moon:  '<path d="M20 14.2A8 8 0 1 1 9.8 4a6.4 6.4 0 0 0 10.2 10.2z"/>',
    part:  '<circle cx="8" cy="8" r="3"/><path d="M8 2.2v1.6M2.2 8h1.6M3.9 3.9 5 5M12.1 3.9 11 5"/><path d="M8.5 19.5h8.7a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.5 1.3 3 3 0 0 0 .4 5.9z"/>',
    cloud: '<path d="M7 18.5h10a4 4 0 0 0 .5-8 5.6 5.6 0 0 0-10.7 1.5A3.3 3.3 0 0 0 7 18.5z"/>',
    fog:   '<path d="M7 14h10a3.6 3.6 0 0 0 .4-7.2A5 5 0 0 0 7.9 8.1 3 3 0 0 0 7 14zM4 17.5h16M6.5 20.5h11"/>',
    rain:  '<path d="M7 14.5h10a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.5 1.3A3 3 0 0 0 7 14.5zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
    snow:  '<path d="M7 14.5h10a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.5 1.3A3 3 0 0 0 7 14.5z"/><path d="M8 18.2v.1M12 18.2v.1M16 18.2v.1M10 21v.1M14 21v.1" stroke-width="2.4"/>',
    storm: '<path d="M7 14.5h10a3.6 3.6 0 0 0 .4-7.2 5 5 0 0 0-9.5 1.3A3 3 0 0 0 7 14.5z"/><path d="M12.8 15.5l-2.3 3.2h3l-2 3"/>'
  };
  function wxKind(code, day) {   // WMO weather codes
    if (code === 0) return [day ? 'sun' : 'moon', 'Vedro'];
    if (code === 1) return [day ? 'sun' : 'moon', 'Pretežno vedro'];
    if (code === 2) return ['part', 'Djelomično oblačno'];
    if (code === 3) return ['cloud', 'Oblačno'];
    if (code === 45 || code === 48) return ['fog', 'Magla'];
    if (code >= 51 && code <= 57) return ['rain', 'Rosulja'];
    if (code >= 61 && code <= 67) return ['rain', 'Kiša'];
    if (code >= 71 && code <= 77) return ['snow', 'Snijeg'];
    if (code >= 80 && code <= 82) return ['rain', 'Pljuskovi'];
    if (code === 85 || code === 86) return ['snow', 'Snježni pljuskovi'];
    if (code >= 95) return ['storm', 'Grmljavina'];
    return ['cloud', ''];
  }
  function wxRender() {
    var el = $('#weather'), d = WX.place && WX.data;
    // nothing rather than a stale reading
    if (!d || Date.now() - WX.at > 3 * 3600 * 1000) { el.innerHTML = ''; el.className = ''; stage.classList.remove('has-wx'); return; }
    stage.classList.add('has-wx');
    var k = wxKind(d.code, d.day);
    el.className = 'on';
    el.innerHTML = '<span class="wx-c">' + esc(String(WX.place.name || '').split(',')[0]) + '</span>' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + WX_ICON[k[0]] + '</svg>' +
      '<span class="wx-t">' + Math.round(d.temp) + '°</span>' + (k[1] ? '<span class="wx-d">' + esc(k[1]) + '</span>' : '') +
      (d.max != null ? '<span class="wx-r">' + Math.round(d.max) + '° / ' + Math.round(d.min) + '°</span>' : '');
    widgetsRender();
    wxfxApply();
  }
  // Widgeti: the five-day forecast and today's time in front of the screen
  var DAYS = ['ned', 'pon', 'uto', 'sri', 'čet', 'pet', 'sub'];
  function widgetsRender() {
    if (!L().widgets) return;
    var d = WX.place && WX.data, fc = $('#w-forecast');
    if (d && d.days && d.days.length) {
      fc.innerHTML = '<div class="w-h">' + esc(String(WX.place.name || '').split(',')[0]) + '</div>' + d.days.map(function (x, i) {
        var k = wxKind(x.code, 1), dt = new Date(x.t + 'T12:00:00');
        return '<div class="w-day"><span class="w-dn">' + (i ? DAYS[dt.getDay()] : 'danas') + '</span>' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + WX_ICON[k[0]] + '</svg>' +
          '<span class="w-hi">' + Math.round(x.max) + '°</span><span class="w-lo">' + Math.round(x.min) + '°</span></div>';
      }).join('');
    } else fc.innerHTML = '<div class="w-h">Prognoza</div><div class="w-empty">Postavi grad u Postavkama (Računi i prognoza).</div>';
    var st = $('#w-stats');
    if (STATS.day) {
      var tot = statsSum(STATS.day), top = Object.keys(STATS.day).sort(function (a, b) { return STATS.day[b] - STATS.day[a]; })[0];
      st.innerHTML = '<div class="w-h">Danas pred ekranom</div><div class="w-big">' + (tot >= 60 ? fmtDur(tot) : 'još ništa') + '</div>' +
        (top && STATS.day[top] >= 60 ? '<div class="w-sub">najviše ' + esc(appName(top)) + ' · ' + fmtDur(STATS.day[top]) + '</div>' : '');
    } else st.innerHTML = '<div class="w-h">Danas pred ekranom</div><div class="w-big">…</div>';
  }
  function wxRefresh(force) {
    if (!WX.place || WX.busy) return;
    if (!force && Date.now() - WX.at < 30 * 60000) return;
    if (DEMO) {
      WX.data = { temp: 9, code: 2, day: 0, max: 13, min: 5, days: [[13, 5, 2], [11, 4, 61], [8, 2, 3], [10, 3, 0], [12, 6, 1]].map(function (x, i) {
        return { t: new Date(Date.now() + i * 86400000).toISOString().slice(0, 10), max: x[0], min: x[1], code: x[2] };
      }) };
      WX.at = Date.now(); wxRender(); return;
    }
    WX.busy = true;
    getJSON('https://api.open-meteo.com/v1/forecast?latitude=' + WX.place.lat + '&longitude=' + WX.place.lon +
      '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=5').then(function (r) {
      var c = r && r.current, dl = (r && r.daily) || {};
      if (!c || typeof c.temperature_2m !== 'number') return;
      WX.data = { temp: c.temperature_2m, code: c.weather_code, day: c.is_day ? 1 : 0,
                  max: dl.temperature_2m_max ? dl.temperature_2m_max[0] : null, min: dl.temperature_2m_min ? dl.temperature_2m_min[0] : null,
                  days: (dl.time || []).map(function (t, i) { return { t: t, max: dl.temperature_2m_max[i], min: dl.temperature_2m_min[i], code: (dl.weather_code || [])[i] }; }) };
      WX.at = Date.now();
      store.set('wxData', WX.data); store.set('wxAt', WX.at);
    }).catch(function () {}).then(function () { WX.busy = false; wxRender(); if (S.zone === 'settings') renderSettings(); });
  }
  function wxSetCity(name) {
    name = String(name || '').trim();
    if (!name) { toast('Upiši ime grada'); return; }
    var done = function (p) {
      WX.place = p; WX.data = null; WX.at = 0;
      store.set('wxPlace', p); store.set('wxData', null); store.set('wxAt', 0);
      SET.city = ''; SET.busy = false;
      wxRefresh(true); renderSettings();
    };
    if (DEMO) { done({ name: name, lat: 45.81, lon: 15.98 }); return; }
    SET.busy = true; renderSettings();
    getJSON('https://geocoding-api.open-meteo.com/v1/search?count=1&language=hr&format=json&name=' + encodeURIComponent(name)).then(function (r) {
      var g = r && r.results && r.results[0];
      if (!g) { SET.busy = false; toast('Ne nalazim "' + name + '"'); renderSettings(); return; }
      done({ name: g.name + (g.admin1 && g.admin1 !== g.name ? ', ' + g.admin1 : ''), lat: g.latitude, lon: g.longitude });
    }, function () { SET.busy = false; toast('Ne mogu do servisa za prognozu'); renderSettings(); });
  }
  function wxRows(rows) {
    rows.push({ h: 'Vremenska prognoza' });
    if (WX.place) {
      var d = WX.data;
      rows.push({ type: 'info', label: WX.place.name, value: d ? Math.round(d.temp) + '° · ' + (wxKind(d.code, d.day)[1] || '') : '…' });
      rows.push({ type: 'btn', name: 'wx-off', label: 'Ukloni prognozu', act: function () {
        WX.place = null; WX.data = null; store.set('wxPlace', null); store.set('wxData', null); wxRender(); renderSettings();
      } });
    } else {
      rows.push({ note: 'Upiši grad i ispod sata će se prikazivati trenutna temperatura i stanje.' });
    }
    rows.push({ type: 'input', name: 'city', label: WX.place ? 'Drugi grad' : 'Grad (npr. Zagreb)', inputType: 'text' });
    rows.push({ type: 'btn', name: 'wx-set', label: SET.busy ? 'Tražim…' : 'Postavi grad', act: function () { if (!SET.busy) wxSetCity(SET.city); } });
  }
  setInterval(function () { if (!document.hidden) wxRefresh(false); }, 5 * 60000);

  /* ================= tune (debloat + speed) ================= */
  var TUNE_GROUPS = [
    { key: 'track', label: 'Blokiraj praćenje i reklame' },
    { key: 'logs',  label: 'Manje sistemskih zapisa' },
    { key: 'voice', label: 'Ugasi glasovno upravljanje', warn: 'Mikrofon na daljinskom ne radi dok je ovo uključeno' },
    { key: 'iot',   label: 'Ugasi pametni dom i ThinQ', warn: 'ThinQ aplikacija i pametni uređaji ne vide TV dok je ovo uključeno' },
    { key: 'cast',  label: 'Ugasi AirPlay i zrcaljenje zaslona', warn: 'AirPlay, Miracast i Chromecast ne rade dok je ovo uključeno' },
    { key: 'tv',    label: 'Ugasi TV vodič (antena/kabel)', warn: 'Vodič i podsjetnici za TV kanale ne rade dok je ovo uključeno' },
    { key: 'telnet', label: 'Ugasi Telnet (SSH ostaje)', warn: 'Telnet se gasi odmah i više se ne pali nakon restarta' },
    { key: 'zram',  label: 'Brža izmjena aplikacija (pokusno)', warn: 'Pokusno: ako TV postane nestabilan, isključi ovo ili restartaj TV' },
    { key: 'ready', label: 'Ugasi Always Ready', warn: 'U stanju pripravnosti TV više ne prikazuje sat ni slike. Quick Start+ (brzo paljenje) ostaje.' }
  ];
  function parseTune(out) {
    var m = /^track=\d.*$/m.exec(out || '');
    if (!m) return false;
    var t = {};
    m[0].split(/\s+/).forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) t[kv.slice(0, i)] = parseInt(kv.slice(i + 1), 10) || 0; });
    S.tune = t; S.tuneMissing = false;
    return true;
  }
  function loadTune() {
    if (DEMO) { if (!S.tune) S.tune = { track: 1, logs: 1, voice: 0, iot: 0, cast: 0, tv: 0, telnet: 0, zram: 0, ready: 0, mem: 531, stopped: 5, safe: 0 }; return; }
    exec('/home/root/dom-tune.sh get', 15000).then(function (out) {
      if (!parseTune(out)) S.tuneMissing = true;
    }, function () { S.tuneMissing = true; }).then(function () { if (S.zone === 'settings') renderSettings(); });
  }
  function tuneSet(key, on) {
    if (DEMO) { S.tune[key] = on ? 1 : 0; S.tune.mem += on ? 20 : -20; renderSettings(); return; }
    S.tuneBusy = key; renderSettings();
    exec('/home/root/dom-tune.sh set ' + key + ' ' + (on ? 1 : 0), 90000).then(function (out) {
      if (!parseTune(out)) toast('Nije uspjelo');
    }, function () { toast('Nije uspjelo'); }).then(function () { S.tuneBusy = ''; if (S.zone === 'settings') renderSettings(); });
  }

  /* ================= settings ================= */
  var SET = { rows: [], pos: 0, email: '', password: '', city: '', busy: false };
  function wallRows(rows) {
    rows.push({ h: 'Vremenski efekti' });
    rows.push({ type: 'btn', name: 'wxfx', label: 'Vrijeme preko pozadine', value: WXFX_MODES[S.wxfx] + '  ›', act: function () {
      S.wxfx = S.wxfx === 'off' ? 'static' : (S.wxfx === 'static' ? 'anim' : 'off'); store.set('wxfx', S.wxfx);
      WXFX.kind = '-'; wxfxApply(); if (S.wall.on && S.wall.src === 'live') wallNext(false); renderSettings();
    } });
    var FIX = ['', 'rain', 'drizzle', 'storm', 'snow', 'fog', 'cloud', 'part', 'sun'];
    rows.push({ type: 'btn', name: 'wxfx-fixed', label: 'Efekt', value: (S.wxfxFixed ? WXFX_NAMES[S.wxfxFixed].charAt(0).toUpperCase() + WXFX_NAMES[S.wxfxFixed].slice(1) + ', stalno' : 'Prema prognozi') + '  ›', act: function () {
      S.wxfxFixed = FIX[(FIX.indexOf(S.wxfxFixed) + 1) % FIX.length]; store.set('wxfxFixed', S.wxfxFixed);
      WXFX.preview = ''; WXFX.kind = '-'; wxfxApply(); renderSettings();
      if (S.wxfxFixed && S.wxfx === 'off') toast('Efekti su isključeni: uključi "Vrijeme preko pozadine" da se vidi.');
    } });
    if (S.wxfx !== 'off') {
      rows.push({ type: 'info', name: 'glass', label: 'Kiša na staklu', value: GLASS.why === 'radi' ? 'Radi' : (GLASS.why ? 'Ne radi' : 'Čeka kišu (isprobaj efekt)') });
      if (GLASS.why && GLASS.why !== 'radi') rows.push({ note: 'Razlog: ' + GLASS.why + '. Zato se prikazuje obična kiša.' });
    }
    rows.push({ type: 'toggle', name: 'fallfx', label: 'Kiša i snijeg po ikonama', value: S.fallfx ? 'Uključeno' : 'Isključeno', off: !S.fallfx, act: function () {
      S.fallfx = !S.fallfx; store.set('fallfx', S.fallfx); fallSync(); renderSettings();
    } });
    rows.push({ type: 'btn', name: 'wxfx-try', label: 'Isprobaj efekt', value: (WXFX.preview && Date.now() < WXFX.until ? WXFX_NAMES[WXFX.preview] : 'kiša, oluja, snijeg…') + '  ›', act: wxfxTry });
    rows.push({ note: S.wxfxFixed ? 'Efekt "' + WXFX_NAMES[S.wxfxFixed] + '" je uvijek uključen, bez obzira na prognozu. "Prema prognozi" ga vraća na pravo vrijeme.' + (S.lite && S.wxfx === 'anim' ? ' U laganom načinu je statičan.' : '') :
      (WX.place ? 'Kiša, oluja, snijeg, magla, oblaci ili sunce, prema trenutnom vremenu u gradu ' + String(WX.place.name).split(',')[0] + ', preko svake pozadine.' + (S.lite && S.wxfx === 'anim' ? ' U laganom načinu su statični.' : '') : 'Postavi grad (Računi i prognoza) da efekti prate pravo vrijeme, ili odaberi stalni efekt.') });
    rows.push({ h: 'Pozadina' });
    if (S.wall.on) {
      rows.push({ type: 'btn', name: 'wall-pause', label: 'Zadrži trenutnu pozadinu', value: S.wall.paused ? 'Da' : 'Ne', act: wallTogglePause });
      rows.push({ type: 'btn', name: 'wall-next', label: 'Sljedeća pozadina', act: function () { wallNext(true); } });
    }
    rows.push({ type: 'toggle', name: 'wall-on', label: 'Pozadine s interneta', value: S.wall.on ? 'Uključeno' : 'Isključeno', off: !S.wall.on, act: function () {
      S.wall.on = !S.wall.on; wallSave(); wallApply(); renderSettings();
    } });
    if (S.wall.on) {
      rows.push({ type: 'btn', name: 'wall-mins', label: 'Izmjena svakih', value: (S.wall.mins >= 60 ? '1 h' : S.wall.mins + ' min') + '  ›', act: function () {
        S.wall.mins = WALL_MINS[(WALL_MINS.indexOf(S.wall.mins) + 1) % WALL_MINS.length]; wallSave(); renderSettings();
      } });
      rows.push({ type: 'btn', name: 'wall-src', label: 'Izvor slika', value: WALL_SRC[S.wall.src] + '  ›', act: function () {
        S.wall.src = WALL_SRC_ORDER[(WALL_SRC_ORDER.indexOf(S.wall.src) + 1) % WALL_SRC_ORDER.length];
        wallSave(); WALL.shownAt = 0; renderSettings(); wallNext(true);
      } });
      if (S.wall.src === 'live') rows.push({ note: 'Krajolik se crta na TV-u i prati pravo doba dana' + (WX.place ? ' i vrijeme u gradu ' + String(WX.place.name).split(',')[0] : ' (postavi grad pod Računi i prognoza pa prati i vrijeme)') + '.' });
      if (WALL.cur && WALL.cur.title) rows.push({ note: 'Sada: ' + WALL.cur.title + (WALL.cur.credit ? ' · ' + WALL.cur.credit : '') });
      else rows.push({ note: 'Slike su Full HD, koliko Dom može prikazati. Dok su pozadine uključene, snimke iz aplikacija se ne prikazuju.' });
    } else {
      rows.push({ note: 'Fotografije se izmjenjuju u pozadini umjesto snimki iz aplikacija.' });
    }
  }
  // Settings in two levels: quick actions and six groups first, a group's own rows after OK
  var SET_GROUPS = [
    { key: 'theme', name: 'Tema', sum: function () { return L().name; } },
    { key: 'wall', name: 'Pozadine', sum: function () { return (S.wall.on ? WALL_SRC[S.wall.src] : 'Isključeno') + (S.wxfx !== 'off' && WXFX.kind && WXFX.kind !== '-' ? ' · ' + WXFX_NAMES[WXFX.kind] : ''); } },
    { key: 'apps', name: 'Aplikacije', sum: function () {
      var h = S.apps.filter(function (a) { return S.hidden.indexOf(a.key) >= 0; }).length;
      return (S.apps.length - h) + ' prikazano' + (h ? ', ' + h + ' skriveno' : '');
    } },
    { key: 'acct', name: 'Računi i prognoza', sum: function () { return [S.authKey ? 'Stremio' : '', WX.place ? String(WX.place.name || '').split(',')[0] : ''].filter(Boolean).join(', ') || 'Nije postavljeno'; } },
    { key: 'ha', name: 'Pametni dom', sum: function () { return S.ha.on && S.ha.url ? 'Home Assistant' : 'Isključeno'; } },
    { key: 'kids', name: 'Dječji profil', sum: function () { return S.kids.on ? 'Uključen' : (S.kids.apps.length ? S.kids.apps.length + ' aplikacija' : 'Nije postavljen'); } },
    { key: 'stats', name: 'Statistika gledanja', sum: function () { return STATS.day ? 'danas ' + fmtDur(statsSum(STATS.day)) : ''; } },
    { key: 'tune', name: 'Čišćenje i ubrzanje', sum: function () { return S.tune ? TUNE_GROUPS.filter(function (g) { return S.tune[g.key]; }).length + ' od ' + TUNE_GROUPS.length + ' uključeno' : ''; } },
    { key: 'sys', name: 'Sustav', sum: function () { return S.version ? 'verzija ' + S.version : ''; } },
    { key: 'health', name: 'Stanje sustava', parent: 'sys' },
    { key: 'adv', name: 'Napredno', parent: 'sys' }
  ];
  function setGroup(key) { for (var i = 0; i < SET_GROUPS.length; i++) if (SET_GROUPS[i].key === key) return SET_GROUPS[i]; return null; }
  function openGroup(key) {
    SET.only = key; SET.pos = 0; SET.rows = [];
    if (key === 'stats') statsLoad(true);
    if (key === 'health') { HEALTH.v = null; healthLoad(); }
    if (key === 'ha') { SET.haUrl = S.ha.url; SET.haPlay = S.ha.play; SET.haBack = S.ha.back; SET.haToken = ''; }
    renderSettings();
  }
  function leaveGroup() {   // back to the level above, on the row we came from
    var from = SET.only, g = setGroup(from);
    SET.only = (g && g.parent) || ''; SET.rows = [];
    renderSettings();
    SET.focusables.forEach(function (ri, pos) { if (SET.rows[ri].name === 'grp-' + from) SET.pos = pos; });
    settingsFocus(false);
  }
  function settingsRows() {
    if (SET.only === 'run') return runRows();
    var rows = [], g = SET.only;
    if (!g) {
      quickRows(rows);
      rows.push({ h: 'Postavke' });
      SET_GROUPS.forEach(function (grp) {
        if (grp.parent) return;
        var sum = grp.sum();
        rows.push({ type: 'btn', name: 'grp-' + grp.key, label: grp.name, value: (sum ? sum + '  ' : '') + '›', act: function () { openGroup(grp.key); } });
      });
      return rows;
    }
    if (g === 'acct') {
      rows.push({ h: 'Stremio' });
      if (S.authKey) {
        rows.push({ type: 'info', label: 'Prijavljen', value: S.stremioUser || 'da' });
        rows.push({ type: 'btn', label: 'Osvježi "Nastavi gledati"', value: S.cw.length + ' stavki', act: function () { refreshStremio(true).then(function () { toast('Osvježeno'); renderSettings(); }); } });
        rows.push({ type: 'toggle', name: 'notify', label: 'Obavijest o novoj epizodi', value: S.notify ? 'Uključeno' : 'Isključeno', off: !S.notify, act: function () {
          notifySet(!S.notify); renderSettings();
          if (S.notify) toast('Obavijest stiže i dok gledaš drugu aplikaciju (provjera svakih pola sata).');
        } });
        rows.push({ type: 'btn', label: 'Odjavi se', act: function () {
          S.authKey = ''; S.stremioUser = ''; S.cw = []; store.set('authKey', ''); store.set('stremioUser', ''); store.set('cw', []);
          notifySync();
          renderCards(); updateShelf(true); renderSettings();
        } });
      } else {
        rows.push({ note: 'Prijavi se svojim Stremio računom da launcher prikazuje što si zadnje gledao.' });
        rows.push({ type: 'input', name: 'email', label: 'Email', inputType: 'email' });
        rows.push({ type: 'input', name: 'password', label: 'Lozinka', inputType: 'password' });
        rows.push({ type: 'btn', label: SET.busy ? 'Prijavljujem…' : 'Prijavi se', act: doLogin });
      }
      wxRows(rows);
    }
    if (g === 'theme') {
      rows.push({ type: 'btn', name: 'layout', label: 'Izgled početnog zaslona', value: L().name + '  ›', act: function () {
        S.layout = LAYOUT_ORDER[(LAYOUT_ORDER.indexOf(S.layout) + 1) % LAYOUT_ORDER.length];
        store.set('layout', S.layout);
        applyLayout();
        renderSettings();
      } });
      rows.push({ type: 'btn', name: 'saver', label: 'Čuvar zaslona', value: (S.saverMins ? 'nakon ' + S.saverMins + ' min' : 'Isključen') + '  ›', act: function () {
        var steps = [0, 2, 5, 10];
        S.saverMins = steps[(steps.indexOf(S.saverMins) + 1) % steps.length];
        store.set('saverMins', S.saverMins); saverSync(); renderSettings();
      } });
      rows.push({ type: 'toggle', name: 'accent', label: 'Boja iz pozadine', value: S.accent ? 'Uključeno' : 'Isključeno', off: !S.accent, act: function () {
        S.accent = !S.accent; store.set('accent', S.accent); themeApply(); renderSettings();
      } });
      rows.push({ type: 'btn', name: 'surface', label: 'Plohe', value: SURFACES[S.surface] + '  ›', act: function () {
        S.surface = SURFACE_ORDER[(SURFACE_ORDER.indexOf(S.surface) + 1) % SURFACE_ORDER.length]; store.set('surface', S.surface); themeApply(); renderSettings();
      } });
      rows.push({ type: 'toggle', name: 'kenburns', label: 'Pozadina se polako pomiče', value: S.kenburns ? 'Uključeno' : 'Isključeno', off: !S.kenburns, act: function () {
        S.kenburns = !S.kenburns; store.set('kenburns', S.kenburns); themeApply(); renderSettings();
      } });
      rows.push({ type: 'toggle', name: 'lite', label: 'Lagani način', value: S.lite ? 'Uključeno' : 'Isključeno', off: !S.lite, act: function () {
        S.lite = !S.lite; store.set('lite', S.lite); themeApply(); renderSettings();
      } });
      if (S.lite) rows.push({ note: 'Bez zamućivanja, sjaja i naginjanja ikona, pomicanja pozadine i snijega: manje posla za TV.' });
      rows.push({ type: 'toggle', name: 'season', label: 'Snijeg u prosincu', value: S.season ? 'Uključeno' : 'Isključeno', off: !S.season, act: function () {
        S.season = !S.season; store.set('season', S.season); themeApply(); renderSettings();
        if (S.season && !snowSeason()) toast('Snijeg pada od 1. prosinca do Sveta tri kralja.');
      } });
      var AO = { 'false': 'Ručno', uses: 'Najčešće korištene', time: 'Po dobu dana' };
      rows.push({ type: 'btn', name: 'autoorder', label: 'Redoslijed aplikacija', value: AO[String(S.autoOrder || false)] + '  ›', act: function () {
        S.autoOrder = S.autoOrder === false || !S.autoOrder ? 'uses' : (S.autoOrder === 'uses' ? 'time' : false);
        store.set('autoOrder', S.autoOrder);
        buildList(); renderGrid(); renderSettings();
      } });
      if (S.autoOrder === 'time') rows.push({ note: 'Naprijed su aplikacije koje najčešće otvaraš u ovo doba dana (jutro, dan, večer, noć).' });
      rows.push({ type: 'toggle', name: 'oled', label: 'Zaštita OLED ekrana', value: S.oled ? 'Uključeno' : 'Isključeno', off: !S.oled, act: function () {
        S.oled = !S.oled; store.set('oled', S.oled); oledShift(); undim(); renderSettings();
      } });
      rows.push({ note: 'Slika se svake 3 minute neprimjetno pomakne za par piksela, a nakon 4 minute bez daljinskog Dom se zatamni.' });
      rows.push({ type: 'btn', name: 'night', label: 'Noćni način', value: NIGHT_NAMES[S.night] + '  ›', act: function () {
        S.night = NIGHT_ORDER[(NIGHT_ORDER.indexOf(S.night) + 1) % NIGHT_ORDER.length]; store.set('night', S.night); nightApply(); renderSettings();
      } });
      rows.push({ type: 'toggle', name: 'nightsleep', label: 'Tajmer kad nešto pokreneš kasno', value: S.nightSleep ? 'Uključeno' : 'Isključeno', off: !S.nightSleep, act: function () {
        S.nightSleep = !S.nightSleep; store.set('nightSleep', S.nightSleep); renderSettings();
      } });
      if (S.nightSleep) rows.push({ note: 'Između 22 i 4 h pokretanje aplikacije uključi tajmer za spavanje od 90 min (ako već nije uključen).' });
      rows.push({ type: 'toggle', name: 'crt', label: 'Gašenje kao na starom TV-u', value: S.crt ? 'Uključeno' : 'Isključeno', off: !S.crt, act: function () {
        S.crt = !S.crt; store.set('crt', S.crt); renderSettings();
      } });
    }
    if (g === 'wall') wallRows(rows);
    if (g === 'apps') {
      rows.push({ type: 'btn', name: 'console', label: 'Kad se upali konzola', value: CONSOLE_MODES[CONSOLE.mode] + '  ›', act: function () {
        CONSOLE.mode = CONSOLE_ORDER[(CONSOLE_ORDER.indexOf(CONSOLE.mode) + 1) % CONSOLE_ORDER.length];
        store.set('consoleMode', CONSOLE.mode); consoleSync(); renderSettings();
      } });
      rows.push({ note: 'Dok je Dom na ekranu i upali se PlayStation, Xbox ili Switch na HDMI-ju, Dom pita ili odmah prebaci na njega.' });
      rows.push({ note: 'Tipke 1 do 9 na daljinskom odmah pokreću prvih devet aplikacija. Zelena tipka otvara Postavke.' });
      rows.push({ h: 'Prikaz' });
      rows.push({ note: 'Dugi pritisak na OK na ikoni pokreće premještanje. Ovdje možeš sakriti aplikacije.' });
      if (S.stubs && S.stubs.length) rows.push({ note: 'Ne prikazuju se ikone koje LG preporučuje, a aplikacija nije instalirana (samo vode u trgovinu): ' + S.stubs.join(', ') + '.' });
      S.apps.forEach(function (a) {
        var hidden = S.hidden.indexOf(a.key) >= 0;
        rows.push({ type: 'toggle', app: a, label: a.title, value: hidden ? 'Skriveno' : 'Prikazano', off: hidden, act: function () {
          var i = S.hidden.indexOf(a.key);
          if (i >= 0) S.hidden.splice(i, 1); else S.hidden.push(a.key);
          store.set('hidden', S.hidden);
          buildList(); renderGrid(); renderSettings();
        } });
      });
    }
    if (g === 'ha') {
      rows.push({ note: 'Dom može pozvati scenu, skriptu ili automatizaciju u Home Assistantu kad pokreneš nešto za gledanje i kad se vratiš u Dom.' });
      rows.push({ type: 'toggle', name: 'ha-on', label: 'Home Assistant', value: S.ha.on ? 'Uključeno' : 'Isključeno', off: !S.ha.on, act: function () {
        haSave({ on: !S.ha.on }); renderSettings();
      } });
      rows.push({ type: 'input', name: 'haUrl', label: 'Adresa (npr. http://192.168.1.10:8123)', inputType: 'url' });
      rows.push({ type: 'input', name: 'haToken', label: S.ha.token ? 'Token je spremljen (upiši novi za promjenu)' : 'Long-lived access token', inputType: 'password' });
      rows.push({ type: 'input', name: 'haPlay', label: 'Kad pokreneš (npr. scene.kino)', inputType: 'text' });
      rows.push({ type: 'input', name: 'haBack', label: 'Kad se vratiš (npr. scene.dnevni)', inputType: 'text' });
      rows.push({ type: 'btn', name: 'ha-save', label: 'Spremi', act: function () {
        haSave({ url: SET.haUrl || '', play: SET.haPlay || '', back: SET.haBack || '' });
        if (SET.haToken) { haSave({ token: SET.haToken }); SET.haToken = ''; }
        toast('Spremljeno'); renderSettings();
      } });
      if (S.ha.url && S.ha.token) rows.push({ type: 'btn', name: 'ha-test', label: 'Isprobaj scenu za pokretanje', act: function () {
        var was = S.ha.on; S.ha.on = true; haCall(S.ha.play, 'test'); S.ha.on = was; toast('Poslano');
      } });
    }
    if (g === 'kids') {
      var left = kidsLeft();
      rows.push({ note: 'Dok je dječji profil uključen, vide se samo odabrane aplikacije, bez "Nastavi gledati". Isključuje se PIN-om iz brzog izbornika (crvena tipka).' });
      rows.push({ type: 'toggle', name: 'kids-on', label: 'Dječji profil', value: S.kids.on ? 'Uključen' : 'Isključen', off: !S.kids.on, act: kidsToggle });
      rows.push({ type: 'btn', name: 'kids-limit', label: 'Dnevno ograničenje', value: (S.kids.limit ? fmtDur(S.kids.limit * 60) : 'Bez ograničenja') + '  ›', act: function () {
        S.kids.limit = KIDS_LIMITS[(KIDS_LIMITS.indexOf(S.kids.limit) + 1) % KIDS_LIMITS.length]; kidsSave(); renderSettings();
      } });
      if (S.kids.limit) {
        rows.push({ type: 'info', label: 'Danas iskorišteno', value: fmtDur(kidsToday().s) + (left !== Infinity ? ' · preostalo ' + fmtDur(left) : '') });
        rows.push({ type: 'btn', name: 'kids-more', label: 'Dodaj 30 min za danas', act: function () { kidsToday().s -= 1800; kidsSave(); renderSettings(); } });
      }
      rows.push({ h: 'Aplikacije za dijete' });
      S.apps.forEach(function (a) {
        var on = S.kids.apps.indexOf(a.key) >= 0;
        rows.push({ type: 'toggle', app: a, label: a.title, value: on ? 'Dozvoljeno' : '—', off: !on, act: function () {
          var i = S.kids.apps.indexOf(a.key);
          if (i >= 0) S.kids.apps.splice(i, 1); else S.kids.apps.push(a.key);
          kidsSave(); if (S.kids.on) { buildList(); renderGrid(); }
          renderSettings();
        } });
      });
    }
    if (g === 'stats') statsRows(rows);
    if (g === 'health') healthRows(rows);
    if (g === 'tune') {
      if (!S.tune) {
        rows.push({ note: S.tuneMissing ? 'Nije instalirano. Ponovi instalaciju Doma pa otvori Postavke opet.' : 'Učitavam…' });
      } else {
        rows.push({ note: 'Slobodno memorije: ' + S.tune.mem + ' MB' + (S.tune.stopped ? ' · ugašeno servisa: ' + S.tune.stopped : '') +
          '. Ništa se ne briše: isključivanjem prekidača ili restartom TV-a sve se vraća.' +
          (S.tune.safe ? ' TV se dvaput zaredom ubrzo restartao pa je čišćenje pauzirano; uključi neki prekidač da ga vratiš.' : '') });
        var AC = [0, 30, 60, 180];
        rows.push({ type: 'btn', name: 'autoclose', label: 'Zatvaraj zaboravljene aplikacije', value: (S.autoClose ? 'nakon ' + fmtDur(S.autoClose * 60) : 'Nikad') + '  ›', act: function () {
          S.autoClose = AC[(AC.indexOf(S.autoClose) + 1) % AC.length]; store.set('autoClose', S.autoClose); autoCloseSync(); renderSettings();
        } });
        if (S.autoClose) rows.push({ note: 'Aplikaciju koja toliko dugo nije bila na ekranu pomoćnik zatvori, ali samo dok je Dom na ekranu, nikad dok nešto gledaš ili igraš. Sistemske aplikacije, Dom i Stremio ostaju.' });
        TUNE_GROUPS.forEach(function (g) {
          var on = !!S.tune[g.key], busy = S.tuneBusy === g.key;
          rows.push({ type: 'toggle', name: 'tune-' + g.key, label: g.label, value: busy ? '…' : (on ? 'Uključeno' : 'Isključeno'), off: !on, act: function () {
            if (S.tuneBusy) return;
            if (!on && g.warn) toast(g.warn);
            tuneSet(g.key, !on);
          } });
        });
      }
    }
    if (g === 'sys') {
      rows.push({ type: 'btn', name: 'update', label: 'Nadogradi Dom', value: S.version ? 'verzija ' + S.version : '', act: domUpdate });
      rows.push({ type: 'btn', name: 'grp-health', label: 'Stanje sustava', value: '›', act: function () { openGroup('health'); } });
      rows.push({ type: 'toggle', name: 'pin', label: 'PIN za Postavke', value: S.pin ? 'Uključen' : 'Isključen', off: !S.pin, act: function () {
        if (S.pin) { S.pin = ''; store.set('pin', ''); toast('PIN je uklonjen'); renderSettings(); return; }
        pinAsk('Novi PIN (4 znamenke)', function (a) {
          pinAsk('Ponovi PIN', function (b) {
            if (a !== b) return false;
            S.pin = a; store.set('pin', a); pinClose(); toast('PIN je postavljen'); renderSettings(); return true;
          });
          return true;
        });
      } });
      rows.push({ type: 'btn', name: 'backup', label: 'Spremi sigurnosnu kopiju', act: domBackup });
      rows.push({ type: 'btn', name: 'restore', label: 'Vrati iz sigurnosne kopije', act: domRestore });
      rows.push({ type: 'btn', name: 'domOnOff', label: 'Dom kao početni zaslon', value: S.disabled ? 'Isključeno' : 'Uključeno', act: function () {
        var off = !S.disabled;
        var done = function () {
          S.disabled = off;
          toast(off ? 'Dom je isključen: Home tipka otvara LG Home. Dom ostaje u popisu aplikacija.' : 'Dom je ponovno početni zaslon');
          renderSettings();
        };
        if (DEMO) done(); else exec('/home/root/dom-ctl.sh ' + (off ? 'off' : 'on'), 20000).then(done, function () { toast('Nije uspjelo — ponovi instalaciju'); });
      } });
      rows.push({ type: 'btn', label: 'Otvori originalni LG Home', act: function () {
        closeSettings();
        if (DEMO) { toast('Pokrećem: LG Home'); return; }
        // stay dark underneath: LG Home is a see-through overlay
        stage.classList.remove('instant'); stage.classList.add('leaving'); stage.classList.add('out');
        exec('/home/root/dom-ctl.sh lghome', 20000).catch(function () { fadeIn(true); toast('Ne mogu otvoriti LG Home'); });
      } });
      rows.push({ type: 'btn', name: 'grp-adv', label: 'Napredno', value: '›', act: function () { openGroup('adv'); } });
    }
    if (g === 'adv') {
      rows.push({ type: 'btn', name: 'crt-test', label: 'Isprobaj efekt gašenja', act: function () { closeSettings(); setTimeout(function () { crtOff(true); }, 350); } });
      rows.push({ type: 'btn', label: 'Poništi redoslijed aplikacija', act: function () {
        S.order = []; store.set('order', []); buildList(); renderGrid(); toast('Redoslijed poništen'); renderSettings();
      } });
      rows.push({ type: 'btn', label: 'Obriši snimke pozadina', act: function () {
        var done = function () { S.apps.forEach(function (a) { a.shot = ''; }); reloadApps().then(function () { updateShelf(true); toast('Snimke obrisane'); }); };
        if (DEMO) done(); else exec('rm -f /home/root/dom-shots/*').then(done, done);
      } });
      rows.push({ type: 'btn', label: 'Ponovno učitaj aplikacije', act: function () { reloadApps().then(function () { toast('Učitano'); renderSettings(); }); } });
    }
    // a group with one section needs no heading under its own title
    if (rows[0] && rows[0].h && rows.filter(function (r) { return r.h; }).length === 1) rows.shift();
    return rows;
  }
  function settingsTitle() { var g = setGroup(SET.only); return SET.only === 'run' ? 'Brzi izbornik' : (g ? g.name : 'Postavke'); }
  function renderSettings() {
    var rowId = function (r) { return r ? (r.app ? 'app:' + r.app.key : (r.name ? 'in:' + r.name : '')) : ''; };
    var prevName = rowId(SET.rows[(SET.focusables || [])[SET.pos]]);
    SET.rows = settingsRows();
    var grp = setGroup(SET.only), up = grp ? (grp.parent ? setGroup(grp.parent).name : 'Postavke') : '';
    $('#settings h1').textContent = settingsTitle();
    $('#settings-crumb').textContent = up ? '‹ ' + up : '';
    $('.settings-foot').textContent = up ? 'Natrag vraća na ' + (grp.parent ? setGroup(grp.parent).name : 'Postavke') : 'Natrag za zatvaranje';
    var html = '<div id="settings-scroll">';
    var focusables = [];
    SET.rows.forEach(function (r, i) {
      if (r.h) { html += '<div class="s-h">' + esc(r.h) + '</div>'; return; }
      if (r.note) { html += '<div class="s-note">' + esc(r.note) + '</div>'; return; }
      focusables.push(i);
      if (r.type === 'input') {
        html += '<div class="s-row s-input" data-i="' + i + '"><input type="' + r.inputType + '" placeholder="' + esc(r.label) +
          '" value="' + esc(SET[r.name]) + '" data-name="' + r.name + '"></div>';
      } else {
        var ic = r.icon || (r.app && r.app.icon), icon = ic ? '<img src="' + esc(ic) + '" alt="">' : '';
        html += '<div class="s-row' + (r.off ? ' off' : '') + '" data-i="' + i + '"><div class="s-left">' + icon + '<span>' + esc(r.label) +
          '</span></div>' + (r.value ? '<div class="s-val">' + esc(r.value) + '</div>' : '') + '</div>';
      }
    });
    html += '</div>';
    $('#settings-body').innerHTML = html;
    SET.focusables = focusables;
    // keep focus on the same row if possible
    if (prevName) focusables.forEach(function (ri, p) { if (rowId(SET.rows[ri]) === prevName) SET.pos = p; });
    SET.pos = Math.max(0, Math.min(SET.pos || 0, focusables.length - 1));
    var inputs = document.querySelectorAll('#settings-body input');
    for (var j = 0; j < inputs.length; j++) {
      inputs[j].addEventListener('input', function (ev) { SET[ev.target.dataset.name] = ev.target.value; });
    }
    var rowsEl = document.querySelectorAll('#settings-body .s-row');
    for (var m = 0; m < rowsEl.length; m++) {
      (function (el, p) {
        el.addEventListener('mouseenter', function () { if (!pointerMoved()) return; SET.pos = p; settingsFocus(false); });
        el.addEventListener('click', function () { SET.pos = p; settingsFocus(false); settingsOk(); });
      })(rowsEl[m], m);
    }
    settingsFocus(false);
  }
  function settingsFocus(enterInput) {
    var els = document.querySelectorAll('#settings-body .s-row');
    for (var i = 0; i < els.length; i++) els[i].classList.toggle('focus', i === SET.pos);
    var el = els[SET.pos];
    if (!el) return;
    // scroll
    var body = $('#settings-body'), scroll = $('#settings-scroll');
    var top = el.offsetTop, h = body.clientHeight;
    var cur = -(parseFloat((scroll.style.transform || '').replace(/[^-\d.]/g, '')) || 0);
    if (top - 80 < cur) cur = Math.max(0, top - 80);
    else if (top + el.offsetHeight + 40 > cur + h) cur = top + el.offsetHeight + 40 - h;
    scroll.style.transform = 'translateY(' + (-cur) + 'px)';
    var input = el.querySelector('input');
    if (input && enterInput) input.focus();
    else if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
  }
  function settingsOk() {
    var r = SET.rows[SET.focusables[SET.pos]];
    if (!r) return;
    if (r.type === 'input') settingsFocus(true);
    else if (r.act) r.act();
  }
  function settingsKey(e) {
    var k = e.keyCode;
    var inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
    if (inInput && k !== KEY.UP && k !== KEY.DOWN && k !== KEY.BACK && k !== KEY.OK) return; // let the keyboard type
    if (k === KEY.UP) { if (SET.pos > 0) { SET.pos--; settingsFocus(false); } }
    else if (k === KEY.DOWN) { if (SET.pos < SET.focusables.length - 1) { SET.pos++; settingsFocus(false); } }
    else if (k === KEY.OK) {
      if (inInput) { document.activeElement.blur(); if (SET.pos < SET.focusables.length - 1) SET.pos++; settingsFocus(false); }
      else settingsOk();
    } else if (k === KEY.BACK || k === KEY.ESC || (k === KEY.BKSP && !inInput)) {
      if (inInput) document.activeElement.blur(); else if (setGroup(SET.only)) leaveGroup(); else closeSettings();
    } else return;
    e.preventDefault();
  }
  function doLogin() {
    if (SET.busy) return;
    if (!SET.email || !SET.password) { toast('Upiši email i lozinku'); return; }
    SET.busy = true; renderSettings();
    stremioLogin(SET.email, SET.password).then(function () {
      SET.busy = false; SET.password = ''; SET.pos = 0;
      notifySync();
      toast('Prijavljen u Stremio');
      renderSettings(); renderCards(); updateShelf(true);
    }).catch(function (e) {
      SET.busy = false; toast(e.message || 'Prijava nije uspjela'); renderSettings();
    });
  }
  function openSettings(unlocked) {
    if (S.pin && unlocked !== true) {
      pinAsk('Upiši PIN', function (code) { if (code === S.pin) { pinClose(); openSettings(true); return true; } return false; });
      return;
    }
    S.zone = 'settings';
    SET.only = ''; SET.pos = 0; SET.rows = [];
    loadTune();
    runLoad();
    renderSettings();
    $('#settings').classList.remove('hidden');
    applyFocus();
  }
  function closeSettings() {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('#settings').classList.add('hidden');
    SET.only = '';
    S.zone = 'grid';
    applyFocus();
    updateShelf(true);
  }

  /* ================= misc ================= */
  var toastTimer;
  function toast(msg, ms) {
    var t = $('#toast');
    t.classList.remove('offer');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(toastHide, ms || 2800);
  }
  function toastHide() { clearTimeout(toastTimer); $('#toast').classList.remove('on'); setTimeout(function () { if (!$('#toast').classList.contains('on')) $('#toast').classList.remove('offer'); }, 300); }
  function tickClock() {
    // never stay collapsed: if the TV did not go off after all, or is coming back, show the picture again
    if (crtAt && Date.now() - crtAt > 6000) crtRestore();
    var d = new Date();
    $('#clock').textContent = d.toLocaleTimeString('hr-HR', { hour: '2-digit', minute: '2-digit' });
    depthClockDraw();
    var ds = d.toLocaleDateString('hr-HR', { weekday: 'long', day: 'numeric', month: 'long' }).toLowerCase();
    $('#date').textContent = ds.charAt(0).toUpperCase() + ds.slice(1);
    var h = d.getHours();
    $('#greet').textContent = h >= 5 && h < 12 ? 'Dobro jutro' : (h >= 12 && h < 18 ? 'Dobar dan' : 'Dobra večer');
    nightApply();
  }
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = 'translate(' + ((window.innerWidth - 1920 * s) / 2 + SHIFT.x) + 'px,' + ((window.innerHeight - 1080 * s) / 2 + SHIFT.y) + 'px) scale(' + s + ')';
  }
  var reloading = null;
  function reloadApps() {
    if (reloading) return reloading;   // relaunch + visibility events arrive together
    reloading = loadApps().then(function (apps) {
      reloading = null;
      S.apps = apps;
      if (!DEMO) store.set('appsCache', apps);
      if (S.moving) return;            // don't reshuffle under the user's hands
      var cur = S.list[S.idx] && S.list[S.idx].key;
      buildList();
      for (var i = 0; i < S.list.length; i++) if (S.list[i].key === cur) S.idx = i;
      if (tileSig(S.list) !== gridSig) renderGrid(); else applyFocus();
      updateShelf();
      widgetsRender();   // app names in the dashboard
    }).catch(function (e) {
      reloading = null;
      if (!S.apps.length) toast('Ne mogu učitati aplikacije: ' + e.message);
    });
    return reloading;
  }
  // handlesRelaunch=true: the TV only brings us to the front after activate()
  function bringToFront() {
    try {
      if (window.webOSSystem && window.webOSSystem.activate) window.webOSSystem.activate();
      else if (window.PalmSystem && window.PalmSystem.activate) window.PalmSystem.activate();
    } catch (e) {}
  }
  // returning from an app: start black and fade in, so the hand-over reads as a transition
  var lastFade = 0;
  function fadeOutNow() { stage.classList.add('instant'); stage.classList.add('out'); }
  // Going to an app: fade to black while we are still on screen, so black is the
  // last frame the TV keeps of us (otherwise the old screen flashes on return).
  function leaving() {
    stage.classList.remove('instant');
    stage.classList.add('leaving'); stage.classList.add('out');
    // the app never covered us (failed, or it's an overlay): come back
    setTimeout(function () { if (!document.hidden && stage.classList.contains('leaving')) fadeIn(true); }, 4000);
  }
  function fadeIn(force) {
    if (!force && Date.now() - lastFade < 800) return;
    lastFade = Date.now();
    stage.classList.remove('leaving');
    fadeOutNow();
    void stage.offsetWidth;
    var go = function () { stage.classList.remove('instant'); void stage.offsetWidth; stage.classList.remove('out'); };
    if (window.requestAnimationFrame) requestAnimationFrame(go); else go();
    setTimeout(go, 150);   // in case no frame is produced
  }
  // Do the heavy refreshing after the fade, so the animation isn't competing with it.
  var refreshTimer;
  function refreshSoon() {
    clearTimeout(refreshTimer);
    var t0 = Date.now();
    refreshTimer = setTimeout(function go() {
      // the remote is being used: later (at most 8 s), so the first moves after coming back stay smooth
      if (Date.now() - lastInput < 1500 && Date.now() - t0 < 8000) { refreshTimer = setTimeout(go, 700); return; }
      widgetsRefresh();
      if (!DEMO) exec('rm -f /tmp/dom-allow-home; [ -f /var/lib/webosbrew/init.d/06-dom-blank-home ] && [ -x /home/root/dom-blank-home.sh ] && /home/root/dom-blank-home.sh on').catch(function () {});
      reloadApps();
      refreshStremio(false);
      refreshAppContents(false);
    }, 1050);
  }
  var wasAway = false;
  function onShow() {
    bringToFront();
    var back = wasAway || stage.classList.contains('out');
    wasAway = false;
    kidsBack();
    if (back) haCall(S.ha.back, 'back');
    saverOff();
    pinResetCheck();
    if (S.zone === 'pin') pinClose();
    if (S.zone === 'settings') closeSettings();
    if (S.autoOrder) {   // what was just used may have moved up
      var curKey = S.list[S.idx] && S.list[S.idx].key, before = tileSig(S.list);
      buildList();
      if (tileSig(S.list) !== before) { S.list.forEach(function (a, i) { if (a.key === curKey) S.idx = i; }); renderGrid(); }
    }
    if (S.moving) endMove();
    S.zone = 'grid';
    // coming back from an app: stay on its tile (nothing jumps during the fade);
    // Home pressed while already here: go to the first tile
    if (back) applyFocus(); else setIdx(0);
    fadeIn();
    refreshSoon();
  }

  /* ================= demo data (browser preview) ================= */
  function demoApps() {
    var list = [
      ['Stremio', '#5b3fd6'], ['Netflix', '#b20710'], ['YouTube', '#d40000'], ['Disney+', '#0b2a6b'], ['Max', '#2b2bdb'],
      ['Prime Video', '#0f79af'], ['Spotify', '#1a9f4a'], ['Jellyfin', '#6b3fa0'], ['Live TV', '#3a3a3c'], ['HDMI 1', '#48484a'],
      ['Twitch', '#6441a5'], ['Apple TV', '#1c1c1e'], ['Plex', '#c98a00'], ['Web preglednik', '#2a6fdb']
    ];
    return list.map(function (x, i) { return { key: 'demo' + i, id: 'demo.' + i, title: x[0], icon: '', color: x[1], bg: '', params: {} }; });
  }
  function demoCW() {
    return [
      { id: 'tt11280740', type: 'series', name: 'Severance', videoId: 'tt11280740:2:7', season: 2, episode: 7, offset: 1560000, duration: 3120000 },
      { id: 'tt14452776', type: 'series', name: 'The Bear', videoId: 'tt14452776:3:4', season: 3, episode: 4, offset: 600000, duration: 1800000 },
      { id: 'tt15239678', type: 'movie', name: 'Dune: Part Two', videoId: 'tt15239678', season: 0, episode: 0, offset: 5400000, duration: 9960000 },
      { id: 'tt2788316', type: 'series', name: 'Shōgun', videoId: 'tt2788316:1:9', season: 1, episode: 9, offset: 300000, duration: 3500000 },
      { id: 'tt0903747', type: 'series', name: 'Breaking Bad', videoId: 'tt0903747:5:14', season: 5, episode: 14, offset: 2400000, duration: 2820000 }
    ].map(function (x) {
      var item = mapItemFromDemo(x);
      return item;
    });
  }
  function mapItemFromDemo(x) {
    return mapItem({ _id: x.id, type: x.type, name: x.name, poster: '', state: { video_id: x.videoId, timeOffset: x.offset, duration: x.duration } });
  }

  /* ================= boot ================= */
  window.addEventListener('resize', fit);
  document.addEventListener('webOSRelaunch', function (e) {
    // the home guard pokes us with this the moment the power key is pressed
    var d = (e && e.detail) || {};
    if (d.dom === 'poweroff') { crtOff(false); return; }
    crtRestore();
    if (d.dom === 'console') {   // a console came on while Dom is on screen: nothing else changes
      if (document.hidden) onShow();
      if (CONSOLE.mode === 'auto') launch({ id: String(d.appId || ''), title: shownName(String(d.label || '')), params: {} }); else consoleOffer(d);
      return;
    }
    onShow();
    if (d.dom === 'recents' && !(S.zone === 'settings' && SET.only === 'run')) openRun();
    if (d.dom === 'kidslimit') toast('Vrijeme za gledanje je isteklo za danas.', 6000);
  });
  // while an app or a game is on screen the big weather layers are dropped (their memory goes to the app, so
  // the TV is less likely to close Dom to make room, which makes the next Home a slow fresh start); they come
  // back just after the fade-in
  var awayTimer = 0;
  document.addEventListener('visibilitychange', function () {
    okHeld = false; clearTimeout(okTimer); clearTimeout(awayTimer);
    if (document.hidden) { wasAway = true; saverOff(); fadeOutNow(); stage.classList.add('away'); }
    else { crtRestore(); fadeIn(); refreshSoon(); wallTick(); wxRender(); wxRefresh(false); awayTimer = setTimeout(function () { stage.classList.remove('away'); }, 700); }
  });
  fit();
  applyLayout();
  wallApply();
  wxRender(); wxRefresh(false);
  watchPower();
  saverSync();
  pinResetCheck();
  // holding Back makes the system close the app in front; the home guard then starts Dom again with this note
  try { if (JSON.parse((window.PalmSystem && window.PalmSystem.launchParams) || '{}').dom === 'recents') setTimeout(openRun, 300); } catch (e) {}
  (function () {   // own version, for "Nadogradi Dom" (XHR: fetch does not read local files)
    try {
      var x = new XMLHttpRequest();
      x.open('GET', 'appinfo.json');
      x.onload = function () { try { S.version = JSON.parse(x.responseText).version || ''; } catch (e) {} };
      x.onerror = function () {};
      x.send();
    } catch (e) {}
  })();
  fadeIn();
  if (!DEMO) {
    var bootMs = Math.round(Date.now() - ((window.performance && performance.timing && performance.timing.navigationStart) || Date.now()));
    exec('echo "$(date \'+%F %T\') dom: started from scratch (not kept by the TV), on screen after ' + (bootMs / 1000).toFixed(1) + ' s" >> /home/root/dom-why.log').catch(function () {});
  }
  tickClock();
  setInterval(tickClock, 10000);
  oledShift();
  if (!DEMO) {
    consoleSync(); notifySync(); autoCloseSync();
    // tell an update in progress that this version starts; and say so if the last update was undone
    exec('date +%s > /tmp/dom-alive; [ -f /home/root/dom-rolled-back ] && echo "ROLLED $(cat /home/root/dom-rolled-back)" && rm -f /home/root/dom-rolled-back; ' +
         'if [ -f /tmp/dom-update.log ]; then grep "^!!" /tmp/dom-update.log | head -1 | sed "s/^/FAIL /"; mv -f /tmp/dom-update.log /tmp/dom-update.log.old; fi').then(function (out) {
      var rb = /^ROLLED (.*)$/m.exec(out || ''), fl = /^FAIL !!\s*(.*)$/m.exec(out || '');
      if (rb) toast('Nova verzija se nije pokrenula, vraćena je prethodna (' + rb[1].trim() + ').', 7000);
      else if (fl) toast('Nadogradnja nije uspjela: ' + fl[1].trim() + ' (zapis: /tmp/dom-update.log.old)', 8000);
    }, function () {});
  }
  preloadCW(S.cw);
  preloadCW([].concat.apply([], Object.keys(S.appRows).map(function (k) { return S.appRows[k]; })));
  // show the last known apps immediately; the fresh list replaces them if anything changed
  var cachedApps = DEMO ? null : store.get('appsCache', null);
  if (cachedApps && cachedApps.length) { S.apps = cachedApps; buildList(); renderGrid(); drawShelf(); }
  reloadApps().then(function () { refreshStremio(true); refreshAppContents(true); });
  setInterval(function () { if (!document.hidden) { refreshStremio(false); refreshAppContents(false); } }, 5 * 60 * 1000);
})();
