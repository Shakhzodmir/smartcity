/**
 * The controls of the settings window.
 *
 *   ov.check      a checkbox row (Figma 1:34114: a 34 px box, 25 px gap, 48 px label). Checked: blue box with a white tick; unchecked: a white outline.
 *   ov.select     the "select" of the language (Figma 1:34127: 1003 x 80/87, fill #d9d9d9b3, black 48 px value, a chevron). A button that opens a
 *                 list of options (role="listbox"); a native <select> cannot be styled like the design. PROPOSAL: the list itself.
 *   ov.segmented  a row of exclusive options (role="radiogroup"). PROPOSAL (Figma has no such control): text size, day and night, effects quality.
 *
 * ov.check     props: {labelKey, checked, onChange(checked), qa, class}                      element .ovCheck = {set(bool), get()}
 * ov.select    props: {id, labelKey, options: [{value, id, labelKey}], value, onChange(value), qa (the button), optionQa (prefix of the options), class}
 *                                                                                        element .ovSelect = {set(value), get(), close()}
 * ov.segmented props: {id, labelKey, options: [{value, id, labelKey}], value, onChange(value), qa (prefix of the options), class}
 *                                                                                        element .ovSegmented = {set(value), get()}
 * Keyboard: select: Enter / Space / Down open the list, Up and Down move, Enter or Space choose, Escape closes only the list (the window stays),
 * Tab closes it. Segmented: arrow keys move and choose (radio group), one tab stop.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var uid = 0;

  function nextId(prefix) {
    uid += 1;
    return prefix + '-' + uid;
  }

  // ---- ov.check -------------------------------------------------------------------------------------------------------------

  A.ui.register('ov.check', {
    build: function (p) {
      var box = h('span', { class: 'ov-check__box', attrs: { 'aria-hidden': 'true' } });
      var label = h('span', { class: 'ov-check__label', attrs: { 'data-i18n': p.labelKey }, text: A.i18n.t(p.labelKey) });
      var el = h('button', {
        class: ['ov-check', p.class],
        qa: p.qa,
        attrs: { type: 'button', role: 'checkbox', 'aria-checked': p.checked ? 'true' : 'false' }
      }, box, label);
      function get() { return el.getAttribute('aria-checked') === 'true'; }
      function set(value) { el.setAttribute('aria-checked', value ? 'true' : 'false'); }
      el.addEventListener('click', function () {
        var next = !get();
        set(next);
        if (p.onChange) p.onChange(next);
      });
      el.ovCheck = { set: set, get: get };
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Checkbox row',
      proposal: false,
      notes: 'Figma 1:34114 / 1:34122. 34 px box, 25 px gap, 48 px label. Space or Enter toggles; role="checkbox" with aria-checked.',
      examples: [
        { label: 'Checked', props: { labelKey: 'settings.autoRefresh', checked: true, qa: 'kit.check.on' } },
        { label: 'Unchecked', props: { labelKey: 'settings.sound', checked: false, qa: 'kit.check.off' } }
      ],
      states: [
        { name: 'focus', props: { labelKey: 'settings.notifications', checked: true, class: 'is-focus', qa: 'kit.check.focus' } }
      ]
    }
  });

  // ---- ov.select ------------------------------------------------------------------------------------------------------------

  A.ui.register('ov.select', {
    build: function (p) {
      var id = p.id || nextId('ov-select');
      var labelId = id + '-label';
      var valueId = id + '-value';
      var options = p.options || [];
      var current = p.value;
      var openNow = false;
      var offOutside = null;

      var label = h('span', { class: 'ov-select__label', id: labelId, attrs: { 'data-i18n': p.labelKey }, text: A.i18n.t(p.labelKey) });
      var value = h('span', { class: 'ov-select__value', id: valueId });
      var chev = h('span', { class: 'ov-select__chev', attrs: { 'aria-hidden': 'true' } });
      var button = h('button', {
        class: 'ov-select__btn',
        qa: p.qa,
        attrs: { type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-labelledby': labelId + ' ' + valueId }
      }, value, chev);
      var list = h('div', { class: 'ov-select__list', attrs: { role: 'listbox', 'aria-labelledby': labelId, hidden: true } });
      var optEls = options.map(function (o) {
        var key = o.labelKey;
        return h('button', {
          class: 'ov-select__opt',
          qa: p.optionQa ? p.optionQa + '.' + (o.id || o.value) : undefined,
          attrs: { type: 'button', role: 'option', tabindex: '-1', 'aria-selected': 'false', 'data-value': String(o.value) },
          on: { click: function () { choose(o.value); } }
        }, h('span', { class: 'ov-select__opt-text', attrs: { 'data-i18n': key }, text: A.i18n.t(key) }));
      });
      optEls.forEach(function (o) { list.appendChild(o); });
      var el = h('div', { class: ['ov-select', p.class], data: { open: 'false' } }, label, h('div', { class: 'ov-select__wrap' }, button, list));

      function labelOf(v) {
        for (var i = 0; i < options.length; i++) if (options[i].value === v) return A.i18n.t(options[i].labelKey);
        return '';
      }
      function paint() {
        var key = null;
        options.forEach(function (o, i) {
          var on = o.value === current;
          optEls[i].setAttribute('aria-selected', on ? 'true' : 'false');
          if (on) key = o.labelKey;
        });
        if (key) value.setAttribute('data-i18n', key);
        value.textContent = labelOf(current);
      }
      function setOpen(on, focusBack) {
        if (on === openNow) return;
        openNow = on;
        list.hidden = !on;
        el.setAttribute('data-open', on ? 'true' : 'false');
        button.setAttribute('aria-expanded', on ? 'true' : 'false');
        if (on) {
          var at = 0;
          options.forEach(function (o, i) { if (o.value === current) at = i; });
          if (optEls[at]) optEls[at].focus({ preventScroll: true });
          offOutside = function (e) { if (!el.contains(e.target)) setOpen(false); };
          document.addEventListener('pointerdown', offOutside, true);
        } else {
          if (offOutside) document.removeEventListener('pointerdown', offOutside, true);
          offOutside = null;
          if (focusBack) button.focus({ preventScroll: true });
        }
      }
      function choose(v) {
        var changed = v !== current;
        current = v;
        paint();
        setOpen(false, true);
        if (changed && p.onChange) p.onChange(v);
      }

      button.addEventListener('click', function () { setOpen(!openNow, false); });
      button.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          setOpen(true, false);
        }
      });
      list.addEventListener('keydown', function (e) {
        var at = optEls.indexOf(document.activeElement);
        if (e.key === 'Escape') {
          e.preventDefault(); // only the list closes; the window manager ignores an Escape that was handled
          setOpen(false, true);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          optEls[Math.min(at + 1, optEls.length - 1)].focus({ preventScroll: true });
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          optEls[Math.max(at - 1, 0)].focus({ preventScroll: true });
        } else if (e.key === 'Home') {
          e.preventDefault();
          optEls[0].focus({ preventScroll: true });
        } else if (e.key === 'End') {
          e.preventDefault();
          optEls[optEls.length - 1].focus({ preventScroll: true });
        } else if (e.key === 'Tab') {
          setOpen(false, false);
        }
      });

      el.ovSelect = {
        set: function (v) { current = v; paint(); },
        get: function () { return current; },
        close: function () { setOpen(false, false); }
      };
      paint();
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Select (language)',
      proposal: false,
      notes: 'Figma 1:34127: the closed select (fill #d9d9d9b3, black 48 px value, chevron). The option list is a PROPOSAL (Figma does not show it): a button with role="listbox" options, Escape closes only the list.',
      examples: [
        {
          label: 'Language',
          props: {
            id: 'kit-select',
            labelKey: 'settings.language',
            options: [{ value: 'ko', id: 'ko', labelKey: 'settings.lang.ko' }, { value: 'en', id: 'en', labelKey: 'settings.lang.en' }],
            value: 'en',
            qa: 'kit.select',
            optionQa: 'kit.select.option'
          }
        }
      ],
      states: []
    }
  });

  // ---- ov.segmented ---------------------------------------------------------------------------------------------------------

  A.ui.register('ov.segmented', {
    build: function (p) {
      var id = p.id || nextId('ov-seg');
      var labelId = id + '-label';
      var options = p.options || [];
      var current = p.value;
      var label = h('span', { class: 'ov-seg__label', id: labelId, attrs: { 'data-i18n': p.labelKey }, text: A.i18n.t(p.labelKey) });
      var optEls = options.map(function (o) {
        return h('button', {
          class: 'ov-seg__opt',
          qa: p.qa ? p.qa + '.' + (o.id || o.value) : undefined,
          attrs: { type: 'button', role: 'radio', 'aria-checked': 'false', tabindex: '-1', 'data-i18n': o.labelKey },
          text: A.i18n.t(o.labelKey),
          on: { click: function () { choose(o.value, true); } }
        });
      });
      var group = h('div', { class: 'ov-seg__list', attrs: { role: 'radiogroup', 'aria-labelledby': labelId } }, optEls);
      var el = h('div', { class: ['ov-seg', p.class] }, label, group);

      function paint() {
        var any = false;
        options.forEach(function (o, i) {
          var on = o.value === current;
          if (on) any = true;
          optEls[i].setAttribute('aria-checked', on ? 'true' : 'false');
          optEls[i].setAttribute('tabindex', on ? '0' : '-1');
        });
        if (!any && optEls[0]) optEls[0].setAttribute('tabindex', '0');
      }
      function choose(v, notify) {
        var changed = v !== current;
        current = v;
        paint();
        if (changed && notify && p.onChange) p.onChange(v);
      }
      A.a11y.rovingTabs(group, {
        selector: '[role="radio"]',
        orientation: 'horizontal',
        activateOnFocus: true,
        onSelect: function (node, index) { choose(options[index].value, true); }
      });

      el.ovSegmented = {
        set: function (v) { choose(v, false); },
        get: function () { return current; }
      };
      paint();
      return el;
    },
    kit: {
      group: 'Windows',
      title: 'Segmented choice',
      proposal: true,
      notes: 'PROPOSAL (not in Figma): exclusive options as a radio group (text size, day and night, effects quality). Arrow keys move and choose; one tab stop. Same colours as the Figma checkbox (blue #1E7FCC).',
      examples: [
        {
          label: 'Text size',
          props: {
            id: 'kit-seg',
            labelKey: 'settings.textSize',
            options: [{ value: 1, id: 's', labelKey: 'settings.textSize.s' }, { value: 1.15, id: 'm', labelKey: 'settings.textSize.m' }, { value: 1.3, id: 'l', labelKey: 'settings.textSize.l' }],
            value: 1.15,
            qa: 'kit.seg'
          }
        }
      ],
      states: []
    }
  });
})(window.AION);
