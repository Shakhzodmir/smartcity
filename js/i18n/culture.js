/**
 * Strings of the CULTURE tab: UI labels AND the (simulated) content, both languages in this one file.
 * The data provider (js/data/culture.js) only holds ids and the keys below, never text.
 *
 * Source of the wording: the Korean strings of the Figma frame "culture" (.work/figma/strings/culture-ko-en.tsv) and the English strings of
 * the EASIER page. Changes against the Figma text, all deliberate:
 *   - the four businesses are FICTIONAL (names, hours, phone numbers 02-0000-xxxx style, addresses on "Sample-ro" / "Demo-ro"): the Figma ones are
 *     real listings. Their slogans and review sentences are reworded for the fictional names (shortened or changed so that none of them is a quote of
 *     a real place; the BBQ and samgyetang lines keep the style of the Figma sentence). PROPOSAL (content safety).
 *   - English typos and slips fixed (text of the EASIER page -> text here):
 *       "Gyeongbokgung (Korean: ...; Hanja: ...; pronounced is a former royal palace in Seoul, South Korea. Established in 1395 ..." (bracket never closed,
 *       "pronounced" without a pronunciation) -> a head line "Gyeongbokgung Palace (Korean: ...; Hanja: ...)" and a new sentence in our own words;
 *       "TIPS for Visitors" -> "Tips for visitors"; "QUOTE" -> "Quote"; "best eats nearby" -> "Best eats nearby"; "best Cafe nearby" -> "Best cafes nearby" (plural title);
 *       "Free entry if wearing Hanbok" -> "Free entry if you wear a hanbok"; "3000 won (adult) 1500 won (child)" -> "Admission: 3,000 won (adult) / 1,500 won (child)";
 *       "Wednesday- Monday 9am-6pm" -> "Open Wednesday to Monday, 9am-6pm" (with an en dash); "July is too hot to walk around. Best If Spring or Autumn." -> "Best in spring or autumn (July is too hot)";
 *       "rent your hanbok for longer time or 1 day to go around different places" -> "rent a hanbok for a few hours or for a whole day, and tour the nearby places in it";
 *       first quote: straight quotes and no full stop -> typographic quotes and a full stop (all six sayings use the same form);
 *       "We serve ... With 853 grill Know-how" (stray capitals, spaces inside the quotes) -> normal sentence case, no spaces inside the quotes;
 *       "Opens at 11:30 AM to 10:00 PM" -> "Hours: 11:30 AM - 10:00 PM"; "Jongro-Ku" -> "Jongno-gu" (one romanisation everywhere); "Near By Samjigil" went away with the fictional address.
 *   - stray characters stripped from the Korean master text as well: U+2028 (line separator, now a real newline) and U+FE0F (emoji variation selector after the "too hot" remark).
 *   - the English tips follow the six bullets of the Korean master layout (the EASIER page has four, with bold words).
 *   - cafe 2: the English slogan is shortened ("Hand-brewed coffee and a slice of cake as a set: very good value for money.") and the Korean one too, so that both stay on two lines.
 *   - hours differ per place (the Korean frame prints the same hours four times, the English frame different ones): the English set is used. PROPOSAL.
 *   - the details of every card, the status texts, the quotes after the first one and the route button are PROPOSAL (not in Figma).
 * Titles in the design use CSS "capitalize" (css/ui/cu-*.css), so the English strings below are written in sentence case.
 */
(function (A) {
  'use strict';

  A.i18n.add({
    ko: {
      'culture.demo': '데모',
      'culture.demo.title': '시연용 가상 데이터입니다. 업체 이름과 연락처는 실제와 무관합니다.',
      'culture.more': '자세히 보기',
      'culture.route': '길찾기',
      'culture.hours': '영업시간',
      'culture.dishes': '대표 메뉴',
      'culture.status.open': '영업 중',
      'culture.status.closed': '영업 종료',
      'culture.status.closedToday': '오늘 휴무',
      'culture.status.until': '{time}까지',
      'culture.status.opensAt': '{time}에 영업 시작',

      'culture.sight.title': '주변 문화 명소',
      'culture.tips.title': '방문객을 위한 안내',
      'culture.quote.title': '명언',
      'culture.quote.next': '다음 명언',
      'culture.eats.title': '주변 맛집',
      'culture.cafes.title': '주변 커피숍',

      'culture.sight.palace.head': '경복궁 (Gyeongbokgung Palace) 한자: 景福宮',
      'culture.sight.palace.text': '서울특별시에 위치한 조선 시대의 첫 번째 법궁으로, 1395년에 창건되었다.\n현재는 한국에서 가장 중요한 관광 명소 중 하나로, 전통과 현대가 공존하는 서울의 상징적인 장소이다.',
      'culture.sight.palace.alt': '경복궁의 문',
      'culture.sight.palace.route': '경복궁',
      'culture.sight.palace.fact1': '창건: 1395년 (조선 시대)',
      'culture.sight.palace.fact2': '정문: 광화문',
      'culture.sight.palace.fact3': '볼거리: 근정전, 경회루',
      'culture.sight.palace.fact4': '가까운 역: 경복궁역 (3호선)',
      'culture.sight.note': '샘플 정보입니다. 방문 전에 궁궐 안내에서 운영 시간을 확인하세요.',

      'culture.tips.1': '한복 착용 시 무료 입장',
      'culture.tips.2': '입장료: 어른 3,000원 / 어린이 1,500원',
      'culture.tips.3': '운영시간: 수요일~월요일 09:00–18:00',
      'culture.tips.4': '화요일 휴관',
      'culture.tips.5': '추천 시기: 봄 또는 가을 (7월은 너무 더움)',
      'culture.tips.6': '한복 대여는 장시간 또는 하루 단위로 가능하며, 주변 명소를 한복 차림으로 둘러볼 수 있습니다.',
      'culture.tips.more.1': '일부 달에는 폐장 시간이 더 빠릅니다.',
      'culture.tips.more.2': '수문장 교대식은 광화문 앞에서 하루 두 번 열립니다 (샘플 정보).',
      'culture.tips.more.3': '궁궐이 넓으니 편한 신발을 신으세요.',

      'culture.quote.1.text': '“천 리 길도 한 걸음부터 시작된다.”',
      'culture.quote.1.by': '- Lao Tzu',
      'culture.quote.2.text': '“티끌 모아 태산.”',
      'culture.quote.2.by': '- 한국 속담',
      'culture.quote.3.text': '“백지장도 맞들면 낫다.”',
      'culture.quote.3.by': '- 한국 속담',
      'culture.quote.4.text': '“배우고 때때로 익히면 또한 기쁘지 아니한가.”',
      'culture.quote.4.by': '- 공자',
      'culture.quote.5.text': '“느리더라도 꾸준히 가는 쪽이 경주에서 이긴다.”',
      'culture.quote.5.by': '- 이솝',
      'culture.quote.6.text': '“시작이 반이다.”',
      'culture.quote.6.by': '- 속담',

      'culture.place.eats1.name': '한식 바비큐 레스토랑 ‘가온’',
      'culture.place.eats1.quote': '“가온만의 숯불 비법으로 진짜 한국식 돼지고기 바비큐를 제공합니다.”',
      'culture.place.eats1.hours': '11:30 오전 – 10:00 오후',
      'culture.place.eats1.address': '서울특별시 종로구 샘플로12길',
      'culture.place.eats1.alt': '숯불 위에서 구워지는 돼지고기',
      'culture.place.eats1.dish1': '숯불 삼겹살',
      'culture.place.eats1.dish2': '목살 구이',
      'culture.place.eats1.dish3': '된장찌개',
      'culture.place.eats1.walk': '정류장에서 도보 6분',

      'culture.place.eats2.name': '솔향 삼계탕',
      'culture.place.eats2.quote': '“쌀쌀한 날 따뜻한 위로가 필요할 때, 이곳의 인삼 삼계탕이 제격입니다!”',
      'culture.place.eats2.hours': '10:00 오전 – 10:00 오후',
      'culture.place.eats2.address': '서울특별시 종로구 샘플로5길 5',
      'culture.place.eats2.alt': '한옥 식당의 마당',
      'culture.place.eats2.dish1': '인삼 삼계탕',
      'culture.place.eats2.dish2': '전복 삼계탕',
      'culture.place.eats2.dish3': '녹두 닭죽',
      'culture.place.eats2.walk': '정류장에서 도보 9분',

      'culture.place.cafe1.name': '모닝브레드 종로점',
      'culture.place.cafe1.quote': '“갓 구운 빵 냄새로 시작하는 아침, 모닝브레드가 함께합니다.”',
      'culture.place.cafe1.hours': '07:00 오전 – 10:30 오후',
      'culture.place.cafe1.address': '서울특별시 종로구 데모로 62',
      'culture.place.cafe1.alt': '바구니에 담긴 갓 구운 빵',
      'culture.place.cafe1.dish1': '소금빵',
      'culture.place.cafe1.dish2': '단팥빵',
      'culture.place.cafe1.dish3': '아메리카노',
      'culture.place.cafe1.walk': '정류장에서 도보 4분',

      'culture.place.cafe2.name': '카페 하루온',
      'culture.place.cafe2.quote': '핸드드립 커피와 원하는 케이크를 함께 즐길 수 있는 세트는 가성비가 아주 뛰어납니다.',
      'culture.place.cafe2.hours': '10:00 오전 – 11:00 오후',
      'culture.place.cafe2.address': '서울특별시 종로구 데모대로 388',
      'culture.place.cafe2.alt': '테이크아웃 할인 안내가 적힌 카페 외벽',
      'culture.place.cafe2.dish1': '핸드드립 커피',
      'culture.place.cafe2.dish2': '치즈 케이크',
      'culture.place.cafe2.dish3': '수제 레모네이드',
      'culture.place.cafe2.walk': '정류장에서 도보 11분'
    },
    en: {
      'culture.demo': 'Demo',
      'culture.demo.title': 'Simulated data for the demo. Business names and contact details are fictional.',
      'culture.more': 'Show details',
      'culture.route': 'Show route',
      'culture.hours': 'Hours',
      'culture.dishes': 'Signature dishes',
      'culture.status.open': 'Open now',
      'culture.status.closed': 'Closed',
      'culture.status.closedToday': 'Closed today',
      'culture.status.until': 'until {time}',
      'culture.status.opensAt': 'opens at {time}',

      'culture.sight.title': 'Cultural places nearby',
      'culture.tips.title': 'Tips for visitors',
      'culture.quote.title': 'Quote',
      'culture.quote.next': 'Next quote',
      'culture.eats.title': 'Best eats nearby',
      'culture.cafes.title': 'Best cafes nearby',

      'culture.sight.palace.head': 'Gyeongbokgung Palace (Korean: 경복궁; Hanja: 景福宮)',
      'culture.sight.palace.text': 'A former royal palace in the heart of Seoul. Built in 1395 as the first royal palace of the Joseon dynasty, it is now one of the most important tourist attractions in Korea.',
      'culture.sight.palace.alt': 'A gate of Gyeongbokgung Palace',
      'culture.sight.palace.route': 'Gyeongbokgung Palace',
      'culture.sight.palace.fact1': 'Founded: 1395 (Joseon dynasty)',
      'culture.sight.palace.fact2': 'Main gate: Gwanghwamun',
      'culture.sight.palace.fact3': 'Highlights: Geunjeongjeon Hall, Gyeonghoeru Pavilion',
      'culture.sight.palace.fact4': 'Nearest station: Gyeongbokgung (Line 3)',
      'culture.sight.note': 'Sample information. Please check the opening hours with the palace before you visit.',

      'culture.tips.1': 'Free entry if you wear a hanbok',
      'culture.tips.2': 'Admission: 3,000 won (adult) / 1,500 won (child)',
      'culture.tips.3': 'Open Wednesday to Monday, 9am–6pm',
      'culture.tips.4': 'Closed on Tuesdays',
      'culture.tips.5': 'Best in spring or autumn (July is too hot)',
      'culture.tips.6': 'You can rent a hanbok for a few hours or for a whole day, and tour the nearby places in it.',
      'culture.tips.more.1': 'The palace closes earlier in some months.',
      'culture.tips.more.2': 'The royal guard-changing ceremony takes place in front of Gwanghwamun twice a day (sample information).',
      'culture.tips.more.3': 'The grounds are large: wear comfortable shoes.',

      'culture.quote.1.text': '“A journey of a thousand miles begins with a single step.”',
      'culture.quote.1.by': '- Lao Tzu',
      'culture.quote.2.text': '“Little by little, dust becomes a mountain.”',
      'culture.quote.2.by': '- Korean proverb',
      'culture.quote.3.text': '“Even a sheet of paper is lighter when two people lift it.”',
      'culture.quote.3.by': '- Korean proverb',
      'culture.quote.4.text': '“Is it not a pleasure to learn, and to practise what you have learned?”',
      'culture.quote.4.by': '- Confucius',
      'culture.quote.5.text': '“Slow and steady wins the race.”',
      'culture.quote.5.by': '- Aesop',
      'culture.quote.6.text': '“Well begun is half done.”',
      'culture.quote.6.by': '- Proverb',

      'culture.place.eats1.name': 'Korean BBQ Restaurant ‘Gaon’',
      'culture.place.eats1.quote': '“We serve authentic Korean pork BBQ with Gaon’s own charcoal grill know-how.”',
      'culture.place.eats1.hours': '11:30 AM – 10:00 PM',
      'culture.place.eats1.address': 'Sample-ro 12-gil, Jongno-gu, Seoul',
      'culture.place.eats1.alt': 'Pork grilling over charcoal',
      'culture.place.eats1.dish1': 'Charcoal pork belly',
      'culture.place.eats1.dish2': 'Grilled pork neck',
      'culture.place.eats1.dish3': 'Soybean paste stew',
      'culture.place.eats1.walk': '6 min walk from this stop',

      'culture.place.eats2.name': 'Solhyang Samgyetang',
      'culture.place.eats2.quote': '“Craving comfort on a chilly day? Their ginseng chicken soup is just right!”',
      'culture.place.eats2.hours': '10:00 AM – 10:00 PM',
      'culture.place.eats2.address': '5, Sample-ro 5-gil, Jongno-gu, Seoul',
      'culture.place.eats2.alt': 'The courtyard of a hanok restaurant',
      'culture.place.eats2.dish1': 'Ginseng samgyetang',
      'culture.place.eats2.dish2': 'Abalone samgyetang',
      'culture.place.eats2.dish3': 'Mung bean chicken porridge',
      'culture.place.eats2.walk': '9 min walk from this stop',

      'culture.place.cafe1.name': 'Morning Bread Jongno',
      'culture.place.cafe1.quote': '“Start your morning with the smell of freshly baked bread.”',
      'culture.place.cafe1.hours': '07:00 AM – 10:30 PM',
      'culture.place.cafe1.address': '62, Demo-ro, Jongno-gu, Seoul',
      'culture.place.cafe1.alt': 'Freshly baked bread in baskets',
      'culture.place.cafe1.dish1': 'Salt bread',
      'culture.place.cafe1.dish2': 'Red bean bun',
      'culture.place.cafe1.dish3': 'Americano',
      'culture.place.cafe1.walk': '4 min walk from this stop',

      'culture.place.cafe2.name': 'Cafe Haruon',
      'culture.place.cafe2.quote': 'Hand-brewed coffee and a slice of cake as a set: very good value for money.',
      'culture.place.cafe2.hours': '10:00 AM – 11:00 PM',
      'culture.place.cafe2.address': '388 Demo-daero, Jongno-gu, Seoul',
      'culture.place.cafe2.alt': 'A cafe wall with a take-out discount sign',
      'culture.place.cafe2.dish1': 'Hand-drip coffee',
      'culture.place.cafe2.dish2': 'Cheesecake',
      'culture.place.cafe2.dish3': 'Homemade lemonade',
      'culture.place.cafe2.walk': '11 min walk from this stop'
    }
  });
})(window.AION);
