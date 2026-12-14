/**
 * Strings of the core and the shell: header, tab bar, rail, top-right buttons, toasts, windows, error panels, presenter panel.
 * Both languages in the same file; tests/unit/i18n.test.mjs checks that the key sets are identical.
 * The Korean texts of the header and the tab bar are the ones of the Figma frame "transport KOR".
 */
(function (A) {
  'use strict';

  A.i18n.add({
    ko: {
      'shell.title': '스마트시티 정보',
      'shell.city': '서울',
      'shell.tabs.label': '화면 선택',
      'shell.content.label': '화면 내용',
      'shell.tab.missing.title': '이 화면은 아직 준비되지 않았습니다',
      'shell.tab.missing.text': '곧 추가될 예정입니다.',
      'shell.weather.sample': '샘플 날씨 데이터',
      'shell.weather.live': '실시간 날씨 데이터',

      'tab.transit': '대중 교통',
      'tab.weather': '날씨',
      'tab.news': '뉴스',
      'tab.culture': '문화',

      'rail.label': '빠른 메뉴',
      'rail.search': '검색',
      'rail.emergency': '긴급 상황',
      'rail.settings': '설정',
      'rail.refresh': '새로 고침',

      'header.daynight.toNight': '야간 모드로 전환',
      'header.daynight.toDay': '주간 모드로 전환',
      'header.lang.toEn': '언어: 한국어 (영어로 전환)',
      'header.lang.toKo': '언어: 영어 (한국어로 전환)',

      'toast.refresh': '데이터를 새로 고치는 중입니다',
      'announce.night': '야간 모드',
      'announce.day': '주간 모드',
      'announce.lang': '한국어',

      'overlay.close': '닫기',
      'overlay.search.title': '검색',
      'overlay.emergency.title': '긴급 상황',
      'overlay.settings.title': '설정',
      'overlay.placeholder.text': '이 창은 아직 준비 중입니다.',

      'error.title': '문제가 발생했습니다',
      'error.detail': '이 부분만 표시되지 않으며 나머지 화면은 계속 작동합니다.',

      'wx.kind.clear': '맑음',
      'wx.kind.partly': '구름 조금',
      'wx.kind.cloudy': '흐림',

      'pr.title': '발표자 패널',
      'pr.figma': 'Figma 디자인 ↗',
      'pr.note': '키오스크 화면 밖의 도구입니다 (?kiosk=1 로 숨김)',
      'pr.wx': '날씨',
      'pr.wx.clear': '맑음',
      'pr.wx.snow': '눈',
      'pr.wx.overcast': '흐림',
      'pr.wx.rain': '비',
      'pr.wx.storm': '뇌우',
      'pr.day': '낮 / 밤',
      'pr.day.auto': '자동',
      'pr.day.day': '낮',
      'pr.day.night': '밤',
      'pr.lang': '언어',
      'pr.lang.ko': '한국어',
      'pr.lang.en': 'English',
      'pr.view': '화면',
      'pr.fullscreen': '전체 화면',
      'pr.fullscreen.exit': '전체 화면 끝내기',
      'pr.fullscreen.unavailable': '이 브라우저에서는 전체 화면을 사용할 수 없습니다',
      'pr.reset': '처음 상태로',
      'pr.reset.done': '처음 상태로 돌아갔습니다'
    },
    en: {
      'shell.title': 'Smart City Info',
      'shell.city': 'Seoul',
      'shell.tabs.label': 'Screens',
      'shell.content.label': 'Screen content',
      'shell.tab.missing.title': 'This screen is not built yet',
      'shell.tab.missing.text': 'It will be added soon.',
      'shell.weather.sample': 'Sample weather data',
      'shell.weather.live': 'Live weather data',

      'tab.transit': 'Transport', // Figma (easier-transport-en): "Transport"
      'tab.weather': 'Weather',
      'tab.news': 'News',
      'tab.culture': 'Culture',

      'rail.label': 'Quick menu',
      'rail.search': 'Search',
      'rail.emergency': 'Emergency',
      'rail.settings': 'Settings',
      'rail.refresh': 'Refresh',

      'header.daynight.toNight': 'Switch to night mode',
      'header.daynight.toDay': 'Switch to day mode',
      'header.lang.toEn': 'Language: Korean (switch to English)',
      'header.lang.toKo': 'Language: English (switch to Korean)',

      'toast.refresh': 'Refreshing the data',
      'announce.night': 'Night mode',
      'announce.day': 'Day mode',
      'announce.lang': 'English',

      'overlay.close': 'Close',
      'overlay.search.title': 'Search',
      'overlay.emergency.title': 'Emergency',
      'overlay.settings.title': 'Settings',
      'overlay.placeholder.text': 'This window is not built yet.',

      'error.title': 'Something went wrong',
      'error.detail': 'Only this part is affected; the rest of the screen keeps working.',

      'wx.kind.clear': 'Clear',
      'wx.kind.partly': 'Partly cloudy',
      'wx.kind.cloudy': 'Cloudy',

      'pr.title': 'Presenter panel',
      'pr.figma': 'Figma design ↗',
      'pr.note': 'Tools outside the kiosk look (hide them with ?kiosk=1)',
      'pr.wx': 'Weather',
      'pr.wx.clear': 'Clear',
      'pr.wx.snow': 'Snow',
      'pr.wx.overcast': 'Overcast',
      'pr.wx.rain': 'Rain',
      'pr.wx.storm': 'Storm',
      'pr.day': 'Day / night',
      'pr.day.auto': 'Auto',
      'pr.day.day': 'Day',
      'pr.day.night': 'Night',
      'pr.lang': 'Language',
      'pr.lang.ko': '한국어',
      'pr.lang.en': 'English',
      'pr.view': 'Screen',
      'pr.fullscreen': 'Fullscreen',
      'pr.fullscreen.exit': 'Exit fullscreen',
      'pr.fullscreen.unavailable': 'Fullscreen is not available in this browser',
      'pr.reset': 'Reset to start',
      'pr.reset.done': 'Back to the start state'
    }
  });
})(window.AION);
