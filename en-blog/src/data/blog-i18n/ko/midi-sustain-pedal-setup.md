---
title: "MIDI 서스테인 페달 세팅: 연결, 극성 전환, 문제 해결"
slug: "midi-sustain-pedal-setup"
translationKey: "midi-sustain-pedal-setup"
description: "재즈 피아노용 MIDI 서스테인 페달 완벽 설정 가이드: 극성(Polarity), CC 64, 하프 페달, USB 연결, 음 끊김·지속 오류 및 브라우저 문제 해결."
primaryKeyword: "MIDI 서스테인 페달 설정"
secondaryKeywords: ["MIDI 키보드 서스테인 페달","CC 64 페달","서스테인 페달 극성 반전","재즈 피아노 서스테인"]
originalUrl: "https://ko.jazzify.jp/blog/midi-sustain-pedal-setup/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "장비 & 세팅"
tags: ["MIDI 서스테인 페달 설정","MIDI 키보드 서스테인 페달","CC 64 페달","서스테인 페달 극성 반전","재즈 피아노 서스테인"]
relatedSlugs: ["learn-piano-with-midi-keyboard","midi-keyboard-piano-lessons","midi-keyboard-practice"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p><strong>제대로 설정된 MIDI 서스테인 페달</strong>은 재즈 피아노에 필수입니다. ii–V–I에서의 레가토 보이스 리딩, 마디를 잇는 코드 톤 연결, 발라드 인트로 모두 정교한 댐퍼 제어에 달려 있습니다. 설정이 꼬이면 음이 무한정 울리거나 페달 동작이 반대로 작동하거나 잔향이 아예 먹지 않아 모든 보이싱이 뚝뚝 끊기게 됩니다.</p>

<p>이 가이드에서는 6.35mm(1/4인치) 스위치형 페달, 하프 페달 지원 연속 페달, MIDI CC 64 메시지, 극성 전환, 그리고 브라우저 연습 앱에서의 문제 해결법을 정리합니다.</p>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_top" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="top" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant 2 mois" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="목차"><strong>목차</strong><ol><li><a href="#how-digital-sustain-works">디지털 서스테인의 작동 원리</a></li><li><a href="#types-of-pedals-for-midi-keyboards">MIDI 키보드용 페달 종류</a></li><li><a href="#connecting-the-pedal">페달 연결하기</a></li><li><a href="#polarity-the-most-common-fix">극성(Polarity): 가장 흔한 해결책</a></li><li><a href="#cc-64-in-browser-jazz-apps">브라우저 재즈 앱에서의 CC 64</a></li><li><a href="#half-damper-setup">하프 페달 세팅</a></li><li><a href="#troubleshooting-stuck-and-missing-notes">음 지속 오류 및 무반응 문제 해결</a></li><li><a href="#pedal-technique-for-jazz-comping">재즈 컴핑을 위한 페달 테크닉</a></li><li><a href="#multiple-pedals-and-assignments">다중 페달과 기능 할당</a></li><li><a href="#gear-pairing-tips">장비 조합 팁</a></li><li><a href="#recording-and-daw-considerations">DAW 녹음 시 주의 사항</a></li><li><a href="#summary">요약</a></li></ol></nav>

<h2 id="how-digital-sustain-works">디지털 서스테인의 작동 원리</h2>

<p>어쿠스틱 피아노에서는 오른쪽 페달을 밟으면 댐퍼가 현에서 떨어집니다. 디지털 키보드는 이를 MIDI Control Change 64(Sustain Pedal) 메시지로 구현해 밟으면 <strong>127</strong>, 떼면 <strong>0</strong>을 보냅니다. 일부 하프 페달 시스템은 1~126 사이의 중간값으로 부분 제동을 표현합니다.</p>

<p>소프트웨어나 브라우저 레슨은 CC 64를 받아 페달을 뗄 때까지 음을 유지합니다. 값이 127에 고정되어 버리면 모든 음이 끝없이 울리는 전형적인 ‘서스테인 먹통’ 현상이 발생합니다.</p>

<h2 id="types-of-pedals-for-midi-keyboards">MIDI 키보드용 페달 종류</h2>

<h3>단순 스위치형 페달 (가장 보편적)</h3>

<p>6.35mm(1/4인치) TS 또는 TRS 플러그를 쓰는 2단 풋스위치입니다. 대부분 보급형·중급형 키보드와 호환됩니다. M-Audio SP-2, Roland DP 시리즈, 범용 피아노형 페달 등이 대표적이며 $20–$40로 저렴하고 재즈 컴핑에 충분합니다.</p>

<h3>연속형 / 하프 페달</h3>

<p>밟는 깊이에 따라 가변 CC 값을 보냅니다. Yamaha FC3A, Roland RPU-3 페달 유닛, 상급 디지털 피아노에 쓰입니다. 클래식 색채가 강한 재즈 발라드에는 좋지만 일반 콤보 연습에서는 선택 사항입니다.</p>

<h3>USB MIDI 풋 컨트롤러</h3>

<p>별도 USB 장치로 다양한 CC 명령을 보냅니다. 음색 전환 같은 추가 기능을 할당할 게 아니라면 단순 서스테인 용도로는 과합니다.</p>

<h2 id="connecting-the-pedal">페달 연결하기</h2>

<ol>
  <li>키보드 뒷면의 <strong>Damper</strong> 또는 <strong>Sustain</strong> 단자(보통 “DMPR” 또는 페달 아이콘 표기)를 찾습니다.</li>
  <li>키보드 전원을 켜기 전에 6.35mm 플러그를 끝까지 단단히 꽂습니다(전원 켜는 순간 극성을 자동 감지하는 모델도 있어 미리 꽂아 두는 편이 안전합니다).</li>
  <li>키보드 전원을 켜고 USB로 컴퓨터나 태블릿에 연결합니다.</li>
  <li>연습 앱을 열고 MIDI 권한을 허용합니다.</li>
  <li>페달을 밟았다 떼면서 서스테인 표시등이 반응하는지, Cmaj7(C–E–G–B)이 정상적으로 유지되는지 확인합니다.</li>
</ol>

<p>내장 음원이 있는 디지털 피아노라면 먼저 헤드폰으로 자체 소리를 확인해 하드웨어 문제와 브라우저 문제를 분리해 보세요.</p>

<h2 id="polarity-the-most-common-fix">극성(Polarity): 가장 흔한 해결책</h2>

<p>페달은 <strong>NO(Normally Open)</strong> 또는 <strong>NC(Normally Closed)</strong> 방식 중 하나입니다. 페달에서 발을 떼면 음이 길게 울리고, 밟으면 오히려 음이 끊긴다면 키보드가 기대하는 극성과 반대인 상태입니다.</p>

<p>해결 방법:</p>

<ul>
  <li>페달 바닥이나 측면에 있는 물리 극성 전환 스위치를 반대로 옮깁니다(많은 범용 페달에 탑재).</li>
  <li>키보드 전용 에디터 소프트웨어(Arturia, Native Instruments, Roland 등)에서 “invert sustain” 옵션을 켭니다.</li>
  <li>브랜드 호환 페달을 사용합니다 — Yamaha는 주로 NC를 기대하고 일부 M-Audio 모델은 NO로 출고됩니다.</li>
</ul>

<p>극성을 바로잡은 뒤 Dm7–G7–Cmaj7을 치면서 Dm7 1박에 밟고 Cmaj7 1박에 떼어 보세요. 앞 코드가 다음 마디에 과하게 번지지 않고 깔끔하게 이어져야 정상입니다.</p>

<h2 id="cc-64-in-browser-jazz-apps">브라우저 재즈 앱에서의 CC 64</h2>

<p>Web MIDI는 음표와 함께 서스테인 메시지도 전달합니다. 단독 피아노 앱에서는 되는데 Chrome에서 안 된다면:</p>

<ul>
  <li>페달을 연결한 뒤 레슨 브라우저 탭을 새로고침하세요.</li>
  <li>현재 모듈이 서스테인을 지원하는지 확인하세요(일부 청음 훈련 모드는 페달을 의도적으로 무시합니다).</li>
  <li>Control Change 메시지를 걸러내는 MIDI 필터가 켜져 있지 않은지 점검하세요.</li>
</ul>

<p>브라우저별 호환성은 <a href="https://ko.jazzify.jp/blog/web-midi-browser-support-piano/">피아노용 Web MIDI 브라우저 지원 가이드</a>에서 확인할 수 있습니다.</p>

<h2 id="half-damper-setup">하프 페달 세팅</h2>

<p>설명서에 별도 지시가 없다면 “FC”나 “Assignable” 단자가 아니라 전용 댐퍼/하프 페달 단자에 꽂으세요. Yamaha 키보드에서는 스위치형 FC4/FC5와 연속형 FC3A가 같은 단자를 쓰되 내부 처리가 달라집니다.</p>

<p>Gmaj7을 누르고 페달을 절반쯤만 밟아 잔향이 은은하게 달라지는지 확인해 보세요. on/off로만 반응해도 Wynton Kelly 스타일의 스윙 컴핑에는 전혀 부족함이 없습니다.</p>

<h2 id="troubleshooting-stuck-and-missing-notes">음 지속 오류 및 무반응 문제 해결</h2>

<h3>한 번 밟은 뒤 모든 음이 끝없이 울릴 때</h3>

<p>CC 64가 127에 고정된 상태입니다. 페달에서 발을 완전히 떼고 브라우저 탭을 새로고침해 all-notes-off를 보내세요. 극성 스위치도 점검하고, 기계적 스위치가 안 풀린다면 페달을 교체하세요.</p>

<h3>페달이 전혀 반응하지 않을 때</h3>

<p>잘못된 단자에 꽂았을 가능성이 큽니다. 다른 페달 입력 단자를 시도해 보세요. 모노 단자에 TRS 플러그를 꽂으면 실패할 수 있으니 TS 모노 플러그인지 확인하고, 다른 키보드에 꽂아 페달 고장 여부를 가려내세요.</p>

<h3>서스테인이 간헐적으로 끊길 때</h3>

<p>케이블 단선이나 플러그 접촉 불량입니다. 케이블이나 페달 본체를 교체하세요. 케이스에 금이 간 페달은 경첩 부위가 고장 나는 경우가 많습니다.</p>

<h3>키보드 자체 소리에는 먹는데 USB MIDI로 안 나갈 때</h3>

<p>일부 입문형 키보드는 메뉴에서 “USB MIDI pedal”이나 “Local Control” 설정을 켜야 페달 신호를 USB로 보냅니다. 설명서를 확인하고 펌웨어 업데이트가 있다면 적용하세요.</p>

<h2 id="pedal-technique-for-jazz-comping">재즈 컴핑을 위한 페달 테크닉</h2>

<p>서스테인은 계속 밟고 있는 도구가 아닙니다. 스타일별 기본 원칙은 다음과 같습니다.</p>

<ul>
  <li><strong>발라드:</strong> 베이스 음이나 코드 변화에 맞춰 화성 단위로 길게 갈아 밟기.</li>
  <li><strong>미디엄 스윙:</strong> 짧게 밟고, ii와 V 사이에서 반드시 페달을 갈아 도미넌트 텐션이 탁해지지 않게 유지.</li>
  <li><strong>업템포:</strong> 페달을 최소화하고 비밥 테마에서는 손가락 레가토에 집중.</li>
</ul>

<p>B♭ 블루스(F7–B♭7–E♭7–E♭7 | B♭7–B♭7–F7–F7)에서 2마디 프레이즈마다 페달을 유지했다가 턴어라운드 직전에 짧게 들어 올려 소리를 정리하는 연습을 해 보세요.</p>

<h2 id="multiple-pedals-and-assignments">다중 페달과 기능 할당</h2>

<p>3페달 유닛에는 소프트(una corda, CC 67)와 소스테누토(CC 66) 페달이 포함됩니다. 솔로 피아노에서 가끔 음색 변화를 줄 때 쓰지만, 온라인 레슨의 95%는 댐퍼 페달 하나로 충분합니다.</p>

<p>익스프레션(볼륨) 페달을 서스테인 단자에 꽂지 마세요. 불규칙한 CC 메시지가 레슨 채점 엔진을 교란할 수 있습니다.</p>

<h2 id="gear-pairing-tips">장비 조합 팁</h2>

<p>가능하면 키보드 브랜드에 맞는 페달(Roland에는 Roland, Yamaha에는 Yamaha 호환 스위치)을 쓰세요. 범용 페달도 잘 작동하지만 극성 전환이 필요할 때가 있습니다.</p>

<p>컨트롤러에 페달 단자가 아예 없다면 일부 USB 풋스위치를 쓰는 방법도 있지만, 복잡한 우회보다 전용 서스테인 입력이 있는 키보드로 바꾸는 편이 결국 더 저렴하고 안정적입니다.</p>

<p>전체 세팅은 <a href="https://ko.jazzify.jp/blog/connect-midi-keyboard-windows/">Windows MIDI 키보드 연결하기</a>와 <a href="https://ko.jazzify.jp/blog/midi-keyboard-vs-digital-piano-jazz/">MIDI 키보드 vs 디지털 피아노</a>를 함께 참고하세요.</p>

<h2 id="recording-and-daw-considerations">DAW 녹음 시 주의 사항</h2>

<p>편집을 위해 DAW에 MIDI를 녹음할 때는 별도의 CC 64 오토메이션 레인에 서스테인이 기록되는지 확인하세요. 트랙 입력 필터가 페달 데이터를 걸러내면 피아노 롤의 음표는 완벽한데 재생 시 스타카토로 끊겨 들립니다. Logic, Reaper, Ableton Live에서 컴핑 연습을 녹음하기 전에 Control Change 녹음이 켜져 있는지 꼭 확인하세요.</p>

<p>DAW 없이 브라우저에서만 연습할 때도 서스테인은 앱이 레가토 보이스 리딩을 평가하는 데 영향을 줍니다. 가온 C 벨로시티 테스트와 함께 매 세션 시작 루틴에 페달 점검을 포함하세요.</p>

<h2 id="summary">요약</h2>

<ul>
  <li>서스테인은 MIDI CC 64 메시지로 동작하며 밟으면 127, 떼면 0을 보냅니다.</li>
  <li>페달을 뗐을 때 음이 울린다면 극성(Polarity)을 반전하세요.</li>
  <li>볼륨/익스프레션 단자가 아닌 전용 Damper/Sustain 단자에 연결하세요.</li>
  <li>네이티브 앱에서만 되고 브라우저에서 안 되면 탭을 새로고침하고 Web MIDI 설정을 확인하세요.</li>
  <li>하프 페달은 선택 사항이며 대부분의 재즈 연습은 일반 스위치형 페달로 충분합니다.</li>
  <li>빠른 코드 진행에서 페달을 계속 밟고 있지 말고 화성 리듬에 맞춰 깔끔하게 갈아 밟으세요.</li>
</ul>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_bottom" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="bottom" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Offre Coaching : essai gratuit + 2 premiers mois à 13 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
