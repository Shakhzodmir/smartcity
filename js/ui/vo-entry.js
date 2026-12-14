/**
 * Voice area components 8/8: the way in and the phrases.
 *
 *   vo.entryButton  the round button under the flag that opens the AI voice screen (Figma "Frame 215", the third round button at the top right; there it
 *                   is "back", here it opens AND closes). props {open: bool, onClick, qa (default voice.entry), class}   el.voUpdate({open})
 *   vo.chip         one phrase the visitor can tap instead of speaking.   props {text, qa, onClick, active}
 *   vo.chipDock     the label "Try saying" and the six chips (3 columns of 459 px like the route cards).   props {label, chips: [{text, qa, onClick}]}
 *                   el.voUpdate({label, chips})
 * The entry button is an 80 x 80 touch area with a 46 px disc like the other two round buttons of the shell (PROPOSAL: the shell asks for 80 px targets).
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('vo.entryButton', {
    build: function (p) {
      var t = A.i18n.t;
      var btn = h('button', {
        class: ['vo-entry', p.class],
        qa: p.qa || 'voice.entry',
        attrs: { type: 'button', 'aria-pressed': 'false' },
        on: { click: function (e) { if (typeof p.onClick === 'function') p.onClick(e); } }
      }, h('span', { class: 'vo-entry__disc' }, h('img', { class: 'vo-entry__img', attrs: { src: 'assets/icons/vo-mic.png', alt: '', draggable: 'false' } })));
      btn.voUpdate = function (np) {
        var open = !!np.open;
        btn.classList.toggle('is-open', open);
        btn.setAttribute('aria-pressed', open ? 'true' : 'false');
        btn.setAttribute('aria-label', t(open ? 'voice.entry.close' : 'voice.entry.open'));
      };
      btn.voUpdate({ open: !!p.open });
      return btn;
    },
    kit: {
      group: 'Voice',
      title: 'Voice entry button',
      proposal: true,
      notes: 'The round button under the language flag: opens the AI voice screen, and closes it again while it is open (Figma: it is the "back" button of that screen).',
      examples: [
        { label: 'Closed (opens the screen)', props: { open: false } },
        { label: 'Open (closes the screen)', props: { open: true } }
      ],
      states: []
    }
  });

  A.ui.register('vo.chip', {
    build: function (p) {
      return h('button', {
        class: ['vo-chip', p.active ? 'is-active' : null],
        qa: p.qa,
        attrs: { type: 'button' },
        on: { click: function (e) { if (typeof p.onClick === 'function') p.onClick(e); } }
      }, h('span', { class: 'vo-chip__text', text: p.text }));
    },
    kit: {
      group: 'Voice',
      title: 'Phrase chip',
      proposal: true,
      notes: 'A phrase the visitor can tap instead of speaking: it works without a microphone (always-working fallback). 459 x 96.',
      examples: [{ label: 'Default', props: { text: '홍대역 어떻게 가나요?', qa: 'voice.chip.kit' } }],
      states: []
    }
  });

  A.ui.register('vo.chipDock', {
    build: function (p) {
      var label = h('h2', { class: 'vo-chips__label' });
      var grid = h('div', { class: 'vo-chips__grid', attrs: { role: 'group' } });
      var el = h('section', { class: 'vo-chips', qa: 'voice.chips' }, label, grid);
      el.voUpdate = function (np) {
        if (np.label !== undefined) {
          label.textContent = np.label;
          grid.setAttribute('aria-label', np.label);
        }
        if (Array.isArray(np.chips)) {
          A.dom.clear(grid);
          np.chips.forEach(function (c) { grid.appendChild(A.ui.build('vo.chip', { text: c.text, qa: c.qa, onClick: c.onClick })); });
        }
      };
      el.voUpdate({ label: p.label || '', chips: p.chips || [] });
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Phrase chips',
      proposal: true,
      notes: 'The label and six phrase chips under the answer; the always-working fallback when speech recognition is not available.',
      examples: [
        {
          label: 'Six phrases',
          props: {
            label: '이렇게 말해 보세요',
            chips: [
              { text: '홍대역 어떻게 가나요?', qa: 'voice.chip.kit.1' }, { text: '다음 버스 언제 와요?', qa: 'voice.chip.kit.2' }, { text: '날씨 어때요?', qa: 'voice.chip.kit.3' },
              { text: '뉴스 보여줘', qa: 'voice.chip.kit.4' }, { text: '영어로 바꿔줘', qa: 'voice.chip.kit.5' }, { text: '긴급 정보', qa: 'voice.chip.kit.6' }
            ]
          }
        }
      ],
      states: []
    }
  });
})(window.AION);
