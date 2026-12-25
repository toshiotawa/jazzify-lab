---
title: "재즈 피아노 연습을 위해 Mac에 MIDI 키보드 연결하는 방법"
slug: "connect-midi-keyboard-mac"
translationKey: "connect-midi-keyboard-mac"
description: "Mac에 MIDI 키보드를 연결하는 단계별 가이드: USB 연결, 오디오 MIDI 설정 확인, Chrome·Safari의 Web MIDI 권한, 재즈 피아노 연습 시 문제 해결까지 담았습니다."
primaryKeyword: "Mac MIDI 키보드 연결"
secondaryKeywords: ["Mac MIDI 키보드 설정", "Mac USB MIDI", "Mac Web MIDI", "Mac 재즈 피아노 연습"]
originalUrl: "https://ko.jazzify.jp/blog/connect-midi-keyboard-mac/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "장비 & 세팅"
tags: ["Mac MIDI 키보드 연결", "Mac MIDI 키보드 설정", "Mac USB MIDI", "Mac Web MIDI", "Mac 재즈 피아노 연습"]
relatedSlugs: ["connect-midi-keyboard-windows","connect-midi-keyboard-chromebook","midi-keyboard-not-detected-browser"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>재즈 피아노 연습을 위해 <strong>Mac에 MIDI 키보드를 연결</strong>하려면 데이터 전송을 지원하는 USB 케이블, 별도 드라이버 없이 인식되는 클래스 컴플라이언트(class-compliant) 컨트롤러, 그리고 브라우저 도구를 쓸 경우 사이트의 MIDI 기기 접근 권한만 있으면 됩니다. 알맞은 케이블만 준비되어 있다면 전체 과정은 몇 분 만에 끝납니다.</p>

<p>이 가이드에서는 대표적인 Mac과 키보드 조합을 살펴보고, macOS와 Safari·Chrome에서 연결 상태를 확인하는 방법, 그리고 재즈 학습자가 가장 자주 겪는 문제의 해결책을 안내합니다.</p>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=connect-midi-keyboard-mac_top" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="top" data-article-slug="connect-midi-keyboard-mac" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant 2 mois" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="목차"><strong>목차</strong><ol><li><a href="#what-midi-sends-and-what-it-does-not">MIDI가 전송하는 것(그리고 전송하지 않는 것)</a></li><li><a href="#what-you-need">필요한 준비물</a></li><li><a href="#step-by-step-usb-connection">단계별 USB 연결 방법</a></li><li><a href="#web-midi-in-safari-vs-chrome-on-mac">Mac에서 Safari vs Chrome의 Web MIDI</a></li><li><a href="#using-a-usb-hub">USB 허브 사용하기</a></li><li><a href="#bluetooth-midi-on-mac">Mac의 Bluetooth MIDI</a></li><li><a href="#troubleshooting-common-problems">자주 발생하는 문제 해결</a></li><li><a href="#first-practice-session-after-setup">세팅 후 첫 연습 세션</a></li><li><a href="#using-multiple-midi-devices">여러 MIDI 기기 함께 사용하기</a></li><li><a href="#mac-models-and-port-reference">Mac 모델별 포트 참고표</a></li><li><a href="#garageband-as-a-free-mac-midi-test-tool">Mac 무료 MIDI 테스트 도구로 GarageBand 활용하기</a></li><li><a href="#summary">요약</a></li></ol></nav>

<h2 id="what-midi-sends-and-what-it-does-not">MIDI가 전송하는 것(그리고 전송하지 않는 것)</h2>

<p>MIDI 키보드는 USB를 통해 건반을 누른 시점(note-on), 뗀 시점(note-off), 벨로시티, 페달 데이터를 보냅니다. 오디오 신호 자체를 보내지는 않습니다. Mac이나 브라우저 앱이 이 메시지를 소리로 바꾸고, 인터랙티브 연습 도구에서는 정확한 보이싱을 연주했는지 판정합니다.</p>

<p>재즈 연습에서는 이 구분이 매우 중요합니다. 소프트웨어는 코드 정확도와 리듬을 평가하고, 소리는 앱 내장 피아노, DAW 플러그인, 또는 무음 연습 등 원하는 음원 엔진을 자유롭게 선택해 쓸 수 있기 때문입니다.</p>

<h2 id="what-you-need">필요한 준비물</h2>

<ul>
  <li><strong>MIDI 키보드</strong>: USB-B, USB-C 또는 USB-A 포트가 있는 모델.</li>
  <li><strong>데이터 전송 지원 USB 케이블</strong>: 키보드에 기본 제공된 케이블을 쓰세요. 충전 전용 케이블은 오류 메시지 없이 실패합니다.</li>
  <li><strong>USB-A to USB-C 어댑터</strong>: Mac에 USB-C 포트만 있고 키보드 케이블이 USB-A인 경우에만 필요합니다.</li>
  <li><strong>macOS 11 이상이 설치된 Mac</strong>: Safari 14+와 Chrome 89+에서 Web MIDI가 작동합니다.</li>
</ul>

<p>아직 어떤 모델을 살지 고민 중이라면 <a href="https://ko.jazzify.jp/blog/best-midi-keyboard-for-jazz-piano/">재즈 피아노용 추천 MIDI 키보드 가이드</a>에서 건반 수와 터치감 기준을 확인해 보세요.</p>

<h2 id="step-by-step-usb-connection">단계별 USB 연결 방법</h2>

<h3>1. 케이블 연결하기</h3>

<p>USB 케이블을 키보드와 Mac(직접 연결 또는 허브 경유)에 연결합니다. 키보드에 별도 전원 스위치가 있다면 켜 주세요. 대부분의 클래스 컴플라이언트 컨트롤러는 macOS에서 드라이버 설치가 필요 없습니다.</p>

<h3>2. 오디오 MIDI 설정에서 확인하기</h3>

<p><strong>응용 프로그램 &gt; 유틸리티 &gt; 오디오 MIDI 설정</strong>을 엽니다. 상단 메뉴에서 <strong>윈도우 &gt; MIDI 스튜디오 보기</strong>를 클릭하세요. 키보드가 아이콘 형태로 표시되어야 합니다. 아이콘을 더블클릭해 활성 MIDI 포트가 잡혀 있는지 확인합니다.</p>

<p>아이콘이 흐리게 비활성화되어 있거나 보이지 않는다면 Mac 설정을 바꾸기 전에 케이블부터 교체해 보세요.</p>

<h3>3. 네이티브 앱으로 테스트하기(선택 사항)</h3>

<p>GarageBand나 Logic을 열고 소프트웨어 악기 트랙을 만든 뒤 건반을 눌러 봅니다. 소리가 난다면 Mac이 MIDI 신호를 정상적으로 수신하고 있다는 뜻입니다. 자체 사운드를 내는 브라우저 앱에서만 연습할 예정이라면 이 단계는 건너뛰어도 됩니다.</p>

<h3>4. 브라우저에서 연습 앱 열기</h3>

<p>Safari나 Chrome으로 연습 사이트에 접속합니다. 첫 방문 시 브라우저가 <em>'이 웹사이트가 MIDI 기기에 접근하도록 허용하겠습니까?'</em>라고 물으면 <strong>허용</strong>을 클릭하세요.</p>

<p>Safari에서 실수로 거부했다면 <strong>Safari &gt; 설정 &gt; 웹사이트 &gt; MIDI 기기</strong>에서 해당 사이트의 권한을 다시 허용으로 변경할 수 있습니다.</p>

<h3>5. 가온 C를 눌러 반응 확인하기</h3>

<p>가온 C(MIDI 노트 60)를 눌러 보세요. 직접 USB로 연결한 경우 약 10ms 이내에 화면 반응이나 소리가 나와야 합니다. 이어서 4성부 보이싱(Dm7: D, F, A, C)을 눌러 동시 발음(폴리포니) 인식을 확인합니다.</p>

<h2 id="web-midi-in-safari-vs-chrome-on-mac">Mac에서 Safari vs Chrome의 Web MIDI</h2>

<table>
  <thead>
    <tr><th>브라우저</th><th>Web MIDI 지원</th><th>비고</th></tr>
  </thead>
  <tbody>
    <tr><td>Chrome</td><td>완전 지원</td><td>첫 세팅 시 가장 안정적</td></tr>
    <tr><td>Safari 14+</td><td>완전 지원</td><td>사이트마다 명시적 권한 허용 필요</td></tr>
    <tr><td>Firefox</td><td>제한적 / 기본 비활성화</td><td>MIDI 연습에는 권장하지 않음</td></tr>
  </tbody>
</table>

<p>Jazzify와 유사한 브라우저 도구는 Mac의 Chrome과 Safari 모두에서 원활하게 작동합니다. 주로 쓸 브라우저를 하나 정해 한 번만 권한을 허용하고 사이트를 북마크해 두면 매번 번거롭게 설정하지 않아도 됩니다.</p>

<h2 id="using-a-usb-hub">USB 허브 사용하기</h2>

<p>대부분의 49건반·61건반 컨트롤러는 전력 소모가 적어 Mac에 직접 꽂아 쓸 수 있습니다. 반면 88건반이나 화면이 달린 대형 키보드는 <strong>유전원 USB 허브</strong>가 필요할 수 있습니다.</p>

<p>전력 부족 시 나타나는 증상은 다음과 같습니다.</p>

<ul>
  <li>키보드 전원이 켜졌다가 바로 꺼집니다.</li>
  <li>macOS에 USB 액세서리가 너무 많은 전력을 소비한다는 알림이 뜹니다.</li>
  <li>음이 간헐적으로만 입력되거나 일부 건반만 반응합니다.</li>
</ul>

<p>해결책은 어댑터 전원을 연결한 유전원 허브를 쓰거나, 키보드에 기본 포함된 전원 어댑터를 함께 연결하는 것입니다.</p>

<h2 id="bluetooth-midi-on-mac">Mac의 Bluetooth MIDI</h2>

<p>macOS는 <strong>오디오 MIDI 설정 &gt; MIDI 스튜디오 &gt; Bluetooth</strong>에서 Bluetooth MIDI 페어링을 지원합니다. 연결 자체는 잘 되지만 대부분 환경에서 20~40ms의 레이턴시가 생겨 스윙 컴핑이 밀리고 둔하게 느껴질 수 있습니다.</p>

<p>Bluetooth는 다음 용도에 적합합니다.</p>

<ul>
  <li>타건 타이밍이 덜 민감한 청음 훈련 연습.</li>
  <li>리드 시트 읽기 및 코드 폼 익히기.</li>
</ul>

<p>다음 연습에서는 유선 USB를 우선하세요.</p>

<ul>
  <li>2박과 4박 메트로놈에 맞춘 컴핑 연습.</li>
  <li>실시간 피드백이 들어가는 즉흥 연주 연습.</li>
  <li>리듬 정확도가 평가에 반영되는 모든 연습.</li>
</ul>

<h2 id="troubleshooting-common-problems">자주 발생하는 문제 해결</h2>

<h3>키보드가 인식되지 않을 때</h3>

<ol>
  <li>다른 USB 케이블로 교체해 봅니다(가장 흔한 해결책).</li>
  <li>무전원 허브를 거치지 말고 Mac에 직접 연결합니다.</li>
  <li>키보드 전원을 껐다 켜고 케이블을 다시 꽂습니다.</li>
  <li>별도 드라이버가 필요한 모델인지 확인합니다(최신 클래스 컴플라이언트 모델에서는 드뭅니다).</li>
</ol>

<h3>화면에 음은 뜨는데 소리가 늦게 날 때</h3>

<p>Bluetooth 대신 USB로 전환하세요. 오디오 버퍼 크기를 키울 수 있는 다른 오디오 앱은 종료합니다. DAW 설정에서는 연습 시 버퍼 크기를 128 샘플 이하로 낮추세요.</p>

<h3>브라우저가 MIDI 권한을 묻지 않을 때</h3>

<p>HTTP가 아닌 HTTPS 주소로 접속했는지 확인하세요. 사이트 권한을 초기화하고 페이지를 새로고침합니다. Safari에서 반응이 없다면 Chrome으로 테스트해 보세요.</p>

<h3>잘못된 음정이 인식될 때</h3>

<p>키보드의 옥타브 시프트 설정을 확인하세요. +1 옥타브로 올라가 있으면 가온 C가 C5로 전송되어 C4를 기대하는 앱에서 오답 처리될 수 있습니다.</p>

<h2 id="first-practice-session-after-setup">세팅 후 첫 연습 세션</h2>

<p>본격적인 레슨에 들어가기 전 10분간 다음 항목을 점검해 보세요.</p>

<ol>
  <li><strong>2분:</strong> C 메이저 스케일을 양손 따로 연주하며 모든 음이 정상 인식되는지 확인합니다.</li>
  <li><strong>3분:</strong> Dm7–G7–Cmaj7 셸 보이싱을 두 가지 자리바꿈으로 연주합니다.</li>
  <li><strong>3분:</strong> 메트로놈을 2박과 4박에 맞추고 F 블루스 위에서 4분음표 컴핑을 합니다.</li>
  <li><strong>2분:</strong> Jazzify나 브라우저 연습 앱에서 가이드 퀘스트 하나를 완료합니다.</li>
</ol>

<p>재즈 화성이 처음이라면 <a href="https://ko.jazzify.jp/blog/jazz-piano-chords-for-beginners/">초보자를 위한 재즈 피아노 코드</a>를 먼저 읽어보세요. 이동 중 iPad로 연습할 계획이라면 <a href="https://ko.jazzify.jp/blog/connect-midi-keyboard-ipad/">iPad에 MIDI 키보드 연결하는 방법</a>도 함께 참고할 수 있습니다.</p>

<h2 id="using-multiple-midi-devices">여러 MIDI 기기 함께 사용하기</h2>

<p>키보드와 별도 USB 서스테인 페달 컨트롤러를 동시에 연결하면 오디오 MIDI 설정에 두 기기가 모두 표시됩니다. 브라우저 앱은 대개 첫 번째 사용 가능한 입력(보통 키보드)을 수신합니다. 라우팅 충돌을 피하려면 사용하지 않는 MIDI 주변기기는 빼 두세요.</p>

<p>일부 재즈 피아니스트는 키보드를 USB로 연결하면서 별도의 USB 페이지 터너 페달로 악보를 넘깁니다. Web MIDI는 키보드의 음표 데이터만 연습 앱으로 전달하므로, 기기 ID가 겹치지 않는 한 페이지 터너 페달은 간섭을 일으키지 않습니다.</p>

<h2 id="mac-models-and-port-reference">Mac 모델별 포트 참고표</h2>

<table>
  <thead>
    <tr><th>Mac 모델</th><th>포트</th><th>일반적인 케이블</th></tr>
  </thead>
  <tbody>
    <tr><td>MacBook Air / Pro (2016 이후)</td><td>USB-C / Thunderbolt</td><td>USB-C to USB-B 또는 USB-C to USB-C</td></tr>
    <tr><td>iMac / Mac mini (최신형)</td><td>USB-C 및/또는 USB-A</td><td>보유 포트에 맞는 케이블 사용</td></tr>
    <tr><td>Mac Studio / Mac Pro</td><td>USB-C 및 USB-A</td><td>직접 연결 권장</td></tr>
  </tbody>
</table>

<h2 id="garageband-as-a-free-mac-midi-test-tool">Mac 무료 MIDI 테스트 도구로 GarageBand 활용하기</h2>

<p>macOS에는 GarageBand가 무료로 기본 제공됩니다. 브라우저에서는 키보드가 잡히지 않는데 GarageBand에서는 소리가 잘 난다면 케이블이나 키보드 고장이 아니라 브라우저 권한 문제입니다. Safari나 Chrome의 MIDI 접근 설정을 수정한 뒤 다시 시도하세요. 반대로 GarageBand에서도 소리가 나지 않는다면 케이블과 오디오 MIDI 설정부터 점검해야 합니다.</p>

<h2 id="summary">요약</h2>

<ul>
  <li>데이터 전송이 가능한 USB 케이블을 사용하세요. 대부분의 최신 키보드는 Mac에서 드라이버가 필요 없습니다.</li>
  <li>브라우저 권한을 만지기 전에 오디오 MIDI 설정에서 기기 인식 여부부터 확인하세요.</li>
  <li>연습 사이트 첫 방문 시 Safari 또는 Chrome의 MIDI 접근 권한을 허용하세요.</li>
  <li>리듬이 중요한 재즈 컴핑과 즉흥 연주에는 Bluetooth보다 유선 USB를 권장합니다.</li>
  <li>세팅 직후 짧은 보이싱과 컴핑 테스트로 동시 발음 인식과 낮은 레이턴시를 확인하세요.</li>
</ul>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=connect-midi-keyboard-mac_bottom" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="bottom" data-article-slug="connect-midi-keyboard-mac" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Offre formule Coaching : essai gratuit + 2 premiers mois à 13 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
