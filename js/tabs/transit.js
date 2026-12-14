/**
 * Tab "transit" (대중 교통 / Transit): the content under the tab bar of the Figma screen "transport KOR" (frame 1:30391, the weather-mode variants are the same
 * layout), top to bottom:
 *
 *   bus card 42 (express, red)      + the "More" row     the card: badge, title, three chips (temperature, traffic, ETA) and the progress strip
 *   bus card 85 (village, green)    + the "More" row     the row opens into the statistics block (216 px high)
 *   bus card 101 (regular, blue)    + the "More" row
 *   notice bar                                           opens into the fleet panel (429 px high)
 *   metro line 1, 2, 3                                   a timeline per line; the card opens into four tiles (414 px high)
 *
 * The content comes from AION.data.transit (buses 42, 85, 101 and the fleet figures) and AION.data.metro (lines 1 to 3), simulated by the pure model
 * AION.transitModel and labelled with the "Demo" tag. The strips and timelines run one lap again and again (Figma: AFTER_DELAY 0.8 s, then SMART_ANIMATE
 * ease-out through five stops); the loop only runs while this tab is shown. In QA mode (frozen clock) nothing moves by itself: the tab draws on every
 * clock tick (__AION.tick(ms) moves the loop), outside QA mode a shared animation-frame loop draws while the tab is shown.
 * What is a PROPOSAL (not in Figma): the "Demo" tag and its place after the last card, the label of the first "More" pill (blank in Figma), the simulation
 * itself (see js/data/transit-model.js), "Free" for a light metro load, the colours of the delay value for on time and late.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var M = A.transitModel;

  function api(el) { return el && el.trApi ? el.trApi : null; }

  A.tabs.register({
    id: 'transit',
    order: 1,
    labelKey: 'tab.transit',

    mount: function (root, ctx) {
      var busData = ctx.data.transit;
      var metroData = ctx.data.metro;
      var lastBus = null;
      var lastMetro = null;
      var shown = false;
      var stopLoop = null;
      var cards = {};
      var rows = {};
      var metros = {};

      M.BUS_IDS.forEach(function (id) {
        cards[id] = ctx.ui.build('tr.routeCard', { bus: id });
        rows[id] = ctx.ui.build('tr.morePill', { bus: id });
      });
      var notice = ctx.ui.build('tr.noticeBar', {});
      M.LINE_IDS.forEach(function (id) { metros[id] = ctx.ui.build('tr.metroCard', { line: id }); });
      var demo = ctx.ui.build('tr.demoTag', {});

      var view = h('div', { class: 'tr-root', qa: 'transit.root', data: { source: 'simulation' } },
        M.BUS_IDS.map(function (id) { return [cards[id], rows[id]]; }),
        notice,
        M.LINE_IDS.map(function (id) { return metros[id]; }),
        demo);
      root.appendChild(view);

      // ---- drawing ------------------------------------------------------------------------------------------------------------------
      function renderBus(snap) {
        if (!snap) return;
        lastBus = snap;
        var sky = A.tr.sky();
        snap.buses.forEach(function (b) {
          var c = api(cards[b.id]);
          if (c) c.update(b, sky);
          var r = api(rows[b.id]);
          if (r) r.update(b);
        });
        var n = api(notice);
        if (n) n.update(snap.fleet);
        if (view.getAttribute('data-epoch') !== String(snap.epoch)) view.setAttribute('data-epoch', String(snap.epoch));
      }

      function renderMetro(snap) {
        if (!snap) return;
        lastMetro = snap;
        snap.lines.forEach(function (l) {
          var m = api(metros[l.id]);
          if (m) m.update(l);
        });
      }

      function busState(id) {
        if (!lastBus) return null;
        for (var i = 0; i < lastBus.buses.length; i++) if (lastBus.buses[i].id === id) return lastBus.buses[i];
        return null;
      }

      function lineState(id) {
        if (!lastMetro) return null;
        for (var i = 0; i < lastMetro.lines.length; i++) if (lastMetro.lines[i].id === id) return lastMetro.lines[i];
        return null;
      }

      // the first draw: the same numbers the providers hand out later (loop time 0 = the Figma comps)
      renderBus(busData.get());
      renderMetro(metroData.get());

      var offBus = busData.subscribe(renderBus);
      var offMetro = metroData.subscribe(renderMetro);

      /** Outside QA mode the strips and timelines are drawn every animation frame while the tab is shown (the providers only notify once a second). */
      function frame() {
        if (!shown || A.clock.isFrozen()) return;
        renderBus(busData.get());
        renderMetro(metroData.get());
      }

      function renderSky() {
        if (lastBus) renderBus(lastBus);
      }
      var offWx = ctx.store.on('wx', renderSky);
      var offPart = ctx.store.on('daypart', renderSky);

      // the session reset (idle mode, presenter "reset") closes everything again and the next visitor sees the strips at the first stop
      function closeAll() {
        M.BUS_IDS.forEach(function (id) { var r = api(rows[id]); if (r) r.setOpen(false, false); });
        var n = api(notice);
        if (n) n.setOpen(false, false);
        M.LINE_IDS.forEach(function (id) { var m = api(metros[id]); if (m) m.setOpen(false, false); });
      }
      var offReset = A.bus.on('reset', function () {
        closeAll();
        if (busData.raw && typeof busData.raw.reset === 'function') busData.raw.reset();
      });
      // the rail button (the shell emits 'refresh' after AION.data.refreshAll()): the lap starts again at the first stop. The auto refresh every 30 s
      // does not emit it, so the strips keep going.
      var offRefresh = A.bus.on('refresh', function () {
        if (busData.raw && typeof busData.raw.restart === 'function') busData.raw.restart();
      });

      return {
        show: function () {
          shown = true;
          if (busData.raw && typeof busData.raw.setShown === 'function') busData.raw.setShown(true);
          renderBus(busData.get());
          renderMetro(metroData.get());
          if (!stopLoop) stopLoop = ctx.motion.loop(frame);
        },
        hide: function () {
          shown = false;
          if (stopLoop) {
            stopLoop();
            stopLoop = null;
          }
          if (busData.raw && typeof busData.raw.setShown === 'function') busData.raw.setShown(false);
        },
        // data-i18n texts are translated by the shell (AION.i18n.apply) before this runs; these are the texts with a variable and the stop names
        onLang: function () {
          M.BUS_IDS.forEach(function (id) {
            var c = api(cards[id]);
            if (c) c.relang(busState(id));
            var r = api(rows[id]);
            if (r) r.relang(busState(id));
          });
          var n = api(notice);
          if (n) n.relang(lastBus ? lastBus.fleet : null);
          M.LINE_IDS.forEach(function (id) {
            var m = api(metros[id]);
            if (m) m.relang(lineState(id));
          });
        },
        destroy: function () {
          if (stopLoop) stopLoop();
          stopLoop = null;
          offBus();
          offMetro();
          offWx();
          offPart();
          offReset();
          offRefresh();
        }
      };
    }
  });
})(window.AION);
