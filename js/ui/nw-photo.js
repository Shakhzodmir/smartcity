/**
 * nw.photo - the picture box of a news card (Figma: 320 x 261, radius 16, border 1 px #ffffffbf, shadow 0 4px 4px #00000040, object-cover)
 * and of the emergency panel (242 x 173, radius 10). The Figma frame shows photos of real people; here the picture is one of the vector
 * scenes in assets/news (made for this demo, nobody is on them).
 *
 * props: {art: 'heritage' | 'market' | 'summit' | 'gallery' | 'notice' | 'transit' | 'city', class, qa}. The size comes from a modifier class
 * (nw-photo--card, nw-photo--notice; css/ui/nw-photo.css): without one the box fills what its parent gives it. Decorative: the image has an empty alt text.
 */
(function (A) {
  'use strict';

  var h = A.dom.h;

  A.ui.register('nw.photo', {
    build: function (p) {
      return h('div', { class: ['nw-photo', p.class], qa: p.qa, data: { art: A.nw.ART.indexOf(p.art) >= 0 ? p.art : 'city' } },
        h('img', { class: 'nw-photo__img', attrs: { src: A.nw.artUrl(p.art), alt: '', draggable: 'false' } }));
    },
    kit: {
      group: 'News',
      title: 'Photo box (vector scene)',
      proposal: false,
      notes: 'The picture box of a news card (320 x 261) and of the emergency panel (242 x 173). The Figma frame shows photos of real people; the demo draws neutral vector scenes instead (assets/news). Decorative: empty alt text.',
      examples: [
        { label: 'News card (320 x 261)', props: { art: 'heritage', class: 'nw-photo--card' } },
        { label: 'Emergency panel (242 x 173)', props: { art: 'notice', class: 'nw-photo--notice' } }
      ],
      states: []
    }
  });
})(window.AION);
