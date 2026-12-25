---
title: "如何將 MIDI 鍵盤連接至 Mac 進行爵士鋼琴練習"
slug: "connect-midi-keyboard-mac"
translationKey: "connect-midi-keyboard-mac"
description: "將 MIDI 鍵盤連接至 Mac 的逐步指南——涵蓋 USB 設定、音訊 MIDI 設定、Chrome 與 Safari 的 Web MIDI，以及爵士練習常見的疑難排解。"
primaryKeyword: "MIDI 鍵盤連接 Mac"
secondaryKeywords: ["Mac MIDI 鍵盤設定","USB MIDI Mac","Web MIDI Mac","Mac 爵士鋼琴練習"]
originalUrl: "https://zh-hant.jazzify.jp/blog/connect-midi-keyboard-mac/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "器材與設定"
tags: ["MIDI 鍵盤連接 Mac","Mac MIDI 鍵盤設定","USB MIDI Mac","Web MIDI Mac","Mac 爵士鋼琴練習"]
relatedSlugs: ["connect-midi-keyboard-windows","connect-midi-keyboard-chromebook","midi-keyboard-not-detected-browser"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>若要將 <strong>MIDI 鍵盤連接至 Mac</strong> 進行爵士鋼琴練習，你需要一條支援資料傳輸的 USB 連接線、一台符合 USB 類別規範（class-compliant）的控制器，而且如果你使用瀏覽器工具，還必須授權網站存取 MIDI 裝置。只要線材正確，整個流程只需幾分鐘即可完成。</p>

<p>本指南涵蓋各種常見的 Mac 與鍵盤組合，說明如何在 macOS 以及 Safari 或 Chrome 中確認連線狀態，並協助你排除爵士學習者最常遇到的問題。</p>

<p><a class="blog-cta" href="https://zh-hant.jazzify.jp/?utm_source=zh_hant_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=connect-midi-keyboard-mac_top" aria-label="免費試用 Jazzify — 清楚知道在樂器上該練習什麼" data-blog-cta="top" data-article-slug="connect-midi-keyboard-mac" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="透過 Jazzify 掌握在樂器上該練習的內容 — Coaching 方案：7 天免費試用，之後前 2 個月每月 13 美元" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="目錄"><strong>目錄</strong><ol><li><a href="#what-midi-sends-and-what-it-does-not">MIDI 會傳送哪些資料（以及不會傳送什麼）</a></li><li><a href="#what-you-need">需要準備的器材</a></li><li><a href="#step-by-step-usb-connection">USB 連接逐步教學</a></li><li><a href="#web-midi-in-safari-vs-chrome-on-mac">Mac 上 Safari 與 Chrome 的 Web MIDI 比較</a></li><li><a href="#using-a-usb-hub">使用 USB 集線器</a></li><li><a href="#bluetooth-midi-on-mac">Mac 上的藍牙 MIDI</a></li><li><a href="#troubleshooting-common-problems">常見問題疑難排解</a></li><li><a href="#first-practice-session-after-setup">設定完成後的首次練習</a></li><li><a href="#using-multiple-midi-devices">同時使用多個 MIDI 裝置</a></li><li><a href="#mac-models-and-port-reference">Mac 機型與連接埠對照表</a></li><li><a href="#garageband-as-a-free-mac-midi-test-tool">使用 GarageBand 作為免費的 Mac MIDI 測試工具</a></li><li><a href="#summary">重點總結</a></li></ol></nav>

<h2 id="what-midi-sends-and-what-it-does-not">MIDI 會傳送哪些資料（以及不會傳送什麼）</h2>

<p>MIDI 鍵盤透過 USB 傳送音符按下（note-on）、音符放開（note-off）、力度與踏板資料，但不會傳送音訊。你的 Mac 或瀏覽器應用程式會把這些訊息轉換為聲音，而在互動式練習工具中，系統則會判斷你彈奏的聲部配置（voicing）是否正確。</p>

<p>對爵士練習而言，這個差異相當重要：你可以自由搭配任何聲音引擎（應用程式內建鋼琴、DAW 外掛程式，或無聲檢測模式），同時讓軟體評量你的和弦組成音與節奏準確度。</p>

<h2 id="what-you-need">需要準備的器材</h2>

<ul>
  <li><strong>MIDI 鍵盤</strong>：具備 USB-B、USB-C 或 USB-A 連接埠。</li>
  <li><strong>支援資料傳輸的 USB 連接線</strong>：請優先使用鍵盤隨附的原廠線材。僅供充電的線材會無聲失效，無法辨識裝置。</li>
  <li><strong>USB-A 轉 USB-C 轉接頭</strong>：僅在你的 Mac 只有 USB-C 連接埠、而鍵盤線材為 USB-A 時需要。</li>
  <li><strong>執行 macOS 11 或更新版本的 Mac</strong>：Safari 14+ 與 Chrome 89+ 皆支援 Web MIDI。</li>
</ul>

<p>如果你正在挑選鍵盤，可以參考我們的<a href="https://zh-hant.jazzify.jp/blog/best-midi-keyboard-for-jazz-piano/">最適合爵士鋼琴的 MIDI 鍵盤</a>指南，了解鍵數與觸鍵機構的差異。</p>

<h2 id="step-by-step-usb-connection">USB 連接逐步教學</h2>

<h3>1. 接上連接線</h3>

<p>將 USB 線材插入鍵盤與 Mac（直接連接或透過集線器）。如果鍵盤有獨立電源開關，請開啟電源。大多數符合類別規範的控制器在 macOS 上無需安裝驅動程式。</p>

<h3>2. 在「音訊 MIDI 設定」中確認</h3>

<p>開啟<strong>「應用程式」&gt;「工具程式」&gt;「音訊 MIDI 設定」</strong>，點擊<strong>「視窗」&gt;「顯示 MIDI 工作室」</strong>。你的鍵盤應該會顯示為一個裝置圖示。連點兩下即可確認是否已顯示啟用的 MIDI 連接埠。</p>

<p>如果圖示呈現灰色或完全沒有出現，請在更改任何 Mac 設定之前，先更換一條 USB 連接線。</p>

<h3>3. 使用原生應用程式測試（選用）</h3>

<p>開啟 GarageBand 或 Logic，新增一軌軟體樂器軌道，然後彈奏一個音符。如果聽到聲音，就代表 Mac 已成功接收 MIDI 訊號。若你只打算在自帶音源的瀏覽器應用程式中練習，這個步驟可以省略。</p>

<h3>4. 開啟瀏覽器練習應用程式</h3>

<p>在 Safari 或 Chrome 中前往你的練習網站。首次造訪時，瀏覽器會詢問：<em>「允許此網站存取 MIDI 裝置嗎？」</em>請點擊<strong>「允許」</strong>。</p>

<p>如果在 Safari 中曾不小心拒絕授權，請前往<strong>「Safari」&gt;「設定」&gt;「網站」&gt;「MIDI 裝置」</strong>，針對該網站重設權限。</p>

<h3>5. 彈奏中央 C 確認反應</h3>

<p>按下中央 C（MIDI 音符 60）。在直接連接 USB 的情況下，應用程式應該會在大約 10 ms 內顯示視覺提示或發出聲音。接著測試一個三音和弦配置（Dm7：D、F、A、C），確認多音偵測是否正常運作。</p>

<h2 id="web-midi-in-safari-vs-chrome-on-mac">Mac 上 Safari 與 Chrome 的 Web MIDI 比較</h2>

<table>
  <thead>
    <tr><th>瀏覽器</th><th>Web MIDI 支援度</th><th>備註</th></tr>
  </thead>
  <tbody>
    <tr><td>Chrome</td><td>完整支援</td><td>首次設定最穩定可靠</td></tr>
    <tr><td>Safari 14+</td><td>完整支援</td><td>需針對每個網站明確授權</td></tr>
    <tr><td>Firefox</td><td>支援有限／預設關閉</td><td>不建議用於 MIDI 練習</td></tr>
  </tbody>
</table>

<p>Jazzify 與類似的瀏覽器工具在 Mac 的 Chrome 和 Safari 上都能運作。建議固定使用其中一款瀏覽器，授權一次並加入書籤，就能避免反覆跳出權限提示。</p>

<h2 id="using-a-usb-hub">使用 USB 集線器</h2>

<p>大多數 49 鍵與 61 鍵控制器耗電量低，可以直接插在 Mac 上使用。較大型的 88 鍵鍵盤或配備螢幕的控制器，則可能需要<strong>獨立供電的 USB 集線器</strong>。</p>

<p>供電不足的常見症狀包括：</p>

<ul>
  <li>鍵盤開機後立刻自動關機。</li>
  <li>Mac 顯示「USB 裝置耗電過多」。</li>
  <li>音符間歇性觸發，或只有部分琴鍵有反應。</li>
</ul>

<p>解決方式：改用附帶電源變壓器的供電式集線器連接，或是接上鍵盤隨附的 DC 電源變壓器。</p>

<h2 id="bluetooth-midi-on-mac">Mac 上的藍牙 MIDI</h2>

<p>macOS 支援在<strong>「音訊 MIDI 設定」&gt;「MIDI 工作室」&gt;「藍牙」</strong>中配對藍牙 MIDI 裝置。雖然配對運作正常，但在多數環境下延遲約為 20–40 ms，足以讓搖擺伴奏（swing comping）感覺遲鈍。</p>

<p>適合使用藍牙的情境：</p>

<ul>
  <li>對起音時機精準度要求較低的聽力訓練練習。</li>
  <li>閱讀主旋律譜（lead sheet）與認識和弦指形。</li>
</ul>

<p>建議使用有線 USB 的情境：</p>

<ul>
  <li>配合節拍器打在第二、四拍進行伴奏練習。</li>
  <li>包含即時回饋的即興演奏練習。</li>
  <li>任何會根據節奏精準度評分的練習。</li>
</ul>

<h2 id="troubleshooting-common-problems">常見問題疑難排解</h2>

<h3>偵測不到鍵盤</h3>

<ol>
  <li>更換另一條 USB 連接線（最常見且有效的解決方式）。</li>
  <li>直接將鍵盤插入 Mac，不要透過無供電集線器。</li>
  <li>重新啟動鍵盤並重新插拔連接線。</li>
  <li>確認鍵盤是否需要驅動程式（現代符合類別規範的機型很少需要）。</li>
</ol>

<h3>有偵測到音符但聲音延遲</h3>

<p>從藍牙切換為有線 USB，關閉其他可能會拉高緩衝區大小（buffer size）的音訊應用程式。在 DAW 設定中，練習時可將緩衝區調降至 128 samples 或更低。</p>

<h3>瀏覽器沒有跳出 MIDI 存取權限提示</h3>

<p>確認網址使用的是 HTTPS（而非 HTTP）。清除該網站的權限後重新整理頁面。如果 Safari 仍無法正常運作，請改用 Chrome 測試。</p>

<h3>辨識出的音符不正確</h3>

<p>檢查鍵盤的八度移調（octave shift）設定。如果設定為 +1 八度，中央 C 會被辨識為 C5，這會讓預期接收 C4 的應用程式產生混淆。</p>

<h2 id="first-practice-session-after-setup">設定完成後的首次練習</h2>

<p>在開始正式課程之前，先花 10 分鐘跑一次確認流程：</p>

<ol>
  <li><strong>2 分鐘：</strong>分開雙手彈奏 C 大調音階，確認每個音符都能正確感應。</li>
  <li><strong>3 分鐘：</strong>用兩種轉位彈奏 Dm7–G7–Cmaj7 的骨架配置（shell voicing）。</li>
  <li><strong>3 分鐘：</strong>開啟節拍器敲在第二、四拍，以四分音符練習 F 調藍調伴奏。</li>
  <li><strong>2 分鐘：</strong>在 Jazzify 或你選擇的瀏覽器應用程式中完成一個引導式任務。</li>
</ol>

<p>剛開始接觸爵士和聲嗎？建議先閱讀<a href="https://zh-hant.jazzify.jp/blog/jazz-piano-chords-for-beginners/">初學者必學的爵士鋼琴和弦</a>。如果外出時想用 iPad 練習，請參考<a href="https://zh-hant.jazzify.jp/blog/connect-midi-keyboard-ipad/">將 MIDI 鍵盤連接至 iPad</a>。</p>

<h2 id="using-multiple-midi-devices">同時使用多個 MIDI 裝置</h2>

<p>如果你同時連接了鍵盤與獨立的延音踏板控制器，「音訊 MIDI 設定」會同時顯示這兩個裝置。瀏覽器應用程式通常會監聽第一個可用的輸入裝置（通常是你的鍵盤）。請拔除未使用的 MIDI 裝置，避免訊號路由混亂。</p>

<p>部分爵士學生會用 USB 連接鍵盤，另外接上一個 USB 腳踏開關用來幫主旋律譜翻頁。Web MIDI 只會把鍵盤的音符資料傳給練習應用程式；除非裝置 ID 相同，否則腳踏開關不會造成干擾。</p>

<h2 id="mac-models-and-port-reference">Mac 機型與連接埠對照表</h2>

<table>
  <thead>
    <tr><th>Mac 機型類別</th><th>連接埠</th><th>常見線材</th></tr>
  </thead>
  <tbody>
    <tr><td>MacBook Air / Pro（2016 年後）</td><td>USB-C / Thunderbolt</td><td>USB-C 轉 USB-B，或 USB-C 轉 USB-C</td></tr>
    <tr><td>iMac / Mac mini（近期機型）</td><td>USB-C 及／或 USB-A</td><td>依可用連接埠搭配線材</td></tr>
    <tr><td>Mac Studio / Mac Pro</td><td>USB-C 與 USB-A</td><td>建議直接連接</td></tr>
  </tbody>
</table>

<h2 id="garageband-as-a-free-mac-midi-test-tool">使用 GarageBand 作為免費的 Mac MIDI 測試工具</h2>

<p>macOS 免費內建 GarageBand。如果瀏覽器應用程式偵測不到鍵盤，但 GarageBand 能正常發出聲音，問題就出在瀏覽器權限，而不是線材或鍵盤本身。此時只要修正 Safari 或 Chrome 的 MIDI 存取權限並重試即可；若連 GarageBand 也沒反應，請先排查 USB 線材與「音訊 MIDI 設定」。</p>

<h2 id="summary">重點總結</h2>

<ul>
  <li>請使用支援資料傳輸的 USB 連接線；大多數現代鍵盤在 Mac 上無需額外驅動程式。</li>
  <li>在排查瀏覽器權限之前，先到「音訊 MIDI 設定」確認裝置是否正常顯示。</li>
  <li>首次造訪練習網站時，請授予 Safari 或 Chrome 存取 MIDI 的權限。</li>
  <li>進行重視節奏的爵士伴奏與即興練習時，優先使用有線 USB 而非藍牙。</li>
  <li>設定完成後進行簡短的和弦配置與伴奏測試，確認多音偵測與低延遲表現正常。</li>
</ul>

<p><a class="blog-cta" href="https://zh-hant.jazzify.jp/?utm_source=zh_hant_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=connect-midi-keyboard-mac_bottom" aria-label="免費試用 Jazzify — 清楚知道在樂器上該練習什麼" data-blog-cta="bottom" data-article-slug="connect-midi-keyboard-mac" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="透過 Jazzify 掌握在樂器上該練習的內容 — Coaching 方案優惠：免費試用＋前 2 個月 13 美元" width="1280" height="720" loading="lazy" decoding="async"></a></p>
