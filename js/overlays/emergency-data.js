/**
 * Emergency info window, 1/2: the content (no document, no timers; tests/unit/overlay-emergency.test.mjs loads it in Node).
 *
 *   AION.emergencyData.LINES    the four lines of the design (Figma 1:33678 / MAIN 1:3971): 📞 119 – Emergency Services, 🚒 Fire Department – Local,
 *                               🏥 Nearest Hospital – City Medical Center, ⚠️ 112 - Police station
 *   AION.emergencyData.EXTRAS   more public lines the search can find (120 city information, 110 government help line, the pharmacy)
 *   AION.emergencyData.PUBLIC   the only phone numbers that may appear anywhere in the demo
 *   AION.emergencyData.find(id) one line or extra by id
 *
 * The design shows 911 (the US number); the kiosk stands in Seoul, so the first line is 119 (PROPOSAL). The fire department is reached on 119 as well.
 * The hospital and the pharmacy are fictional: there is no phone number for them (the call only shows "Demo: this would call City Medical Center").
 * Nothing here ever dials: a line only has a `target` (what the demo toast names) and the texts that explain it.
 *
 * A line: {id, emoji, number?, sep?, labelKey, infoKey, target? | targetKey?, kwKey}
 * An extra: {id, emoji, number?, nameKey, textKey, kwKey, target? | targetKey?, line} (`line`: the line of the window that explains it: the police line
 * mentions 120 and 110, the hospital line mentions the pharmacy)
 */
(function (A) {
  'use strict';

  var PUBLIC = ['119', '112', '120', '110'];

  var LINES = [
    { id: 'rescue', emoji: '📞', number: '119', sep: ' – ', labelKey: 'emergency.row.rescue', infoKey: 'emergency.info.rescue', target: '119', kwKey: 'emergency.kw.rescue' },
    { id: 'fire', emoji: '🚒', labelKey: 'emergency.row.fire', infoKey: 'emergency.info.fire', target: '119', kwKey: 'emergency.kw.fire' },
    { id: 'hospital', emoji: '🏥', labelKey: 'emergency.row.hospital', infoKey: 'emergency.info.hospital', targetKey: 'emergency.target.hospital', kwKey: 'emergency.kw.hospital' },
    { id: 'police', emoji: '⚠️', number: '112', sep: ' - ', labelKey: 'emergency.row.police', infoKey: 'emergency.info.police', target: '112', kwKey: 'emergency.kw.police' }
  ];

  var EXTRAS = [
    { id: '120', emoji: '☎️', number: '120', nameKey: 'emergency.name.120', textKey: 'emergency.text.120', kwKey: 'emergency.kw.120', target: '120', line: 'police' },
    { id: '110', emoji: '☎️', number: '110', nameKey: 'emergency.name.110', textKey: 'emergency.text.110', kwKey: 'emergency.kw.110', target: '110', line: 'police' },
    { id: 'pharmacy', emoji: '💊', nameKey: 'emergency.name.pharmacy', textKey: 'emergency.text.pharmacy', kwKey: 'emergency.kw.pharmacy', targetKey: 'emergency.name.pharmacy', line: 'hospital' }
  ];

  function find(id) {
    var all = LINES.concat(EXTRAS);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  A.emergencyData = { PUBLIC: PUBLIC, LINES: LINES, EXTRAS: EXTRAS, find: find };
})(window.AION);
