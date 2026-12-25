---
title: "MIDI 延音踏板設定：連接方式與故障排除指南"
slug: "midi-sustain-pedal-setup"
translationKey: "midi-sustain-pedal-setup"
description: "爵士鋼琴 MIDI 延音踏板設定指南：極性調整、CC 64、半踏板、USB 連接、卡音排除，以及瀏覽器練習常見問題。"
primaryKeyword: "MIDI 延音踏板設定"
secondaryKeywords: ["MIDI 鍵盤延音踏板","CC 64 踏板","踏板極性反轉","爵士鋼琴延音"]
originalUrl: "https://zh-hant.jazzify.jp/blog/midi-sustain-pedal-setup/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "器材與設定"
tags: ["MIDI 延音踏板設定","MIDI 鍵盤延音踏板","CC 64 踏板","踏板極性反轉","爵士鋼琴延音"]
relatedSlugs: ["learn-piano-with-midi-keyboard","midi-keyboard-piano-lessons","midi-keyboard-practice"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>穩定的 <strong>MIDI 延音踏板設定</strong>對爵士鋼琴至關重要——ii–V–I 之間的圓滑聲部導進、跨小節線銜接和弦音，以及塑造抒情曲前奏，全都仰賴乾淨俐落的制音控制。踏板一旦出問題，就會出現卡音、踩放相反，或是毫無延音，導致每個和弦配置聽起來都斷斷續續。</p>

<p>這篇指南涵蓋 1/4 吋開關型踏板、連續式半踏板、MIDI CC 64 訊息、極性修正，以及瀏覽器練習 App 中的故障排除方法。</p>

<p><a class="blog-cta" href="https://zh-hant.jazzify.jp/?utm_source=zh_hant_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_top" aria-label="免費試用 Jazzify — 清楚知道該在樂器上練習什麼" data-blog-cta="top" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="用 Jazzify 清楚知道該在樂器上練習什麼 — 教練方案：7 天免費試用，之後 2 個月每月 13 美元" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="目錄"><strong>目錄</strong><ol><li><a href="#how-digital-sustain-works">數位延音的運作原理</a></li><li><a href="#types-of-pedals-for-midi-keyboards">MIDI 鍵盤常見的踏板類型</a></li><li><a href="#connecting-the-pedal">連接延音踏板</a></li><li><a href="#polarity-the-most-common-fix">極性問題：最常見的修正方式</a></li><li><a href="#cc-64-in-browser-jazz-apps">瀏覽器爵士 App 中的 CC 64</a></li><li><a href="#half-damper-setup">半踏板設定</a></li><li><a href="#troubleshooting-stuck-and-missing-notes">卡音與無延音故障排除</a></li><li><a href="#pedal-technique-for-jazz-comping">爵士伴奏的踏板技巧</a></li><li><a href="#multiple-pedals-and-assignments">多踏板組與功能指派</a></li><li><a href="#gear-pairing-tips">器材搭配建議</a></li><li><a href="#recording-and-daw-considerations">錄音與 DAW 注意事項</a></li><li><a href="#summary">總結</a></li></ol></nav>

<h2 id="how-digital-sustain-works">數位延音的運作原理</h2>

<p>在原聲鋼琴上踩下右踏板時，制音器會離開琴弦。數位鍵盤則是透過送出 MIDI Control Change 64（延音踏板）來模擬這個動作：踩下時數值為 <strong>127</strong>，放開時為 <strong>0</strong>。部分半踏板系統則會送出 1–126 之間的中間數值，用來表現不同程度的制音。</p>

<p>你的軟體或瀏覽器課程會讀取 CC 64，並持續保留音符直到收到放開訊號。如果數值卡在 127，所有音符就會無限共鳴下去——這就是經典的「延音卡住」問題。</p>

<h2 id="types-of-pedals-for-midi-keyboards">MIDI 鍵盤常見的踏板類型</h2>

<h3>簡易開關型踏板（最常見）</h3>

<p>採用 1/4 吋 TRS 或 TS 接頭的二段式腳踏開關，相容於大多數市售鍵盤。常見型號包含 M-Audio SP-2、Roland DP 系列，以及一般鋼琴造型副廠踏板。價格實惠（20–40 美元），非常適合爵士伴奏練習。</p>

<h3>半踏板／連續式踏板</h3>

<p>能依照踩下深度送出連續變化的 CC 數值，常見於 Yamaha FC3A、Roland RPU-3 等配置與中高階數位鋼琴。對帶有古典色彩的爵士抒情曲很有幫助；但在一般小組伴奏中屬於選配。</p>

<h3>USB MIDI 踏板控制器</h3>

<p>獨立的 USB 裝置，可將多個開關自訂為各種 CC 訊息。如果只是需要基本延音功能，這類產品有點大材小用，除非你還需要控制切換音色等額外功能。</p>

<h2 id="connecting-the-pedal">連接延音踏板</h2>

<ol>
  <li>在鍵盤背板找到 <strong>Damper</strong> 或 <strong>Sustain</strong> 插孔——通常會標示 "DMPR" 或鋼琴踏板圖示。</li>
  <li>開啟電源前先把 1/4 吋插頭確實插到底（順序通常不影響，但確實插緊可避免接觸不良）。</li>
  <li>打開鍵盤電源，再用 USB 連接電腦或平板。</li>
  <li>開啟練習 App 並允許 MIDI 存取權限。</li>
  <li>踩下並放開踏板，同時觀察畫面上的延音指示燈，或彈奏 Cmaj7（C–E–G–B）聆聽是否有持續共鳴。</li>
</ol>

<p>內建音色的數位鋼琴即使沒接 USB 也能在機身內部延音——建議先戴耳機直接測試，確認問題是出在硬體還是瀏覽器。</p>

<h2 id="polarity-the-most-common-fix">極性問題：最常見的修正方式</h2>

<p>踏板分為<strong>常開型（normally open, NO）</strong>與<strong>常閉型（normally closed, NC）</strong>兩種。如果你放開踏板時聲音一直延長、踩下時反而立刻消音，代表踏板極性與鍵盤預期的相反。</p>

<p>解決方式：</p>

<ul>
  <li>撥動踏板本體上的實體極性切換開關（許多型號都有附設）。</li>
  <li>在鍵盤原廠編輯軟體中開啟「反轉延音（invert sustain）」（如 Arturia、Native Instruments、Roland App）。</li>
  <li>改用確定相容你鍵盤品牌的踏板——Yamaha 通常預期 NC；部分 M-Audio 產品出廠預設為 NO。</li>
</ul>

<p>修正極性後，試彈一段 Dm7–G7–Cmaj7 進行：在 Dm7 第 1 拍踩下踏板，到 Cmaj7 第 1 拍時放開。每個和聲應該要自然銜接，不會糊成一團溢到下個小節。</p>

<h2 id="cc-64-in-browser-jazz-apps">瀏覽器爵士 App 中的 CC 64</h2>

<p>Web MIDI 會把延音訊息和音符資料一併傳送。如果踏板在獨立鋼琴軟體正常，但在 Chrome 中沒反應：</p>

<ul>
  <li>接好踏板後重新整理課程分頁。</li>
  <li>確認該練習引擎有支援延音（部分聽力訓練模式會刻意忽略踏板）。</li>
  <li>檢查沒有任何 MIDI 過濾器把 Control Change 訊息擋掉。</li>
</ul>

<p>瀏覽器相容性詳情請參考<a href="https://zh-hant.jazzify.jp/blog/web-midi-browser-support-piano/">鋼琴 Web MIDI 瀏覽器支援指南</a>。</p>

<h2 id="half-damper-setup">半踏板設定</h2>

<p>請務必將半踏板插進標示支援半踏板的專用插孔——除非說明書特別註明，否則不要插進獨立的 "FC" 或 "Assignable" 插孔。以 Yamaha 鍵盤來說，FC4/FC5 簡易開關踏板插在延音孔；FC3A 連續式踏板也使用同一個插孔，但由不同的韌體邏輯處理。</p>

<p>測試半踩效果：彈下 Gmaj7 後輕輕踩到一半，聆聽共鳴是否略微增加。如果只有全開與全關兩種反應，代表目前處於開關模式——用來練 Wynton Kelly 風格的伴奏依然完全沒問題。</p>

<h2 id="troubleshooting-stuck-and-missing-notes">卡音與無延音故障排除</h2>

<h3>踩一次踏板後所有音符都一直延音</h3>

<p>這是 CC 64 卡在 127。請完全放開踏板，並重新整理瀏覽器分頁以送出 all-notes-off 訊號。檢查極性設定；若開關機構已經老化無法斷開電路，請更換踏板。</p>

<h3>踏板完全沒反應</h3>

<p>可能插錯孔了——換插另一個踏板輸入孔試試。確認如果插孔只支援 TS 單聲道，就別用 TRS 接頭（TRS 插進單聲道孔有時會失效）。也可將踏板拿到另一台鍵盤測試，排除踏板本身損壞的可能。</p>

<h3>延音時好時壞</h3>

<p>通常是線材磨損或插頭鬆動。更換線材或整顆踏板即可。外殼破裂的教室用踏板，往往是轉軸處的開關已經失靈。</p>

<h3>鍵盤本身有延音，但透過 USB MIDI 沒反應</h3>

<p>部分入門鍵盤預設關閉透過 USB 傳送踏板訊息——請查閱說明書中關於 "USB MIDI pedal" 或 "Local Control" 的設定，並視情況更新韌體。</p>

<h2 id="pedal-technique-for-jazz-comping">爵士伴奏的踏板技巧</h2>

<p>延音踏板不是「從頭踩到尾」。常見用法如下：</p>

<ul>
  <li><strong>抒情曲：</strong>配合和聲節奏長距離換踏板——與貝斯音或和弦轉換同步。</li>
  <li><strong>中板搖擺：</strong>較短促的輕點式踩踏；在 ii 與 V 之間記得放乾淨，避免屬七延伸音混濁。</li>
  <li><strong>快板曲目：</strong>盡量少踩踏板；咆勃主題句主要靠手指圓滑演奏（legato）。</li>
</ul>

<p>用 B♭ 調藍調來練習：F7–Bb7–Eb7–Eb7 | Bb7–Bb7–F7–F7。每兩小節的樂句踩住踏板，到了準備接回下一輪的轉折處（turnaround）再短暫換踏板。</p>

<h2 id="multiple-pedals-and-assignments">多踏板組與功能指派</h2>

<p>三踏板組上還會有柔音踏板（una corda，CC 67）與選擇性延音踏板（sostenuto，CC 66）。爵士鋼琴手偶爾會在獨奏演出時用它們增添音色變化，但在線上課程練習中，光靠延音踏板就涵蓋了 95% 的曲目需求。</p>

<p>切勿將表情（音量）踏板插進延音插孔——不規律的 CC 數值會混淆課程評分引擎。</p>

<h2 id="gear-pairing-tips">器材搭配建議</h2>

<p>如果可以，盡量搭配同品牌踏板：Roland 配 Roland、Yamaha 配相容 Yamaha 極性的開關踏板。通用型踏板雖然也能用，但通常需要手動切換極性。</p>

<p>如果你使用的 MIDI 主控鍵盤沒有踏板插孔，部分型號可透過 USB 集線器配件擴充腳踏開關，但這在入門款上相當少見。直接升級成具備專用延音孔的鍵盤，通常比各種迂迴方案更省錢省事。</p>

<p>完整的鍵盤設定背景請參考：<a href="https://zh-hant.jazzify.jp/blog/connect-midi-keyboard-windows/">將 MIDI 鍵盤連接到 Windows</a> 與<a href="https://zh-hant.jazzify.jp/blog/midi-keyboard-vs-digital-piano-jazz/">MIDI 鍵盤與數位鋼琴比較</a>。</p>

<h2 id="recording-and-daw-considerations">錄音與 DAW 注意事項</h2>

<p>把 MIDI 錄進 DAW 準備日後編輯時，記得把延音訊號錄在獨立的 CC 64 參數軌中。許多鋼琴手都是在錄完後才發現軌道輸入過濾器擋掉了踏板資料——鋼琴捲簾窗上的音符看起來都對，但回放時卻變成短促的斷奏。在錄製伴奏練習之前，請先在 Logic、Reaper 或 Ableton Live 中明確啟用 Control Change 錄製功能。</p>

<p>即使不使用 DAW、只在瀏覽器中練習，延音依然會影響課程 App 如何評分你的圓滑聲部導進。請把踏板檢查與中央 C 力度測試一樣，列為每次練習開機的固定例行動作。</p>

<h2 id="summary">總結</h2>

<ul>
  <li>延音踏板會傳送 MIDI CC 64：踩下為 127，放開為 0。</li>
  <li>如果放開踏板反而持續延音，請反轉踏板極性。</li>
  <li>務必插進延音（Damper）專用孔，不要誤插到音量或表情踏板孔。</li>
  <li>如果踏板只在原生 App 正常運作，請重新整理瀏覽器分頁並檢查 Web MIDI 設定。</li>
  <li>半踏板在爵士練習中屬於選配；大多數學習階段使用開關型踏板就足夠。</li>
  <li>練習配合和聲節奏換踏板，不要在快速和弦轉換中一直踩著不放。</li>
</ul>

<p><a class="blog-cta" href="https://zh-hant.jazzify.jp/?utm_source=zh_hant_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_bottom" aria-label="免費試用 Jazzify — 清楚知道該在樂器上練習什麼" data-blog-cta="bottom" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="用 Jazzify 清楚知道該在樂器上練習什麼 — 教練方案優惠：免費試用 + 前 2 個月每月 13 美元" width="1280" height="720" loading="lazy" decoding="async"></a></p>
