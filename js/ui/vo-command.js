/**
 * Voice area components 4/8: vo.commandPanel - "Your Voice Command" (Figma 1:5158, 1435 x 192): the round mic button, the label, the phrase that was heard.
 * Not in Figma, added so that the screen always works (PROPOSAL): a text field with a send button on the right of the same panel (the fallback when
 * speech recognition is missing, denied or the room is too loud). Enter sends; Enter while an input method (Hangul) still composes a syllable does not.
 *
 * props: {phrase: string | '' (what was recognised; '' shows "nothing said yet"), interim: string (live words while listening), listening, busy,
 *         onMic(event), onSubmit(text) (text of the field, trimmed, never empty; the field is cleared afterwards)}
 * el.voUpdate({phrase, interim, listening, busy})   el.voMic = the mic button   el.voInput = the text field   el.voFocus()
 * data-qa: voice.mic (the mic), voice.input (the field), voice.send (the send button), voice.phrase (the phrase line, not a control)
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var LONG = 22; // characters from which the phrase is set smaller (two lines)

  function quote(s) { return '"' + s + '"'; }

  A.ui.register('vo.commandPanel', {
    build: function (p) {
      var t = A.i18n.t;
      var mic = A.ui.build('vo.mic', { listening: !!p.listening, busy: !!p.busy, qa: 'voice.mic', onClick: function (e) { if (typeof p.onMic === 'function') p.onMic(e); } });
      var label = A.voUi.i18n(h('p', { class: 'vo-cmd__label' }), 'voice.cmd.label');
      var phrase = h('p', { class: 'vo-cmd__phrase', qa: 'voice.phrase' });
      var input = h('input', {
        class: 'vo-cmd__input',
        qa: 'voice.input',
        attrs: {
          type: 'text',
          autocomplete: 'off',
          autocapitalize: 'off',
          spellcheck: 'false',
          enterkeyhint: 'send',
          maxlength: '120',
          'aria-label': t('voice.cmd.input'),
          placeholder: t('voice.cmd.placeholder'),
          'data-i18n-attr': 'aria-label:voice.cmd.input;placeholder:voice.cmd.placeholder'
        }
      });
      var send = h('button', {
        class: 'vo-roundbtn vo-cmd__send',
        qa: 'voice.send',
        attrs: { type: 'button', 'aria-label': t('voice.cmd.send'), 'data-i18n-attr': 'aria-label:voice.cmd.send' }
      }, h('span', { class: 'vo-roundbtn__disc' }, A.voUi.sendSvg()));

      function submit() {
        var text = String(input.value || '').replace(/\s+/g, ' ').trim();
        if (!text) {
          input.focus();
          return;
        }
        input.value = '';
        if (typeof p.onSubmit === 'function') p.onSubmit(text);
      }
      send.addEventListener('click', submit);
      input.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        // an input method that still composes (Hangul syllable, keyCode 229) uses Enter to finish the syllable: that is not "send"
        if (e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        submit();
      });

      var el = A.voUi.panel('vo-cmd', {
        qa: 'voice.command',
        attrs: { role: 'group', 'aria-label': t('voice.cmd.label'), 'data-i18n-attr': 'aria-label:voice.cmd.label' }
      }, mic, h('div', { class: 'vo-cmd__text' }, label, phrase), h('div', { class: 'vo-cmd__form', attrs: { role: 'group' } }, input, send));

      el.voMic = mic;
      el.voInput = input;
      el.voFocus = function () { input.focus(); };
      el.voUpdate = function (np) {
        if (np.listening !== undefined || np.busy !== undefined) {
          if (typeof mic.voUpdate === 'function') mic.voUpdate({ listening: !!np.listening, busy: !!np.busy });
        }
        var text;
        var mode;
        if (np.interim) {
          text = quote(np.interim);
          mode = 'interim';
        } else if (np.phrase) {
          text = quote(np.phrase);
          mode = 'final';
        } else if (np.phrase !== undefined || np.interim !== undefined) {
          text = t('voice.cmd.empty');
          mode = 'empty';
        } else {
          return;
        }
        phrase.textContent = text;
        phrase.setAttribute('data-mode', mode);
        phrase.classList.toggle('is-long', text.length > LONG);
      };
      el.voUpdate({ phrase: p.phrase || '', interim: p.interim || '' });
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Voice command panel',
      proposal: false,
      notes: 'Figma panel 1435 x 192: mic button, label and the phrase that was heard. The text field and the send button on the right are a PROPOSAL (an always-working fallback).',
      examples: [
        { label: 'Phrase heard', props: { phrase: '홍대역 어떻게 가나요?' } },
        { label: 'Listening (live words)', props: { interim: '홍대역 어떻게', listening: true } },
        { label: 'Nothing said yet', props: { phrase: '' } }
      ],
      states: [{ name: 'busy', props: { phrase: '홍대역 어떻게 가나요?', busy: true } }]
    }
  });
})(window.AION);
