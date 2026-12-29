---
title: "MIDI-Sustain-Pedal einrichten: Anschluss und Fehlerbehebung"
slug: "midi-sustain-pedal-setup"
translationKey: "midi-sustain-pedal-setup"
description: "MIDI-Sustain-Pedal für Jazz-Piano einrichten: Polarität, CC 64, Halbpedal, USB-Anschluss, hängende Noten und Lösungen für Browser-Apps."
primaryKeyword: "MIDI-Sustain-Pedal einrichten"
secondaryKeywords: ["Sustain-Pedal MIDI-Keyboard", "CC 64 Pedal", "Pedal-Polarität umkehren", "Jazz-Piano Sustain"]
originalUrl: "https://de.jazzify.jp/blog/midi-sustain-pedal-setup/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Equipment & Setup"
tags: ["MIDI-Sustain-Pedal einrichten", "Sustain-Pedal MIDI-Keyboard", "CC 64 Pedal", "Pedal-Polarität umkehren", "Jazz-Piano Sustain"]
relatedSlugs: ["learn-piano-with-midi-keyboard","midi-keyboard-piano-lessons","midi-keyboard-practice"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Ein zuverlässig eingerichtetes <strong>MIDI-Sustain-Pedal</strong> ist beim Jazz-Piano unverzichtbar: Gebundene Stimmführung durch eine ii–V–I-Verbindung, weich über Taktstriche verbundene Akkordtöne und Balladen-Intros hängen direkt an einer sauberen Dämpferkontrolle. Probleme zeigen sich sofort als hängende Töne, vertauschte Wirkung oder fehlendes Sustain, wodurch jedes Voicing abgehackt klingt.</p>

<p>Dieser Leitfaden deckt 6,3-mm-Schaltpedale, stufenlose Halbpedale, MIDI-CC-64-Befehle, Polaritätskorrekturen und die Fehlerbehebung in browserbasierten Übe-Apps ab.</p>

<p><a class="blog-cta" href="https://de.jazzify.jp/?utm_source=de_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_top" aria-label="Jazzify kostenlos testen — immer wissen, was du auf deinem Instrument üben sollst" data-blog-cta="top" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Mit Jazzify immer wissen, was du auf deinem Instrument üben sollst — Coaching-Plan: 7 Tage kostenlos testen, danach 4,99 $/Monat im ersten Monat" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Inhaltsverzeichnis"><strong>Inhaltsverzeichnis</strong><ol><li><a href="#how-digital-sustain-works">So funktioniert digitales Sustain</a></li><li><a href="#types-of-pedals-for-midi-keyboards">Pedaltypen für MIDI-Keyboards</a></li><li><a href="#connecting-the-pedal">Das Pedal anschließen</a></li><li><a href="#polarity-the-most-common-fix">Polarität: Die häufigste Lösung</a></li><li><a href="#cc-64-in-browser-jazz-apps">CC 64 in Browser-Jazz-Apps</a></li><li><a href="#half-damper-setup">Halbpedal einrichten</a></li><li><a href="#troubleshooting-stuck-and-missing-notes">Hängende und fehlende Töne beheben</a></li><li><a href="#pedal-technique-for-jazz-comping">Pedaltechnik fürs Jazz-Comping</a></li><li><a href="#multiple-pedals-and-assignments">Mehrere Pedale und Zuweisungen</a></li><li><a href="#gear-pairing-tips">Tipps zur Hardware-Kombination</a></li><li><a href="#recording-and-daw-considerations">Hinweise für Aufnahmen und DAWs</a></li><li><a href="#summary">Zusammenfassung</a></li></ol></nav>

<h2 id="how-digital-sustain-works">So funktioniert digitales Sustain</h2>

<p>Bei einem akustischen Klavier heben sich die Dämpfer von den Saiten, sobald du das rechte Pedal drückst. Digitale Keyboards bilden das über MIDI Control Change 64 (Sustain-Pedal) ab: Wert <strong>127</strong> beim Drücken, <strong>0</strong> beim Loslassen. Halbpedal-Systeme senden zusätzlich Zwischenwerte von 1 bis 126 für teilweise gedämpfte Saiten.</p>

<p>Deine Software oder Browser-Lektion liest CC 64 aus und hält die Töne, bis du das Pedal wieder loslässt. Bleibt der Wert bei 127 hängen, klingen alle Noten endlos weiter – der klassische „Sustain-Hänger“.</p>

<h2 id="types-of-pedals-for-midi-keyboards">Pedaltypen für MIDI-Keyboards</h2>

<h3>Einfaches Schaltpedal (am häufigsten)</h3>

<p>Ein Fußschalter mit zwei Zuständen und 6,3-mm-TS- oder TRS-Klinkenstecker. Kompatibel mit den meisten Keyboards. Typische Beispiele sind M-Audio SP-2, die Roland DP-Serie oder universelle Pedale im Klavierstil. Günstig (20–40 $) und für Jazz-Comping völlig ausreichend.</p>

<h3>Halbpedal / kontinuierliches Pedal</h3>

<p>Sendet je nach Pedalstellung stufenlose CC-Werte. Zu finden etwa beim Yamaha FC3A, in Roland RPU-3-Setups und an höherwertigen Digitalpianos. Sehr angenehm für klassisch angehauchte Jazz-Balladen; für Combo-Spiel optional.</p>

<h3>USB-MIDI-Pedalboards</h3>

<p>Eigenständige USB-Geräte mit frei zuweisbaren Fußschaltern. Für reines Sustain überdimensioniert – sinnvoll nur, wenn du zusätzlich Funktionen wie Programmwechsel schalten willst.</p>

<h2 id="connecting-the-pedal">Das Pedal anschließen</h2>

<ol>
  <li>Suche auf der Rückseite des Keyboards die Buchse <strong>Damper</strong> oder <strong>Sustain</strong> – oft mit „DMPR“ oder einem Pedalsymbol beschriftet.</li>
  <li>Stecke den 6,3-mm-Stecker fest ein, bevor du das Gerät einschaltest (die Reihenfolge ist selten kritisch, aber ein sauber sitzender Stecker vermeidet Wackelkontakte).</li>
  <li>Schalte das Keyboard ein und verbinde es per USB mit Computer oder Tablet.</li>
  <li>Öffne deine Übe-App und erlaube den MIDI-Zugriff.</li>
  <li>Drücke das Pedal und lass es wieder los. Achte auf eine Sustain-Anzeige oder höre, ob ein Cmaj7 (C–E–G–B) sauber weiterklingt.</li>
</ol>

<p>Digitalpianos mit eigenen Lautsprechern halten den Ton oft schon intern ohne USB – teste zuerst mit Kopfhörern, um Hardware-Fehler von Browser-Problemen zu trennen.</p>

<h2 id="polarity-the-most-common-fix">Polarität: Die häufigste Lösung</h2>

<p>Pedale arbeiten entweder als <strong>Schließer (Normally Open, NO)</strong> oder als <strong>Öffner (Normally Closed, NC)</strong>. Wenn Noten weiterklingen, obwohl das Pedal oben ist, und beim Drücken abreißen, ist die Polarität gegenüber der Erwartung deines Keyboards vertauscht.</p>

<p>So behebst du es:</p>

<ul>
  <li>Lege den kleinen Polaritätsschalter am Pedalgehäuse um (viele Modelle besitzen einen).</li>
  <li>Aktiviere „Invert Sustain“ in der Editor-Software deines Keyboards (z. B. bei Arturia, Native Instruments oder Roland).</li>
  <li>Probiere ein Pedal aus, das zu deiner Marke passt – Yamaha erwartet häufig NC, manche M-Audio-Modelle werden als NO ausgeliefert.</li>
</ul>

<p>Spiele nach der Korrektur eine Dm7–G7–Cmaj7-Verbindung: Drücke das Pedal auf Zählzeit 1 von Dm7 und löse es auf Zählzeit 1 von Cmaj7. Jeder Akkord sollte sauber angebunden sein, ohne unschön in den nächsten Takt hineinzuverschwimmen.</p>

<h2 id="cc-64-in-browser-jazz-apps">CC 64 in Browser-Jazz-Apps</h2>

<p>Web MIDI überträgt Sustain-Befehle zusammen mit den Notendaten. Wenn das Pedal in einer Standalone-Klavier-App funktioniert, aber nicht in Chrome:</p>

<ul>
  <li>Lade den Lektions-Tab neu, nachdem du das Pedal angeschlossen hast.</li>
  <li>Prüfe, ob die Übe-Engine Sustain überhaupt auswertet (manche Gehörbildungsmodi ignorieren das Pedal bewusst).</li>
  <li>Vergewissere dich, dass kein MIDI-Filter Control-Change-Befehle herausfiltert.</li>
</ul>

<p>Details zur Browser-Kompatibilität findest du in <a href="https://de.jazzify.jp/blog/web-midi-browser-support-piano/">Web-MIDI-Browser-Unterstützung fürs Klavier</a>.</p>

<h2 id="half-damper-setup">Halbpedal einrichten</h2>

<p>Stecke das Halbpedal in die ausdrücklich dafür vorgesehene Buchse – nicht in einen separaten „FC“- oder „Assignable“-Eingang, sofern das Handbuch es nicht genau so verlangt. Bei Yamaha-Keyboards kommen die einfachen Schaltpedale FC4/FC5 in die Sustain-Buchse; das kontinuierliche FC3A nutzt dieselbe Buchse, wird aber per Firmware anders ausgewertet.</p>

<p>Teste das halbe Durchdrücken: Halte ein Gmaj7 mit halb gedrücktem Pedal und achte auf ein leichtes, kontrolliertes Nachklingen. Reagiert es nur nach dem Prinzip „an oder aus“, arbeitet dein Setup im reinen Schaltmodus – für Comping im Stil von Wynton Kelly reicht das vollkommen.</p>

<h2 id="troubleshooting-stuck-and-missing-notes">Hängende und fehlende Töne beheben</h2>

<h3>Alle Töne klingen nach einem einzigen Pedaldruck endlos weiter</h3>

<p>CC 64 hängt auf 127. Lass das Pedal komplett los, lade den Browser-Tab neu (sendet All-Notes-Off) und prüfe die Polarität. Tausche ein defektes Schaltpedal aus, dessen Kontakt den Stromkreis nicht mehr sauber öffnet.</p>

<h3>Das Pedal macht gar nichts</h3>

<p>Falsche Buchse – teste den anderen Pedaleingang. Prüfe, ob die Buchse einen Mono-TS-Stecker erwartet (ein TRS-Stecker macht in reinen Mono-Buchsen manchmal Probleme). Teste das Pedal an einem anderen Keyboard, um einen Defekt auszuschließen.</p>

<h3>Sustain setzt immer wieder aus</h3>

<p>Abgenutztes Kabel oder lockerer Stecker. Tausche das Kabel oder das gesamte Pedal aus. Bei viel genutzten Pedalen mit Rissen im Gehäuse bricht der Mechanismus oft direkt am Scharnier.</p>

<h3>Sustain funktioniert am Gerät, aber nicht über USB-MIDI</h3>

<p>Einige günstige Keyboards übertragen Pedalsignale erst dann per USB, wenn eine entsprechende Einstellung aktiviert ist – suche im Handbuch nach „USB MIDI Pedal“ oder „Local Control“ und installiere verfügbare Firmware-Updates.</p>

<h2 id="pedal-technique-for-jazz-comping">Pedaltechnik fürs Jazz-Comping</h2>

<p>Sustain heißt nicht „dauerhaft durchgetreten“. Übliche Ansätze im Jazz:</p>

<ul>
  <li><strong>Balladen:</strong> Längere Pedalwechsel pro Harmonie – synchron mit Basston oder Akkordwechsel.</li>
  <li><strong>Medium Swing:</strong> Kürzere Pedaltupfer; zwischen ii und V sauber wechseln, damit Dominant-Tensionen nicht vermatschen.</li>
  <li><strong>Schnelle Stücke:</strong> Sehr sparsames Pedal; bei Bebop-Themen lieber mit Finger-Legato arbeiten.</li>
</ul>

<p>Übe das an einem Blues in Bb: F7–Bb7–Eb7–Eb7 | Bb7–Bb7–F7–F7. Trete das Pedal jeweils durch eine zweitaktige Phrase und löse es am Turnaround zum nächsten Chorus kurz.</p>

<h2 id="multiple-pedals-and-assignments">Mehrere Pedale und Zuweisungen</h2>

<p>Soft-Pedal (Una Corda, CC 67) und Sostenuto (CC 66) finden sich an Dreifach-Pedalen. Jazz-Pianisten nutzen sie gelegentlich als Klangfarbe bei Solo-Gigs. Für Online-Unterricht deckt das Dämpferpedal allein rund 95 % des Repertoires ab.</p>

<p>Stecke niemals ein Expression-Pedal (Lautstärke) in die Sustain-Buchse – unregelmäßige CC-Werte bringen die Bewertungslogik von Lern-Apps durcheinander.</p>

<h2 id="gear-pairing-tips">Tipps zur Hardware-Kombination</h2>

<p>Kombiniere Pedal und Keyboard nach Möglichkeit von derselben Marke: Roland mit Roland, Yamaha mit Yamaha-kompatiblen Schaltern. Universalpedale funktionieren ebenfalls, brauchen aber manchmal einen Griff zum Polaritätsschalter.</p>

<p>Falls dein MIDI-Controller keine Pedalbuchse besitzt, lässt sich vereinzelt ein Fußschalter über spezielle USB-Adapter nachrüsten – bei Einsteigergeräten ist das aber selten. Ein Keyboard mit eigenem Dämpfereingang ist meistens günstiger als umständliche Umwege.</p>

<p>Den kompletten Setup-Kontext findest du unter <a href="https://de.jazzify.jp/blog/connect-midi-keyboard-windows/">MIDI-Keyboard mit Windows verbinden</a> und <a href="https://de.jazzify.jp/blog/midi-keyboard-vs-digital-piano-jazz/">MIDI-Keyboard vs. Digitalpiano</a>.</p>

<h2 id="recording-and-daw-considerations">Hinweise für Aufnahmen und DAWs</h2>

<p>Wenn du MIDI für spätere Bearbeitung in einer DAW aufnimmst, zeichne Sustain auf einer eigenen CC-64-Spur mit auf. Viele Pianisten merken erst nach dem Einspielen, dass der Eingangsfilter der Spur Pedaldaten verworfen hat – im Piano-Roll sehen alle Noten richtig aus, doch beim Abspielen klingt alles staccato. Aktiviere das Aufnehmen von Control Changes in Logic, Reaper oder Ableton Live ausdrücklich, bevor du Comping-Übungen aufnimmst.</p>

<p>Auch beim reinen Üben im Browser beeinflusst das Sustain, wie Lern-Apps gebundene Stimmführung bewerten. Mach den kurzen Pedal-Check deshalb zum festen Bestandteil deines Starts – direkt neben dem Velocity-Test auf dem mittleren C.</p>

<h2 id="summary">Zusammenfassung</h2>

<ul>
  <li>Sustain sendet MIDI CC 64: 127 gedrückt, 0 losgelassen.</li>
  <li>Drehe die Polarität um, wenn Töne weiterklingen, obwohl das Pedal oben ist.</li>
  <li>Nutze ausschließlich die Damper-Buchse – keine Volume- oder Expression-Eingänge.</li>
  <li>Lade Browser-Tabs neu und prüfe Web MIDI, falls das Pedal nur in nativen Apps reagiert.</li>
  <li>Ein Halbpedal ist im Jazz optional; für die meisten Übungen reicht ein einfaches Schaltpedal.</li>
  <li>Wechsle das Pedal passend zum harmonischen Rhythmus – nicht dauerhaft durch schnelle Akkordwechsel hindurch.</li>
</ul>

<p><a class="blog-cta" href="https://de.jazzify.jp/?utm_source=de_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_bottom" aria-label="Jazzify kostenlos testen — immer wissen, was du auf deinem Instrument üben sollst" data-blog-cta="bottom" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Mit Jazzify immer wissen, was du auf deinem Instrument üben sollst — Coaching-Plan-Aktion: kostenlos testen + erste ersten Monat für 4,99 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
