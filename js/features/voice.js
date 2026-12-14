/**
 * The AI voice screen: the controller (js/features/voice.js) - state machine, the intents that act on the kiosk, entry and exit, QA hooks, presenter section.
 * The pieces: js/features/voice-planner.js (the simulated network), voice-intent.js (the parser), voice-view.js and voice-answers.js (the texts),
 * voice-speech.js (recognition and speech), voice-screen.js (the layer), js/ui/vo-*.js (the components).
 *
 * INTEGRATION (PROPOSAL, docs/REQUESTS.md has the request for a documented slot): the screen is a layer "vo-screen" inside the stage that covers exactly the
 * content region of the shell (x 239..1682, y 518..3370) while it is open; the shell's tab panels are hidden behind it (#stage.vo-active .sh-content), the header,
 * the tab bar and the rail stay as they are. It is NOT a fifth tab (the shell has exactly the four Figma tabs). In: the round button under the language flag
 * (data-qa voice.entry), the presenter panel, __AION.simulateVoice(text). Out: the same button, the cross in the recognition panel, Escape, a press on any tab
 * button, a tab change, AION.reset() / the bus event "reset" (also the idle reset), the intent "close".
 *
 * store.voice: 'off' -> 'listening' -> 'thinking' -> 'speaking' -> 'off'. One setPhase() writes it, one close() ends everything, and every callback of the
 * recogniser, the voice and the timers checks the run number M.run (cancelWork() bumps it), so a late event of an old request can never move the state.
 * It ALWAYS returns to 'off'; AION.reset() writes 'off' itself (before it emits "reset"), which stops the conversation through the store listener.
 *
 * TIMERS. Thinking lasts 0.8 s, a spoken answer as long as the voice needs. In QA mode (?qa=1) nothing is spoken and no microphone is opened: speaking is
 * SIMULATED (estimateMs per sentence) and every delay runs on real time AND on the frozen clock (__AION.tick(ms) moves it, AION.voice.flush() finishes
 * everything at once); AION.voice.manual(true) turns the real timers off so that a test can step the clock by hand.
 *
 * Public: AION.voice = {open, close, isOpen, ask(text), flush(), manual(bool), state(), useRecognizer(c), selectCard(i), mute(bool)}
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var API = (A.voice = A.voice || {});

  var THINK_MS = 800;
  var QA_SENTENCE_REAL_MS = 350;
  var INFO_TAB = { 'next-bus': 'transit', weather: 'weather', news: 'news', culture: 'culture' };
  var SCREEN_INTENTS = ['route', 'next-bus', 'weather', 'news', 'culture', 'help', 'unknown'];

  function fresh() {
    return {
      open: false, phase: 'off', run: 0, muted: false,
      mode: 'route', phrase: '', phraseKey: '', interim: '', errorKey: '',
      intent: null, source: '', plan: null, planRev: 0, active: 0, answer: null, sentences: [], now: -1, speaking: false, tabHint: ''
    };
  }

  var M = fresh();
  var ui = null;
  var entry = null;
  var stageEl = null;
  var rec = null;
  var tts = null;
  var ownVoice = 0;
  var ownTab = 0;
  var noticed = {};
  var lastKeys = { cards: '', journey: '', chips: '' };

  // ---- small helpers ------------------------------------------------------------------------------------------------------------------------------
  function t(key, vars) { return A.i18n.t(key, vars); }
  function lang() { return A.store.get('lang') === 'en' ? 'en' : 'ko'; }
  function speech() { return A.voiceSpeech; }
  function needsScreen(intent) { return SCREEN_INTENTS.indexOf(intent.type) >= 0; }

  // ---- timers: real time and the frozen QA clock --------------------------------------------------------------------------------------------------
  var pend = [];
  var seq = 0;
  var vnow = 0;
  var lastClock = null;
  var manual = false;

  function fireTimer(item) {
    var at = pend.indexOf(item);
    if (at < 0) return;
    pend.splice(at, 1);
    if (item.real) clearTimeout(item.real);
    A.guard('voice', 'timer:' + item.tag, item.fn);
  }

  /** Run fn after `ms` (virtual: moves with the QA clock) or `realMs` (default ms); the first one wins. Outside QA mode only real time counts. */
  function later(fn, ms, realMs, tag) {
    var item = { id: ++seq, due: vnow + ms, fn: fn, real: null, tag: tag || 'later' };
    if (!(A.qa && manual)) {
      item.real = setTimeout(function () { fireTimer(item); }, A.qa && typeof realMs === 'number' ? realMs : ms);
    }
    pend.push(item);
    return item;
  }

  function cancelTimers(tag) {
    pend = pend.filter(function (it) {
      if (tag && it.tag !== tag) return true;
      if (it.real) clearTimeout(it.real);
      return false;
    });
  }

  function advance(ms) {
    vnow += ms;
    var guard = 0;
    while (guard++ < 200) {
      var due = pend.filter(function (it) { return it.due <= vnow; }).sort(function (a, b) { return a.due - b.due || a.id - b.id; })[0];
      if (!due) break;
      fireTimer(due);
    }
  }

  function flush() {
    var guard = 0;
    while (pend.length && guard++ < 400) {
      var first = pend.slice().sort(function (a, b) { return a.due - b.due || a.id - b.id; })[0];
      if (first.due > vnow) vnow = first.due;
      fireTimer(first);
    }
  }

  // ---- phase and work -----------------------------------------------------------------------------------------------------------------------------
  function setPhase(p) {
    M.phase = p;
    if (A.store.get('voice') !== p) {
      ownVoice++;
      try { A.store.set('voice', p); } finally { ownVoice--; }
    }
    render();
  }

  /** Stop whatever runs (recognition, voice, timers) and make every callback of it stale. The phase is left to the caller. */
  function cancelWork() {
    M.run++;
    if (rec) {
      var r = rec;
      rec = null;
      try { r.abort(); } catch (err) { /* already ended */ }
    }
    if (tts) {
      var s = tts;
      tts = null;
      try { s.cancel(); } catch (err) { /* already ended */ }
    }
    cancelTimers();
    M.speaking = false;
    M.now = -1;
    M.interim = '';
  }

  function announce(text, assertive) {
    if (text) A.a11y.announce(text, assertive ? 'assertive' : 'polite');
  }

  function noticeOnce(key) {
    if (noticed[key]) return;
    noticed[key] = true;
    A.toast.show({ key: key, kind: 'warn' });
  }

  // ---- texts ----------------------------------------------------------------------------------------------------------------------------------------
  function gatherData(intent) {
    var d = {};
    if (intent.type === 'weather') {
      var w = A.data.has('weather') ? A.data.weather.get() : null;
      d.weather = w && typeof w.tempC === 'number' ? { tempC: w.tempC, feelsC: w.feelsC, kind: w.kind } : null;
    } else if (intent.type === 'next-bus') {
      var tr = A.data.has('transit') ? A.data.transit.get() : null;
      var mt = A.data.has('metro') ? A.data.metro.get() : null;
      d.buses = tr && tr.buses ? tr.buses.map(function (b) { return { id: String(b.id), etaSec: b.etaSec }; }) : [];
      d.metro = mt && mt.lines ? mt.lines.map(function (l) { return { id: String(l.id), etaSec: l.etaSec }; }) : [];
    } else if (intent.type === 'news') {
      var n = A.data.has('news') ? A.data.news.get() : null;
      var art = n && n.articles && n.articles[0];
      d.headline = art && art.base && A.i18n.has(art.base + '.title') ? A.i18n.t(art.base + '.title') : '';
    }
    return d;
  }

  function answerText() {
    var a = M.answer;
    if (!a) return '';
    var AN = A.voiceAnswers;
    if (a.kind === 'route') return AN.route(t, lang(), M.plan, M.active);
    if (a.kind === 'noplace') return AN.noPlace(t, a.place);
    return AN.info(t, lang(), a.intent, a.data || {});
  }

  function computeSentences() { return A.voiceAnswers.sentences(answerText()); }

  function statusText() {
    if (M.errorKey) return t(M.errorKey);
    var key = { listening: 'voice.status.listening', thinking: 'voice.status.thinking', speaking: 'voice.status.speaking' }[M.phase] || 'voice.status.ready';
    return t(key);
  }

  function phraseText() { return M.phraseKey ? t(M.phraseKey) : M.phrase; }

  function tabButton() {
    if (!M.tabHint || !M.answer || M.answer.kind !== 'info') return null;
    return { label: t('voice.showtab', { tab: t('voice.tab.' + M.tabHint) }) };
  }

  // ---- rendering ----------------------------------------------------------------------------------------------------------------------------------
  function chipItems() {
    var out = [];
    for (var i = 1; i <= 6; i++) {
      (function (n) {
        out.push({ text: t('voice.chip.' + n), qa: 'voice.chip.' + n, onClick: function () { submit(t('voice.chip.' + n), 'chip'); } });
      })(i);
    }
    return out;
  }

  function render() {
    if (!ui) return;
    var l = lang();
    var route = M.mode === 'route' && M.plan && M.plan.ok && !M.plan.here;
    var m = {
      mode: route ? 'route' : 'info',
      phase: M.phase,
      status: statusText(),
      phrase: phraseText(),
      interim: M.interim,
      active: M.active,
      sentences: M.sentences,
      now: M.now,
      speaking: M.speaking,
      muted: M.muted,
      tab: tabButton()
    };
    if (route) {
      var ck = M.planRev + '|' + l;
      if (ck !== lastKeys.cards) {
        lastKeys.cards = ck;
        m.cards = M.plan.options.map(function (o, i) { return A.voiceView.card(t, l, M.plan, i); });
      }
      var jk = ck + '|' + M.active;
      if (jk !== lastKeys.journey) {
        lastKeys.journey = jk;
        m.journey = A.voiceView.journey(t, l, M.plan, M.active);
      }
    }
    if (lastKeys.chips !== l) {
      lastKeys.chips = l;
      m.chips = { label: t('voice.chips.label'), items: chipItems() };
    }
    ui.render(m);
  }

  // ---- speaking -----------------------------------------------------------------------------------------------------------------------------------
  function finishSpeech() {
    M.speaking = false;
    M.now = -1;
    tts = null;
    setPhase('off');
  }

  function speakNow() {
    var run = M.run;
    var list = M.sentences;
    if (M.muted || !list.length) {
      finishSpeech();
      return;
    }
    if (!A.qa && !speech().ttsSupported()) {
      noticeOnce('voice.tts.unsupported');
      finishSpeech();
      return;
    }
    M.speaking = true;
    M.now = 0;
    setPhase('speaking');
    if (A.qa) {
      var i = 0;
      var nextSentence = function () {
        if (run !== M.run) return;
        if (i >= list.length) {
          finishSpeech();
          return;
        }
        M.now = i;
        render();
        var ms = speech().estimateMs(list[i], lang());
        i++;
        later(nextSentence, ms, Math.min(ms, QA_SENTENCE_REAL_MS), 'speak');
      };
      nextSentence();
      return;
    }
    tts = speech().speak(list, {
      lang: lang(),
      onSentence: function (idx) {
        if (run !== M.run) return;
        M.now = idx;
        render();
      },
      onEnd: function () {
        if (run !== M.run) return;
        finishSpeech();
      },
      onError: function (key) {
        if (run !== M.run) return;
        noticeOnce(key);
        finishSpeech();
      }
    });
  }

  function stopSpeech() {
    M.run++;
    if (tts) {
      var s = tts;
      tts = null;
      try { s.cancel(); } catch (err) { /* already ended */ }
    }
    cancelTimers('speak');
    if (M.speaking || M.phase === 'speaking') finishSpeech();
  }

  // ---- answers --------------------------------------------------------------------------------------------------------------------------------------
  function setAnswer(answer, mode) {
    M.answer = answer;
    M.mode = mode;
    M.sentences = computeSentences();
    M.now = -1;
    render();
    announce(M.sentences.join(' '));
    speakNow();
  }

  function setTab(tab) {
    if (!A.store.SCHEMA.tab.ok(tab)) return;
    ownTab++;
    try { A.store.set('tab', tab); } finally { ownTab--; }
  }

  /** What an intent does to the kiosk itself (the answer text is separate). */
  function effects(intent) {
    switch (intent.type) {
      case 'language': A.store.set('lang', intent.lang === 'en' ? 'en' : 'ko'); break;
      case 'daynight': A.store.set('dayMode', intent.mode === 'night' || intent.mode === 'day' ? intent.mode : 'auto'); break;
      case 'open-tab': setTab(intent.tab); break;
      case 'search': if (A.overlay.has('search')) A.overlay.open('search', { query: intent.query || '' }); break;
      case 'emergency': if (A.overlay.has('emergency')) A.overlay.open('emergency'); break;
      case 'settings': if (A.overlay.has('settings')) A.overlay.open('settings'); break;
      default: break;
    }
  }

  function execute(intent) {
    var type = intent.type;
    M.tabHint = '';
    if (type === 'close') {
      close();
      return;
    }
    if (type === 'route') {
      var P = A.voicePlanner;
      var plan = intent.destination ? P.plan(P.HOME, intent.destination, A.clock.now()) : null;
      if (!plan || !plan.ok) {
        setAnswer({ kind: 'noplace', place: intent.place || '' }, 'info');
        return;
      }
      M.plan = plan;
      M.planRev++;
      M.active = 0;
      setAnswer({ kind: 'route' }, plan.here ? 'info' : 'route');
      return;
    }
    effects(intent);
    if (type === 'open-tab') {
      // the visitor wants the tab itself: leave the voice screen, the toast and the live region say what happened
      var said = A.voiceAnswers.info(t, lang(), intent, {});
      A.toast.show({ text: said, kind: 'ok' });
      announce(said);
      close({ focus: 'tab' });
      return;
    }
    if (INFO_TAB[type]) M.tabHint = INFO_TAB[type];
    setAnswer({ kind: 'info', intent: intent, data: gatherData(intent) }, 'info');
  }

  /** An intent that needs no screen, said while the screen is closed: do it, say it in a toast. */
  function direct(intent) {
    if (intent.type === 'close') return;
    effects(intent);
    var said = A.voiceAnswers.info(t, lang(), intent, {});
    A.toast.show({ text: said, kind: 'ok' });
    announce(said);
  }

  /** The visitor said (or typed, or tapped) something. */
  function submit(raw, source) {
    var text = String(raw === undefined || raw === null ? '' : raw).replace(/\s+/g, ' ').trim();
    var intent = A.voiceIntent.parse(text, lang());
    if (!M.open) {
      if (!needsScreen(intent)) {
        direct(intent);
        return;
      }
      open({ example: false });
    }
    cancelWork();
    var run = M.run;
    M.phraseKey = '';
    M.phrase = text;
    M.interim = '';
    M.errorKey = '';
    M.intent = intent;
    M.source = source || '';
    setPhase('thinking');
    later(function () {
      if (run !== M.run) return;
      execute(intent);
    }, THINK_MS, THINK_MS, 'think');
  }

  // ---- listening ----------------------------------------------------------------------------------------------------------------------------------
  function fail(key) {
    cancelWork();
    M.errorKey = key;
    setPhase('off');
    announce(t(key), true);
  }

  function startListening() {
    cancelWork();
    var run = M.run;
    M.errorKey = '';
    M.interim = '';
    if (!speech().supported()) {
      fail('voice.err.unsupported');
      return;
    }
    setPhase('listening');
    var handle = speech().listen({
      lang: lang(),
      onInterim: function (text) {
        if (run !== M.run) return;
        M.interim = text;
        render();
      },
      onFinal: function (text) {
        if (run !== M.run) return;
        rec = null;
        announce(t('voice.live.heard', { text: text }));
        submit(text, 'voice');
      },
      onError: function (key) {
        if (run !== M.run) return;
        rec = null;
        fail(key);
      },
      onEnd: function () {
        if (run !== M.run) return;
        rec = null;
        if (M.phase === 'listening') setPhase('off');
      }
    });
    if (run === M.run && M.phase === 'listening') rec = handle;
  }

  function onMic() {
    if (M.phase === 'listening') {
      // a real recogniser delivers what it has heard so far, then ends; the QA stub has nothing to deliver: just stop
      if (rec && !rec.stub && typeof rec.stop === 'function') {
        rec.stop();
        return;
      }
      cancelWork();
      setPhase('off');
      return;
    }
    startListening();
  }

  // ---- cards, mute --------------------------------------------------------------------------------------------------------------------------------
  function selectCard(i, via) {
    if (!M.plan || !M.plan.ok || M.plan.here || i < 0 || i >= M.plan.options.length) return;
    if (via === 'arrow') {
      if (i === M.active) return;
      M.active = i;
      M.sentences = computeSentences();
      render();
      return;
    }
    cancelWork();
    M.active = i;
    M.answer = { kind: 'route' };
    M.mode = 'route';
    M.sentences = computeSentences();
    render();
    announce(M.sentences.join(' '));
    speakNow();
  }

  function setMuted(on) {
    M.muted = !!on;
    if (M.muted && (M.phase === 'speaking' || tts)) stopSpeech();
    render();
    A.bus.emit('voice:change');
  }

  // ---- open and close -----------------------------------------------------------------------------------------------------------------------------
  function loadExample() {
    var phrase = t('voice.chip.1');
    var intent = A.voiceIntent.parse(phrase, lang());
    var P = A.voicePlanner;
    M.phraseKey = 'voice.chip.1';
    M.phrase = '';
    M.intent = intent;
    M.plan = P.plan(P.HOME, intent.destination || 'hongdae', A.clock.now());
    M.planRev++;
    M.active = 0;
    M.answer = { kind: 'route' };
    M.mode = 'route';
    M.sentences = computeSentences();
    M.now = -1;
  }

  function ensureUi() {
    if (ui) return;
    ui = A.voiceScreen.build({
      onClose: function () { close(); },
      onMic: onMic,
      onSubmit: function (text) { submit(text, 'typed'); },
      onSelectCard: selectCard,
      onMute: function () { setMuted(!M.muted); },
      onTab: function () {
        var tab = M.tabHint;
        if (tab) setTab(tab);
        close({ focus: 'tab' });
      }
    });
    stageEl.appendChild(ui.el);
    lastKeys = { cards: '', journey: '', chips: '' };
  }

  function open(o) {
    o = o || {};
    if (!stageEl) return false;
    if (M.open) {
      if (o.focus !== false && ui) ui.focusMic();
      return true;
    }
    ensureUi();
    M.open = true;
    if (o.example !== false && !M.answer) loadExample();
    stageEl.classList.add('vo-active');
    ui.el.hidden = false;
    entry.voUpdate({ open: true });
    render();
    ui.start();
    ui.el.scrollTop = 0;
    announce(t('voice.live.opened'));
    if (o.focus !== false) ui.focusMic();
    return true;
  }

  function focusActiveTab() {
    var el = stageEl && stageEl.querySelector('[role="tab"][aria-selected="true"]');
    if (el && el.focus) el.focus({ preventScroll: true });
  }

  /** The one way out. o.focus: 'entry' (default) | 'tab' | 'none'. Ends the conversation: recognition, voice and timers stop, store.voice is 'off'. */
  function close(o) {
    o = o || {};
    cancelWork();
    setPhase('off');
    if (!M.open) return;
    M.open = false;
    M.errorKey = '';
    if (ui) {
      ui.stop();
      ui.el.hidden = true;
    }
    stageEl.classList.remove('vo-active');
    entry.voUpdate({ open: false });
    announce(t('voice.live.closed'));
    if (o.focus === 'tab') focusActiveTab();
    else if (o.focus !== 'none' && entry.focus) entry.focus({ preventScroll: true });
  }

  /** Back to the start state (AION.reset, idle reset): screen closed, example forgotten, voice on again. */
  function resetAll() {
    var wasOpen = M.open;
    close({ focus: 'none' });
    var run = M.run;
    M = fresh();
    M.run = run + 1;
    noticed = {};
    lastKeys = { cards: '', journey: '', chips: '' };
    if (ui && wasOpen) render();
    A.bus.emit('voice:change');
  }

  // ---- events ---------------------------------------------------------------------------------------------------------------------------------------
  function onKey(e) {
    if (e.key !== 'Escape' || !M.open || e.defaultPrevented) return;
    if (A.overlay && A.overlay.current()) return;
    e.preventDefault();
    close();
  }

  function onDocClick(e) {
    if (!M.open) return;
    var tab = e.target && e.target.closest ? e.target.closest('[role="tab"]') : null;
    if (tab) close({ focus: 'none' });
  }

  function onLang() {
    if (entry) entry.voUpdate({ open: M.open });
    if (!ui) return;
    if (M.phase === 'speaking') stopSpeech(); // a voice cannot change its language in the middle of a sentence
    if (M.answer && M.answer.kind === 'info') M.answer.data = gatherData(M.answer.intent);
    M.sentences = computeSentences();
    render();
  }

  // ---- presenter panel ----------------------------------------------------------------------------------------------------------------------------
  function buildPresenter() {
    function btn(qa, key, onClick, pressed) {
      var b = h('button', { class: 'pr-btn', qa: qa, attrs: { type: 'button' }, on: { click: onClick } },
        h('span', { class: 'pr-btn__text', attrs: { 'data-i18n': key }, text: t(key) }));
      if (pressed) {
        b.setAttribute('aria-pressed', 'false');
        b.voPressed = pressed;
      }
      return b;
    }
    var buttons = [
      btn('voice.presenter.open', 'voice.presenter.open', function () { open(); }),
      btn('voice.presenter.close', 'voice.presenter.close', function () { close(); }),
      btn('voice.presenter.say.1', 'voice.presenter.say.1', function () { submit(t('voice.presenter.say.1'), 'presenter'); }),
      btn('voice.presenter.say.2', 'voice.presenter.say.2', function () { submit(t('voice.presenter.say.2'), 'presenter'); }),
      btn('voice.presenter.say.3', 'voice.presenter.say.3', function () { submit(t('voice.presenter.say.3'), 'presenter'); }),
      btn('voice.presenter.mute', 'voice.presenter.mute', function () { setMuted(!M.muted); }, function () { return M.muted; })
    ];
    function refresh() {
      buttons.forEach(function (b) { if (b.voPressed) b.setAttribute('aria-pressed', b.voPressed() ? 'true' : 'false'); });
    }
    A.store.on('voice', refresh);
    A.bus.on('voice:change', refresh);
    refresh();
    return h('section', { class: 'pr-group' },
      h('h3', { class: 'pr-group__title', attrs: { 'data-i18n': 'voice.presenter.title' }, text: t('voice.presenter.title') }),
      h('div', { class: 'pr-row', attrs: { role: 'group', 'aria-label': t('voice.presenter.title'), 'data-i18n-attr': 'aria-label:voice.presenter.title' } }, buttons));
  }

  if (A.presenter && typeof A.presenter.register === 'function') {
    A.presenter.register({ id: 'voice', order: 70, build: buildPresenter });
  }

  // ---- public ---------------------------------------------------------------------------------------------------------------------------------------
  API.open = open;
  API.close = close;
  API.isOpen = function () { return M.open; };
  API.ask = function (text) { submit(text, 'api'); };
  API.flush = flush;
  API.manual = function (on) { manual = !!on; return manual; };
  API.selectCard = function (i) { selectCard(i, 'pointer'); };
  API.mute = function (on) { setMuted(on === undefined ? !M.muted : on); return M.muted; };
  API.useRecognizer = function (c) { speech().useRecognizer(c); };
  /** A plain copy of what the screen knows (tests). */
  API.state = function () {
    return {
      open: M.open,
      phase: M.phase,
      mode: M.mode,
      phrase: phraseText(),
      interim: M.interim,
      error: M.errorKey,
      intent: M.intent ? M.intent.type : null,
      active: M.active,
      planId: M.plan && M.plan.ok ? M.plan.to : null,
      options: M.plan && M.plan.ok && M.plan.options ? M.plan.options.map(function (o) { return o.id; }) : [],
      sentences: M.sentences.slice(),
      now: M.now,
      speaking: M.speaking,
      muted: M.muted,
      tab: M.tabHint,
      pending: pend.length
    };
  };

  A.ready(function startVoice() {
    if (A.page !== 'demo' || !A.stage || !A.stage.el) return;
    stageEl = A.stage.el;
    speech().warm();

    entry = A.ui.build('vo.entryButton', { open: false, class: 'vo-entry--stage', onClick: function () { if (M.open) close(); else open(); } });
    stageEl.appendChild(entry);

    A.store.on('lang', onLang);
    A.store.on('tab', function () {
      if (ownTab || !M.open) return;
      close({ focus: 'none' });
    });
    A.store.on('voice', function (v) {
      if (ownVoice) return;
      // somebody else (AION.reset, a test) put the conversation back to "off": stop it, the screen itself stays
      if (v === 'off' && M.phase !== 'off') {
        cancelWork();
        M.phase = 'off';
        render();
      }
    });
    A.bus.on('reset', resetAll);
    A.bus.on('qa:voice', function (text) { submit(text, 'qa'); });
    A.clock.on('tick', function (d) {
      if (!A.qa) return;
      var ms = d && typeof d.getTime === 'function' ? d.getTime() : null;
      if (ms === null) return;
      if (lastClock !== null && ms > lastClock) advance(ms - lastClock);
      lastClock = ms;
    });
    lastClock = A.clock.now().getTime();
    document.addEventListener('keydown', onKey);
    document.addEventListener('click', onDocClick, true);
  });
})(window.AION);
