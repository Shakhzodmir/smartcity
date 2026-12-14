/**
 * ov.field - the search field of the search window (Figma 1:33408: 1003 x 87, fill #d9d9d9b3, border 1 px #ffffffbf, radius 25, padding 27 / 15;
 * the placeholder is white at 75 %, 48 px (44 px in the Korean frame), the magnifier is 46 x 46 at the right).
 *
 * props: {value, placeholderKey (default search.placeholder), qa (prefix, default overlay.search), controls (id of the results list),
 *         onInput(value), onSubmit(value), onClear(), class}
 * The element has .ovField = {input, clearButton, submitButton, set(value), get(), focus()}.
 *   data-qa: <qa>.input (the text field, a combobox, data-autofocus), <qa>.clear (appears with the first typed letter), <qa>.submit (the magnifier)
 * PROPOSAL (not in Figma): the clear button, the typed text colour (black, like the value of the settings select), the focus look.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('ov.field', {
    build: function (p) {
      var qa = p.qa || 'overlay.search';
      var placeholderKey = p.placeholderKey || 'search.placeholder';
      var input = h('input', {
        class: 'ov-field__input',
        qa: qa + '.input',
        attrs: {
          type: 'text',
          role: 'combobox',
          autocomplete: 'off',
          autocapitalize: 'off',
          autocorrect: 'off',
          spellcheck: 'false',
          enterkeyhint: 'search',
          maxlength: '60',
          'aria-autocomplete': 'list',
          'aria-expanded': 'false',
          'aria-controls': p.controls,
          'data-autofocus': '',
          placeholder: A.i18n.t(placeholderKey),
          'aria-label': A.i18n.t('search.field.aria'),
          'data-i18n-attr': 'placeholder:' + placeholderKey + ';aria-label:search.field.aria'
        }
      });
      var clear = h('button', {
        class: 'ov-field__clear',
        qa: qa + '.clear',
        attrs: { type: 'button', hidden: true, 'aria-label': A.i18n.t('search.clear'), 'data-i18n-attr': 'aria-label:search.clear' }
      }, h('span', { class: 'ov-field__clear-glyph', attrs: { 'aria-hidden': 'true' } }));
      var submit = h('button', {
        class: 'ov-field__submit',
        qa: qa + '.submit',
        attrs: { type: 'button', 'aria-label': A.i18n.t('search.submit'), 'data-i18n-attr': 'aria-label:search.submit' }
      }, h('span', { class: 'ov-field__icon', attrs: { 'aria-hidden': 'true' } }));
      var el = h('div', { class: ['ov-field', p.class], attrs: { role: 'search' } }, input, clear, submit);

      function sync() { clear.hidden = input.value.length === 0; }
      function set(value) {
        input.value = value === undefined || value === null ? '' : String(value);
        sync();
      }
      input.addEventListener('input', function () {
        sync();
        if (p.onInput) p.onInput(input.value);
      });
      clear.addEventListener('click', function () {
        set('');
        input.focus({ preventScroll: true });
        if (p.onClear) p.onClear();
        if (p.onInput) p.onInput('');
      });
      submit.addEventListener('click', function () {
        if (p.onSubmit) p.onSubmit(input.value);
      });
      set(p.value);
      el.ovField = {
        input: input,
        clearButton: clear,
        submitButton: submit,
        set: set,
        get: function () { return input.value; },
        focus: function () { input.focus({ preventScroll: true }); }
      };
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Search field',
      proposal: false,
      notes: 'Figma 1:33408 (1003 x 87). The clear button, the black typed text and the focus look are PROPOSALs. The text field is a combobox: arrow keys move through the results while the focus stays here.',
      examples: [
        { label: 'Empty (as in Figma)', props: { qa: 'kit.field.empty' } },
        { label: 'With text (clear button shown)', props: { value: 'palace', qa: 'kit.field.text' } }
      ],
      states: [
        { name: 'focus', props: { class: 'is-focus', qa: 'kit.field.focus' } }
      ]
    }
  });
})(window.AION);
