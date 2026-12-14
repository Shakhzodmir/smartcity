/**
 * cu.placeCard - a restaurant or cafe card (Figma "Frame 88" / "Frame 90": 1325 x 323, radius 16, photo 578 x 272 at the left, texts 639 x 273
 * at the right: name Bold 38 px, quote Regular 34 px, hours Bold 30 px, phone and address rows with an icon). In Figma the whole card is a link
 * to a TripAdvisor page; here (PROPOSAL) the upper part is one button that opens the details: opening status, walking time, signature dishes
 * and the "show route" button, which opens the search window with the place name (AION.overlay.open('search', {query})).
 * All businesses are fictional (see js/data/culture.js).
 *
 * props: {place: an entry of AION.data.culture.get().restaurants / cafes | placeId, expanded: bool, class, qa (prefix, default culture.place.<id>)}
 * data-qa: culture.place.<id> (card), culture.place.<id>.more (main button), culture.place.<id>.route (route button)
 */
(function (A) {
  'use strict';

  var h = A.dom.h;
  var cu = A.cu;

  function findPlace(id) {
    var snap = A.data.culture && A.data.culture.get();
    var all = snap ? snap.restaurants.concat(snap.cafes) : [];
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function icon(src, w, hgt) {
    return h('img', { class: 'cu-place__icon', attrs: { src: src, alt: '', width: w, height: hgt, draggable: 'false' } });
  }

  A.ui.register('cu.placeCard', {
    build: function (p) {
      var place = p.place || findPlace(p.placeId);
      if (!place) throw new Error('cu.placeCard needs a place or a known placeId');
      var id = place.id;
      var qa = p.qa || 'culture.place.' + id;
      var base = cu.uid('cu-place-' + id);
      var ids = {
        name: base + '-name', quote: base + '-quote', hours: base + '-hours', phone: base + '-phone', addr: base + '-addr',
        lbl: base + '-lbl', details: base + '-details'
      };

      var info = h('span', { class: 'cu-place__info' },
        cu.tx('span', 'cu-place__name', place.nameKey, { id: ids.name }),
        h('span', { class: 'cu-place__text' },
          cu.tx('span', 'cu-place__quote', place.quoteKey, { id: ids.quote }),
          h('span', { class: 'cu-place__hours', id: ids.hours },
            cu.tx('span', '', 'culture.hours'), ': ', cu.tx('span', '', place.hoursKey))),
        h('span', { class: 'cu-place__row', id: ids.phone }, icon('assets/culture/cu-phone.svg', 29.554, 38.51), h('span', { class: 'cu-place__line', text: place.phone })),
        h('span', { class: 'cu-place__row', id: ids.addr }, icon('assets/culture/cu-pin.svg', 32, 36.72), cu.tx('span', 'cu-place__line', place.addressKey)));

      var main = h('button', {
        class: 'cu-card__main cu-place__main',
        qa: qa + '.more',
        attrs: {
          type: 'button',
          'aria-expanded': 'false',
          'aria-controls': ids.details,
          'aria-labelledby': ids.lbl + ' ' + ids.name,
          'aria-describedby': [ids.quote, ids.hours, ids.phone, ids.addr].join(' ')
        }
      },
      h('img', { class: 'cu-place__photo', attrs: { src: place.photo, alt: A.i18n.t(place.altKey), 'data-i18n-attr': 'alt:' + place.altKey, draggable: 'false' } }),
      info,
      h('span', { class: 'cu-card__chev', attrs: { 'aria-hidden': 'true' } }),
      cu.srLabel(ids.lbl, 'culture.more'));

      var route = A.ui.build('ui.pill', {
        key: 'culture.route',
        qa: qa + '.route',
        class: 'cu-route',
        onClick: function () { cu.openRoute(place.nameKey); }
      });
      var routeLabel = route.querySelector('.ui-pill__text');
      routeLabel.id = base + '-routelbl';
      route.setAttribute('aria-labelledby', routeLabel.id + ' ' + ids.name);

      var details = h('div', { class: 'cu-card__details cu-place__details', id: ids.details, attrs: { hidden: true } },
        h('div', { class: 'cu-details' },
          h('div', { class: 'cu-details__row' },
            A.ui.build('cu.status', { hours: place.hours }),
            cu.tx('span', 'cu-details__walk', place.walkKey)),
          h('div', { class: 'cu-details__row cu-details__row--foot' },
            cu.tx('span', 'cu-details__label', 'culture.dishes'),
            h('span', { class: 'cu-details__tags' }, place.dishKeys.map(function (k) { return A.ui.build('cu.tag', { key: k }); })),
            route)));

      var card = A.ui.build('ui.glass', {
        tag: 'article',
        radius: 16,
        class: ['cu-card', 'cu-place', 'cu-place--' + place.kind, p.class],
        qa: qa,
        attrs: { 'aria-labelledby': ids.name },
        children: [main, details]
      });
      card.cuCard = cu.bindToggle(card, main, details);
      if (p.expanded) {
        main.setAttribute('aria-expanded', 'true');
        card.classList.add('is-open');
        details.hidden = false;
      }
      return card;
    },
    kit: {
      group: 'Culture',
      title: 'Place card (restaurant, cafe)',
      proposal: false,
      examples: [
        { label: 'Restaurant (the opened details are an addition)', props: { placeId: 'eats1' } },
        { label: 'Cafe', props: { placeId: 'cafe2' } }
      ],
      states: [
        { name: 'expanded', props: { placeId: 'eats2', expanded: true } },
        { name: 'hover', props: { placeId: 'eats1', class: 'is-hover' } },
        { name: 'pressed', props: { placeId: 'eats1', class: 'is-pressed' } },
        { name: 'focus', props: { placeId: 'eats1', class: 'is-focus' } }
      ]
    }
  });
})(window.AION);
