/**
 * Strings of the news tab (both languages, same keys; tests/unit/i18n-parity.test.mjs checks that).
 * The labels are the ones of the Figma frame "news" (WEATHER MODE page, Korean) and the English wording of the EASIER page; typos of the
 * Figma English are fixed ("Today events" -> "Today's events", missing space, "troop removal of Vietnam" -> "from Vietnam").
 *
 * The articles, the bylines and the emergency notice are FICTIONAL on purpose (clearly invented, the same length as the Figma texts): the Figma frame
 * shows real headlines, real reporters and real people. Every story ends by saying so. Places and organisations in them are made up
 * (Dalbitgol / Dalbit Harbor, Blue Island, the Demo market, "Demo Wire"). The bylines are characters of Korean classic stories.
 * The "today in history" facts name nobody who is alive (the Figma comp: Nov 3; the other dates are demo additions).
 * Keys of the articles: news.<id>.title|body|long1|long2|byline (the long text is shown when a card is opened). Facts: news.h.<MMDD>.<year>.
 */
(function (A) {
  'use strict';

  A.i18n.add({
    ko: {
      'news.title': '속보',
      'news.demo': '데모',
      'news.demo.hint': '시뮬레이션 데이터입니다',
      'news.updated': '{time} 갱신',
      'news.more': '더 보기',
      'news.close': '닫기',
      'news.new': '새 소식',

      'news.a1.title': '달빛골, 한국 한옥 여행의 중심지',
      'news.a1.body': '올가을 가상의 마을 달빛골이 한옥 체험 마을을 새로 열면서 국내외 여행객의 발길이 이어지고 있다. 오랜 고택과 숲길을 잇는 야간 산책 코스가 특히 큰 인기를 끌고 있다. 마을 측은 이번 성과가 주민과 여행객이 함께 만든 결과라고 설명했다.',
      'news.a1.long1': '달빛골 한옥 체험 마을은 오래된 고택 열두 채를 단장해 숙박과 전통 공예 체험을 함께 운영한다. 방문객은 입구에서 마을 지도를 받고, 해가 지면 등불이 켜지는 숲길을 따라 천천히 걸을 수 있다.',
      'news.a1.long2': '마을 관계자는 "천천히 걷고 오래 머무는 여행"을 목표로 하루 방문객 수를 제한할 계획이라고 밝혔다. 이 기사는 시연을 위해 지어낸 가상의 소식입니다.',
      'news.a1.byline': '홍길동 기자',

      'news.a2.title': '데모 지수 거래량, 4년 만에 최고치 기록 — 강세장 지속',
      'news.a2.body': '가상의 데모 시장에서 하루 평균 거래량이 4년 만에 최고치를 기록했다. 최근 반도체 업종을 중심으로 한 상승세가 전체 거래량 증가를 이끌었다고 일요일 시연 자료가 밝혔다.',
      'news.a2.long1': '데모 시장의 이번 달 하루 평균 거래량은 지난 4년간 어느 달보다 많았다. 분석가들은 오른 종목이 내린 종목보다 꾸준히 많았다는 점에 주목했다.',
      'news.a2.long2': '다만 전문가들은 거래량 증가가 곧 지속적인 상승을 뜻하지는 않는다며 신중한 접근을 당부했다. 이 기사의 수치는 모두 시연을 위해 만든 가상의 값입니다.',
      'news.a2.byline': '데모통신',

      'news.a3.title': '푸른섬 대표단의 방문 — 변화하는 정세 속 신중한 관계 재설정 신호',
      'news.a3.body': '약 10년 만에 가상의 나라 푸른섬 대표단이 항구 도시 달빛항을 공식 방문한다. 대표단은 이틀간 머물며 달빛항 시장과 양자 회담을 갖고, 이어 열리는 지역 협력 회의에도 참석할 예정이다.',
      'news.a3.long1': '푸른섬은 이 기사를 위해 만든 가상의 나라이며, 이번 방문은 두 도시가 오랜 단절을 끝내고 교류를 다시 시작한다는 상징적인 의미를 갖는 것으로 전해졌다.',
      'news.a3.long2': '회담에서는 항만 협력과 문화 교류, 관광 활성화 방안이 폭넓게 논의될 예정이다. 이 기사는 시연을 위해 지어낸 가상의 소식입니다.',
      'news.a3.byline': '성춘향 기자',

      'news.a4.title': '금빛 왕관에서 빛의 탑까지 — 예술로 빛나는 달빛골',
      'news.a4.body': '달빛골 — 올가을 이 마을은 여행지를 넘어 시간이 숨 쉬는 살아 있는 미술관으로 변신하고 있다. 고택 마당마다 놓인 빛의 조각들이 전통과 현대미술의 만남을 보여 주며 세계 여행객의 시선을 사로잡고 있다.',
      'news.a4.long1': '마을 곳곳에는 금빛 왕관을 닮은 조형물과 높이 9미터의 \'빛의 탑\'을 포함해 열두 점의 설치 작품이 자리 잡았다. 작품은 해 질 녘부터 자정까지 천천히 색을 바꾼다.',
      'news.a4.long2': '전시를 기획한 가상의 예술 단체는 마을을 걷는 것만으로 작품을 만날 수 있도록 입장료를 받지 않는다고 밝혔다. 이 기사는 시연을 위해 지어낸 가상의 소식입니다.',
      'news.a4.byline': '이몽룡 기자',

      'news.a5.title': '심야 시범 버스, 첫 주 이용객 두 배로 늘었다',
      'news.a5.body': '시범 운행 중인 심야 버스 노선의 첫 주 이용객이 예상보다 두 배 가까이 늘었다. 운영 측은 이용 추이를 더 지켜본 뒤 정류장과 운행 횟수를 늘리는 방안을 검토하겠다고 밝혔다.',
      'news.a5.long1': '심야 버스는 밤 11시부터 새벽 4시까지 도심과 외곽 주거 지역을 잇는 노선으로, 시범 운행 첫 주에 하루 평균 이용객이 예상의 1.9배에 달했다.',
      'news.a5.long2': '운영 측은 이용객 설문을 바탕으로 정류장 위치와 배차 간격을 조정할 계획이다. 이 기사의 수치는 모두 시연을 위해 만든 가상의 값입니다.',
      'news.a5.byline': '심청 기자',

      'news.a6.title': '스마트 가로등 시범 설치, 밤길은 밝게 전기는 적게',
      'news.a6.body': '시범 구역에 설치된 스마트 가로등이 사람과 차량의 움직임에 따라 밝기를 조절하며 전력 사용을 크게 줄이고 있다. 시는 시범 결과를 바탕으로 설치 구역을 단계적으로 넓힐 계획이다.',
      'news.a6.long1': '스마트 가로등은 보행자가 다가오면 밝아지고 지나가면 서서히 어두워진다. 시범 구역에서는 이전보다 전력 사용이 약 40퍼센트 줄었다.',
      'news.a6.long2': '시는 센서가 모은 정보를 개인을 식별하지 않는 통계로만 활용한다고 설명했다. 이 기사의 수치는 모두 시연을 위해 만든 가상의 값입니다.',
      'news.a6.byline': '전우치 기자',

      'news.schedule.title': '오늘의 일정',
      'news.schedule.s1': '시청 브리핑',
      'news.schedule.s2': '스마트시티 포럼',
      'news.schedule.s3': '교통 정책 회의',
      'news.schedule.s4': '문화행사 개막식',
      'news.schedule.sep': ' – ',

      'news.notice.title': '비상',
      'news.notice.n1': '시연용 알림: 강변 산책로 임시 통제 — 우회 경로를 이용해 주세요',
      'news.notice.number': '신고번호',
      'news.notice.open': '신고번호 {number} · 긴급 상황 창 열기',

      'news.fx.title': '외환',
      'news.stock.title': '주식',
      'news.quote.up': '상승',
      'news.quote.down': '하락',

      'news.history.title': '오늘의 역사',
      'news.history.date': '{weekday}  {monthDay}',
      'news.history.year': '{year}년',
      'news.history.sep': ' – ',
      'news.history.region': '오늘의 역사 목록',
      'news.history.mark': '강조 표시',

      'news.h.1103.1935': '일본 도쿄에서 열린 경기에서 한국인 마라톤 선수 손기정이 남자 마라톤 세계 신기록을 세움.',
      'news.h.1103.1906': '독일 베를린에서 열린 국제 무선전신 회의에서 전 세계 공통 구조 신호로 SOS (· · · – – – · · ·) 가 채택됨.',
      'news.h.1103.1957': '소련, 시베리안 허스키 계통의 개 라이카를 태운 스푸트니크 2호 발사. 지구 궤도에 오른 최초의 동물이 됨.',
      'news.h.1103.1969': '리처드 닉슨 미국 대통령, 베트남에서의 미군 단계적 철수를 약속함.',
      'news.h.1103.644': '제2대 이슬람 칼리프 우마르 이븐 알카타브, 메디나에서 페르시아 출신 노예 룰루의 공격으로 부상, 4일 후 사망함.',
      'news.h.1103.1534': '영국 의회, 헨리 8세와 그 후계 군주를 잉글랜드 국교회의 수장으로 하는 수장령(Act of Supremacy) 제정.',
      'news.h.1103.1992': '다이앤 파인스타인, 미국 상원의원으로 당선되어 이후 가장 오래 재임한 여성 의원이 됨 (2023년 사망).',
      'news.h.1212.1901': '굴리엘모 마르코니, 캐나다 뉴펀들랜드에서 대서양을 가로지른 최초의 무선 신호(모스 부호 \'S\')를 수신함.',
      'news.h.1212.1948': '유엔 총회, 결의 195호로 대한민국 정부를 한반도의 합법 정부로 승인함.',
      'news.h.1212.1963': '케냐, 영국으로부터 독립.',
      'news.h.1212.2015': '196개 당사국이 기후변화에 대응하는 파리 협정을 채택함.',
      'news.h.0101.1801': '이탈리아의 천문학자 주세페 피아치, 세레스를 발견함. 최초로 발견된 소행성이며 지금은 왜행성으로 분류됨.',
      'news.h.0101.1863': '미국에서 노예 해방 선언이 발효됨.',
      'news.h.0101.1896': '조선, 태양력(양력)을 쓰기 시작함.',
      'news.h.0101.1999': '유럽연합 11개 회원국에서 유로가 계산 화폐로 도입됨.',
      'news.h.0314.1794': '일라이 휘트니, 조면기(면화 씨를 빼는 기계)로 특허를 받음.',
      'news.h.0314.1879': '물리학자 알베르트 아인슈타인, 독일 울름에서 태어남.',
      'news.h.0314.2018': '물리학자 스티븐 호킹, 영국 케임브리지에서 별세함.',
      'news.h.0720.1871': '브리티시컬럼비아, 캐나다 연방에 가입함.',
      'news.h.0720.1969': '아폴로 11호의 달 착륙선이 달에 착륙함.',
      'news.h.0720.1976': '미국의 무인 탐사선 바이킹 1호, 화성에 착륙함.',
      'news.h.0815.1914': '파나마 운하가 개통됨.',
      'news.h.0815.1945': '한국, 일제 강점에서 해방됨(광복절).',
      'news.h.0815.1947': '인도, 영국으로부터 독립함.',
      'news.h.0815.1948': '대한민국 정부가 수립됨.',
      'news.h.0815.1969': '미국 뉴욕주에서 우드스톡 음악 축제가 시작됨.',
      'news.h.1009.1446': '훈민정음(한글)이 반포됨. 오늘날 이날을 한글날로 기념함.',
      'news.h.1009.1874': '스위스 베른에서 만국우편연합의 전신인 일반우편연합이 창립됨.',
      'news.h.1009.1962': '우간다, 영국으로부터 독립함.'
    },
    en: {
      'news.title': 'Breaking News',
      'news.demo': 'Demo',
      'news.demo.hint': 'Simulated data',
      'news.updated': 'Updated {time}',
      'news.more': 'read more',
      'news.close': 'close',
      'news.new': 'New',

      'news.a1.title': 'Dalbitgol, a new heart of Korean hanok travel',
      'news.a1.body': 'This fall the made-up village of Dalbitgol opened a hanok stay program, and visitors from home and abroad keep arriving. A night walk linking old houses and forest paths is the clear favorite. Village officials say residents and visitors built the success together.',
      'news.a1.long1': 'The Dalbitgol hanok village restored twelve old houses and runs stays together with traditional craft classes. Visitors pick up a village map at the gate and, after sunset, can follow a forest path lit by lanterns.',
      'news.a1.long2': 'A spokesperson said the aim is "travel that is slow and stays long", so the number of daily visitors will be capped. This story is invented for demonstration.',
      'news.a1.byline': 'By Gildong Hong',

      'news.a2.title': 'Demo market trading volume hits a four-year high amid a bullish run',
      'news.a2.body': 'Daily average trading volume on the made-up Demo market reached its highest level in more than four years, with a rally led by chip-related shares driving the overall rise, demonstration data showed Sunday.',
      'news.a2.long1': 'This month\'s daily average volume on the Demo market was higher than in any month of the past four years. Analysts pointed out that rising stocks have steadily outnumbered falling ones.',
      'news.a2.long2': 'Experts cautioned, however, that higher volume does not necessarily mean a lasting rise. All figures in this story are invented for demonstration.',
      'news.a2.byline': 'By Demo Wire',

      'news.a3.title': 'Blue Island delegation visit signals a cautious reset of ties',
      'news.a3.body': 'For the first time in about a decade, a delegation from the made-up nation of Blue Island will make an official two-day visit to the port city of Dalbit Harbor, hold talks with its mayor and then attend a regional cooperation meeting.',
      'news.a3.long1': 'Blue Island is a country invented for this story. The visit is said to carry symbolic weight, as the two cities restart exchanges after a long pause.',
      'news.a3.long2': 'Port cooperation, cultural exchange and ways to boost tourism are expected to be discussed. This story is invented for demonstration.',
      'news.a3.byline': 'By Chunhyang Seong',

      'news.a4.title': 'From golden crowns to towers of light, Dalbitgol glimmers with art',
      'news.a4.body': 'DALBITGOL — This fall the village is more than a place to visit: it is a living gallery where art breathes with time. Light sculptures set in old courtyards show tradition meeting contemporary art and catch the eye of visitors from around the world.',
      'news.a4.long1': 'Twelve installations are scattered through the village, among them a crown-like piece and a nine-meter Tower of Light. The works slowly change color from dusk until midnight.',
      'news.a4.long2': 'The made-up arts group behind the show said it charges no admission, so anyone walking through the village can see the works. This story is invented for demonstration.',
      'news.a4.byline': 'By Mongryong Lee',

      'news.a5.title': 'Late-night pilot bus doubles its riders in the first week',
      'news.a5.body': 'Ridership on the late-night pilot bus line nearly doubled forecasts in its first week. The operator said it will watch the trend before deciding whether to add stops and extra trips.',
      'news.a5.long1': 'The late-night line runs from 11 p.m. to 4 a.m. between the city center and outlying residential areas. In its first week it carried 1.9 times the expected daily average.',
      'news.a5.long2': 'The operator plans to adjust stop locations and intervals based on a rider survey. All figures in this story are invented for demonstration.',
      'news.a5.byline': 'By Cheong Sim',

      'news.a6.title': 'Smart street lamps pilot: brighter nights, less power',
      'news.a6.body': 'Smart street lamps in the pilot zone adjust their brightness to people and traffic, cutting power use sharply. The city plans to widen the zone step by step based on the pilot results.',
      'news.a6.long1': 'The lamps brighten when a pedestrian approaches and dim slowly after they pass. In the pilot zone, power use is down by about 40 percent.',
      'news.a6.long2': 'The city said the sensors only produce statistics that do not identify anyone. All figures in this story are invented for demonstration.',
      'news.a6.byline': 'By Uchi Jeon',

      'news.schedule.title': 'Today\'s events',
      'news.schedule.s1': 'City Hall Briefing',
      'news.schedule.s2': 'Smart City Forum',
      'news.schedule.s3': 'Transport Policy Meeting',
      'news.schedule.s4': 'Cultural Event Opening',
      'news.schedule.sep': ' – ',

      'news.notice.title': 'Emergency',
      'news.notice.n1': 'Demo alert: riverside path temporarily closed — please use the detour',
      'news.notice.number': 'Report number',
      'news.notice.open': 'Report number {number} · open the emergency window',

      'news.fx.title': 'FX Market',
      'news.stock.title': 'Stock',
      'news.quote.up': 'up',
      'news.quote.down': 'down',

      'news.history.title': 'Today in history',
      'news.history.date': '{weekday}, {monthDay}',
      'news.history.year': '{year}',
      'news.history.sep': ' — ',
      'news.history.region': 'Today in history list',
      'news.history.mark': 'Highlight',

      'news.h.1103.1935': 'Korean runner Sohn Kee-chung sets a new men\'s marathon world record in Tokyo, Japan.',
      'news.h.1103.1906': 'The International Radiotelegraph Conference in Berlin selects the "SOS" (· · · – – – · · ·) distress signal as the worldwide standard for help.',
      'news.h.1103.1957': 'The Soviet Union launches Sputnik 2 with the dog Laika aboard, a mostly Siberian husky and the first animal to orbit the Earth.',
      'news.h.1103.1969': 'U.S. President Richard Nixon promises the gradual withdrawal of troops from Vietnam.',
      'news.h.1103.644': 'The second Muslim caliph, Umar ibn al-Khattab, is attacked in Medina by Lu\'lu, an enslaved Persian captive; he dies four days later.',
      'news.h.1103.1534': 'The English Parliament passes the Act of Supremacy, making Henry VIII and all later monarchs Head of the Church of England.',
      'news.h.1103.1992': 'Dianne Feinstein is elected to the U.S. Senate and goes on to become its longest-serving female member, serving until her death in 2023.',
      'news.h.1212.1901': 'Guglielmo Marconi receives the first transatlantic radio signal, the Morse letter S, in Newfoundland.',
      'news.h.1212.1948': 'The UN General Assembly adopts Resolution 195, recognizing the government of the Republic of Korea as a lawful government in Korea.',
      'news.h.1212.1963': 'Kenya becomes independent from the United Kingdom.',
      'news.h.1212.2015': '196 parties adopt the Paris Agreement on climate change.',
      'news.h.0101.1801': 'Italian astronomer Giuseppe Piazzi discovers Ceres, the first known asteroid, now classed as a dwarf planet.',
      'news.h.0101.1863': 'The Emancipation Proclamation takes effect in the United States.',
      'news.h.0101.1896': 'Korea begins using the solar (Gregorian) calendar.',
      'news.h.0101.1999': 'The euro is introduced as the accounting currency of 11 European Union member states.',
      'news.h.0314.1794': 'Eli Whitney receives a patent for the cotton gin.',
      'news.h.0314.1879': 'Physicist Albert Einstein is born in Ulm, Germany.',
      'news.h.0314.2018': 'Physicist Stephen Hawking dies in Cambridge, England.',
      'news.h.0720.1871': 'British Columbia joins the Canadian Confederation.',
      'news.h.0720.1969': 'The Apollo 11 lunar module lands on the Moon.',
      'news.h.0720.1976': 'The U.S. probe Viking 1 lands on Mars.',
      'news.h.0815.1914': 'The Panama Canal opens to ship traffic.',
      'news.h.0815.1945': 'Korea is liberated from Japanese rule (Liberation Day).',
      'news.h.0815.1947': 'India becomes independent from British rule.',
      'news.h.0815.1948': 'The government of the Republic of Korea is established.',
      'news.h.0815.1969': 'The Woodstock Music and Art Fair opens in New York State.',
      'news.h.1009.1446': 'Hunminjeongeum, the Korean alphabet Hangul, is promulgated; Korea marks the day as Hangul Day.',
      'news.h.1009.1874': 'The General Postal Union, forerunner of the Universal Postal Union, is founded in Bern, Switzerland.',
      'news.h.1009.1962': 'Uganda becomes independent from the United Kingdom.'
    }
  });
})(window.AION);
