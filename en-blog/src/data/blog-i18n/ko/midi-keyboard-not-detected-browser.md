---
title: "브라우저에서 MIDI 키보드가 인식되지 않을 때: 단계별 해결 체크리스트"
slug: "midi-keyboard-not-detected-browser"
translationKey: "midi-keyboard-not-detected-browser"
description: "브라우저에서 MIDI 키보드가 잡히지 않을 때 해결하는 방법: Web MIDI 권한, USB 케이블, 클래스 컴플라이언트 드라이버, Safari vs Chrome 설정과 재즈 실전 점검."
primaryKeyword: "브라우저 MIDI 키보드 인식 안됨"
secondaryKeywords: ["Web MIDI 작동 안함","Safari MIDI 키보드","브라우저 피아노 반응 없음","MIDI 문제 해결"]
originalUrl: "https://ko.jazzify.jp/blog/midi-keyboard-not-detected-browser/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "장비 & 세팅"
tags: ["브라우저 MIDI 키보드 인식 안됨","Web MIDI 작동 안함","Safari MIDI 키보드","브라우저 피아노 반응 없음","MIDI 문제 해결"]
relatedSlugs: ["49-vs-61-key-midi-keyboard-jazz","61-vs-88-key-midi-keyboard-jazz","reduce-midi-latency-piano"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p><strong>브라우저에서 MIDI 키보드가 인식되지 않을 때</strong> 원인이 웹사이트 자체인 경우는 드뭅니다. 대부분은 충전 전용 USB 케이블, 거부된 Web MIDI 권한, 혹은 잘못된 MIDI 포트 설정 때문에 JavaScript가 노트 60을 받기도 전에 신호가 막히는 것입니다. 재즈 연습 중에 Cmaj7(C–E–G–B)을 눌렀는데 메트로놈만 흐르고 아무 반응이 없으면 당황하기 마련입니다.</p>

<p>하드웨어부터 브라우저 설정까지 아래 체크리스트를 순서대로 점검해 보세요. 각 단계마다 다음 단계로 넘어갈 기준이 되는 빠른 확인 테스트가 함께 들어 있습니다.</p>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_top" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="top" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant 2 mois" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="목차"><strong>목차</strong><ol><li><a href="#how-web-midi-is-supposed-to-work">Web MIDI의 정상 작동 흐름</a></li><li><a href="#step-1-confirm-the-keyboard-works-elsewhere">1단계: 다른 앱에서 키보드가 작동하는지 확인</a></li><li><a href="#step-2-usb-connection-checklist">2단계: USB 연결 체크리스트</a></li><li><a href="#step-3-browser-permission-safari">3단계: 브라우저 권한 확인 (Safari)</a></li><li><a href="#step-4-browser-permission-chrome-and-edge">4단계: 브라우저 권한 확인 (Chrome &amp; Edge)</a></li><li><a href="#step-5-select-the-correct-input-port">5단계: 올바른 입력 포트 선택</a></li><li><a href="#step-6-operating-system-settings">6단계: 운영체제 설정 점검</a></li><li><a href="#step-7-keyboard-menu-settings">7단계: 키보드 본체 메뉴 설정</a></li><li><a href="#step-8-test-with-a-minimal-web-midi-page">8단계: 최소 Web MIDI 테스트 페이지로 확인</a></li><li><a href="#step-9-latency-vs-detection">9단계: 레이턴시와 인식 오류 구분하기</a></li><li><a href="#step-10-jazz-specific-verification">10단계: 재즈 연습용 최종 검증</a></li><li><a href="#quick-reference-symptom-fix">증상별 빠른 해결표</a></li><li><a href="#when-to-replace-hardware">하드웨어를 교체해야 할 때</a></li><li><a href="#browser-specific-notes-2026">브라우저별 참고 사항 (2026)</a></li><li><a href="#preventing-recurrence">재발 방지 습관</a></li><li><a href="#summary">요약</a></li></ol></nav>

<h2 id="how-web-midi-is-supposed-to-work">Web MIDI의 정상 작동 흐름</h2>

<p>최신 웹 연습 플랫폼은 Web MIDI API를 통해 다음 순서로 동작합니다.</p>

<ol>
  <li>브라우저가 <code>navigator.requestMIDIAccess()</code>로 연결된 MIDI 입력을 조회합니다.</li>
  <li>사용자가 권한 팝업에서 허용을 누릅니다.</li>
  <li>웹사이트가 선택한 입력 포트의 <code>midimessage</code> 이벤트를 구독합니다.</li>
  <li>건반을 누르면 상태 바이트 0x90(note on), 노트 번호, 벨로시티가 전송됩니다.</li>
</ol>

<p>1단계에서 입력 자체가 하나도 뜨지 않으면 브라우저 이전 단계(케이블, 어댑터, OS 인식) 문제입니다. 입력 목록은 보이는데 음이 안 찍히면 권한, 포트 선택, 또는 앱 설정 문제입니다.</p>

<h2 id="step-1-confirm-the-keyboard-works-elsewhere">1단계: 다른 앱에서 키보드가 작동하는지 확인</h2>

<p>Safari나 Chrome을 만지기 전에 컨트롤러 자체부터 분리해 확인하세요.</p>

<ul>
  <li>USB로 GarageBand, DAW, 또는 제조사 에디터 같은 네이티브 앱에 연결해 봅니다.</li>
  <li>가온 C를 눌러 키보드 본체의 MIDI 활동 LED가 깜빡이는지 확인합니다.</li>
  <li>어디에서도 반응이 없다면 케이블을 바꾸거나 컴퓨터의 다른 USB 포트에 꽂아 보세요.</li>
</ul>

<p>가장 흔한 원인은 충전 전용 케이블입니다. 키보드 화면에 불은 들어오지만 데이터 선이 없어 신호가 전혀 안 갑니다. 키보드 구입 시 동봉된 케이블을 사용하세요.</p>

<h2 id="step-2-usb-connection-checklist">2단계: USB 연결 체크리스트</h2>

<table>
  <thead>
    <tr><th>점검 항목</th><th>통과 기준</th></tr>
  </thead>
  <tbody>
    <tr><td>키보드와 호스트 양쪽에 케이블 완전히 삽입</td><td>유격 없음. 다른 포트에서도 테스트</td></tr>
    <tr><td>무전원 허브 없이 컴퓨터·태블릿에 직접 연결</td><td>허브를 잠시 제거해 확인</td></tr>
    <tr><td>케이블 연결 후 키보드 전원 켜기</td><td>전원 표시등이 깜빡이지 않고 안정적으로 점등</td></tr>
    <tr><td>클래스 컴플라이언트 모드(별도 드라이버 불필요)</td><td>설치 파일 없이 GarageBand에서 즉시 작동</td></tr>
    <tr><td>다중 포트 기기라면 올바른 MIDI 포트 선택</td><td>실수로 “MIDI Out 2”가 아닌 “DAW” 또는 키보드 포트 선택</td></tr>
  </tbody>
</table>

<p>iPad와 iPhone 사용자는 <a href="https://ko.jazzify.jp/blog/connect-midi-keyboard-ipad/">iPad MIDI 키보드 연결 가이드</a>와 iPhone 전용 가이드를 참고하세요. 키보드 본체보다 Lightning 어댑터가 고장 나는 경우가 훨씬 많습니다.</p>

<h2 id="step-3-browser-permission-safari">3단계: 브라우저 권한 확인 (Safari)</h2>

<p>macOS와 iOS의 Safari는 <em>“이 웹사이트가 MIDI 기기에 접근하도록 허용하시겠습니까?”</em> 팝업을 띄웁니다.</p>

<ul>
  <li>첫 방문 시 반드시 <strong>허용</strong>을 클릭하세요.</li>
  <li>실수로 거부를 눌렀다면 <strong>Safari → 설정 → 웹사이트 → MIDI</strong>(macOS)에서 재설정하거나 iOS에서 해당 사이트 데이터를 삭제하세요.</li>
  <li>권한을 바꾼 뒤에는 페이지를 새로고침하세요.</li>
  <li>주소가 HTTPS로 열려 있는지 확인하세요. 일부 브라우저는 보안되지 않은 HTTP 페이지에서 MIDI를 차단합니다.</li>
</ul>

<h2 id="step-4-browser-permission-chrome-and-edge">4단계: 브라우저 권한 확인 (Chrome &amp; Edge)</h2>

<p>데스크톱 Chrome은 주소창 권한 팝업으로 Web MIDI를 제어합니다. 차단되었다면:</p>

<ol>
  <li>주소창 왼쪽의 자물쇠(또는 사이트 정보) 아이콘을 클릭합니다.</li>
  <li>MIDI 또는 사이트 설정 → MIDI 기기 → 허용으로 변경합니다.</li>
  <li>페이지를 새로고침하고 사이트 내부 MIDI 설정 패널이 있다면 열어 확인합니다.</li>
</ol>

<p>iOS용 Chrome은 WebKit 기반이어서 버전에 따라 MIDI가 노출되지 않을 수 있습니다. 키보드 호환 불가라고 단정하기 전에 같은 기기의 Safari에서 먼저 테스트하세요.</p>

<h2 id="step-5-select-the-correct-input-port">5단계: 올바른 입력 포트 선택</h2>

<p>일부 사이트는 첫 번째 입력을 자동 선택합니다. Focusrite, Roland 같은 멀티 포트 인터페이스는 여러 이름을 노출합니다.</p>

<ul>
  <li><strong>선택해야 할 포트:</strong> “Keyboard”, “USB MIDI”, 또는 키보드 모델명.</li>
  <li><strong>피해야 할 포트:</strong> “DAW Out”, “Thru”, 또는 이전 세션에서 남은 중복 유령 포트.</li>
</ul>

<p>다른 MIDI 기기는 잠시 뽑아 두세요. 여러 입력이 경쟁하면 포트 나열 순서가 바뀝니다.</p>

<h2 id="step-6-operating-system-settings">6단계: 운영체제 설정 점검</h2>

<h3>macOS</h3>

<p><strong>오디오 MIDI 설정 → 윈도우 → MIDI 스튜디오 보기</strong>를 엽니다. 키보드가 USB 기기로 표시되어야 하며 더블클릭하면 활성 포트를 볼 수 있습니다. 여기에도 없다면 브라우저가 할 수 있는 일은 없으므로 2단계로 돌아가세요.</p>

<h3>Windows</h3>

<p>장치 관리자의 ‘사운드, 비디오 및 게임 컨트롤러’ 항목을 엽니다. “USB MIDI Device” 또는 브랜드명이 노란 경고 삼각형 없이 떠 있어야 합니다. 잘못된 드라이버가 잡혔다면 일반 USB MIDI 장치로 다시 설치하세요.</p>

<h3>iOS / iPadOS</h3>

<p>설정 → Bluetooth에 일부 연결된 클래스 컴플라이언트 키보드가 표시될 수 있습니다. 인식이 안 된다면 브라우저 버그보다 어댑터나 전력 부족 문제일 가능성이 큽니다.</p>

<h2 id="step-7-keyboard-menu-settings">7단계: 키보드 본체 메뉴 설정</h2>

<p>공장 출하 설정 중 일부가 조용히 신호를 막기도 합니다.</p>

<ul>
  <li><strong>Local Control Off</strong>(소프트웨어 모니터링 미사용): 앱에 MIDI는 들어오지만 키보드 자체 소리가 안 나는 정상 상태이지 인식 오류가 아닙니다.</li>
  <li><strong>USB 모드가 “Storage” 또는 “Firmware”로 설정됨:</strong> 일반 MIDI 또는 연주 모드로 되돌리세요.</li>
  <li><strong>MIDI 채널이 1번이 아님:</strong> 일부 앱은 채널 1만 수신합니다. 키보드를 기본 MIDI 채널로 초기화하세요.</li>
  <li><strong>USB가 꽂힌 상태에서 블루투스 페어링 유지:</strong> 블루투스를 끊어 USB로 강제 전환하세요.</li>
</ul>

<h2 id="step-8-test-with-a-minimal-web-midi-page">8단계: 최소 Web MIDI 테스트 페이지로 확인</h2>

<p>여전히 연습 사이트가 반응하지 않으면 Web MIDI 자체를 점검하세요. 신뢰할 수 있는 개발자의 “Web MIDI test” 진단 페이지를 열어 <code>inputs</code> 목록과 건반 입력 시 16진수 메시지가 뜨는지 확인합니다.</p>

<p>가온 C를 눌렀을 때 <code>90 3C 64</code>(note on, 노트 60, 벨로시티 100) 같은 값이 떠야 정상입니다. 진단 페이지에서는 되는데 Jazzify에서만 안 되면 사이트 캐시를 비우고 다시 시도하세요. 진단 페이지에서도 입력이 없다면 하드웨어나 OS 문제입니다.</p>

<h2 id="step-9-latency-vs-detection">9단계: 레이턴시와 인식 오류 구분하기</h2>

<p>인식은 음이 들어오는지 여부이고, 레이턴시는 음이 늦게 도착하는 문제입니다. 둘을 혼동하지 마세요. 인식은 되는데 스윙이 밀린다면 이 체크리스트 대신 <a href="https://ko.jazzify.jp/blog/reduce-midi-latency-piano/">피아노 MIDI 레이턴시 줄이기</a>를 참고하세요.</p>

<h2 id="step-10-jazz-specific-verification">10단계: 재즈 연습용 최종 검증</h2>

<p>입력이 잡혔다면 실제 연주에 문제없는지 아래 네 가지를 확인하세요.</p>

<ol>
  <li>Cmaj7(C–E–G–B)을 눌러 네 음이 모두 독립적으로 들어가고 뗄 때 음이 남지 않는지 확인.</li>
  <li>서스테인 페달(CC 64)을 밟으면 음이 유지되고 떼면 깔끔하게 끊기는지 확인.</li>
  <li>메트로놈 4분음표 = 80에서 Dm7–G7–Cmaj7 셸 보이싱을 칠 때 화면 피드백이 박자대로 따라오는지 확인.</li>
  <li>벨로시티 30과 100으로 코드를 쳐 보고 앱이 강약을 제대로 구분하는지 확인.</li>
</ol>

<h2 id="quick-reference-symptom-fix">증상별 빠른 해결표</h2>

<table>
  <thead>
    <tr><th>증상</th><th>가장 유력한 해결책</th></tr>
  </thead>
  <tbody>
    <tr><td>모든 브라우저에서 입력 없음</td><td>데이터 지원 USB 케이블 또는 어댑터 교체</td></tr>
    <tr><td>입력은 뜨지만 소리·채점 없음</td><td>권한 거부 상태 — 허용 후 새로고침</td></tr>
    <tr><td>처음엔 되다가 절전 후 먹통</td><td>케이블 재연결. 브라우저보다 키보드를 먼저 깨우기</td></tr>
    <tr><td>DAW에서는 되는데 브라우저에서 안 됨</td><td>HTTPS, 권한 확인, Safari와 Chrome 교차 테스트</td></tr>
    <tr><td>무작위 오입력 발생</td><td>블루투스 간섭 — 유선 USB로 전환</td></tr>
    <tr><td>손을 떼도 음이 계속 울림</td><td>서스테인 CC 64 꼬임 — 재연결 및 탭 재시작</td></tr>
  </tbody>
</table>

<h2 id="when-to-replace-hardware">하드웨어를 교체해야 할 때</h2>

<p>가장 저렴한 케이블부터 바꿔 보세요. 다음 경우에는 어댑터나 장비 교체를 고려하세요.</p>

<ul>
  <li>저가형 범용 Lightning OTG 어댑터가 어떤 기기에서도 MIDI를 전달하지 못할 때.</li>
  <li>허브 충전은 되지만 MIDI 스튜디오에 키보드가 전혀 뜨지 않을 때.</li>
  <li>검증된 데이터 케이블 세 개와 컴퓨터 세 대에서 모두 키보드가 실패할 때.</li>
</ul>

<p>건반 수는 인식 여부와 무관합니다. 점검 김에 장비를 업그레이드할 계획이라면 <a href="https://ko.jazzify.jp/blog/61-vs-88-key-midi-keyboard-jazz/">재즈 피아노 61건반 vs 88건반 비교</a>를 참고하세요.</p>

<h2 id="browser-specific-notes-2026">브라우저별 참고 사항 (2026)</h2>

<p><strong>macOS Safari:</strong> 보안 출처(HTTPS)에서 Web MIDI가 기본 활성화되어 있습니다. 비공개 릴레이나 콘텐츠 차단기가 분석 스크립트는 막을 수 있어도 MIDI 자체를 막는 일은 드뭅니다.</p>

<p><strong>Firefox:</strong> 데스크톱 지원이 존재하지만 일부 버전에서는 기본 비활성입니다. Chrome 대신 Firefox를 써야 한다면 about:config에서 <code>dom.webmidi.enabled</code>를 켜세요.</p>

<p><strong>Edge:</strong> Chromium 기반이므로 권한 동작 방식이 Chrome과 동일합니다.</p>

<p>주로 쓰는 앱이 Safari에 최적화되어 있다면 크로스 브라우저 버그를 의심하기 전에 Safari에서 먼저 확인하세요.</p>

<h2 id="preventing-recurrence">재발 방지 습관</h2>

<ul>
  <li>“MIDI data”라고 라벨을 붙인 전용 케이블을 연습 가방에 따로 보관하세요.</li>
  <li>실수로 HTTP 주소로 들어가지 않도록 HTTPS 연습 URL을 북마크해 두세요.</li>
  <li>OS 업데이트 직후에는 본격 연습 전에 가온 C 30초 테스트를 먼저 해 보세요.</li>
  <li>펌웨어 업데이트는 브라우저 세션 중이 아니라 데스크톱 제조사 유틸리티로만 진행하세요.</li>
</ul>

<h2 id="summary">요약</h2>

<ul>
  <li>브라우저를 탓하기 전에 네이티브 앱에서 키보드 작동 여부부터 확인하세요.</li>
  <li>데이터 지원 USB 케이블과 모바일용 신뢰성 높은 Lightning/USB-C 어댑터를 쓰세요.</li>
  <li>Safari나 Chrome에서 Web MIDI 권한을 허용한 뒤 페이지를 새로고침하세요.</li>
  <li>올바른 입력 포트를 고르고 충돌하는 블루투스 연결은 꺼 두세요.</li>
  <li>본격적인 재즈 컴핑에 들어가기 전에 코드와 서스테인 페달 작동까지 검증하세요.</li>
</ul>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_bottom" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="bottom" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Offre formule Coaching : essai gratuit + 2 premiers mois à 13 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
