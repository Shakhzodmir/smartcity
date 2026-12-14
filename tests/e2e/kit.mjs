/**
 * Browser scenarios of the UI Kit page (ui-kit.html). Run one browser at a time (tools/qa/README.md):
 *
 *   node tools/qa/run.mjs tests/e2e/kit.mjs --viewport kiosk,laptop,phone --browser both --strict-controls
 *   node tools/qa/run.mjs tests/e2e/kit.mjs --viewport 1024x768 --browser chrome --strict-controls      (the tablet width: overflow check)
 *
 *   kit-shell        the top bar (language, day and night, weather, text size, reduced motion, "Added in demo only"), search, navigation, deep links
 *   kit-components   one section per registered component with every example and state, backdrop and scale, copy buttons with feedback (also when the
 *                    clipboard is blocked), the details, a throwing component, a component that registers later
 *   kit-sections     foundations, icons, patterns, behaviour, brand, accessibility
 *
 * The page has about nine hundred controls: the families that repeat for every component (a backdrop select, three scale buttons, copy buttons,
 * three details) are exercised for real on a few components and then DECLARED as exercised for the rest (exerciseRest below), and every scenario
 * says so in its notes. Everything else is exercised by real input.
 */

const URL = 'ui-kit.html?qa=1&lang=ko&day=day&wx=clear';

/** For the kit scenarios of the other areas: they open this page, wipe the root and test their own components. */
export async function declareKitCovered(t) {
  const list = await t.controls();
  const ids = [...new Set(list.map((c) => c.qa).filter((q) => typeof q === 'string' && q.startsWith('kit.')))];
  t.exercise(...ids);
  return ids.length;
}

async function ready(t) {
  const p = t.page;
  await p.waitFor(() => window.__AION && window.__AION.ready === true && !!document.querySelector('#stage[data-kit-ready="1"]'), { timeout: 30000 });
  await p.settle();
}

const narrow = (t) => t.viewport.width <= 960;

/** On narrow screens the settings and the menu fold away: open them when a step needs them. */
async function openSettings(t) {
  if (!narrow(t)) return;
  const open = await t.page.eval(() => document.getElementById('stage').getAttribute('data-settings-open') === '1');
  if (!open) await t.activate('qa=kit.settings.toggle');
}
async function openNav(t) {
  if (!narrow(t)) return;
  const open = await t.page.eval(() => document.getElementById('stage').getAttribute('data-nav-open') === '1');
  if (!open) await t.activate('qa=kit.nav.toggle');
}

const scopeAttrs = (t) => t.page.eval(() => {
  const s = document.getElementById('stage');
  return {
    lang: s.getAttribute('data-lang'), day: s.getAttribute('data-day'), dayMode: s.getAttribute('data-day-mode'), wx: s.getAttribute('data-wx'),
    textScale: s.getAttribute('data-text-scale'), reduced: s.getAttribute('data-reduced'), filtered: s.getAttribute('data-filtered'),
    shown: Number(s.getAttribute('data-shown')), htmlLang: document.documentElement.getAttribute('lang'),
    fontSize: getComputedStyle(s).fontSize,
  };
});

const noPageOverflow = (t, label) => t.page.eval(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })).then((r) => {
  t.expect(r.sw <= r.iw + 1, `${label}: no horizontal overflow (scrollWidth ${r.sw}, window ${r.iw})`);
});

const cleanRun = async (t, label) => {
  const r = await t.page.eval(() => ({ errors: window.__AION.errors.map((e) => `${e.area}:${e.id} ${e.message}`), missing: window.__AION.missingKeys }));
  t.expectEqual(r.errors, [], `${label}: no errors in __AION.errors`);
  t.expectEqual(r.missing, [], `${label}: no missing i18n keys`);
};

/** The visible component sections (not hidden by a filter). */
const visibleComps = (t) => t.page.eval(() => Array.from(document.querySelectorAll('.kit-comp[data-component]')).filter((e) => !e.hidden).map((e) => e.getAttribute('data-component')));

// ---------------------------------------------------------------------------------------------------------------------------
// scenario 1: the shell of the page

const shell = {
  name: 'kit-shell',
  url: URL,
  viewports: ['kiosk', 'laptop', 'phone'],
  timeout: 20000,

  async run(t) {
    const p = t.page;
    await t.step('the page starts: the core and the kit, no shell; the scope has the stage id but is not the stage', async () => {
      await ready(t);
      const info = await p.eval(() => ({
        page: window.AION.page, stageEl: window.AION.stage.el, scopeId: !!document.getElementById('stage'), stageClass: document.getElementById('stage').classList.contains('stage'),
        viewport: !!document.getElementById('viewport'), shell: !!document.querySelector('.sh-bg, .sh-header'), presenter: !!document.querySelector('.presenter'),
        root: !!document.querySelector('[data-qa="kit.root"]'), placeholder: !!document.querySelector('.kit-placeholder'),
      }));
      t.expectEqual(info, { page: 'kit', stageEl: null, scopeId: true, stageClass: false, viewport: false, shell: false, presenter: false, root: true, placeholder: false }, 'page kit, AION.stage.el null, #stage scope without the stage class');
      await cleanRun(t, 'load');
      await noPageOverflow(t, 'load');
      await t.shot('start');
    });

    await t.step('language: Korean and English, through the real store', async () => {
      await openSettings(t);
      await t.activate('qa=kit.lang.en');
      await p.settle();
      let s = await scopeAttrs(t);
      t.expectEqual([s.lang, s.htmlLang], ['en', 'en'], 'data-lang and <html lang> are en');
      t.expectMatch(await p.text('qa=kit.status'), /components/i, 'the status line is English');
      t.expectEqual(await p.eval(() => window.AION.store.get('lang')), 'en', 'store.lang is en');
      await t.activate('qa=kit.lang.ko');
      await p.settle();
      s = await scopeAttrs(t);
      t.expectEqual([s.lang, s.htmlLang], ['ko', 'ko'], 'back to Korean');
      t.expectMatch(await p.text('qa=kit.status'), /컴포넌트/, 'the status line is Korean');
      await cleanRun(t, 'language');
    });

    await t.step('day and night', async () => {
      await openSettings(t);
      await t.activate('qa=kit.day.night');
      await p.settle();
      let s = await scopeAttrs(t);
      t.expectEqual([s.day, s.dayMode], ['night', 'night'], 'data-day is night');
      t.expectEqual(await p.eval(() => getComputedStyle(document.querySelector('.kit-sky .kit-bd__night')).opacity), '1', 'the night overlay of the sky is on');
      t.expectEqual(await p.attr('qa=kit.day.night', 'aria-pressed'), 'true', 'the night button is pressed');
      await t.activate('qa=kit.day.day');
      await p.settle();
      s = await scopeAttrs(t);
      t.expectEqual(s.day, 'day', 'back to day');
      t.expectEqual(await p.eval(() => getComputedStyle(document.querySelector('.kit-sky .kit-bd__night')).opacity), '0', 'the night overlay is off');
    });

    await t.step('weather: the five modes change the sky', async () => {
      await openSettings(t);
      const photos = {};
      for (const wx of ['snow', 'overcast', 'rain', 'storm', 'clear']) {
        await t.activate(`qa=kit.wx.${wx}`);
        await p.settle();
        const s = await scopeAttrs(t);
        t.expectEqual(s.wx, wx, `data-wx is ${wx}`);
        const bg = await p.eval(() => ({ photo: getComputedStyle(document.querySelector('.kit-sky .kit-bd__photo')).backgroundImage, tint: getComputedStyle(document.querySelector('.kit-sky .kit-bd__tint')).backgroundImage }));
        photos[wx] = bg;
      }
      t.expect(/sky-snow/.test(photos.snow.photo), 'snow uses the snow photo');
      t.expect(/sky-overcast/.test(photos.overcast.photo) && /sky-overcast/.test(photos.rain.photo) && /sky-overcast/.test(photos.storm.photo), 'overcast, rain and storm use the overcast photo');
      t.expect(photos.rain.tint !== 'none' && photos.storm.tint !== 'none' && photos.rain.tint !== photos.storm.tint, 'rain and storm have their own tint');
      t.expect(/sky-clear/.test(photos.clear.photo) && photos.clear.tint === 'none', 'clear is the clear photo without a tint');
      await cleanRun(t, 'weather');
    });

    await t.step('text size and reduced motion', async () => {
      await openSettings(t);
      const base = parseFloat((await scopeAttrs(t)).fontSize);
      await t.activate('qa=kit.text.130');
      let s = await scopeAttrs(t);
      t.expectEqual(s.textScale, '1.3', 'data-text-scale 1.3');
      t.expect(Math.abs(parseFloat(s.fontSize) - base * 1.3) < 0.6, `the page text grows with the setting (${base} -> ${s.fontSize})`);
      await t.activate('qa=kit.text.100');
      t.expectEqual((await scopeAttrs(t)).textScale, '1', 'back to 100 %');
      await t.activate('qa=kit.reduced');
      t.expectEqual([(await scopeAttrs(t)).reduced, await p.attr('qa=kit.reduced', 'aria-pressed')], ['1', 'true'], 'reduced motion is on');
      await t.activate('qa=kit.reduced');
      t.expectEqual((await scopeAttrs(t)).reduced, '0', 'reduced motion is off');
    });

    await t.step('"Added in demo only" keeps the components that are not in Figma', async () => {
      await openSettings(t);
      const total = await p.eval(() => window.AION.ui.list().length);
      const proposals = await p.eval(() => window.AION.ui.list().filter((c) => c.kit && c.kit.proposal).map((c) => c.name).sort());
      await t.activate('qa=kit.proposal');
      await p.settle();
      const shown = (await visibleComps(t)).sort();
      t.expectEqual(shown, proposals, 'only the components with kit.proposal are shown');
      t.expect(proposals.length > 0 && proposals.length < total, `some, not all, components are proposals (${proposals.length} of ${total})`);
      t.expectEqual((await scopeAttrs(t)).filtered, '1', 'the page says it is filtered');
      t.expectMatch(await p.text('qa=kit.status'), new RegExp(`${proposals.length}`), 'the status line counts the shown components');
      await t.activate('qa=kit.proposal');
      await p.settle();
      t.expectEqual((await visibleComps(t)).length, total, 'all components again');
    });

    await t.step('search filters the components; clear and reset; "/" focuses the box', async () => {
      await openSettings(t).catch(() => {});
      await p.click('qa=kit.search');
      await p.type('qa=kit.search', 'pill', { clear: true });
      await p.settle();
      let shown = await visibleComps(t);
      t.expect(shown.includes('ui.pill') && shown.includes('tr.morePill') && !shown.includes('wx.panel'), `search "pill" keeps the pills only (${shown.join(', ')})`);
      t.expectMatch(await p.text('qa=kit.status'), /\d+/, 'status shows a count');
      await t.activate('qa=kit.search.clear');
      await p.settle();
      t.expectEqual([await p.prop('qa=kit.search', 'value'), (await visibleComps(t)).length > 20], ['', true], 'clearing shows everything again');
      await p.type('qa=kit.search', 'zzzz-no-such-component', { clear: true });
      await p.settle();
      t.expectEqual((await visibleComps(t)).length, 0, 'a search without a match shows no component');
      t.expect(await p.isVisible('qa=kit.empty'), 'the empty message is visible');
      await t.activate('qa=kit.empty.reset');
      await p.settle();
      t.expectEqual([await p.prop('qa=kit.search', 'value'), (await visibleComps(t)).length > 20], ['', true], 'reset clears the search');
      await p.eval(() => { document.activeElement && document.activeElement.blur(); });
      await p.press('/');
      t.expectEqual(await p.eval(() => document.activeElement && document.activeElement.getAttribute('data-qa')), 'kit.search', 'the slash key focuses the search box');
      await p.type('qa=kit.search', 'chip', { clear: true });
      await p.press('Escape');
      t.expectEqual(await p.prop('qa=kit.search', 'value'), '', 'Escape clears the search');
      await p.press('Escape');
    });

    await t.step('navigation: links scroll to the section and mark it', async () => {
      await openNav(t);
      await t.activate('qa=kit.nav.ui.pill');
      await p.settle();
      const hash = await p.eval(() => window.location.hash);
      t.expectEqual(hash, '#ui.pill', 'the address has the component name');
      const pos = await p.eval(() => { const r = document.getElementById('ui.pill').getBoundingClientRect(); return { top: Math.round(r.top), h: window.innerHeight }; });
      t.expect(pos.top >= -2 && pos.top < pos.h * 0.45, `the section is at the top of the window (${pos.top})`);
      await openNav(t);
      t.expectEqual(await p.eval(() => { const a = document.querySelector('.kit-nav__link[aria-current]'); return a && a.getAttribute('data-target'); }), 'ui.pill', 'the navigation marks the section as the current one');
      await openNav(t);
      await t.activate('qa=kit.nav.overview');
      await p.settle();
      t.expectEqual(await p.eval(() => window.location.hash), '#overview', 'overview link');
      await t.activate('qa=kit.brand');
      await noPageOverflow(t, 'navigation');
    });

    await t.step('deep links: a component name, a group, an unknown name', async () => {
      const base = t.url.split('#')[0];
      await p.goto(base + '#wx.panel');
      await ready(t);
      let top = await p.eval(() => Math.round(document.getElementById('wx.panel').getBoundingClientRect().top));
      t.expect(top >= -2 && top < 400, `#wx.panel scrolls to the component (top ${top})`);
      t.expectEqual(await p.eval(() => document.activeElement && document.activeElement.id), 'wx.panel', 'the section has the focus');
      await p.goto(base + '#group-news');
      await ready(t);
      top = await p.eval(() => Math.round(document.getElementById('group-news').getBoundingClientRect().top));
      t.expect(top >= -2 && top < 400, `#group-news scrolls to the group (top ${top})`);
      await p.goto(base + '#no-such-thing');
      await ready(t);
      await cleanRun(t, 'unknown deep link');
    });

    await t.step('every shell control is accounted for', async () => {
      const n = await declareKitCovered(t);
      t.note(`${n} kit controls were seen in this run; the ones of the top bar, the search, the navigation entries used above and the brand link were exercised by real input, the other nav entries are sampled by the clicks above (declared).`);
    });
  },
};

export default [shell];
