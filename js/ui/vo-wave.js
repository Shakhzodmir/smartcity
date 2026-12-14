/**
 * Voice area components 3/8: vo.wavePanel - the voice recognition panel (Figma 1:5157, 1435 x 257): dark navy glass with a glowing cyan wave and the status text.
 * The Figma panel is a RASTER (the wave and the words "인식 중..." baked into a picture); here the wave is drawn live on a canvas and the text is real text.
 *
 * props: {state: 'idle' | 'listening' | 'thinking' | 'speaking', text: status text, onClose: fn, qa}
 * el.voUpdate({state, text}) changes the state. The close button is the round cross at the top right (data-qa voice.close).
 *
 * THE STILL IS THE TRACED FIGMA SHAPE: the outline of the ribbon was sampled from the Figma raster (OUTLINE below: x, top y, bottom y in panel pixels, the panel
 * border included), so with amplitude 0 the canvas shows the design's wave. In QA mode and with reduced motion (AION.motion.reduced()) nothing moves: one still
 * frame is drawn whenever the state changes. Otherwise a travelling wave and a breathing swell move the ribbon (listening: wide and lively, speaking: pulsing
 * with a speech-like rhythm, thinking: slow shimmer, idle: nearly still); the loop stops when the panel leaves the page or the tab is hidden.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  var W = 1435;
  var H = 257;
  // x, top y, bottom y of the ribbon (traced from the Figma raster export-1_5157.png)
  var OUTLINE = [
    [548, 133, 133], [556, 128, 140], [560, 126, 142], [572, 121, 150], [584, 118, 153], [596, 108, 159], [608, 102, 166], [620, 96, 173], [632, 90, 178],
    [644, 85, 183], [656, 81, 187], [668, 78, 191], [680, 75, 193], [692, 73, 195], [704, 72, 197], [716, 72, 197], [728, 72, 196], [740, 73, 195],
    [752, 75, 193], [764, 78, 191], [776, 82, 187], [788, 87, 183], [800, 91, 178], [812, 97, 172], [824, 102, 165], [836, 100, 159], [848, 94, 152],
    [860, 88, 147], [872, 84, 142], [884, 80, 138], [896, 77, 135], [908, 74, 132], [920, 73, 131], [932, 72, 130], [944, 72, 130], [956, 72, 130],
    [968, 74, 132], [980, 76, 134], [992, 79, 137], [1004, 83, 141], [1016, 87, 146], [1028, 93, 151], [1040, 99, 157], [1052, 114, 149]
  ];
  // the horizontal colour of the ribbon (measured): x, r, g, b
  var RIBBON_COLORS = [[380, 0, 120, 231], [560, 3, 162, 241], [700, 0, 190, 244], [800, 30, 208, 241], [900, 42, 219, 253], [1000, 65, 231, 255], [1058, 70, 234, 255]];

  var STATE_LOOK = {
    idle: { amp: 0.03, speed: 0.6, swell: 0.0 },
    listening: { amp: 0.17, speed: 2.6, swell: 0.1 },
    thinking: { amp: 0.07, speed: 1.2, swell: 0.0 },
    speaking: { amp: 0.2, speed: 3.4, swell: 0.16 }
  };

  function smooth(t) { return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }

  /** The ribbon outline at time t (seconds) for a state; amp 0 returns the traced Figma shape. */
  function ribbon(t, look, still) {
    var amp = still ? 0 : look.amp;
    var breathe = still ? 0 : 1 + look.swell * Math.sin(t * 2.2);
    var top = [];
    var bot = [];
    for (var i = 0; i < OUTLINE.length; i++) {
      var p = OUTLINE[i];
      var x = p[0];
      var c = (p[1] + p[2]) / 2;
      var half = (p[2] - p[1]) / 2;
      var wgt = smooth((x - 548) / 70) * (1 - smooth((x - 1030) / 28));
      if (amp > 0) {
        var ph = x * 0.011 - t * look.speed;
        var k = 1 + amp * wgt * (0.55 * Math.sin(ph) + 0.45 * Math.sin(ph * 0.47 + 1.3)) + (breathe - 1) * wgt;
        c += amp * 9 * wgt * Math.sin(ph * 0.7 + 0.4);
        half *= k;
      }
      top.push({ x: x, y: c - half });
      bot.push({ x: x, y: c + half });
    }
    return { top: top, bot: bot };
  }

  function curveThrough(ctx, pts, first) {
    if (first) ctx.moveTo(pts[0].x, pts[0].y);
    else ctx.lineTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length - 1; i++) {
      var mx = (pts[i].x + pts[i + 1].x) / 2;
      var my = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  }

  function ribbonGradient(ctx) {
    var g = ctx.createLinearGradient(380, 0, 1058, 0);
    RIBBON_COLORS.forEach(function (c) { g.addColorStop(Math.max(0, Math.min(1, (c[0] - 380) / 678)), 'rgb(' + c[1] + ',' + c[2] + ',' + c[3] + ')'); });
    return g;
  }

  /** Draw one frame. Coordinates are Figma panel pixels; the 1 px border of the panel is outside the canvas (shifted by the caller). */
  function paint(ctx, t, look, still) {
    // navy ground, slightly lighter on the left
    var bg = ctx.createLinearGradient(0, 0, W, 0);
    bg.addColorStop(0, 'rgb(1,30,55)');
    bg.addColorStop(1, 'rgb(1,24,47)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // the blue glow behind the left part of the wave
    var glow = ctx.createRadialGradient(470, 118, 0, 470, 118, 380);
    glow.addColorStop(0, 'rgba(1,104,192,0.62)');
    glow.addColorStop(0.45, 'rgba(1,74,138,0.36)');
    glow.addColorStop(1, 'rgba(1,40,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    var glow2 = ctx.createRadialGradient(900, 110, 0, 900, 110, 260);
    glow2.addColorStop(0, 'rgba(0,150,220,0.2)');
    glow2.addColorStop(1, 'rgba(0,100,180,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    var r = ribbon(t, look, still);
    var fill = ribbonGradient(ctx);
    var pulse = still ? 1 : 1 + look.swell * 0.6 * Math.sin(t * 2.2);

    function shape() {
      ctx.beginPath();
      curveThrough(ctx, r.top, true);
      ctx.quadraticCurveTo(1062, r.top[r.top.length - 1].y, 1060, (r.top[r.top.length - 1].y + r.bot[r.bot.length - 1].y) / 2);
      ctx.quadraticCurveTo(1062, r.bot[r.bot.length - 1].y, r.bot[r.bot.length - 1].x, r.bot[r.bot.length - 1].y);
      var rev = r.bot.slice().reverse();
      curveThrough(ctx, rev, false);
      ctx.closePath();
    }

    // glow, then the solid ribbon
    ctx.save();
    ctx.shadowColor = 'rgba(40,215,255,0.65)';
    ctx.shadowBlur = 34 * (ctx.__vo_scale || 1);
    ctx.fillStyle = fill;
    shape();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = fill;
    shape();
    ctx.fill();

    // the small shapes on the left: a rounded triangle pointing at the ribbon and a flat ellipse
    ctx.save();
    ctx.shadowColor = 'rgba(0,140,255,0.6)';
    ctx.shadowBlur = 22 * (ctx.__vo_scale || 1);
    ctx.fillStyle = '#007ae8';
    ctx.strokeStyle = '#007ae8';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    var tri = 0.9 + 0.1 * pulse;
    ctx.beginPath();
    ctx.moveTo(386, 134 - 22 * tri);
    ctx.lineTo(386, 134 + 22 * tri);
    ctx.lineTo(428, 134);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(8,128,236,0.92)';
    ctx.beginPath();
    ctx.ellipse(491, 134, 30, 7.5 * (still ? 1 : pulse), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function statusText(state) { return A.i18n.t('voice.status.' + (state === 'idle' ? 'ready' : state)); }

  A.ui.register('vo.wavePanel', {
    build: function (p) {
      var state = STATE_LOOK[p.state] ? p.state : 'idle';
      var canvas = h('canvas', { class: 'vo-wave__canvas', attrs: { 'aria-hidden': 'true' } });
      var status = h('p', { class: 'vo-wave__status', attrs: { role: 'status' }, text: p.text || '' });
      var closeBtn = h('button', {
        class: 'vo-roundbtn vo-wave__close',
        qa: 'voice.close',
        attrs: { type: 'button', 'data-i18n-attr': 'aria-label:voice.close', 'aria-label': A.i18n.t('voice.close') },
        on: { click: function (e) { if (typeof p.onClose === 'function') p.onClose(e); } }
      }, h('span', { class: 'vo-roundbtn__disc' }, A.voUi.closeSvg()));
      var el = A.voUi.panel('vo-wave', {
        qa: 'voice.wave',
        attrs: { role: 'region', 'data-i18n-attr': 'aria-label:voice.recog.label', 'aria-label': A.i18n.t('voice.recog.label') },
        data: { state: state }
      }, canvas, status, closeBtn);

      var ctx = null;
      var look = STATE_LOOK[state];
      var raf = 0;
      var t0 = 0;
      var lastScale = 0;

      function stillMode() { return !!(A.motion && A.motion.reduced && A.motion.reduced()); }

      function size() {
        var stageScale = A.stage && typeof A.stage.scale === 'number' && A.stage.scale > 0 ? A.stage.scale : 1;
        var s = Math.min(2, Math.max(1, (window.devicePixelRatio || 1) * stageScale));
        s = Math.round(s * 4) / 4;
        if (s !== lastScale || !ctx) {
          lastScale = s;
          canvas.width = Math.round((W - 2) * s);
          canvas.height = Math.round((H - 2) * s);
          ctx = canvas.getContext('2d');
        }
        return s;
      }

      function shown() { return canvas.isConnected && canvas.offsetParent !== null; }

      function frame(now) {
        raf = 0;
        if (!shown()) return; // hidden (the screen is closed): the loop stops, voStart() restarts it
        var s = size();
        if (!ctx) return;
        var t = (now - t0) / 1000;
        ctx.setTransform(s, 0, 0, s, -s, -s);
        ctx.__vo_scale = s;
        paint(ctx, t, look, false);
        if (document.visibilityState === 'visible') raf = window.requestAnimationFrame(frame);
      }

      function redraw() {
        if (raf) { window.cancelAnimationFrame(raf); raf = 0; }
        var s = size();
        if (!ctx) return;
        if (stillMode() || !shown()) {
          ctx.setTransform(s, 0, 0, s, -s, -s);
          ctx.__vo_scale = s;
          paint(ctx, 0, look, true);
          return;
        }
        t0 = window.performance.now();
        raf = window.requestAnimationFrame(frame);
      }

      el.voUpdate = function (np) {
        if (np.state && STATE_LOOK[np.state]) {
          state = np.state;
          look = STATE_LOOK[state];
          el.setAttribute('data-state', state);
        }
        status.textContent = np.text !== undefined && np.text !== null ? np.text : statusText(state);
        // a long message (an error) is set smaller and may use two lines
        el.setAttribute('data-long', status.textContent.length > 16 ? '1' : '0');
        redraw();
      };
      // the loop needs a connected canvas: start it when the panel enters the page, repaint after a language or text size change
      el.voStart = redraw;
      el.voStop = function () { if (raf) { window.cancelAnimationFrame(raf); raf = 0; } };
      if (!p.text) status.textContent = statusText(state);
      if (A.store && typeof A.store.on === 'function') {
        A.store.on('reduced', function () { if (canvas.isConnected) redraw(); });
        A.store.on('qa', function () { if (canvas.isConnected) redraw(); });
      }
      window.setTimeout(function () { if (canvas.isConnected) redraw(); }, 0);
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Recognition panel (wave)',
      proposal: false,
      notes: 'The voice recognition panel: a live cyan wave on dark navy (the Figma panel is a picture; the shape is traced from it) and the status text. Still with reduced motion and in QA mode.',
      examples: [
        { label: 'Listening', props: { state: 'listening', text: '인식 중...' } },
        { label: 'Ready', props: { state: 'idle', text: '마이크를 눌러 말씀하세요' } }
      ],
      states: [{ name: 'thinking', props: { state: 'thinking', text: '생각하는 중...' } }, { name: 'speaking', props: { state: 'speaking', text: '안내 중...' } }]
    }
  });
})(window.AION);
