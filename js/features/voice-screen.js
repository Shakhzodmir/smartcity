/**
 * AION.voiceScreen - the AI voice screen as ONE element: the layer that covers the content region of the shell (stage x 239..1682, y 518..3370) and holds
 * the six panels of the Figma frame 1:5102 in their Figma order:
 *
 *   recognition panel (wave) / command panel / journey timeline / three route cards / answer panel   + the phrase chips under the answer
 *
 * build(handlers) -> {el, render(model), start(), stop(), focusMic(), parts}   handlers: {onClose, onMic, onSubmit(text), onSelectCard(i, via), onMute, onTab}
 * The model is what js/features/voice.js works out (phase, texts, journey, cards, answer ...); render() only hands the pieces to the components, and
 * only the pieces that changed (journey / cards / chips are rebuilt when `journey`, `cards` or `chips` are present in the model, undefined = unchanged).
 * data-mode "route" shows all five panels, "info" hides the journey and the cards (weather, next bus, news ... have no route to show).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var WAVE = { off: 'idle', listening: 'listening', thinking: 'thinking', speaking: 'speaking' };

  A.voiceScreen = {
    build: function (hd) {
      var t = A.i18n.t;
      var wave = A.ui.build('vo.wavePanel', { state: 'idle', onClose: hd.onClose });
      var cmd = A.ui.build('vo.commandPanel', { onMic: hd.onMic, onSubmit: hd.onSubmit });
      var journey = A.ui.build('vo.journeyPanel', {});
      var cards = A.ui.build('vo.cardRow', { onSelect: hd.onSelectCard });
      var answer = A.ui.build('vo.answerPanel', { onMute: hd.onMute });
      var chips = A.ui.build('vo.chipDock', {});
      var el = h('section', {
        class: 'vo-screen',
        qa: 'voice.screen',
        attrs: { role: 'region', 'aria-label': t('voice.screen.label'), 'data-i18n-attr': 'aria-label:voice.screen.label', hidden: true },
        data: { mode: 'route', phase: 'off' }
      }, h('div', { class: 'vo-screen__stack' }, wave, cmd, journey, cards, answer, chips));

      function render(m) {
        el.setAttribute('data-mode', m.mode);
        el.setAttribute('data-phase', m.phase);
        if (typeof wave.voUpdate === 'function') wave.voUpdate({ state: WAVE[m.phase] || 'idle', text: m.status });
        if (typeof cmd.voUpdate === 'function') {
          cmd.voUpdate({ phrase: m.phrase, interim: m.interim, listening: m.phase === 'listening', busy: m.phase === 'thinking' || m.phase === 'speaking' });
        }
        if (m.journey) journey.voUpdate({ journey: m.journey });
        if (m.cards) cards.voUpdate({ cards: m.cards, active: m.active });
        else if (typeof m.active === 'number') cards.voUpdate({ active: m.active });
        if (m.chips) chips.voUpdate({ label: m.chips.label, chips: m.chips.items });
        answer.voUpdate({
          sentences: m.sentences,
          now: m.now,
          speaking: m.speaking,
          muted: m.muted,
          tab: m.tab ? { label: m.tab.label, onClick: hd.onTab } : null
        });
        if (m.journey && typeof journey.voStart === 'function') journey.voStart();
      }

      return {
        el: el,
        parts: { wave: wave, cmd: cmd, journey: journey, cards: cards, answer: answer, chips: chips },
        render: render,
        start: function () {
          if (typeof wave.voStart === 'function') wave.voStart();
          if (typeof journey.voStart === 'function') journey.voStart();
        },
        stop: function () { if (typeof wave.voStop === 'function') wave.voStop(); },
        focusMic: function () {
          var mic = cmd.voMic;
          if (mic && typeof mic.focus === 'function') mic.focus({ preventScroll: true });
        }
      };
    }
  };
})(window.AION);
