/**
 * UI Kit 8/12: the facts the kit page cannot read from the running page: which emoji the design uses and where, which parts of the screen are
 * NOT in the component registry (and who owns them), the keyboard shortcuts, the URL parameters, the QA hooks. Plain data plus the texts (ko and en
 * side by side); the texts are registered as i18n keys kit.doc.<table>.<id>, so a key can never exist in one language only.
 * tests/unit/kit-docs.test.mjs checks that every file named here exists and still contains the thing it is listed for.
 *
 *   AION.kit.docs.EMOJI_GROUPS   [{id, files, items: [[codepoint hex, unicode name, 1 when the sources add the emoji variation selector U+FE0F]]}]
 *   AION.kit.docs.NOT_IN_REGISTRY  [{id, area, file, ko, en}]        parts of the screen that are not registry components
 *   AION.kit.docs.SHORTCUTS      [{id, keys, files, ko, en}]
 *   AION.kit.docs.URL_PARAMS     [{name, values, scope, ko, en}]
 *   AION.kit.docs.QA_HOOKS       [{name, kind, ko, en}]
 *   AION.kit.docs.BRAND          the wordmark, the tagline, the bar and the numbers of the Figma footer
 *   AION.kit.docs.STORE_VALUES   key -> candidate values the store is probed with (the live SCHEMA decides which are allowed)
 *   AION.kit.docs.text(table, id) -> the text in the current language
 */
(function (A) {
  'use strict';

  var K = (A.kit = A.kit || {});
  var D = (K.docs = {});
  var rows = [];

  function reg(table, list) {
    list.forEach(function (x) { rows.push(['kit.doc.' + table + '.' + x.id, x.ko, x.en]); });
    return list;
  }

  D.text = function (table, id) { return A.i18n.t('kit.doc.' + table + '.' + id); };

  // ---------------------------------------------------------------------------------------------------------------------------
  // emoji

  D.EMOJI_GROUPS = [
    { id: 'rail', files: ['js/shell/rail.js', 'js/ui/rail-button.js'],
      items: [['1F50D', 'magnifying glass tilted left'], ['1F6A8', 'police car light'], ['2699', 'gear', 1], ['1F504', 'counterclockwise arrows button']] },
    { id: 'top', files: ['js/shell/topbuttons.js'], items: [['1F319', 'crescent moon']] },
    { id: 'tabs', files: ['js/shell/tabs.js', 'js/ui/tab-button.js'], items: [['1F3A8', 'artist palette']] },
    { id: 'notice', files: ['js/ui/tr-notice.js', 'js/ui/chip.js'], items: [['1F4E2', 'loudspeaker'], ['2600', 'sun', 1], ['23F1', 'stopwatch', 1], ['1F6A6', 'vertical traffic light']] },
    { id: 'more', files: ['js/ui/tr-more.js'], items: [['1F68F', 'bus stop'], ['1F464', 'bust in silhouette'], ['26A1', 'high voltage'], ['1F550', 'one o’clock'], ['1F4BA', 'seat']] },
    { id: 'emergency', files: ['js/ui/ov-call.js', 'js/overlays/emergency-data.js'], items: [['1F4DE', 'telephone receiver'], ['1F692', 'fire engine'], ['1F3E5', 'hospital'], ['26A0', 'warning', 1]] },
    { id: 'results', files: ['js/ui/ov-results.js'], items: [['1F68C', 'bus'], ['1F687', 'metro'], ['1F3EF', 'Japanese castle']] },
    { id: 'gesture', files: ['js/ui/ge-cursor.js', 'js/ui/ge-help.js', 'js/ui/ge-indicator.js'],
      items: [['270B', 'raised hand'], ['261D', 'index pointing up', 1], ['1F90F', 'pinching hand'], ['1F446', 'backhand index pointing up']] },
    { id: 'voice', files: ['js/ui/vo-journey.js'], items: [['1F6B6', 'person walking'], ['23F3', 'hourglass not done']] }
  ];
  reg('emoji', [
    { id: 'rail', ko: '왼쪽 빠른 메뉴 단추: 검색, 긴급, 설정, 새로고침.', en: 'The buttons of the quick-access rail: search, emergency, settings, refresh.' },
    { id: 'top', ko: '오른쪽 위 낮밤 단추.', en: 'The day / night button at the top right.' },
    { id: 'tabs', ko: '탭 단추의 아이콘이 이모지일 때 (문화 탭).', en: 'The icon of a tab button that has no picture (the culture tab).' },
    { id: 'notice', ko: '교통 알림 막대와 칩.', en: 'The notice bar and the chips of the transit tab.' },
    { id: 'more', ko: '"더보기" 통계 칸.', en: 'The cells of the "more" statistics of a route.' },
    { id: 'emergency', ko: '긴급 창의 전화 행.', en: 'The call rows of the emergency window.' },
    { id: 'results', ko: '검색 결과의 종류 표시.', en: 'The kind marks of the search results.' },
    { id: 'gesture', ko: '손동작 커서와 도움말.', en: 'The gesture cursor and its help.' },
    { id: 'voice', ko: '음성 안내의 경로 표시.', en: 'The journey marks of the voice answer.' }
  ]);

  // ---------------------------------------------------------------------------------------------------------------------------
  // parts of the screen that are not registry components

  D.NOT_IN_REGISTRY = reg('nir', [
    { id: 'sky', area: 'shell', file: 'js/shell/background.js',
      ko: '하늘 사진 세 장, 비와 뇌우 색조, 밤 덮개. 날씨 모드에 따라 바뀝니다 (기초 > 하늘).',
      en: 'The three sky photos, the rain and storm tints and the night overlay, switched by weather mode (Foundations > Skies).' },
    { id: 'header', area: 'shell', file: 'js/shell/header.js',
      ko: '제목, 큰 시계와 날짜, 도시, 날씨 아이콘(`ui.weatherIcon`)과 기온.',
      en: 'Title, the large clock and date, the city, the weather icon (`ui.weatherIcon`) and the temperature.' },
    { id: 'tabbar', area: 'shell', file: 'js/shell/tabs.js',
      ko: '탭 막대와 탭 패널 네 개의 틀. 단추는 `ui.tabButton`입니다.',
      en: 'The tab bar and the frames of the four tab panels. The buttons are `ui.tabButton`.' },
    { id: 'rail', area: 'shell', file: 'js/shell/rail.js',
      ko: '왼쪽 빠른 메뉴의 배치. 단추는 `ui.railButton`입니다.',
      en: 'The layout of the quick-access rail. The buttons are `ui.railButton`.' },
    { id: 'topbuttons', area: 'shell', file: 'js/shell/topbuttons.js',
      ko: '오른쪽 위 둥근 단추 (낮밤, 언어, 음성).',
      en: 'The round buttons at the top right (day / night, language, voice).' },
    { id: 'content', area: 'shell', file: 'js/shell/content.js',
      ko: '탭 내용이 들어가는 스크롤 영역과 탭 사이 디졸브.',
      en: 'The scrolling region that holds the tab content and the dissolve between tabs.' },
    { id: 'tab-transit', area: 'transit', file: 'js/tabs/transit.js',
      ko: '교통 탭을 짜는 코드. 카드는 `tr.*` 컴포넌트입니다.',
      en: 'The code that assembles the transit tab. The cards are `tr.*` components.' },
    { id: 'tab-weather', area: 'weather', file: 'js/tabs/weather.js',
      ko: '날씨 탭을 짜는 코드. 타일은 `wx.*` 컴포넌트입니다.',
      en: 'The code that assembles the weather tab. The tiles are `wx.*` components.' },
    { id: 'tab-news', area: 'news', file: 'js/tabs/news.js',
      ko: '뉴스 탭을 짜는 코드. 카드는 `nw.*` 컴포넌트입니다.',
      en: 'The code that assembles the news tab. The cards are `nw.*` components.' },
    { id: 'tab-culture', area: 'culture', file: 'js/tabs/culture.js',
      ko: '문화 탭을 짜는 코드. 카드는 `cu.*` 컴포넌트입니다.',
      en: 'The code that assembles the culture tab. The cards are `cu.*` components.' },
    { id: 'overlay-host', area: 'core', file: 'js/core/overlay.js',
      ko: '창 관리자: 열기, 닫기, Esc, 초점 가두기. 창의 틀은 `ov.window`입니다.',
      en: 'The window manager: open, close, Esc, focus trap. The frame of a window is `ov.window`.' },
    { id: 'overlay-search', area: 'overlays', file: 'js/overlays/search.js',
      ko: '검색 창의 내용. `ov.field`, `ov.result` 등으로 짭니다.',
      en: 'The content of the search window, built from `ov.field`, `ov.result` and others.' },
    { id: 'overlay-emergency', area: 'overlays', file: 'js/overlays/emergency.js',
      ko: '긴급 창의 내용. 전화 행은 `ov.callRow`입니다.',
      en: 'The content of the emergency window. A call row is `ov.callRow`.' },
    { id: 'overlay-settings', area: 'overlays', file: 'js/overlays/settings.js',
      ko: '설정 창의 내용. `ov.segmented`, `ov.select`, `ov.check`로 짭니다.',
      en: 'The content of the settings window, built from `ov.segmented`, `ov.select` and `ov.check`.' },
    { id: 'toast', area: 'core', file: 'js/core/toast.js',
      ko: '무대 안의 토스트 알림 (이 페이지는 자체 토스트를 씁니다).',
      en: 'The toast inside the stage (this page uses a toast of its own).' },
    { id: 'fx', area: 'features', file: 'js/features/fx-canvas.js',
      ko: '날씨 효과 캔버스 (비, 눈, 번개, 별). 하늘과 내용 사이에 놓입니다.',
      en: 'The weather effect canvas (rain, snow, lightning, stars), between the sky and the content.' },
    { id: 'presenter', area: 'features', file: 'js/features/presenter.js',
      ko: '무대 밖 발표자 패널 (데스크톱 전용).',
      en: 'The presenter panel outside the stage (desktop only).' },
    { id: 'voice-view', area: 'voice', file: 'js/features/voice-view.js',
      ko: '음성 안내 화면을 짜는 코드. 조각은 `vo.*` 컴포넌트입니다.',
      en: 'The code that assembles the voice screen. The pieces are `vo.*` components.' },
    { id: 'gesture-layer', area: 'gesture', file: 'js/features/gesture.js',
      ko: '손동작 층 (포인터와 카메라). 조각은 `ge.*` 컴포넌트입니다.',
      en: 'The gesture layer (pointer and camera). The pieces are `ge.*` components.' },
    { id: 'idle', area: 'core', file: 'js/core/idle.js',
      ko: '대기 화면: 일정 시간 입력이 없으면 시나리오를 돌립니다.',
      en: 'The attract mode: when nobody touches the screen for a while the scenarios start.' }
  ]);

  // ---------------------------------------------------------------------------------------------------------------------------
  // keyboard

  D.SHORTCUTS = reg('keys', [
    { id: 'tab', keys: ['Tab', 'Shift+Tab'], files: ['js/core/a11y.js'],
      ko: '초점을 옮깁니다. 창이 열려 있으면 초점이 창 안에 갇힙니다.',
      en: 'Move the focus. While a window is open the focus stays inside it.' },
    { id: 'esc', keys: ['Esc'], files: ['js/core/overlay.js', 'js/ui/ov-settings.js', 'js/tabs/news.js', 'js/features/gesture.js'],
      ko: '가장 안쪽부터 닫습니다: 목록, 뉴스 카드, 손동작 도움말, 그다음 창.',
      en: 'Closes the innermost thing first: a list, a news card, the gesture help, then the window.' },
    { id: 'list', keys: ['ArrowUp', 'ArrowDown', 'Home', 'End'], files: ['js/ui/ov-settings.js'],
      ko: '설정의 선택 목록에서 항목을 옮깁니다.',
      en: 'Move through the items of a drop-down list of the settings.' },
    { id: 'enter', keys: ['Enter'], files: ['js/overlays/search.js', 'js/ui/vo-command.js'],
      ko: '검색어나 음성 명령을 보냅니다.',
      en: 'Sends a search or a voice command.' },
    { id: 'gesture', keys: ['G'], files: ['js/features/gesture.js'],
      ko: '손동작 모드를 켜고 끕니다 (입력 칸 밖에서).',
      en: 'Turns the gesture mode on or off (outside text fields).' },
    { id: 'swipe', keys: ['Shift+ArrowKeys'], files: ['js/features/gesture.js'],
      ko: '손동작 모드가 켜져 있을 때 화살표로 쓸기를 흉내 냅니다.',
      en: 'While the gesture mode is on, the arrows stand in for a swipe.' },
    { id: 'kit-search', keys: ['/'], files: ['js/kit/kit-app.js'],
      ko: '이 페이지: 검색 칸으로 이동합니다.',
      en: 'This page: jumps to the search box.' },
    { id: 'kit-esc', keys: ['Esc'], files: ['js/kit/kit-app.js'],
      ko: '이 페이지: 검색을 지우고 메뉴를 닫습니다.',
      en: 'This page: clears the search and closes the menu.' }
  ]);

  // ---------------------------------------------------------------------------------------------------------------------------
  // URL parameters (js/boot.js; the last two belong to this page)

  D.URL_PARAMS = reg('url', [
    { id: 'qa', name: 'qa', values: '1', scope: 'both',
      ko: 'QA 모드: 시계를 14:30:00에 고정하고 시연 데이터를 쓰며 움직임을 끕니다. 저장은 하지 않습니다.',
      en: 'QA mode: the clock is frozen at 14:30:00, fixtures are used, motion is off. Nothing is saved.' },
    { id: 'lang', name: 'lang', values: 'ko | en', scope: 'both', ko: '시작 언어.', en: 'The language to start in.' },
    { id: 'tab', name: 'tab', values: 'transit | weather | news | culture', scope: 'demo', ko: '시작 탭.', en: 'The tab to start on.' },
    { id: 'wx', name: 'wx', values: 'clear | snow | overcast | rain | storm', scope: 'both', ko: '날씨 모드를 손으로 정합니다 (자동 날씨는 꺼짐).', en: 'Sets the weather mode by hand (automatic weather is off).' },
    { id: 'day', name: 'day', values: 'day | night', scope: 'both', ko: '낮 또는 밤으로 고정합니다.', en: 'Fixes day or night.' },
    { id: 'time', name: 'time', values: 'ISO 8601', scope: 'demo', ko: '시계를 이 시각에서 시작합니다 (QA 모드에서는 고정).', en: 'Starts the clock at this time (frozen there in QA mode).' },
    { id: 'seed', name: 'seed', values: 'number | text', scope: 'demo', ko: '난수 씨앗. 같은 씨앗은 같은 시연 데이터를 만듭니다.', en: 'The random seed: the same seed gives the same simulated data.' },
    { id: 'kiosk', name: 'kiosk', values: '1', scope: 'demo', ko: '발표자 패널을 숨기고 키오스크 모양으로 봅니다.', en: 'Hides the presenter panel: the kiosk look.' },
    { id: 'fit', name: 'fit', values: 'contain | width | height', scope: 'demo', ko: '무대를 창에 맞추는 방식.', en: 'How the stage is fitted to the window.' },
    { id: 'fx', name: 'fx', values: 'high | low | off', scope: 'both', ko: '효과 품질.', en: 'The effects quality.' },
    { id: 'idle', name: 'idle', values: '0 | 1', scope: 'demo', ko: '대기 화면을 끄거나 (0) QA 모드에서 켭니다 (1).', en: 'Turns the attract mode off (0), or on in QA mode (1).' },
    { id: 'persist', name: 'persist', values: '1', scope: 'both', ko: 'QA 모드에서도 설정을 저장합니다.', en: 'Saves the settings even in QA mode.' },
    { id: 'q', name: 'q', values: 'text', scope: 'kit', ko: '이 페이지: 시작할 때의 검색어.', en: 'This page: the search text to start with.' },
    { id: 'proposal', name: 'proposal', values: '1', scope: 'kit', ko: '이 페이지: "데모에서 추가"만 보여 줍니다.', en: 'This page: shows only "Added in demo".' }
  ]);

  // ---------------------------------------------------------------------------------------------------------------------------
  // QA hooks (js/core/qa.js): functions of window.__AION

  D.QA_HOOKS = reg('qa', [
    { id: 'state', name: 'state', kind: 'function', ko: '저장소의 현재 값을 돌려 줍니다.', en: 'Returns the current values of the store.' },
    { id: 'setTime', name: 'setTime', kind: 'function', ko: '시계를 그 시각에 고정합니다.', en: 'Freezes the clock at that time.' },
    { id: 'tick', name: 'tick', kind: 'function', ko: '시간을 앞으로 보냅니다 (시계와 대기 화면 타이머).', en: 'Moves time forward (the clock and the idle timers).' },
    { id: 'reset', name: 'reset', kind: 'function', ko: '언어, 탭, 날씨, 낮밤, 창을 처음 값으로 되돌립니다.', en: 'Puts language, tab, weather, day mode and window back to the start.' },
    { id: 'setWeather', name: 'setWeather', kind: 'function', ko: '날씨를 손으로 정합니다 (WMO 코드 또는 모드 이름).', en: 'Sets the weather by hand (a WMO code or a mode name).' },
    { id: 'settle', name: 'settle', kind: 'function', ko: '글꼴과 애니메이션이 끝날 때까지 기다리는 약속을 돌려 줍니다.', en: 'Returns a promise that waits for fonts and animations.' },
    { id: 'controls', name: 'controls', kind: 'function', ko: '`data-qa`가 붙은 모든 요소의 목록.', en: 'Lists every element that has a `data-qa`.' },
    { id: 'simulateVoice', name: 'simulateVoice', kind: 'function', ko: '음성 입력을 흉내 냅니다.', en: 'Plays a voice input.' },
    { id: 'simulateGesture', name: 'simulateGesture', kind: 'function', ko: '손동작을 흉내 냅니다.', en: 'Plays a gesture.' },
    { id: 'missingKeys', name: 'missingKeys', kind: 'array', ko: '찾았는데 없던 번역 키 (QA 모드).', en: 'Translation keys that were asked for and are missing (QA mode).' },
    { id: 'errors', name: 'errors', kind: 'array', ko: '격리된 오류의 기록 {area, id, message}.', en: 'The record of isolated errors {area, id, message}.' },
    { id: 'ready', name: 'ready', kind: 'boolean', ko: '시작이 끝나면 true.', en: 'true once the start is complete.' }
  ]);

  // ---------------------------------------------------------------------------------------------------------------------------
  // the store: the values each key is probed with (the live SCHEMA of js/core/store.js decides which of them are allowed)

  D.STORE_VALUES = {
    lang: ['ko', 'en'],
    tab: ['transit', 'weather', 'news', 'culture'],
    wx: ['clear', 'snow', 'overcast', 'rain', 'storm'],
    wxSource: ['auto', 'manual'],
    daypart: ['day', 'night'],
    dayMode: ['auto', 'day', 'night'],
    idle: [true, false],
    reduced: [true, false],
    textScale: [1, 1.15, 1.3],
    fx: ['high', 'low', 'off'],
    voice: ['off', 'listening', 'thinking', 'speaking'],
    gesture: ['off', 'pointer', 'camera'],
    qa: [true, false]
  };
  reg('store', [
    { id: 'lang', ko: '화면 언어.', en: 'The language of the screen.' },
    { id: 'tab', ko: '보이는 탭.', en: 'The visible tab.' },
    { id: 'wx', ko: '날씨 모드 (하늘, 효과, 아이콘이 따라 바뀝니다).', en: 'The weather mode (sky, effects and icons follow it).' },
    { id: 'wxSource', ko: '날씨 모드가 자동인지 손으로 정했는지.', en: 'Whether the weather mode is automatic or set by hand.' },
    { id: 'daypart', ko: '지금이 낮인지 밤인지 (시계에서 계산).', en: 'Whether it is day or night now (worked out from the clock).' },
    { id: 'dayMode', ko: '낮밤 선택: 자동, 낮, 밤.', en: 'The day / night choice: auto, day, night.' },
    { id: 'overlay', ko: '열려 있는 창의 이름, 없으면 null.', en: 'The name of the open window, null when none.' },
    { id: 'idle', ko: '대기 화면이 도는 중인지.', en: 'Whether the attract mode is running.' },
    { id: 'reduced', ko: '앱 안의 "움직임 줄이기" 설정.', en: 'The in-app "reduce motion" setting.' },
    { id: 'textScale', ko: '글자 크기 배율.', en: 'The text size factor.' },
    { id: 'fx', ko: '효과 품질.', en: 'The effects quality.' },
    { id: 'voice', ko: '음성 안내의 단계.', en: 'The stage of the voice assistant.' },
    { id: 'gesture', ko: '손동작 모드.', en: 'The gesture mode.' },
    { id: 'qa', ko: 'QA 모드인지.', en: 'Whether QA mode is on.' }
  ]);

  // ---------------------------------------------------------------------------------------------------------------------------
  // the brand (the Figma footer of the main screens: .work/figma/ctx-aivoice-ko.txt, item 8). The demo does not draw the footer yet.

  D.BRAND = {
    name: 'AION',
    tagline: 'Timeless Vision. Limitless Innovation',
    bar: 'assets/kit/aion-bar.svg',
    gradient: ['#00a3ff', '#00d3ed'],
    // design values on the 1920 x 3414 stage
    wordmarkPx: 67.31,
    taglinePx: 40,
    taglineOpacity: 0.9,
    barSize: [366, 36.57]
  };
  reg('brand', [
    { id: 'wordmark', ko: '"AION": Inter Regular 67.31px, 흰색, 가운데 정렬. Inter는 번들에 없어서 이 페이지는 시스템 산세리프로 그립니다.', en: '"AION": Inter Regular 67.31 px, white, centred. Inter is not bundled, so this page draws it in the system sans-serif.' },
    { id: 'tagline', ko: '문구: Inter Regular 40px, 대문자(text-transform), 불투명도 0.9, 막대 아래 가운데.', en: 'Tagline: Inter Regular 40 px, uppercase (text-transform), opacity 0.9, centred below the bar.' },
    { id: 'bar', ko: '막대: `assets/kit/aion-bar.svg`, 366 x 36.57px, 왼쪽에서 오른쪽으로 #00A3FF에서 #00D3ED. 글자 밑줄 자리에 놓입니다.', en: 'Bar: `assets/kit/aion-bar.svg`, 366 x 36.57 px, #00A3FF to #00D3ED from left to right. It sits where an underline of the wordmark would be.' },
    { id: 'place', ko: '자리: 1920 x 3414 무대 맨 아래, 가운데. 막대 x 777..1143, y 3258..3296, 문구 y 3316.', en: 'Place: the bottom centre of the 1920 x 3414 stage. Bar x 777..1143, y 3258..3296, the tagline at y 3316.' },
    { id: 'demo', ko: '데모는 이 푸터를 아직 그리지 않습니다. 피그마의 주요 화면에는 있습니다.', en: 'The demo does not draw this footer yet. The Figma main screens have it.' },
    { id: 'people', ko: '이 페이지에는 실제 사람의 사진이 없고, `assets/kit/`에도 넣지 않습니다.', en: 'This page shows no photographs of real people, and none belong in `assets/kit/`.' }
  ]);

  // the rows go to the i18n of the page (kit-i18n-*.js do the same for their own rows)
  var ko = {};
  var en = {};
  rows.forEach(function (r) { ko[r[0]] = r[1]; en[r[0]] = r[2]; });
  A.i18n.add({ ko: ko, en: en });
  K.i18nRows = (K.i18nRows || []).concat(rows);
})(window.AION);
