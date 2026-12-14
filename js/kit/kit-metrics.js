/**
 * UI Kit 8/12: foundations, part 2 - spacing, radii, blur, shadows, layers. Every sample is drawn from the live custom property
 * (var(--sp-20), var(--r-14), ...), so it shows what the demo uses; names and usage texts come from the manifest.
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  function buildSpacing(ctx) {
    var F = K.found;
    var cards = F.tokens('spacing').map(function (tok) {
      var sample = h('div', { class: 'kit-space', attrs: { role: 'img', 'aria-label': tok.name } }, h('span', { class: 'kit-space__bar', style: { '--kit-len': 'var(' + tok.name + ')' } }));
      return F.tokenCard(ctx, tok, sample);
    });
    return K.ui.section({ id: 'spacing', title: t('kit.sec.spacing'), intro: t('kit.spacing.intro') }, F.grid(cards, 'kit-tokens--compact'));
  }

  function buildRadius(ctx) {
    var F = K.found;
    var cards = F.tokens('radius').map(function (tok) {
      var sample = h('div', { class: 'kit-radius', style: { '--kit-r': 'var(' + tok.name + ')' }, attrs: { role: 'img', 'aria-label': tok.name } });
      return F.tokenCard(ctx, tok, sample);
    });
    return K.ui.section({ id: 'radius', title: t('kit.sec.radius'), intro: t('kit.radius.intro') }, F.grid(cards));
  }

  function buildBlur(ctx) {
    var F = K.found;
    var cards = F.tokens('blur').map(function (tok) {
      var sample = h('div', { class: 'kit-blur', attrs: { role: 'img', 'aria-label': tok.name } },
        h('span', { class: 'kit-blur__stripes' }), h('span', { class: 'kit-blur__glass', style: { '--kit-blur': 'var(' + tok.name + ')' } }));
      return F.tokenCard(ctx, tok, sample);
    });
    return K.ui.section({ id: 'blur', title: t('kit.sec.blur'), intro: t('kit.blur.intro') }, F.grid(cards));
  }

  function buildShadows(ctx) {
    var F = K.found;
    var cards = F.tokens('shadow').map(function (tok) {
      var isText = /^--sh-text/.test(tok.name);
      var sample = isText
        ? h('div', { class: 'kit-shadow kit-shadow--text', attrs: { role: 'img', 'aria-label': tok.name } }, h('span', { class: 'kit-shadow__text', style: { '--kit-sh': 'var(' + tok.name + ')' }, text: t('kit.type.sample.ko') + ' ' + t('kit.type.sample.en') }))
        : h('div', { class: 'kit-shadow kit-shadow--box', attrs: { role: 'img', 'aria-label': tok.name } }, h('span', { class: 'kit-shadow__box', style: { '--kit-sh': 'var(' + tok.name + ')' } }));
      return F.tokenCard(ctx, tok, sample, h('p', { class: 'kit-token__tag', text: isText ? t('kit.shadows.text') : t('kit.shadows.box') }));
    });
    return K.ui.section({ id: 'shadows', title: t('kit.sec.shadows'), intro: t('kit.shadows.intro') }, F.grid(cards));
  }

  var LAYER_USE = { bg: 'kit.layers.bg', fx: 'kit.layers.fx', content: 'kit.layers.content', rail: 'kit.layers.rail', overlay: 'kit.layers.overlay', toast: 'kit.layers.toast', voice: 'kit.layers.voice' };

  function buildLayers(ctx) {
    var F = K.found;
    var list = F.tokens('layer');
    var stack = h('ol', { class: 'kit-layers', attrs: { 'aria-label': t('kit.sec.layers') } }, list.map(function (tok, i) {
      var key = tok.name.replace(/^--z-/, '');
      return h('li', { class: 'kit-layer', style: { '--kit-i': String(i), '--kit-n': String(list.length) }, data: { token: tok.name, z: F.live(ctx, tok.name, 'day') } },
        h('span', { class: 'kit-layer__z', text: F.live(ctx, tok.name, 'day') }),
        F.tokenHead(tok), h('span', { class: 'kit-layer__use', text: LAYER_USE[key] ? t(LAYER_USE[key]) : (tok.usage || '') }));
    }));
    return K.ui.section({ id: 'layers', title: t('kit.sec.layers'), intro: t('kit.layers.intro') }, stack);
  }

  sections.push({ id: 'spacing', group: 'foundations', order: 50, titleKey: 'kit.sec.spacing', build: buildSpacing });
  sections.push({ id: 'radius', group: 'foundations', order: 60, titleKey: 'kit.sec.radius', build: buildRadius });
  sections.push({ id: 'blur', group: 'foundations', order: 70, titleKey: 'kit.sec.blur', build: buildBlur });
  sections.push({ id: 'shadows', group: 'foundations', order: 80, titleKey: 'kit.sec.shadows', build: buildShadows });
  sections.push({ id: 'layers', group: 'foundations', order: 90, titleKey: 'kit.sec.layers', build: buildLayers });
})(window.AION);
