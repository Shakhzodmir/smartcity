/**
 * UI Kit 12/12 (part 1): the brand section. The AION wordmark, the tagline and the cyan gradient bar as the Figma footer of the main screens has
 * them (AION.kit.docs.BRAND), drawn at half the design size on a sky, with the numbers and the honest notes (Inter is not bundled, the demo does not
 * draw the footer yet). The two stops of the bar gradient are shown as colours with their contrast against white: they are for decoration, not text.
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  function lockup(scale) {
    var B = K.docs.BRAND;
    return h('div', { class: 'kit-lockup', style: { '--kit-ls': String(scale) } },
      h('div', { class: 'kit-lockup__word' },
        h('span', { class: 'kit-lockup__aion', text: B.name }),
        h('img', { class: 'kit-lockup__bar', attrs: { src: B.bar, alt: '', width: String(B.barSize[0]), height: String(B.barSize[1]) } })),
      h('p', { class: 'kit-lockup__tag', text: B.tagline }));
  }

  function buildBrand(ctx) {
    var U = K.ui;
    var D = K.docs;
    var B = D.BRAND;
    var L = K.logic;
    var F = K.frame;
    var onSky = h('div', { class: ['kit-stagebox', 'kit-brandbox'], attrs: { 'data-backdrop': 'clear' }, data: { part: 'lockup' } }, F.backdropLayers(), lockup(0.5));
    var onNight = h('div', { class: ['kit-stagebox', 'kit-brandbox'], attrs: { 'data-backdrop': 'dark' }, data: { part: 'lockup-night' } }, F.backdropLayers(), lockup(0.5));

    var stops = B.gradient.map(function (hex) {
      var ratio = L.contrast('#ffffff', hex);
      return h('li', { class: 'kit-token', data: { stop: hex } },
        h('div', { class: 'kit-swatch', style: { '--kit-sw': hex }, attrs: { role: 'img', 'aria-label': hex } }),
        h('div', { class: 'kit-token__head' }, U.code(hex),
          U.copyButton({ qa: U.qa('brand', 'copy', hex.replace('#', '')), label: t('kit.copy.name', { name: hex }), text: hex, short: true })),
        h('ul', { class: 'kit-ratios' }, K.found.ratioChip(t('kit.colors.white'), ratio)));
    });

    var specs = ['wordmark', 'tagline', 'bar', 'place', 'demo', 'people'].map(function (id) {
      return h('li', { data: { spec: id } }, U.rich(D.text('brand', id)));
    });

    return U.section({ id: 'brand', title: t('kit.sec.brand'), intro: t('kit.brand.intro') },
      h('div', { class: 'kit-brandrow' },
        h('figure', { class: 'kit-brandfig' }, onSky, h('figcaption', { class: 'kit-muted', text: t('kit.brand.on.sky') })),
        h('figure', { class: 'kit-brandfig' }, onNight, h('figcaption', { class: 'kit-muted', text: t('kit.brand.on.night') }))),
      U.subhead(t('kit.brand.specs')),
      h('ul', { class: 'kit-list kit-brandspecs' }, specs),
      U.subhead(t('kit.brand.colors')),
      U.p(t('kit.brand.colors.note'), 'kit-muted'),
      h('ul', { class: 'kit-tokens kit-tokens--compact' }, stops),
      h('div', { class: 'kit-brandbar' },
        h('span', { class: 'kit-brandbar__bar', attrs: { role: 'img', 'aria-label': B.gradient.join(' - ') } }),
        U.code('linear-gradient(90deg, ' + B.gradient.join(', ') + ')'),
        U.copyButton({ qa: U.qa('brand', 'copy-gradient'), label: t('kit.copy.name', { name: 'linear-gradient' }), text: 'linear-gradient(90deg, ' + B.gradient.join(', ') + ')', short: true })));
  }

  sections.push({ id: 'brand', group: 'brand', order: 10, titleKey: 'kit.sec.brand', build: buildBrand });
})(window.AION);
