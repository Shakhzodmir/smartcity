/**
 * cu.sightCard - the hero card "nearby cultural places" (Figma "Frame 88" of "Frame 74": 1325 x 383, radius 16, text block 595 x 297 at the
 * left, photo 535 x 306 at the right). The upper part is one button that opens the details (PROPOSAL: Figma has no interaction here):
 * four facts, the opening status, the "sample information" note and the "show route" button.
 *
 * props: {sight: an entry of AION.data.culture.get().sights | sightId, expanded: bool, class, qa}
 * data-qa: culture.sight (card), culture.sight.more (main button), culture.sight.route (route button)
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var cu = A.cu;

  function findSight(id) {
    var snap = A.data.culture && A.data.culture.get();
    var list = (snap && snap.sights) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id || (!id && i === 0)) return list[i];
    return null;
  }

  A.ui.register('cu.sightCard', {
    build: function (p) {
      var sight = p.sight || findSight(p.sightId);
      if (!sight) throw new Error('cu.sightCard needs a sight or a known sightId');
      var base = cu.uid('cu-sight');
      var ids = { title: base + '-title', head: base + '-head', text: base + '-text', lbl: base + '-lbl', details: base + '-details' };

      var facts = h('span', { class: 'cu-sight__facts' }, sight.factKeys.map(function (k) { return cu.tx('span', 'cu-bullet', k); }));
      var route = A.ui.build('ui.pill', {
        key: 'culture.route',
        qa: 'culture.sight.route',
        class: 'cu-route',
        onClick: function () { cu.openRoute(sight.routeKey); }
      });
      var routeLabel = route.querySelector('.ui-pill__text');
      routeLabel.id = base + '-routelbl';
      route.setAttribute('aria-labelledby', routeLabel.id + ' ' + ids.title);

      var details = h('div', { class: 'cu-card__details cu-sight__details', id: ids.details, attrs: { hidden: true } },
        h('div', { class: 'cu-details' },
          facts,
          h('div', { class: 'cu-details__row cu-details__row--foot' },
            A.ui.build('cu.status', { hours: sight.hours }),
            cu.tx('span', 'cu-details__note', sight.noteKey),
            route)));

      var main = h('button', {
        class: 'cu-card__main cu-sight__main',
        qa: 'culture.sight.more',
        attrs: {
          type: 'button',
          'aria-expanded': 'false',
          'aria-controls': ids.details,
          'aria-labelledby': ids.lbl + ' ' + ids.title,
          'aria-describedby': ids.head + ' ' + ids.text
        }
      },
      h('span', { class: 'cu-sight__text' },
        cu.tx('span', 'cu-sight__title', 'culture.sight.title', { id: ids.title }),
        h('span', { class: 'cu-sight__body' },
          cu.tx('span', 'cu-sight__head', sight.headKey, { id: ids.head }),
          cu.tx('span', 'cu-sight__desc', sight.textKey, { id: ids.text }))),
      h('img', { class: 'cu-sight__photo', attrs: { src: sight.photo, alt: A.i18n.t(sight.altKey), 'data-i18n-attr': 'alt:' + sight.altKey, draggable: 'false' } }),
      h('span', { class: 'cu-card__chev', attrs: { 'aria-hidden': 'true' } }),
      cu.srLabel(ids.lbl, 'culture.more'));

      var card = A.ui.build('ui.glass', {
        tag: 'article',
        radius: 16,
        class: ['cu-card', 'cu-sight', p.class],
        qa: p.qa || 'culture.sight',
        attrs: { 'aria-labelledby': ids.title },
        children: [main, details]
      });
      var toggle = cu.bindToggle(card, main, details);
      card.cuCard = toggle;
      if (p.expanded) {
        main.setAttribute('aria-expanded', 'true');
        card.classList.add('is-open');
        details.hidden = false;
      }
      return card;
    },
    kit: {
      group: 'Culture',
      title: 'Sight card (hero)',
      proposal: false,
      examples: [{ label: 'Gyeongbokgung Palace (the opened details are an addition)', props: { sightId: 'palace' } }],
      states: [
        { name: 'expanded', props: { sightId: 'palace', expanded: true } },
        { name: 'hover', props: { sightId: 'palace', class: 'is-hover' } },
        { name: 'pressed', props: { sightId: 'palace', class: 'is-pressed' } },
        { name: 'focus', props: { sightId: 'palace', class: 'is-focus' } }
      ]
    }
  });
})(window.AION);
