/**
 * Voice area components 7/8: vo.answerPanel - "AI Voice Guidance" (Figma 1:5162, 1435 x 311): the title and the answer the screen reads aloud.
 *
 * props: {sentences: [string], now: index of the sentence being spoken (-1 = none), speaking: bool, muted: bool,
 *         onMute(), tab: {label, onClick} | null (a "show the X tab" button: the answer is about a tab of the kiosk), qa}
 * el.voUpdate({sentences, now, speaking, muted, tab})
 *
 * While the answer is spoken the sentence that is being said is full white, the ones already said are a little dimmer and the ones to come dimmer still
 * (PROPOSAL: a progressive highlight; with no voice the whole text stays full white). The text is wrapped in quotation marks like in Figma.
 * The round loudspeaker button at the top right mutes the voice (aria-pressed = muted). data-qa: voice.mute, voice.showtab; voice.answer is the text.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  function same(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  A.ui.register('vo.answerPanel', {
    build: function (p) {
      var t = A.i18n.t;
      var text = h('p', { class: 'vo-answer__text', qa: 'voice.answer' });
      var mute = h('button', {
        class: 'vo-roundbtn vo-answer__mute',
        qa: 'voice.mute',
        attrs: { type: 'button', 'aria-pressed': 'false' },
        on: { click: function (e) { if (typeof p.onMute === 'function') p.onMute(e); } }
      }, h('span', { class: 'vo-roundbtn__disc' }));
      var tabBtn = h('button', {
        class: 'vo-answer__tab',
        qa: 'voice.showtab',
        attrs: { type: 'button', hidden: true },
        on: { click: function (e) { if (cfg.tab && typeof cfg.tab.onClick === 'function') cfg.tab.onClick(e); } }
      });
      var title = A.voUi.i18n(h('h2', { class: 'vo-answer__title' }), 'voice.answer.title');
      var el = A.voUi.panel('vo-answer', {
        qa: 'voice.answerpanel',
        attrs: { role: 'region', 'aria-label': t('voice.answer.title'), 'data-i18n-attr': 'aria-label:voice.answer.title' }
      }, title, text, mute, tabBtn);

      var cfg = { sentences: [], now: -1, speaking: false, muted: false, tab: null };
      var spans = [];

      function renderText() {
        A.dom.clear(text);
        spans = [];
        var n = cfg.sentences.length;
        cfg.sentences.forEach(function (s, i) {
          var span = h('span', { class: 'vo-answer__s', text: (i === 0 ? '"' : '') + s + (i === n - 1 ? '"' : '') });
          spans.push(span);
          text.appendChild(span);
          if (i < n - 1) text.appendChild(document.createTextNode(' '));
        });
      }

      function paintProgress() {
        el.setAttribute('data-speaking', cfg.speaking ? '1' : '0');
        spans.forEach(function (span, i) {
          var state = !cfg.speaking || cfg.now < 0 ? 'all' : i < cfg.now ? 'past' : i === cfg.now ? 'now' : 'next';
          span.setAttribute('data-s', state);
        });
      }

      function paintMute() {
        mute.setAttribute('aria-pressed', cfg.muted ? 'true' : 'false');
        mute.setAttribute('aria-label', t(cfg.muted ? 'voice.unmute' : 'voice.mute'));
        var disc = mute.firstChild;
        A.dom.clear(disc);
        disc.appendChild(A.voUi.speakerSvg(cfg.muted));
      }

      function paintTab() {
        var tb = cfg.tab;
        tabBtn.hidden = !tb;
        if (tb) tabBtn.textContent = tb.label;
      }

      el.voUpdate = function (np) {
        var rebuild = false;
        if (Array.isArray(np.sentences) && !same(np.sentences, cfg.sentences)) {
          cfg.sentences = np.sentences.slice();
          rebuild = true;
        }
        if (np.now !== undefined) cfg.now = np.now;
        if (np.speaking !== undefined) cfg.speaking = !!np.speaking;
        if (np.muted !== undefined) { cfg.muted = !!np.muted; paintMute(); }
        if (np.tab !== undefined) { cfg.tab = np.tab; paintTab(); }
        if (rebuild) renderText();
        paintProgress();
      };
      el.voText = text;
      el.voMute = mute;
      paintMute();
      paintTab();
      el.voUpdate({ sentences: p.sentences || [], now: p.now === undefined ? -1 : p.now, speaking: !!p.speaking, muted: !!p.muted, tab: p.tab || null });
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Answer panel',
      proposal: false,
      notes: 'Figma panel 1435 x 311: the title and the answer in quotation marks, Regular 35. The loudspeaker button (mute) and the progressive highlight are a PROPOSAL.',
      examples: [
        {
          label: 'Answer, not spoken',
          props: {
            sentences: ['가장 빠른 경로 선호도를 기반으로 지하철 2호선을 추천합니다.', '3번 승강장으로 걸어가세요.', '다음 열차는 14시 34분에 2분 후 도착합니다.', '3개 역을 이동하여 홍대입구역에 하차하세요.', '총 소요 시간은 16분이며, 14시 46분에 도착합니다.']
          }
        },
        {
          label: 'Being spoken (2nd sentence), muted',
          props: { sentences: ['가장 빠른 경로를 추천합니다.', '3번 승강장으로 걸어가세요.', '총 소요 시간은 16분입니다.'], now: 1, speaking: true, muted: true }
        }
      ],
      states: [{ name: 'with a tab button', props: { sentences: ['지금 서울의 날씨는 맑음, 기온은 22도입니다.'], tab: { label: '날씨 탭 보기' } } }]
    }
  });
})(window.AION);
