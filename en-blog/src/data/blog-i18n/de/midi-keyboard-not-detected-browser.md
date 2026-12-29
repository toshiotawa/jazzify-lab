---
title: "MIDI-Keyboard wird im Browser nicht erkannt? Schritt-für-Schritt-Checkliste"
slug: "midi-keyboard-not-detected-browser"
translationKey: "midi-keyboard-not-detected-browser"
description: "MIDI-Keyboard im Browser nicht erkannt – so löst du es: Web-MIDI-Berechtigungen, USB-Kabel, class-compliant Treiber, Safari vs. Chrome und Praxis-Tests für Jazz."
primaryKeyword: "MIDI-Keyboard wird im Browser nicht erkannt"
secondaryKeywords: ["Web MIDI funktioniert nicht","MIDI-Keyboard Safari","Browser Klavier reagiert nicht","MIDI Fehlerbehebung"]
originalUrl: "https://de.jazzify.jp/blog/midi-keyboard-not-detected-browser/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Equipment & Setup"
tags: ["MIDI-Keyboard wird im Browser nicht erkannt","Web MIDI funktioniert nicht","MIDI-Keyboard Safari","Browser Klavier reagiert nicht","MIDI Fehlerbehebung"]
relatedSlugs: ["49-vs-61-key-midi-keyboard-jazz","61-vs-88-key-midi-keyboard-jazz","reduce-midi-latency-piano"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Wenn dein <strong>MIDI-Keyboard im Browser nicht erkannt wird</strong>, liegt das fast nie an einer „kaputten Website“. Meistens blockiert ein reines Ladekabel, eine abgelehnte Web-MIDI-Berechtigung oder der falsche MIDI-Port das Signal, noch bevor JavaScript Note 60 überhaupt zu Gesicht bekommt. Beim Jazz-Üben fällt das sofort auf: Du greifst C–E–G–B für Cmaj7, das Metronom swingt weiter – und es kommt kein einziger Ton an.</p>

<p>Arbeite diese Checkliste einfach von der Hardware bis zu den Browser-Einstellungen durch. Jeder Schritt enthält einen kurzen Test, damit du sofort weißt, wann du weitergehen kannst.</p>

<p><a class="blog-cta" href="https://de.jazzify.jp/?utm_source=de_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_top" aria-label="Jazzify kostenlos testen — wisse genau, was du am Instrument üben solltest" data-blog-cta="top" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Mit Jazzify weißt du genau, was du am Instrument üben solltest — Coaching-Tarif: 7 Tage kostenlos testen, danach ersten Monat für 4,99 $/Monat" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Inhaltsverzeichnis"><strong>Inhaltsverzeichnis</strong><ol><li><a href="#how-web-midi-is-supposed-to-work">So sollte Web MIDI eigentlich funktionieren</a></li><li><a href="#step-1-confirm-the-keyboard-works-elsewhere">Schritt 1: Prüfen, ob das Keyboard woanders funktioniert</a></li><li><a href="#step-2-usb-connection-checklist">Schritt 2: Checkliste für die USB-Verbindung</a></li><li><a href="#step-3-browser-permission-safari">Schritt 3: Browser-Berechtigung (Safari)</a></li><li><a href="#step-4-browser-permission-chrome-and-edge">Schritt 4: Browser-Berechtigung (Chrome und Edge)</a></li><li><a href="#step-5-select-the-correct-input-port">Schritt 5: Den richtigen Input-Port wählen</a></li><li><a href="#step-6-operating-system-settings">Schritt 6: Betriebssystem-Einstellungen</a></li><li><a href="#step-7-keyboard-menu-settings">Schritt 7: Einstellungen im Keyboard-Menü</a></li><li><a href="#step-8-test-with-a-minimal-web-midi-page">Schritt 8: Mit einer minimalen Web-MIDI-Testseite prüfen</a></li><li><a href="#step-9-latency-vs-detection">Schritt 9: Latenz vs. Erkennung</a></li><li><a href="#step-10-jazz-specific-verification">Schritt 10: Jazz-spezifischer Praxistest</a></li><li><a href="#quick-reference-symptom-fix">Kurzübersicht: Symptom → Lösung</a></li><li><a href="#when-to-replace-hardware">Wann du Hardware ersetzen solltest</a></li><li><a href="#browser-specific-notes-2026">Browser-spezifische Hinweise (2026)</a></li><li><a href="#preventing-recurrence">Problemen dauerhaft vorbeugen</a></li><li><a href="#summary">Zusammenfassung</a></li></ol></nav>

<h2 id="how-web-midi-is-supposed-to-work">So sollte Web MIDI eigentlich funktionieren</h2>

<p>Moderne Übe-Seiten nutzen die Web MIDI API. Der Ablauf:</p>

<ol>
  <li>Der Browser liest angeschlossene MIDI-Eingänge über <code>navigator.requestMIDIAccess()</code> aus.</li>
  <li>Du erteilst auf Nachfrage die Berechtigung.</li>
  <li>Die Website hört am gewählten Eingangsport auf <code>midimessage</code>-Events.</li>
  <li>Ein Tastendruck schickt Bytes: Status-Byte 0x90 (Note On), Notennummer, Velocity.</li>
</ol>

<p>Wenn Schritt 1 null Eingänge liefert, liegt der Fehler unterhalb des Browsers – Kabel, Adapter oder Erkennung durchs Betriebssystem. Tauchen Eingänge auf, aber es kommen keine Noten an, steckt die Ursache bei der Berechtigung, beim falschen Port oder in der App-Logik.</p>

<h2 id="step-1-confirm-the-keyboard-works-elsewhere">Schritt 1: Prüfen, ob das Keyboard woanders funktioniert</h2>

<p>Bevor du Safari untersuchst, isoliere zuerst den Controller:</p>

<ul>
  <li>Schließe ihn per USB an eine native App an (GarageBand, eine DAW oder den Editor des Herstellers).</li>
  <li>Spiele das mittlere C und prüfe, ob am Keyboard eine MIDI-LED aufleuchtet.</li>
  <li>Wenn nirgendwo etwas ankommt, tausche das Kabel oder teste einen anderen USB-Anschluss am Computer.</li>
</ul>

<p>Reine Ladekabel sind Ursache Nummer eins. Sie versorgen das Display des Keyboards mit Strom, übertragen aber keine Daten. Verwende das Originalkabel aus dem Karton.</p>

<h2 id="step-2-usb-connection-checklist">Schritt 2: Checkliste für die USB-Verbindung</h2>

<table>
  <thead>
    <tr><th>Prüfpunkt</th><th>Sollte so aussehen</th></tr>
  </thead>
  <tbody>
    <tr><td>Kabel steckt fest in Keyboard und Host</td><td>Kein Wackeln; anderen Port testen</td></tr>
    <tr><td>Direktverbindung zum Computer/Tablet (kein passiver Hub)</td><td>Hub vorübergehend entfernt</td></tr>
    <tr><td>Keyboard nach dem Anschließen eingeschaltet</td><td>LED leuchtet stabil, blinkt nicht</td></tr>
    <tr><td>Class-compliant Modus (kein Spezialtreiber nötig)</td><td>Läuft in GarageBand ohne Installer</td></tr>
    <tr><td>Richtiger MIDI-Port bei Multi-Port-Geräten</td><td>Port „DAW“ bzw. Keyboard, nicht versehentlich „MIDI Out 2“</td></tr>
  </tbody>
</table>

<p>Nutzer von iPad und iPhone finden die passende Verkabelung in <a href="https://de.jazzify.jp/blog/connect-midi-keyboard-ipad/">MIDI-Keyboard mit dem iPad verbinden</a> sowie im iPhone-Guide – Lightning-Adapter fallen deutlich häufiger aus als die Keyboards selbst.</p>

<h2 id="step-3-browser-permission-safari">Schritt 3: Browser-Berechtigung (Safari)</h2>

<p>Safari auf macOS und iOS fragt beim ersten Besuch: <em>„Darf diese Website auf MIDI-Geräte zugreifen?“</em></p>

<ul>
  <li>Klicke beim ersten Besuch auf <strong>Erlauben</strong>.</li>
  <li>Falls du abgelehnt hast, setze es zurück: <strong>Safari → Einstellungen → Websites → MIDI</strong> (macOS) oder lösche die Website-Daten unter iOS.</li>
  <li>Lade die Seite nach dem Ändern der Berechtigung neu.</li>
  <li>Prüfe, ob die Seite über HTTPS läuft; manche Browser sperren MIDI auf unsicheren Verbindungen.</li>
</ul>

<h2 id="step-4-browser-permission-chrome-and-edge">Schritt 4: Browser-Berechtigung (Chrome und Edge)</h2>

<p>Chrome am Desktop unterstützt Web MIDI mit einer Berechtigungsabfrage direkt in der Adressleiste. Falls blockiert:</p>

<ol>
  <li>Klicke auf das Schloss- bzw. Einstellungs-Symbol in der Adressleiste.</li>
  <li>Wähle MIDI oder Website-Einstellungen → MIDI-Geräte → Zulassen.</li>
  <li>Lade die Seite neu und öffne gegebenenfalls das MIDI-Einstellungsmenü der App.</li>
</ol>

<p>Chrome unter iOS basiert auf WebKit und gibt MIDI nicht in allen Versionen frei. Wenn Chrome scheitert, teste auf demselben Gerät Safari, bevor du das Keyboard als inkompatibel abschreibst.</p>

<h2 id="step-5-select-the-correct-input-port">Schritt 5: Den richtigen Input-Port wählen</h2>

<p>Manche Websites wählen automatisch den ersten Eingang. Multi-Port-Interfaces (Focusrite, Roland) zeigen mehrere Namen an:</p>

<ul>
  <li><strong>Wählen:</strong> „Keyboard“, „USB MIDI“ oder den Modellnamen.</li>
  <li><strong>Vermeiden:</strong> „DAW Out“, „Thru“ oder doppelte Geister-Ports aus früheren Sitzungen.</li>
</ul>

<p>Ziehe andere MIDI-Geräte kurz ab. Die Reihenfolge der Ports ändert sich, sobald mehrere Eingänge gleichzeitig angeschlossen sind.</p>

<h2 id="step-6-operating-system-settings">Schritt 6: Betriebssystem-Einstellungen</h2>

<h3>macOS</h3>

<p>Öffne <strong>Audio-MIDI-Setup → Fenster → MIDI-Studio einblenden</strong>. Dein Keyboard sollte dort als USB-Gerät erscheinen. Mit einem Doppelklick siehst du die aktiven Ports. Taucht es hier gar nicht auf, kann auch der Browser nichts ausrichten – gehe zurück zu Schritt 2.</p>

<h3>Windows</h3>

<p>Prüfe im Geräte-Manager den Bereich „Audio-, Video- und Gamecontroller“. Dort sollte „USB MIDI Device“ oder der Markenname ohne gelbes Warnsymbol stehen. Installiere es als generisches USB-MIDI-Gerät neu, falls ein falscher Treiber gebunden wurde.</p>

<h3>iOS / iPadOS</h3>

<p>Unter Einstellungen → Bluetooth können manche Geräte auftauchen, aber ein fehlender Eintrag bei kabelgebundenen class-compliant Keyboards deutet meist auf ein Adapter- oder Stromproblem hin – nicht auf einen Browser-Bug.</p>

<h2 id="step-7-keyboard-menu-settings">Schritt 7: Einstellungen im Keyboard-Menü</h2>

<p>Interne Geräte-Einstellungen sorgen oft für lautlose Probleme:</p>

<ul>
  <li><strong>Local Control Off</strong> ohne Software-Monitoring: Du siehst MIDI in der App, hörst aber nichts vom Keyboard selbst – das ist gewollt und kein Erkennungsfehler.</li>
  <li><strong>USB-Modus auf „Storage“ oder „Firmware“:</strong> schalte zurück auf MIDI oder normalen Spielmodus.</li>
  <li><strong>MIDI-Kanal nicht 1:</strong> manche Apps hören nur auf Kanal 1; setze das Keyboard auf den Standardkanal zurück.</li>
  <li><strong>Bluetooth parallel zu USB gekoppelt:</strong> trenne Bluetooth, um die USB-Verbindung zu erzwingen.</li>
</ul>

<h2 id="step-8-test-with-a-minimal-web-midi-page">Schritt 8: Mit einer minimalen Web-MIDI-Testseite prüfen</h2>

<p>Wenn die Übe-Seite weiterhin nicht reagiert, teste Web MIDI global. Suche nach einem seriösen „Web MIDI Test“, der die verfügbaren <code>inputs</code> auflistet und Hex-Nachrichten ausgibt, sobald du eine Taste drückst.</p>

<p>Beim mittleren C solltest du etwa <code>90 3C 64</code> sehen (Note On, Note 60, Velocity 100). Funktioniert die Testseite, Jazzify aber nicht, leere den Website-Cache und probiere es erneut. Zeigt auch die Testseite null Eingänge, liegt das Problem weiterhin bei Hardware oder Betriebssystem.</p>

<h2 id="step-9-latency-vs-detection">Schritt 9: Latenz vs. Erkennung</h2>

<p>Erkennung heißt: Töne kommen überhaupt an. Latenz heißt: Sie kommen zu spät an. Verwechsle beides nicht. Verzögerter Swing trotz funktionierender Erkennung gehört in <a href="https://de.jazzify.jp/blog/reduce-midi-latency-piano/">MIDI-Latenz am Klavier reduzieren</a>, nicht in diese Checkliste.</p>

<h2 id="step-10-jazz-specific-verification">Schritt 10: Jazz-spezifischer Praxistest</h2>

<p>Sobald der Eingang funktioniert, prüfe noch kurz die Praxistauglichkeit:</p>

<ol>
  <li>Spiele Cmaj7 (C–E–G–B) – vier saubere Note-Ons, keine hängenden Töne nach dem Loslassen.</li>
  <li>Tritt das Sustain-Pedal (CC 64) – alle Töne klingen weiter; lass es los – alle Töne stoppen sauber.</li>
  <li>Spiele Dm7–G7–Cmaj7 als Shell-Voicings bei Viertel = 80 mit Metronom; das visuelle Feedback passt zu jedem Anschlag.</li>
  <li>Schlage einen Akkord erst mit Velocity 30, dann mit 100 an – die Dynamik wird erkannt, sofern deine App sie auswertet.</li>
</ol>

<h2 id="quick-reference-symptom-fix">Kurzübersicht: Symptom → Lösung</h2>

<table>
  <thead>
    <tr><th>Symptom</th><th>Wahrscheinlichste Lösung</th></tr>
  </thead>
  <tbody>
    <tr><td>Null Eingänge in jedem Browser</td><td>Datenkabel oder USB-Adapter prüfen</td></tr>
    <tr><td>Eingänge gelistet, kein Ton oder Score</td><td>Berechtigung verweigert; nach Erlauben neu laden</td></tr>
    <tr><td>Funktioniert einmal, nach Standby nicht mehr</td><td>Aus-/einstecken; Keyboard vor dem Browser wecken</td></tr>
    <tr><td>Läuft in der DAW, aber nicht im Browser</td><td>HTTPS, Berechtigung, Safari vs. Chrome testen</td></tr>
    <tr><td>Zufällige falsche Töne</td><td>Bluetooth-Störung; auf USB wechseln</td></tr>
    <tr><td>Töne hängen nach dem Loslassen</td><td>Sustain CC 64 hängt; neu einstecken und Tab neu laden</td></tr>
  </tbody>
</table>

<h2 id="when-to-replace-hardware">Wann du Hardware ersetzen solltest</h2>

<p>Tausche zuerst das Kabel – das ist am günstigsten. Ein neuer Adapter ist sinnvoll, wenn:</p>

<ul>
  <li>ein generischer Lightning-OTG-Adapter auf keinem Gerät MIDI durchleitet;</li>
  <li>ein Hub zwar lädt, das Keyboard aber nie im MIDI-Studio auftaucht;</li>
  <li>das Keyboard an drei verschiedenen Computern mit drei sicher funktionierenden Datenkabeln scheitert.</li>
</ul>

<p>Die Tastenanzahl hat keinen Einfluss auf die Erkennung. Falls du bei der Gelegenheit gleich über ein Upgrade nachdenkst, schau in <a href="https://de.jazzify.jp/blog/61-vs-88-key-midi-keyboard-jazz/">61 vs. 88 Tasten fürs Jazzpiano</a>.</p>

<h2 id="browser-specific-notes-2026">Browser-spezifische Hinweise (2026)</h2>

<p><strong>Safari unter macOS:</strong> Web MIDI ist für sichere HTTPS-Seiten standardmäßig aktiv. Private Relay und Werbeblocker sperren MIDI fast nie – höchstens Analyse-Skripte, die nichts mit der Eingabe zu tun haben.</p>

<p><strong>Firefox:</strong> Web MIDI existiert am Desktop, ist in manchen Builds aber standardmäßig abgeschaltet. Aktiviere bei Bedarf <code>dom.webmidi.enabled</code> in <code>about:config</code>, falls du Firefox gegenüber Chrome bevorzugst.</p>

<p><strong>Edge:</strong> Basiert auf Chromium und verhält sich bei Berechtigungen genauso wie Chrome.</p>

<p>Wenn deine wichtigste Übe-App auf Safari ausgerichtet ist, teste zuerst dort, bevor du einen Browser-Bug vermutest.</p>

<h2 id="preventing-recurrence">Problemen dauerhaft vorbeugen</h2>

<ul>
  <li>Lege ein klar beschriftetes „MIDI-Daten“-Kabel fest in deine Übetasche.</li>
  <li>Speichere deine Übe-URL als Lesezeichen, damit du nicht versehentlich auf einer HTTP-Adresse landest.</li>
  <li>Mach nach Betriebssystem-Updates vor langen Sessions den 30-Sekunden-Test mit dem mittleren C.</li>
  <li>Spiele Firmware-Updates in Ruhe über das Desktop-Tool des Herstellers ein, nicht mitten beim Üben.</li>
</ul>

<h2 id="summary">Zusammenfassung</h2>

<ul>
  <li>Teste das Keyboard erst in einer nativen App, bevor du dem Browser die Schuld gibst.</li>
  <li>Nutze datenfähige USB-Kabel und passende Lightning- bzw. USB-C-Adapter mobil.</li>
  <li>Erlaube den Web-MIDI-Zugriff in Safari oder Chrome und lade die Seite neu.</li>
  <li>Wähle den richtigen Input-Port und deaktiviere konkurrierende Bluetooth-Verbindungen.</li>
  <li>Bestätige alles mit einem kurzen Akkord- und Pedaltest, bevor du ins Jazz-Comping startest.</li>
</ul>

<p><a class="blog-cta" href="https://de.jazzify.jp/?utm_source=de_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_bottom" aria-label="Jazzify kostenlos testen — wisse genau, was du am Instrument üben solltest" data-blog-cta="bottom" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Mit Jazzify weißt du genau, was du am Instrument üben solltest — Coaching-Tarif-Aktion: kostenlos testen + erste ersten Monat für 4,99 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
