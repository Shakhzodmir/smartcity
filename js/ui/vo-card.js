/**
 * Voice area components 6/8: the route cards (Figma 1:5185: three cards 459 x 874, gap 29).
 *
 *   vo.step       one numbered step of a card         props {step: {n, kind, title, badge: {text, tone} | null, d1, d2}}
 *   vo.statsPill  the pill at the foot of a card      props {stats: [{key, label, value}]}
 *   vo.routeCard  one card                            props {card: AION.voiceView.card(...), active, tabbable, onSelect(index, via)}
 *                 el.voUpdate({active, tabbable})
 *   vo.cardRow    the three cards as ONE radio group  props {cards: [card], active: index, onSelect(index, via)}   el.voUpdate({cards, active})
 *                 via = 'pointer' (tap or Enter / Space: the screen reads the chosen route aloud) | 'arrow' (arrow keys only move the choice, silently)
 *
 * The active card has the 4 px green frame (Figma: the recommended card); the "recommended" badge stays on the fastest card. The frame is an overlay
 * (a pseudo element), so choosing another card moves nothing: the Figma positions are the same for the 1 px and the 4 px frame.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  function img(src, cls) {
    return h('img', { class: cls, attrs: { src: src, alt: '', draggable: 'false' } });
  }

  // literal cards for the UI Kit examples (the kit page has no data modules; an example is plain data)
  var KIT_METRO = {
    id: 'metro', index: 0, recommended: true, icon: 'metro', title: '지하철 2호선', duration: '16 분', minutes: 16,
    steps: [
      { n: 1, kind: 'metro-board', title: '지하철 2호선 탑승', badge: { text: '2 호선', tone: 'green' }, d1: '방향: 홍대입구', d2: '3번 승강장 • 다음 열차: 2분' },
      { n: 2, kind: 'metro-ride', title: '3개 역 이동', badge: null, d1: '서울역 → 시청 → 신촌 → 홍대입구', d2: '소요 시간: 11분' },
      { n: 3, kind: 'exit', title: '홍대역 하차', badge: null, d1: '9번 출구: 쇼핑가', d2: '5번 출구: 홍익대학교' }
    ],
    stats: [{ key: 'distance', label: '거리', value: '8.2 km' }, { key: 'cost', label: '요금', value: '₩1,400' }, { key: 'stops', label: '정거장', value: '3' }]
  };
  var KIT_BUS = {
    id: 'bus', index: 2, recommended: false, icon: 'bus', title: '직행 271번 버스', duration: '35 분', minutes: 35,
    steps: [
      { n: 1, kind: 'bus-board', title: '271 번 버스 탑승', badge: { text: '271 버스', tone: 'bus' }, d1: '직행버스', d2: '4번 승강장 • 도착: 5분' },
      { n: 2, kind: 'bus-ride', title: '홍대입구까지 이동', badge: null, d1: '직행 경로, 환승 없음', d2: '약 12개 정거장, 30분' },
      { n: 3, kind: 'bus-exit', title: '홍대입구역 하차', badge: null, d1: '정문에서 하차', d2: '9번 출구 근처' }
    ],
    stats: [{ key: 'distance', label: '거리', value: '11.5 km' }, { key: 'cost', label: '요금', value: '₩1,300' }, { key: 'stops', label: '정거장', value: '12' }]
  };

  // ---- one step ----------------------------------------------------------------------------------------------------------------------------------
  A.ui.register('vo.step', {
    build: function (p) {
      var s = p.step || {};
      var line1 = h('p', { class: 'vo-step__line vo-step__line--1' },
        s.badge ? h('span', { class: 'vo-badge vo-badge--' + s.badge.tone, text: s.badge.text }) : null,
        h('span', { class: 'vo-step__d1', text: s.d1 || '' }));
      return h('li', { class: 'vo-step', data: { kind: s.kind || '', n: s.n, badge: s.badge ? '1' : '0' } },
        h('span', { class: 'vo-step__num', attrs: { 'aria-hidden': 'true' }, text: String(s.n || '') }),
        h('div', { class: 'vo-step__body' },
          h('p', { class: 'vo-step__title', text: s.title || '' }),
          line1,
          h('p', { class: 'vo-step__line vo-step__line--2', text: s.d2 || '' })));
    },
    kit: {
      group: 'Voice',
      title: 'Route step',
      proposal: false,
      notes: 'One numbered step of a route card: title Bold 25, a badge (line or bus) in front of the first detail line, Regular 18 details. Positioned by the card.',
      examples: [
        { label: 'With a line badge', props: { step: { n: 1, kind: 'metro-board', title: '지하철 2호선 탑승', badge: { text: '2 호선', tone: 'green' }, d1: '방향: 홍대입구', d2: '3번 승강장 • 다음 열차: 2분' } } },
        { label: 'Without a badge', props: { step: { n: 3, kind: 'exit', title: '홍대역 하차', badge: null, d1: '9번 출구: 쇼핑가', d2: '5번 출구: 홍익대학교' } } }
      ],
      states: [{ name: 'bus badge', props: { step: { n: 1, kind: 'bus-board', title: '101 번 버스 탑승', badge: { text: '101 버스', tone: 'bus' }, d1: '일반버스', d2: '4번 승강장 • 도착: 5분' } } }]
    }
  });

  // ---- the stats pill ----------------------------------------------------------------------------------------------------------------------------
  A.ui.register('vo.statsPill', {
    build: function (p) {
      var list = Array.isArray(p.stats) ? p.stats : [];
      return h('dl', { class: 'vo-stats' }, list.map(function (st, i) {
        return h('div', { class: 'vo-stat', data: { key: st.key || '', col: i } },
          h('dt', { class: 'vo-stat__label', text: st.label }), h('dd', { class: 'vo-stat__value', text: st.value }));
      }));
    },
    kit: {
      group: 'Voice',
      title: 'Route statistics',
      proposal: false,
      notes: 'The pill at the foot of a route card (409 x 113): distance, cost, stops; label Regular 17, value Bold 20.',
      examples: [{ label: 'Metro route', props: { stats: [{ key: 'distance', label: '거리', value: '8.2 km' }, { key: 'cost', label: '요금', value: '₩1,400' }, { key: 'stops', label: '정거장', value: '3' }] } }],
      states: []
    }
  });

  // ---- one card ----------------------------------------------------------------------------------------------------------------------------------
  A.ui.register('vo.routeCard', {
    build: function (p) {
      var c = p.card;
      var t = A.i18n.t;
      var steps = h('ol', { class: 'vo-steps' },
        h('span', { class: 'vo-steps__line vo-steps__line--1', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'vo-steps__line vo-steps__line--2', attrs: { 'aria-hidden': 'true' } }),
        c.steps.map(function (s) { return A.ui.build('vo.step', { step: s }); }));
      var tile = h('span', { class: 'vo-card__tile', attrs: { 'aria-hidden': 'true' } },
        c.icon === 'bus' ? img('assets/icons/vo-bus.png', 'vo-card__bus') : h('span', { class: 'vo-card__emoji', text: '🚇' }));
      var label = c.title + ', ' + c.duration;
      var el = h('div', {
        class: 'vo-card',
        qa: 'voice.card.' + (c.index + 1),
        attrs: { role: 'radio', 'aria-checked': 'false', tabindex: '-1', 'aria-label': label },
        data: { index: c.index, id: c.id },
        on: {
          click: function () { if (typeof p.onSelect === 'function') p.onSelect(c.index, 'pointer'); },
          keydown: function (e) {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
              e.preventDefault();
              if (typeof p.onSelect === 'function') p.onSelect(c.index, 'pointer');
            }
          }
        }
      },
      h('span', { class: 'vo-card__frame', attrs: { 'aria-hidden': 'true' } }),
      c.recommended ? h('span', { class: 'vo-card__badge', text: t('voice.recommended'), attrs: { 'data-i18n': 'voice.recommended' } }) : null,
      h('div', { class: 'vo-card__head' }, tile, h('div', { class: 'vo-card__title' }, h('p', { class: 'vo-card__name', text: c.title }), h('p', { class: 'vo-card__dur', text: c.duration }))),
      h('span', { class: 'vo-card__rule', attrs: { 'aria-hidden': 'true' } }),
      steps,
      A.ui.build('vo.statsPill', { stats: c.stats }));
      if (c.recommended) el.setAttribute('aria-label', label + ', ' + t('voice.recommended'));
      el.voUpdate = function (np) {
        if (np.active !== undefined) {
          el.classList.toggle('is-active', !!np.active);
          el.setAttribute('aria-checked', np.active ? 'true' : 'false');
        }
        if (np.tabbable !== undefined) el.setAttribute('tabindex', np.tabbable ? '0' : '-1');
      };
      el.voUpdate({ active: !!p.active, tabbable: p.tabbable !== false && !!p.active });
      return el;
    },
    kit: {
      group: 'Voice',
      title: 'Route card',
      proposal: false,
      notes: 'One of the three route cards (459 x 874). The active card has the 4 px green frame, the fastest one carries the "recommended" badge.',
      examples: [
        { label: 'Metro, recommended and active', props: { active: true, card: KIT_METRO } },
        { label: 'Bus, not active', props: { active: false, card: KIT_BUS } }
      ],
      states: []
    }
  });

  // ---- the row of three cards = one radio group -------------------------------------------------------------------------------------------------
  A.ui.register('vo.cardRow', {
    build: function (p) {
      var row = h('div', {
        class: 'vo-cards',
        qa: 'voice.cards',
        attrs: { role: 'radiogroup', 'aria-label': A.i18n.t('voice.cards.label'), 'data-i18n-attr': 'aria-label:voice.cards.label' }
      });
      var cards = [];
      var active = 0;
      var onSelect = typeof p.onSelect === 'function' ? p.onSelect : function () {};
      var roving = A.a11y.rovingTabs(row, {
        selector: '[role="radio"]',
        orientation: 'horizontal',
        activateOnFocus: true,
        onSelect: function (el, i) { onSelect(i, 'arrow'); }
      });

      function mark() {
        cards.forEach(function (c, i) { c.voUpdate({ active: i === active, tabbable: i === active }); });
        if (cards[active]) roving.setActive(cards[active]);
      }

      row.voUpdate = function (np) {
        if (Array.isArray(np.cards)) {
          A.dom.clear(row);
          cards = np.cards.map(function (c) {
            return A.ui.build('vo.routeCard', { card: c, active: false, onSelect: onSelect });
          });
          cards.forEach(function (c) { row.appendChild(c); });
        }
        if (typeof np.active === 'number') active = Math.max(0, Math.min(cards.length - 1, np.active));
        mark();
      };
      row.voCard = function (i) { return cards[i] || null; };
      row.voUpdate({ cards: p.cards || [], active: p.active || 0 });
      return row;
    },
    kit: {
      group: 'Voice',
      title: 'Route card row',
      proposal: false,
      notes: 'The three route cards as one radio group: arrow keys move the choice, Enter or Space chooses and has the answer read aloud.',
      examples: [{ label: 'Two cards, the first one chosen', props: { cards: [KIT_METRO, KIT_BUS], active: 0 } }],
      states: []
    }
  });
})(window.AION);
