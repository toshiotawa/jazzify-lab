---
title: "Tastiera MIDI non rilevata nel browser? La checklist passo passo"
slug: "midi-keyboard-not-detected-browser"
translationKey: "midi-keyboard-not-detected-browser"
description: "Risolvi una tastiera MIDI non rilevata nel browser: permessi Web MIDI, cavi USB, driver class-compliant, Safari vs Chrome e test di verifica per il jazz."
primaryKeyword: "tastiera MIDI non rilevata browser"
secondaryKeywords: ["Web MIDI non funziona","tastiera MIDI Safari","pianoforte browser non risponde","risoluzione problemi MIDI"]
originalUrl: "https://it.jazzify.jp/blog/midi-keyboard-not-detected-browser/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Strumentazione & setup"
tags: ["tastiera MIDI non rilevata browser","Web MIDI non funziona","tastiera MIDI Safari","pianoforte browser non risponde","risoluzione problemi MIDI"]
relatedSlugs: ["49-vs-61-key-midi-keyboard-jazz","61-vs-88-key-midi-keyboard-jazz","reduce-midi-latency-piano"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Quando la tua <strong>tastiera MIDI non viene rilevata nel browser</strong>, il problema dipende raramente dal sito web in sé. Il più delle volte un cavo USB solo ricarica, un permesso Web MIDI negato o una tastiera impostata sulla porta MIDI sbagliata blocca il segnale prima ancora che JavaScript veda la nota 60. Nella pratica jazz il guasto è immediato: premi C–E–G–B per un Cmaj7 e non esce nulla mentre il metronomo continua a scorrere.</p>

<p>Segui questa checklist dall’hardware fino alle impostazioni del browser. Ogni passaggio include un test rapido per capire quando passare al successivo.</p>

<p><a class="blog-cta" href="https://it.jazzify.jp/?utm_source=it_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_top" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="top" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant 2 mois" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Indice"><strong>Indice</strong><ol><li><a href="#how-web-midi-is-supposed-to-work">Come dovrebbe funzionare il Web MIDI</a></li><li><a href="#step-1-confirm-the-keyboard-works-elsewhere">Passo 1: verifica che la tastiera funzioni altrove</a></li><li><a href="#step-2-usb-connection-checklist">Passo 2: checklist della connessione USB</a></li><li><a href="#step-3-browser-permission-safari">Passo 3: permesso del browser (Safari)</a></li><li><a href="#step-4-browser-permission-chrome-and-edge">Passo 4: permesso del browser (Chrome ed Edge)</a></li><li><a href="#step-5-select-the-correct-input-port">Passo 5: seleziona la porta di ingresso corretta</a></li><li><a href="#step-6-operating-system-settings">Passo 6: impostazioni del sistema operativo</a></li><li><a href="#step-7-keyboard-menu-settings">Passo 7: impostazioni nel menu della tastiera</a></li><li><a href="#step-8-test-with-a-minimal-web-midi-page">Passo 8: testa con una pagina Web MIDI minimale</a></li><li><a href="#step-9-latency-vs-detection">Passo 9: latenza o rilevamento</a></li><li><a href="#step-10-jazz-specific-verification">Passo 10: verifica specifica per il jazz</a></li><li><a href="#quick-reference-symptom-fix">Promemoria rapido: sintomo → soluzione</a></li><li><a href="#when-to-replace-hardware">Quando sostituire l’hardware</a></li><li><a href="#browser-specific-notes-2026">Note per singolo browser (2026)</a></li><li><a href="#preventing-recurrence">Evitare che il problema si ripresenti</a></li><li><a href="#summary">In sintesi</a></li></ol></nav>

<h2 id="how-web-midi-is-supposed-to-work">Come dovrebbe funzionare il Web MIDI</h2>

<p>I siti di pratica moderni si basano sulla Web MIDI API. Ecco il flusso:</p>

<ol>
  <li>Il browser elenca gli ingressi MIDI collegati tramite <code>navigator.requestMIDIAccess()</code>.</li>
  <li>Tu concedi l’autorizzazione quando richiesta.</li>
  <li>Il sito si registra agli eventi <code>midimessage</code> sulla porta di ingresso selezionata.</li>
  <li>La pressione di un tasto invia dei byte: byte di stato 0x90 (note on), numero di nota, velocity.</li>
</ol>

<p>Se il passo 1 non restituisce alcun ingresso, il problema è a monte del browser: cavo, adattatore o riconoscimento da parte del sistema operativo. Se gli ingressi compaiono ma le note non si registrano, la causa è il permesso, la porta errata o l’applicazione.</p>

<h2 id="step-1-confirm-the-keyboard-works-elsewhere">Passo 1: verifica che la tastiera funzioni altrove</h2>

<p>Prima di intervenire su Safari, isola il controller:</p>

<ul>
  <li>Collegalo via USB a un’app nativa (GarageBand, una DAW o l’editor del produttore).</li>
  <li>Suona il C centrale; verifica che il LED di attività MIDI lampeggi sulla tastiera.</li>
  <li>Se non funziona da nessuna parte, cambia cavo o prova un’altra porta USB del computer.</li>
</ul>

<p>I cavi solo ricarica sono la causa numero uno. Alimentano il display della tastiera ma non trasmettono alcun dato. Usa il cavo incluso nella confezione della tastiera.</p>

<h2 id="step-2-usb-connection-checklist">Passo 2: checklist della connessione USB</h2>

<table>
  <thead>
    <tr><th>Verifica</th><th>Criterio di successo</th></tr>
  </thead>
  <tbody>
    <tr><td>Cavo ben inserito nella tastiera e nell’host</td><td>Nessun gioco; provare un’altra porta</td></tr>
    <tr><td>Connessione diretta a computer o tablet (senza hub non alimentato)</td><td>Hub rimosso temporaneamente</td></tr>
    <tr><td>Tastiera accesa dopo aver collegato il cavo</td><td>Spia fissa, non lampeggiante</td></tr>
    <tr><td>Modalità class-compliant (senza driver proprietario)</td><td>Funziona in GarageBand senza installer</td></tr>
    <tr><td>Porta MIDI corretta selezionata (se dispositivo multi-porta)</td><td>Porta «DAW» e non «MIDI Out 2» per errore</td></tr>
  </tbody>
</table>

<p>Utenti iPad e iPhone: segui il cablaggio corretto nella nostra guida <a href="https://it.jazzify.jp/blog/connect-midi-keyboard-ipad/">collegare una tastiera MIDI a un iPad</a> e nella guida dedicata all’iPhone — gli adattatori Lightning si guastano più spesso della tastiera stessa.</p>

<h2 id="step-3-browser-permission-safari">Passo 3: permesso del browser (Safari)</h2>

<p>Safari su macOS e iOS mostra la richiesta: <em>«Consentire a questo sito web di accedere ai dispositivi MIDI?»</em></p>

<ul>
  <li>Clicca su <strong>Consenti</strong> alla prima visita.</li>
  <li>Se hai cliccato su Nega, ripristina: <strong>Safari → Impostazioni → Siti web → MIDI</strong> (macOS) oppure cancella i dati del sito su iOS.</li>
  <li>Ricarica la pagina dopo aver modificato il permesso.</li>
  <li>Verifica che la pagina sia caricata in HTTPS; alcuni browser bloccano il MIDI su origini non sicure.</li>
</ul>

<h2 id="step-4-browser-permission-chrome-and-edge">Passo 4: permesso del browser (Chrome ed Edge)</h2>

<p>Chrome su desktop gestisce il Web MIDI con una richiesta nella barra degli indirizzi. In caso di blocco:</p>

<ol>
  <li>Clicca sull’icona del lucchetto nella barra degli indirizzi.</li>
  <li>Vai in MIDI o Impostazioni sito → Dispositivi MIDI → Consenti.</li>
  <li>Ricarica la pagina e apri il pannello delle impostazioni MIDI del sito, se presente.</li>
</ol>

<p>Chrome su iOS si basa su WebKit e potrebbe non esporre il MIDI su tutte le versioni. Se Chrome fallisce, prova Safari sullo stesso dispositivo prima di concludere che la tastiera sia incompatibile.</p>

<h2 id="step-5-select-the-correct-input-port">Passo 5: seleziona la porta di ingresso corretta</h2>

<p>Alcuni siti selezionano automaticamente il primo ingresso. Le interfacce multi-porta (Focusrite, Roland) espongono più nomi:</p>

<ul>
  <li><strong>Da usare:</strong> «Keyboard», «USB MIDI» o il nome del modello.</li>
  <li><strong>Da evitare:</strong> «DAW Out», «Thru» o porte fantasma duplicate rimaste da sessioni precedenti.</li>
</ul>

<p>Scollega temporaneamente gli altri dispositivi MIDI. L’ordine di enumerazione delle porte cambia quando più ingressi sono attivi contemporaneamente.</p>

<h2 id="step-6-operating-system-settings">Passo 6: impostazioni del sistema operativo</h2>

<h3>macOS</h3>

<p>Apri <strong>Configurazione MIDI Audio → Finestra → Mostra Studio MIDI</strong>. La tastiera deve apparire come dispositivo USB. Fai doppio clic per vedere le porte attive. Se manca qui, il browser non può far nulla: torna al passo 2.</p>

<h3>Windows</h3>

<p>Apri Gestione dispositivi sotto «Controller audio, video e giochi». «USB MIDI Device» o il nome del marchio deve comparire senza triangolo giallo di avviso. Reinstalla come dispositivo USB MIDI generico se è stato associato un driver errato.</p>

<h3>iOS / iPadOS</h3>

<p>Impostazioni → Bluetooth può elencare alcune tastiere class-compliant collegate. L’assenza di rilevamento indica più spesso un problema di adattatore o alimentazione che un bug del browser.</p>

<h2 id="step-7-keyboard-menu-settings">Passo 7: impostazioni nel menu della tastiera</h2>

<p>Alcune impostazioni di fabbrica causano blocchi silenziosi:</p>

<ul>
  <li><strong>Local Control Off</strong> senza monitoring software: vedi il MIDI entrare nell’app ma non senti alcun suono dalla tastiera — è normale, non è un guasto di rilevamento.</li>
  <li><strong>Modalità USB su «Storage» o «Firmware»:</strong> riportala in modalità MIDI o esecuzione normale.</li>
  <li><strong>Canale MIDI diverso da 1:</strong> alcune app ascoltano solo il canale 1; reimposta la tastiera sul canale MIDI predefinito.</li>
  <li><strong>Bluetooth abbinato mentre l’USB è collegato:</strong> disconnetti il Bluetooth per forzare il passaggio su USB.</li>
</ul>

<h2 id="step-8-test-with-a-minimal-web-midi-page">Passo 8: testa con una pagina Web MIDI minimale</h2>

<p>Se il sito di pratica continua a non rispondere, verifica il Web MIDI a livello globale. Cerca un «Web MIDI test» di uno sviluppatore affidabile, oppure usa una pagina diagnostica nota che elenchi <code>inputs</code> e mostri i messaggi esadecimali quando premi un tasto.</p>

<p>Risultato atteso premendo il C centrale: qualcosa come <code>90 3C 64</code> (note on, nota 60, velocity 100). Se la pagina diagnostica funziona ma Jazzify no, svuota la cache del sito e riprova. Se non mostra alcun ingresso nemmeno lì, il problema resta hardware o di sistema.</p>

<h2 id="step-9-latency-vs-detection">Passo 9: latenza o rilevamento</h2>

<p>Rilevamento significa che le note compaiono; latenza significa che arrivano in ritardo. Non confonderli. Se lo swing sembra molle ma il rilevamento funziona, consulta <a href="https://it.jazzify.jp/blog/reduce-midi-latency-piano/">ridurre la latenza MIDI al pianoforte</a> anziché questa checklist.</p>

<h2 id="step-10-jazz-specific-verification">Passo 10: verifica specifica per il jazz</h2>

<p>Una volta funzionante l’ingresso, conferma che sia utilizzabile musicalmente:</p>

<ol>
  <li>Suona Cmaj7 (C–E–G–B) — quattro note-on distinti, nessuna nota bloccata al rilascio.</li>
  <li>Premi il pedale di sustain (CC 64) — tutte le note tengono; rilascialo — tutto si interrompe.</li>
  <li>Suona shell voicing su Dm7–G7–Cmaj7 a semiminima = 80 con metronomo; il riscontro visivo segue ogni attacco.</li>
  <li>Colpisci un accordo a velocity 30 poi a 100 — la gamma dinamica viene rilevata se la tua app la supporta.</li>
</ol>

<h2 id="quick-reference-symptom-fix">Promemoria rapido: sintomo → soluzione</h2>

<table>
  <thead>
    <tr><th>Sintomo</th><th>Soluzione più probabile</th></tr>
  </thead>
  <tbody>
    <tr><td>Nessun ingresso in alcun browser</td><td>Cavo dati o adattatore USB</td></tr>
    <tr><td>Ingressi elencati, nessun suono né punteggio</td><td>Permesso negato; ricarica dopo aver cliccato Consenti</td></tr>
    <tr><td>Funziona una volta, fallisce dopo lo stand-by</td><td>Scollega/ricollega; risveglia la tastiera prima del browser</td></tr>
    <tr><td>Funziona nella DAW, non nel browser</td><td>HTTPS, permesso, prova Safari vs Chrome</td></tr>
    <tr><td>Note sbagliate casuali</td><td>Interferenza Bluetooth; passa all’USB</td></tr>
    <tr><td>Note bloccate dopo il rilascio</td><td>Sustain CC 64 bloccato; ricollega e riavvia la scheda</td></tr>
  </tbody>
</table>

<h2 id="when-to-replace-hardware">Quando sostituire l’hardware</h2>

<p>Cambia prima il cavo: è il componente meno caro. Valuta un nuovo adattatore se:</p>

<ul>
  <li>Un adattatore Lightning OTG generico non trasmette mai MIDI su alcun dispositivo.</li>
  <li>L’hub ricarica regolarmente, ma la tastiera non compare mai in Studio MIDI.</li>
  <li>La tastiera fallisce su tre computer diversi con tre cavi dati testati e affidabili.</li>
</ul>

<p>La dimensione della tastiera non influisce sul rilevamento. Se approfitti della diagnosi per fare un upgrade, leggi <a href="https://it.jazzify.jp/blog/61-vs-88-key-midi-keyboard-jazz/">61 o 88 tasti per il pianoforte jazz</a> per confrontare l’estensione musicale indipendentemente dai collegamenti.</p>

<h2 id="browser-specific-notes-2026">Note per singolo browser (2026)</h2>

<p><strong>Safari su macOS:</strong> il Web MIDI è attivo per default sulle origini sicure. Relay privato e blocchi dei contenuti bloccano raramente il MIDI, anche se possono bloccare gli strumenti di analisi — senza alcun impatto sulla tastiera.</p>

<p><strong>Firefox:</strong> il supporto Web MIDI esiste su desktop ma resta disattivato per default in alcune versioni. Attiva <code>dom.webmidi.enabled</code> in about:config se preferisci Firefox a Chrome.</p>

<p><strong>Edge:</strong> basato su Chromium; il comportamento sui permessi è identico a Chrome.</p>

<p>Se la tua app principale è ottimizzata per Safari, fai prima il test lì prima di sospettare un bug trasversale ai browser.</p>

<h2 id="preventing-recurrence">Evitare che il problema si ripresenti</h2>

<ul>
  <li>Tieni un cavo etichettato «MIDI data» nella custodia di studio.</li>
  <li>Salva nei preferiti l’URL di pratica per evitare di finire per errore su un mirror HTTP.</li>
  <li>Dopo ogni aggiornamento di sistema, esegui il test di 30 secondi sul C centrale prima di una sessione lunga.</li>
  <li>Aggiorna il firmware tramite l’utility del produttore su computer, mai durante una sessione nel browser.</li>
</ul>

<h2 id="summary">In sintesi</h2>

<ul>
  <li>Testa la tastiera in un’app nativa prima di incolpare il browser.</li>
  <li>Usa un cavo USB dati e un adattatore Lightning/USB-C affidabile su mobile.</li>
  <li>Concedi il permesso Web MIDI in Safari o Chrome, poi ricarica la pagina.</li>
  <li>Seleziona la porta di ingresso corretta e disattiva eventuali connessioni Bluetooth concorrenti.</li>
  <li>Verifica con un accordo e il pedale di sustain prima di iniziare la tua sessione di comping jazz.</li>
</ul>

<p><a class="blog-cta" href="https://it.jazzify.jp/?utm_source=it_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_bottom" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="bottom" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Offre formule Coaching : essai gratuit + 2 premiers mois à 13 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
