/**
 * ui.chip - the small glass chips of the cards: temperature, traffic, arrival time, metro headway.
 *
 * props: {variant: 'label' (80 px high, 36 px text) | 'temp' (80 px, 40 px bold) | 'arrival' (80 px, 36 px text, 7 px padding) | 'metro' (54 px, 31 px text),
 *         icon: Element | emoji string, text, width: px number (the width of the Figma frame, used as a MINIMUM: the chip grows when the text is longer),
 *         exact: true = the Figma box model of the 'label' and 'temp' chips (below), class, qa, title}
 * Figma: chips of the bus cards are 80 px high, radius 20, fill #badfff59, border 1 px #ffffffbf; the metro chips 54 px with border #ffffff80.
 *
 * Additive since the shell review (SV-11); a chip built without these two keeps the look it always had, so the cards that use it do not move.
 *   exact: true  Figma measures every child from the OUTER edge of the chip, i.e. the 1 px border counts as padding. The chip then has that box
 *                model: an emoji icon sits in a fixed box (40 px, 39 px in the temp chip) with no gap to the text (traffic chip: emoji at x 20,
 *                text at x 59), the temp chip has its icon at x 25 and its text at x 83, the content starts at the left padding and a Figma
 *                width that is wider than the content stays empty on the right. Has no effect on 'arrival' and 'metro'.
 *   'arrival'    the arrival-time chip: the text carries its own emoji, 7 px padding on both sides (text box at x 7), text centred.
 * The text is set in the stand-in font of the page, wider than the Figma font (Barlow digits: "22°C" is 87 px against 67), so a temp chip is
 * wider than 175 by that difference; the box model itself is exact.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ui.chip', {
    build: function (p) {
      var variant = p.variant === 'temp' || p.variant === 'metro' || p.variant === 'arrival' ? p.variant : 'label';
      var exact = p.exact === true && (variant === 'label' || variant === 'temp');
      var icon = p.icon;
      if (typeof icon === 'string') icon = h('span', { class: 'ui-chip__icon ui-chip__icon--emoji', text: icon, attrs: { 'aria-hidden': 'true' } });
      else if (icon && icon.nodeType) icon.classList.add('ui-chip__icon');
      return h('div', {
        class: ['ui-chip', 'ui-glass', 'ui-chip--' + variant, exact ? 'ui-chip--exact' : null, p.class],
        qa: p.qa,
        attrs: { title: p.title },
        style: p.width ? { '--ui-chip-w': p.width + 'px' } : undefined
      }, icon, p.text !== undefined && p.text !== null && p.text !== '' ? h('span', { class: 'ui-chip__text', text: p.text }) : null);
    },
    kit: {
      group: 'Core',
      title: 'Chip',
      proposal: false,
      examples: [
        { label: 'Temperature (temp)', props: { variant: 'temp', icon: '☀️', text: '22°C', width: 175 } },
        { label: 'Traffic (label)', props: { variant: 'label', icon: '🚦', text: 'Smooth', width: 166 } },
        { label: 'Arrival (label)', props: { variant: 'label', text: '⏱️ ETA 2:30' } },
        { label: 'Metro headway (metro)', props: { variant: 'metro', text: '5 min' } },
        { label: 'Temperature, Figma box (temp, exact)', props: { variant: 'temp', icon: '☀️', text: '22°C', width: 175, exact: true } },
        { label: 'Traffic, Figma box (label, exact)', props: { variant: 'label', icon: '🚦', text: 'Smooth', width: 175, exact: true } },
        { label: 'Arrival, Figma box (arrival)', props: { variant: 'arrival', text: '⏱️ ETA: 2:30', width: 175 } }
      ],
      states: []
    }
  });
})(window.AION);
