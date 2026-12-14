/**
 * Strings of the gesture control feature (js/features/gesture*.js, js/ui/ge-*.js). Both languages, same keys and same {placeholders}.
 * The vocabulary of the swipes follows the AION brochure ("Swipe Up / Down / Left / Right", "Select"); Korean uses the loanwords that Korean touch UIs use.
 * PROPOSAL: the Korean and English wording was written for the demo, nobody who reads Korean has reviewed it.
 */
(function (A) {
  'use strict';

  A.i18n.add({
    ko: {
      'gesture.title': '제스처 제어',
      'gesture.mode.label': '제스처 모드',
      'gesture.mode.off': '끄기',
      'gesture.mode.pointer': '포인터',
      'gesture.mode.camera': '카메라',
      'gesture.help.open': '사용법 보기',

      'gesture.status.off': '제스처 제어가 꺼져 있습니다.',
      'gesture.status.pointer': '포인터 모드: 마우스, 터치, 키보드가 손을 대신합니다.',
      'gesture.status.camera.starting': '카메라를 켜는 중입니다…',
      'gesture.status.camera.loading': '손 인식 파일을 불러오는 중입니다… (처음에는 약 12 MB)',
      'gesture.status.camera.on': '카메라 모드: 카메라 앞에서 손을 들어 보세요.',
      'gesture.status.camera.paused': '화면이 가려져 카메라를 껐습니다.',

      'gesture.indicator.on': '제스처 모드',
      'gesture.indicator.pointer': '포인터',
      'gesture.indicator.camera': '카메라',
      'gesture.indicator.help': '제스처 사용법 보기',
      'gesture.indicator.off': '제스처 모드 끄기',

      'gesture.help.title': '손으로 조작하기',
      'gesture.help.lead.pointer': '마우스, 터치, 키보드가 손을 대신합니다.',
      'gesture.help.lead.camera': '카메라에서 약 1 m 떨어져 한 손을 들어 보세요.',
      'gesture.help.point.title': '가리키기',
      'gesture.help.point.text': '검지 끝으로 가리킵니다. 1.2초 동안 멈추면 선택됩니다.',
      'gesture.help.pinch.title': '핀치',
      'gesture.help.pinch.text': '엄지와 검지를 맞대면 바로 선택됩니다.',
      'gesture.help.swipe.title': '스와이프',
      'gesture.help.swipe.text': '손을 옆으로 빠르게 쓸면 탭이 바뀌고, 위아래로 쓸면 화면이 움직입니다.',
      'gesture.help.palm.title': '손바닥',
      'gesture.help.palm.text': '손바닥을 펴고 잠시 멈추면 열린 창이 닫힙니다.',
      'gesture.help.keys.title': '마우스와 키보드',
      'gesture.help.keys.mouse': '마우스: 가만히 두면 선택 · 버튼을 누른 채 빠르게 쓸면 스와이프 · 길게 누르면 손바닥',
      'gesture.help.keys.keyboard': '키보드: G 켜기/끄기 · W A S D 이동 · Space 핀치 · Shift+방향키 스와이프 · P 손바닥 · H 사용법',
      'gesture.help.close': '확인',

      'gesture.preview.label': '카메라 미리보기',
      'gesture.preview.starting': '카메라 준비 중',
      'gesture.preview.loading': '손 인식 불러오는 중',
      'gesture.preview.live': '손을 보여 주세요',
      'gesture.preview.tracking': '손을 인식했습니다',

      'gesture.err.insecure': '카메라는 보안 연결(https 또는 localhost)에서만 쓸 수 있습니다.',
      'gesture.err.unsupported': '이 브라우저는 카메라 접근을 지원하지 않습니다.',
      'gesture.err.denied': '카메라 권한이 거부되었습니다. 브라우저에서 카메라를 허용해 주세요.',
      'gesture.err.notfound': '카메라를 찾을 수 없습니다.',
      'gesture.err.inuse': '다른 프로그램이 카메라를 사용 중입니다.',
      'gesture.err.load': '손 인식 파일을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.',
      'gesture.err.init': '이 브라우저에서는 손 인식을 시작할 수 없습니다.',
      'gesture.err.generic': '카메라를 시작하지 못했습니다.',
      'gesture.err.fallback': '포인터 모드로 전환했습니다.',

      'gesture.toast.pointer': '포인터 모드를 켰습니다.',
      'gesture.toast.camera': '카메라 모드를 켰습니다.',
      'gesture.toast.off': '제스처 모드를 껐습니다.'
    },
    en: {
      'gesture.title': 'Gesture control',
      'gesture.mode.label': 'Gesture mode',
      'gesture.mode.off': 'Off',
      'gesture.mode.pointer': 'Pointer',
      'gesture.mode.camera': 'Camera',
      'gesture.help.open': 'How to use',

      'gesture.status.off': 'Gesture control is off.',
      'gesture.status.pointer': 'Pointer mode: the mouse, touch or keyboard stands in for the hand.',
      'gesture.status.camera.starting': 'Starting the camera…',
      'gesture.status.camera.loading': 'Loading hand tracking… (about 12 MB the first time)',
      'gesture.status.camera.on': 'Camera mode: hold a hand up in front of the camera.',
      'gesture.status.camera.paused': 'The page is hidden, so the camera was turned off.',

      'gesture.indicator.on': 'Gesture mode',
      'gesture.indicator.pointer': 'Pointer',
      'gesture.indicator.camera': 'Camera',
      'gesture.indicator.help': 'Show how gestures work',
      'gesture.indicator.off': 'Turn gesture mode off',

      'gesture.help.title': 'Control it with your hand',
      'gesture.help.lead.pointer': 'The mouse, touch or keyboard stands in for your hand.',
      'gesture.help.lead.camera': 'Stand about 1 m from the camera and raise one hand.',
      'gesture.help.point.title': 'Point',
      'gesture.help.point.text': 'Point with your index finger. Hold still for 1.2 seconds to select.',
      'gesture.help.pinch.title': 'Pinch',
      'gesture.help.pinch.text': 'Touch your thumb and index finger together to select at once.',
      'gesture.help.swipe.title': 'Swipe',
      'gesture.help.swipe.text': 'Sweep your hand sideways to change the tab, up or down to scroll.',
      'gesture.help.palm.title': 'Open palm',
      'gesture.help.palm.text': 'Show an open palm and hold still to close the open window.',
      'gesture.help.keys.title': 'Mouse and keyboard',
      'gesture.help.keys.mouse': 'Mouse: rest to select · hold the button and flick to swipe · long press = palm',
      'gesture.help.keys.keyboard': 'Keyboard: G on/off · W A S D move · Space pinch · Shift+arrows swipe · P palm · H how to use',
      'gesture.help.close': 'Got it',

      'gesture.preview.label': 'Camera preview',
      'gesture.preview.starting': 'Getting the camera ready',
      'gesture.preview.loading': 'Loading hand tracking',
      'gesture.preview.live': 'Show your hand',
      'gesture.preview.tracking': 'Hand found',

      'gesture.err.insecure': 'The camera works only on a secure page (https or localhost).',
      'gesture.err.unsupported': 'This browser cannot access a camera.',
      'gesture.err.denied': 'Camera permission was denied. Allow the camera in the browser.',
      'gesture.err.notfound': 'No camera was found.',
      'gesture.err.inuse': 'Another app is using the camera.',
      'gesture.err.load': 'Could not load the hand-tracking files. Check the internet connection.',
      'gesture.err.init': 'Hand tracking could not start in this browser.',
      'gesture.err.generic': 'The camera could not be started.',
      'gesture.err.fallback': 'Switched to pointer mode.',

      'gesture.toast.pointer': 'Pointer mode on.',
      'gesture.toast.camera': 'Camera mode on.',
      'gesture.toast.off': 'Gesture mode off.'
    }
  });
})(window.AION);
