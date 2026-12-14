/**
 * UI Kit 9/12: the icon sections.
 *   icons-weather   every kind of AION.ui.weatherKinds, day and night, three sizes, built by AION.ui.build('ui.weatherIcon') (so a kind that the
 *                   weather area adds later appears here without a change)
 *   icons-glossy    the reference pictures of the ICONS page: the 20 finished glossy weather icons and the 18 utility icons (assets/kit/)
 *   icons-emoji     the emoji the design uses for its buttons and where (AION.kit.docs.EMOJI_GROUPS)
 *   icons-files     every file of assets/ from the manifest, grouped by folder, with a copy button for the name (assets/icons first)
 * Kinds that are marked PROPOSAL in the kit examples of ui.weatherIcon get the "Added in demo" badge.
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var sections = (K.sections = K.sections || []);

  function h() { return A.dom.h.apply(null, arguments); }
  function t(key, vars) { return A.i18n.t(key, vars); }

  var SIZES = [48, 111, 192];
  var FOLDER_ORDER = ['assets/icons', 'assets/wx', 'assets/transit', 'assets/overlays', 'assets/bg', 'assets/news', 'assets/culture', 'assets/kit', 'assets/fonts'];

  function folderOf(path) { return path.split('/').slice(0, -1).join('/'); }
  function nameOf(path) { return path.split('/').pop(); }

  // ---------------------------------------------------------------------------------------------------------------------------
  // weather icons

  /** True when the kit examples of ui.weatherIcon mark "<kind>, <day|night>" as a PROPOSAL (the label says so). */
  function isProposal(kind, isDay) {
    var reg = A.ui.get ? A.ui.get('ui.weatherIcon') : null;
    var examples = reg && reg.kit && reg.kit.examples ? reg.kit.examples : [];
    var start = kind + ', ' + (isDay ? 'day' : 'night');
    return examples.some(function (e) {
      var label = String((e && e.label) || '');
      return label.indexOf(start) === 0 && /PROPOSAL/i.test(label);
    });
  }

  function wxCell(kind, isDay, size) {
    var node = A.ui.build('ui.weatherIcon', { kind: kind, isDay: isDay, size: size });
    var failed = !!(node && node.classList && node.classList.contains('ui-error'));
    return h('figure', { class: 'kit-wxcell', data: { kind: kind, day: isDay ? '1' : '0', size: String(size), failed: failed ? '1' : '0' } },
      h('div', { class: 'kit-wxcell__box', style: { '--kit-wxs': size + 'px' } }, node),
      h('figcaption', { class: 'kit-wxcell__cap', text: size + ' px' }));
  }

  function buildWeather() {
    var U = K.ui;
    var kinds = Object.keys(A.ui.weatherKinds || {});
    var list = h('ul', { class: 'kit-wxlist', attrs: { 'aria-label': t('kit.sec.icons-weather') } }, kinds.map(function (kind) {
      var name = A.i18n.has('wx.kind.' + kind) ? t('wx.kind.' + kind) : kind;
      var halves = [true, false].map(function (isDay) {
        var proposal = isProposal(kind, isDay);
        return h('div', { class: 'kit-wxhalf', data: { tone: isDay ? 'day' : 'night', proposal: proposal ? '1' : '0' } },
          h('p', { class: 'kit-wxhalf__title' }, h('span', { text: t(isDay ? 'kit.day.day' : 'kit.day.night') }), proposal ? U.proposalBadge() : null),
          h('div', { class: 'kit-wxhalf__row' }, SIZES.map(function (size) { return wxCell(kind, isDay, size); })));
      });
      return h('li', { class: 'kit-wxrow', data: { kind: kind } },
        h('div', { class: 'kit-wxrow__head' }, U.code(kind), h('span', { class: 'kit-wxrow__name', text: name }),
          U.copyButton({ qa: U.qa('icons', 'copy', kind), label: t('kit.copy.name', { name: kind }), text: kind, short: true })),
        h('div', { class: 'kit-wxrow__halves' }, halves));
    }));
    return U.section({ id: 'icons-weather', title: t('kit.sec.icons-weather'), intro: t('kit.icons.weather.intro', { n: kinds.length }) },
      U.note(t('kit.icons.weather.note')),
      list);
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // the glossy sets of the design

  function fileTile(path, label) {
    var U = K.ui;
    var name = nameOf(path);
    var bare = name.replace(/\.[a-z0-9]+$/i, '');
    return h('li', { class: 'kit-iconfile', data: { file: path } },
      h('div', { class: 'kit-iconfile__pic' }, h('img', { attrs: { src: path, alt: label || bare, loading: 'lazy', decoding: 'async', width: '96', height: '96' } })),
      h('div', { class: 'kit-iconfile__cap' }, U.code(bare),
        U.copyButton({ qa: U.qa('file', folderOf(path).replace(/\//g, '-'), name), label: t('kit.copy.name', { name: bare }), text: bare, short: true })));
  }

  function setOf(folder) {
    var list = ((K.manifest && K.manifest.assets) || []).filter(function (a) { return folderOf(a.path) === folder && a.type === 'image'; });
    return list.map(function (a) { return a.path; });
  }

  function buildGlossy() {
    var U = K.ui;
    var glossy = setOf('assets/kit/glossy');
    var utility = setOf('assets/kit/utility');
    function grid(paths, qa) {
      return h('ul', { class: 'kit-iconfiles', attrs: { 'aria-label': qa } }, paths.map(function (p) { return fileTile(p); }));
    }
    return U.section({ id: 'icons-glossy', title: t('kit.sec.icons-glossy'), intro: t('kit.icons.glossy.intro') },
      U.subhead(t('kit.icons.glossy.weather', { n: glossy.length })),
      U.p(t('kit.icons.glossy.weather.note'), 'kit-muted'),
      glossy.length ? grid(glossy, t('kit.icons.glossy.weather', { n: glossy.length })) : U.p(t('kit.icons.stale'), 'kit-note'),
      U.subhead(t('kit.icons.utility', { n: utility.length })),
      U.p(t('kit.icons.utility.note'), 'kit-muted'),
      utility.length ? grid(utility, t('kit.icons.utility', { n: utility.length })) : U.p(t('kit.icons.stale'), 'kit-note'));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // emoji

  function glyph(item) {
    return String.fromCodePoint(parseInt(item[0], 16)) + (item[2] ? '️' : '');
  }

  function buildEmoji() {
    var U = K.ui;
    var D = K.docs;
    var groups = D.EMOJI_GROUPS.map(function (g) {
      var items = g.items.map(function (item) {
        var ch = glyph(item);
        return h('li', { class: 'kit-emoji', data: { cp: item[0] } },
          h('span', { class: 'kit-emoji__glyph', attrs: { 'aria-hidden': 'true' }, text: ch }),
          h('span', { class: 'kit-emoji__meta' }, U.code('U+' + item[0] + (item[2] ? ' FE0F' : '')), h('span', { class: 'kit-emoji__name', attrs: { lang: 'en' }, text: item[1] })),
          U.copyButton({ qa: U.qa('emoji', 'copy', item[0]), label: t('kit.copy.char', { name: item[1] }), text: ch, short: true }));
      });
      return h('li', { class: 'kit-emojigroup', data: { group: g.id } },
        h('p', { class: 'kit-emojigroup__title' }, D.text('emoji', g.id)),
        h('ul', { class: 'kit-emojis' }, items),
        h('p', { class: 'kit-emojigroup__files' }, g.files.map(function (f, i) { return [i ? ' ' : '', U.code(f)]; })));
    });
    return U.section({ id: 'icons-emoji', title: t('kit.sec.icons-emoji'), intro: t('kit.icons.emoji.intro') },
      U.note(t('kit.icons.emoji.note')),
      h('ul', { class: 'kit-emojigroups' }, groups));
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // every file of assets/

  function assetCard(a) {
    var U = K.ui;
    var name = nameOf(a.path);
    var isImage = a.type === 'image';
    var dims = a.w && a.h ? a.w + ' x ' + a.h + ' px, ' : '';
    return h('li', { class: 'kit-asset', data: { file: a.path, type: a.type } },
      h('div', { class: 'kit-asset__pic' }, isImage
        ? h('img', { attrs: { src: a.path, alt: '', loading: 'lazy', decoding: 'async' } })
        : h('span', { class: 'kit-asset__ext', text: a.ext })),
      h('div', { class: 'kit-asset__meta' },
        h('div', { class: 'kit-asset__name' }, U.code(name),
          U.copyButton({ qa: U.qa('file', folderOf(a.path).replace(/\//g, '-'), name), label: t('kit.copy.file', { file: a.path }), text: a.path, short: true })),
        h('p', { class: 'kit-asset__info', text: dims + K.logic.formatBytes(a.bytes) })));
  }

  function buildFiles() {
    var U = K.ui;
    var assets = (K.manifest && K.manifest.assets) || [];
    var byFolder = {};
    assets.forEach(function (a) { var f = folderOf(a.path); (byFolder[f] = byFolder[f] || []).push(a); });
    var folders = Object.keys(byFolder).sort(function (a, b) {
      var ia = FOLDER_ORDER.indexOf(a);
      var ib = FOLDER_ORDER.indexOf(b);
      if (ia < 0) ia = FOLDER_ORDER.length;
      if (ib < 0) ib = FOLDER_ORDER.length;
      return ia - ib || (a < b ? -1 : a > b ? 1 : 0);
    });
    var blocks = folders.map(function (folder) {
      var files = byFolder[folder].slice().sort(function (a, b) { return a.path < b.path ? -1 : 1; });
      var bytes = files.reduce(function (sum, a) { return sum + (a.bytes || 0); }, 0);
      return h('section', { class: 'kit-assets', data: { folder: folder }, attrs: { 'aria-label': folder } },
        h('h3', { class: 'kit-sub' }, U.code(folder), ' ', h('span', { class: 'kit-muted', text: t('kit.icons.files.count', { n: files.length, size: K.logic.formatBytes(bytes) }) })),
        h('ul', { class: 'kit-assetlist' }, files.map(assetCard)));
    });
    return U.section({ id: 'icons-files', title: t('kit.sec.icons-files'), intro: t('kit.icons.files.intro', { n: assets.length }) }, blocks);
  }

  sections.push({ id: 'icons-weather', group: 'icons', order: 10, titleKey: 'kit.sec.icons-weather', build: buildWeather });
  sections.push({ id: 'icons-glossy', group: 'icons', order: 20, titleKey: 'kit.sec.icons-glossy', build: buildGlossy });
  sections.push({ id: 'icons-emoji', group: 'icons', order: 30, titleKey: 'kit.sec.icons-emoji', build: buildEmoji });
  sections.push({ id: 'icons-files', group: 'icons', order: 40, titleKey: 'kit.sec.icons-files', build: buildFiles });
})(window.AION);
