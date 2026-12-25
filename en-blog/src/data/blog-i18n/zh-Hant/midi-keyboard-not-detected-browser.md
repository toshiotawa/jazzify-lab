---
title: "瀏覽器偵測不到 MIDI 鍵盤？一步步排查清單"
slug: "midi-keyboard-not-detected-browser"
translationKey: "midi-keyboard-not-detected-browser"
description: "解決瀏覽器偵測不到 MIDI 鍵盤的問題：Web MIDI 權限、USB 連接線、Class-Compliant 免驅動設定、Safari 與 Chrome 差異，以及爵士練習驗證步驟。"
primaryKeyword: "瀏覽器偵測不到 MIDI 鍵盤"
secondaryKeywords: ["Web MIDI 沒反應","MIDI 鍵盤 Safari","瀏覽器鋼琴沒聲音","MIDI 故障排除"]
originalUrl: "https://zh-hant.jazzify.jp/blog/midi-keyboard-not-detected-browser/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "器材與設定"
tags: ["瀏覽器偵測不到 MIDI 鍵盤","Web MIDI 沒反應","MIDI 鍵盤 Safari","瀏覽器鋼琴沒聲音","MIDI 故障排除"]
relatedSlugs: ["49-vs-61-key-midi-keyboard-jazz","61-vs-88-key-midi-keyboard-jazz","reduce-midi-latency-piano"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>當你的<strong>瀏覽器偵測不到 MIDI 鍵盤</strong>時，問題很少出在「網站壞掉了」。更常見的情況是：你用到純充電 USB 線、拒絕了 Web MIDI 權限，或是鍵盤設定到錯誤的 MIDI 連接埠，導致訊號在 JavaScript 收到音符 60 之前就被擋住了。練習爵士時這問題特別明顯——你明明按下 Cmaj7 的 C–E–G–B，節拍器也持續搖擺，卻一點聲音也沒有。</p>

<p>請按照以下清單，從硬體一路檢查到瀏覽器設定。每個步驟都附有快速測試方式，讓你知道什麼時候可以往下一步前進。</p>

<p><a class="blog-cta" href="https://zh-hant.jazzify.jp/?utm_source=zh_hant_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_top" aria-label="免費試用 Jazzify — 清楚知道該在樂器上練習什麼" data-blog-cta="top" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="用 Jazzify 清楚知道該在樂器上練習什麼 — 教練方案：7 天免費試用，之後 2 個月每月 13 美元" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="目錄"><strong>目錄</strong><ol><li><a href="#how-web-midi-is-supposed-to-work">Web MIDI 正常應該如何運作</a></li><li><a href="#step-1-confirm-the-keyboard-works-elsewhere">步驟 1：確認鍵盤在其他軟體能正常運作</a></li><li><a href="#step-2-usb-connection-checklist">步驟 2：USB 連接檢查清單</a></li><li><a href="#step-3-browser-permission-safari">步驟 3：瀏覽器權限（Safari）</a></li><li><a href="#step-4-browser-permission-chrome-and-edge">步驟 4：瀏覽器權限（Chrome 與 Edge）</a></li><li><a href="#step-5-select-the-correct-input-port">步驟 5：選擇正確的輸入埠</a></li><li><a href="#step-6-operating-system-settings">步驟 6：作業系統設定</a></li><li><a href="#step-7-keyboard-menu-settings">步驟 7：鍵盤選單設定</a></li><li><a href="#step-8-test-with-a-minimal-web-midi-page">步驟 8：用最精簡的 Web MIDI 頁面測試</a></li><li><a href="#step-9-latency-vs-detection">步驟 9：區分延遲與偵測失敗</a></li><li><a href="#step-10-jazz-specific-verification">步驟 10：爵士練習專屬驗證</a></li><li><a href="#quick-reference-symptom-fix">快速對照表：症狀 → 解決方法</a></li><li><a href="#when-to-replace-hardware">什麼時候該更換硬體</a></li><li><a href="#browser-specific-notes-2026">各瀏覽器注意事項（2026）</a></li><li><a href="#preventing-recurrence">預防問題再次發生</a></li><li><a href="#summary">總結</a></li></ol></nav>

<h2 id="how-web-midi-is-supposed-to-work">Web MIDI 正常應該如何運作</h2>

<p>現代的網頁練習工具使用 Web MIDI API，流程如下：</p>

<ol>
  <li>瀏覽器透過 <code>navigator.requestMIDIAccess()</code> 列舉已連接的 MIDI 輸入裝置。</li>
  <li>系統跳出權限提示後，由使用者點擊允許。</li>
  <li>網站訂閱所選輸入埠上的 <code>midimessage</code> 事件。</li>
  <li>按下琴鍵時送出位元組資料：狀態位元組 0x90（note on）、音符編號、力度。</li>
</ol>

<p>如果步驟 1 回傳零個輸入裝置，問題就在瀏覽器之下——連接線、轉接頭或作業系統未辨識。如果有出現輸入裝置但按鍵沒有反應，則是權限、選錯連接埠或應用程式設定的問題。</p>

<h2 id="step-1-confirm-the-keyboard-works-elsewhere">步驟 1：確認鍵盤在其他軟體能正常運作</h2>

<p>在開始調整 Safari 之前，先排除主控鍵盤本身的狀況：</p>

<ul>
  <li>透過 USB 連接到原生應用程式（GarageBand、DAW，或原廠編輯軟體）。</li>
  <li>彈奏中央 C，確認鍵盤上的 MIDI 活動指示燈會閃爍。</li>
  <li>如果在所有軟體都沒有反應，請更換連接線，或換插電腦上另一個 USB 埠。</li>
</ul>

<p>純充電線是最常見的元兇。它們能讓鍵盤螢幕亮起來，卻不會傳輸資料。請改用鍵盤原廠隨附的連接線。</p>

<h2 id="step-2-usb-connection-checklist">步驟 2：USB 連接檢查清單</h2>

<table>
  <thead>
    <tr><th>檢查項目</th><th>通過標準</th></tr>
  </thead>
  <tbody>
    <tr><td>連接線完全插緊於鍵盤與主機</td><td>不會鬆動；可試換另一個連接埠</td></tr>
    <tr><td>直接連接電腦／平板（不使用未供電集線器）</td><td>先暫時移除 USB 集線器</td></tr>
    <tr><td>接上連接線後再開啟鍵盤電源</td><td>指示燈恆亮，不閃爍</td></tr>
    <tr><td>Class-Compliant 免驅動模式</td><td>不需安裝驅動程式即可在 GarageBand 運作</td></tr>
    <tr><td>多埠裝置僅選取單一 MIDI 埠</td><td>選擇 "DAW" 埠，而非誤選 "MIDI Out 2"</td></tr>
  </tbody>
</table>

<p>iPad 與 iPhone 使用者請參考對應的接線教學：<a href="https://zh-hant.jazzify.jp/blog/connect-midi-keyboard-ipad/">將 MIDI 鍵盤連接到 iPad</a>與 iPhone 連接指南——Lightning 轉接頭故障的機率往往比鍵盤本身還高。</p>

<h2 id="step-3-browser-permission-safari">步驟 3：瀏覽器權限（Safari）</h2>

<p>macOS 與 iOS 上的 Safari 會跳出提示：<em>「要允許此網站存取 MIDI 裝置嗎？」</em></p>

<ul>
  <li>首次造訪時請點擊<strong>允許</strong>。</li>
  <li>如果你不小心按到不允許，請重設權限：macOS 前往 <strong>Safari → 設定 → 網站 → MIDI</strong>；iOS 則清除網站資料。</li>
  <li>變更權限後請重新整理頁面。</li>
  <li>確認網址使用 HTTPS 加密連線；部分瀏覽器會限制不安全來源的 MIDI 存取。</li>
</ul>

<h2 id="step-4-browser-permission-chrome-and-edge">步驟 4：瀏覽器權限（Chrome 與 Edge）</h2>

<p>桌面版 Chrome 支援 Web MIDI，並會在網址列顯示權限提示。如果遭到封鎖：</p>

<ol>
  <li>點擊網址列左側的鎖頭圖示。</li>
  <li>找到 MIDI 或前往「網站設定 → MIDI 裝置 → 允許」。</li>
  <li>重新整理頁面，如果網站有內建 MIDI 設定面板，請打開確認。</li>
</ol>

<p>iOS 版 Chrome 採用 WebKit 核心，並非所有版本都開放 MIDI 功能。如果 Chrome 無法偵測，請先在同一台裝置用 Safari 測試，再判定鍵盤是否不相容。</p>

<h2 id="step-5-select-the-correct-input-port">步驟 5：選擇正確的輸入埠</h2>

<p>部分網站會自動選取第一個輸入裝置。多埠錄音介面或鍵盤（如 Focusrite、Roland）會顯示好幾個名稱：</p>

<ul>
  <li><strong>請選取：</strong>"Keyboard"、"USB MIDI" 或型號名稱。</li>
  <li><strong>請避開：</strong>"DAW Out"、"Thru"，或是先前記憶留下來的重複殘留埠。</li>
</ul>

<p>暫時拔除其他 MIDI 裝置。當有多個輸入裝置同時連接時，系統列舉的順序可能會改變。</p>

<h2 id="step-6-operating-system-settings">步驟 6：作業系統設定</h2>

<h3>macOS</h3>

<p>開啟<strong>「音訊 MIDI 設定」→「視窗」→「顯示 MIDI 工作室」</strong>。鍵盤應該會以 USB 節點出現。雙擊它可檢視啟用中的連接埠。如果這裡完全看不到裝置，瀏覽器也不可能修好它——請回到步驟 2。</p>

<h3>Windows</h3>

<p>打開「裝置管理員」，展開「音效、視訊及遊戲控制器」。裡面應該要出現 "USB MIDI Device" 或品牌名稱，而且沒有黃色驚嘆號。如果套用了錯誤的驅動程式，請移除並改用系統內建的通用 USB MIDI 驅動重新安裝。</p>

<h3>iOS / iPadOS</h3>

<p>「設定 → 藍牙」有時會列出已插線的 Class-Compliant 鍵盤。如果完全找不到裝置，通常是轉接頭或供電問題，而非瀏覽器臭蟲。</p>

<h2 id="step-7-keyboard-menu-settings">步驟 7：鍵盤選單設定</h2>

<p>原廠選單中的設定也常造成「明明連著卻沒聲音」：</p>

<ul>
  <li><strong>Local Control Off（關閉本地控制）</strong>且未開啟軟體監聽：應用程式收得到 MIDI 訊號，但鍵盤本身沒聲音——這是正常現象，不是偵測失敗。</li>
  <li><strong>USB 模式設為 "Storage" 或 "Firmware"：</strong>請切回 MIDI 或一般演奏模式。</li>
  <li><strong>MIDI 頻道不是 1：</strong>部分應用程式只接收頻道 1；請將鍵盤重設回原廠預設 MIDI 頻道。</li>
  <li><strong>接了 USB 同時又配對藍牙：</strong>請中斷藍牙連線，強制改走 USB 傳輸。</li>
</ul>

<h2 id="step-8-test-with-a-minimal-web-midi-page">步驟 8：用最精簡的 Web MIDI 頁面測試</h2>

<p>如果練習網站依然沒反應，請做一次全域 Web MIDI 驗證。搜尋可信賴開發者提供的「Web MIDI test」工具，或使用已知的診斷頁面，確認它能列出 <code>inputs</code> 並在按下琴鍵時印出十六進位訊息。</p>

<p>按下中央 C 時應該會看到類似 <code>90 3C 64</code> 的訊息（note on、音符 60、力度 100）。如果診斷頁面正常但 Jazzify 沒反應，請清除網站快取後再試一次。如果連診斷頁面也顯示零個輸入裝置，問題就依然卡在硬體或作業系統層級。</p>

<h2 id="step-9-latency-vs-detection">步驟 9：區分延遲與偵測失敗</h2>

<p>偵測代表音符能出現；延遲代表音符慢半拍才出現。別把兩者搞混。如果已經能順利偵測，但搖擺拍點聽起來拖沓遲緩，請參考<a href="https://zh-hant.jazzify.jp/blog/reduce-midi-latency-piano/">降低鋼琴 MIDI 延遲</a>，而不是繼續跑這份清單。</p>

<h2 id="step-10-jazz-specific-verification">步驟 10：爵士練習專屬驗證</h2>

<p>一旦輸入恢復正常，請做以下確認，確保能順利進行音樂練習：</p>

<ol>
  <li>彈奏 Cmaj7（C–E–G–B）——應觸發四個獨立的 note-on 訊號，放開後沒有卡音。</li>
  <li>踩下延音踏板（CC 64）——所有音符持續延音；放開踏板——全部乾淨停止。</li>
  <li>跟著節拍器以 q=80 彈奏 Dm7–G7–Cmaj7 殼式和弦配置；畫面回饋要能精準對上每次起音。</li>
  <li>分別以力度 30 和 100 彈奏和弦——若軟體支援動態偵測，應能顯示明顯強弱變化。</li>
</ol>

<h2 id="quick-reference-symptom-fix">快速對照表：症狀 → 解決方法</h2>

<table>
  <thead>
    <tr><th>症狀</th><th>最可能的解決方法</th></tr>
  </thead>
  <tbody>
    <tr><td>任何瀏覽器都顯示零個輸入裝置</td><td>更換可傳輸資料的線材或 USB 轉接頭</td></tr>
    <tr><td>有列出輸入裝置，但沒聲音或樂譜無反應</td><td>權限被拒；改為允許後重新整理</td></tr>
    <tr><td>剛開始正常，電腦睡眠醒來後失效</td><td>重新插拔；先喚醒鍵盤再開瀏覽器</td></tr>
    <tr><td>DAW 正常，但瀏覽器不行</td><td>確認 HTTPS、權限，並交叉測試 Safari 與 Chrome</td></tr>
    <tr><td>隨機跳出錯誤音符</td><td>藍牙干擾；改用有線 USB</td></tr>
    <tr><td>放開琴鍵後音符卡住</td><td>延音 CC 64 卡住；重新插拔並重開瀏覽器分頁</td></tr>
  </tbody>
</table>

<h2 id="when-to-replace-hardware">什麼時候該更換硬體</h2>

<p>先換連接線——這是最便宜的解決方案。若遇到以下情況，再考慮更換轉接頭：</p>

<ul>
  <li>副廠 Lightning OTG 轉接頭在任何裝置上都完全傳不出 MIDI 訊號。</li>
  <li>集線器可以充電，但鍵盤始終不會出現在 MIDI 工作室裡。</li>
  <li>用三條確認正常的資料線接上三台不同電腦，鍵盤都完全沒有反應。</li>
</ul>

<p>鍵盤鍵數不會影響偵測。如果你剛好打算趁故障排除時升級器材，可以參考<a href="https://zh-hant.jazzify.jp/blog/61-vs-88-key-midi-keyboard-jazz/">爵士鋼琴 61 鍵與 88 鍵比較</a>，分開評估音域需求與連線問題。</p>

<h2 id="browser-specific-notes-2026">各瀏覽器注意事項（2026）</h2>

<p><strong>macOS 版 Safari：</strong>在安全連線來源下預設啟用 Web MIDI。私密轉送與內容阻擋器極少擋住 MIDI，通常只會擋到分析工具——與鍵盤輸入無關。</p>

<p><strong>Firefox：</strong>桌面版支援 Web MIDI，但部分建置版本預設關閉。如果你偏好用 Firefox 而不是 Chrome，可在 about:config 中啟用 <code>dom.webmidi.enabled</code>。</p>

<p><strong>Edge：</strong>採用 Chromium 核心；權限提示的運作方式與 Chrome 相同。</p>

<p>如果你主力使用的練習應用程式以 Safari 為優先目標，請先在 Safari 測試，再判斷是否為跨瀏覽器問題。</p>

<h2 id="preventing-recurrence">預防問題再次發生</h2>

<ul>
  <li>在琴袋裡固定放一條貼好標籤的「MIDI 資料線」。</li>
  <li>把練習網站加入書籤，避免手動輸入誤連到 HTTP 鏡像網址。</li>
  <li>更新作業系統後，在開始長時間練習前先做 30 秒的中央 C 測試。</li>
  <li>透過桌面版原廠工具更新韌體，不要在瀏覽器練習途中進行。</li>
</ul>

<h2 id="summary">總結</h2>

<ul>
  <li>怪罪瀏覽器之前，先在原生應用程式中確認鍵盤是否正常。</li>
  <li>務必使用可傳輸資料的 USB 線，行動裝置則需搭配正確的 Lightning／USB-C 轉接頭。</li>
  <li>在 Safari 或 Chrome 中授予 Web MIDI 權限並重新整理頁面。</li>
  <li>選擇正確的輸入埠，並中斷可能衝突的藍牙連線。</li>
  <li>開始爵士伴奏練習前，先以和弦與延音踏板測試確認穩定。</li>
</ul>

<p><a class="blog-cta" href="https://zh-hant.jazzify.jp/?utm_source=zh_hant_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_bottom" aria-label="免費試用 Jazzify — 清楚知道該在樂器上練習什麼" data-blog-cta="bottom" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="用 Jazzify 清楚知道該在樂器上練習什麼 — 教練方案優惠：免費試用 + 前 2 個月每月 13 美元" width="1280" height="720" loading="lazy" decoding="async"></a></p>
