---
title: "Pedale sustain MIDI: collegamento, polarità e risoluzione dei problemi"
slug: "midi-sustain-pedal-setup"
translationKey: "midi-sustain-pedal-setup"
description: "Configura un pedale sustain MIDI per il pianoforte jazz: polarità, CC 64, mezzo pedale, collegamento USB, note bloccate e risoluzione dei problemi nel browser."
primaryKeyword: "configurazione pedale sustain MIDI"
secondaryKeywords: ["pedale sustain tastiera MIDI","pedale CC 64","invertire polarità pedale","sustain pianoforte jazz"]
originalUrl: "https://it.jazzify.jp/blog/midi-sustain-pedal-setup/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Strumentazione & setup"
tags: ["configurazione pedale sustain MIDI","pedale sustain tastiera MIDI","pedale CC 64","invertire polarità pedale","sustain pianoforte jazz"]
relatedSlugs: ["learn-piano-with-midi-keyboard","midi-keyboard-piano-lessons","midi-keyboard-practice"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Un <strong>pedale sustain MIDI configurato bene</strong> è indispensabile per il pianoforte jazz: la condotta delle parti legato su un ii–V–I, il collegamento delle note dell’accordo da una battuta all’altra e le introduzioni delle ballad dipendono tutte da un controllo preciso del pedale di risonanza. Un’impostazione errata provoca note bloccate, azione invertita o assenza di risonanza che spezzetta ogni voicing.</p>

<p>Questa guida esamina i pedali interruttori con jack da 6,35 mm (1/4 di pollice), i pedali continui con mezzo pedale, i messaggi MIDI CC 64, l’inversione di polarità e la risoluzione dei problemi nelle app di pratica da browser.</p>

<p><a class="blog-cta" href="https://it.jazzify.jp/?utm_source=it_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_top" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="top" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant 2 mois" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Indice"><strong>Indice</strong><ol><li><a href="#how-digital-sustain-works">Come funziona il sustain digitale</a></li><li><a href="#types-of-pedals-for-midi-keyboards">I tipi di pedali per tastiere MIDI</a></li><li><a href="#connecting-the-pedal">Collegare il pedale</a></li><li><a href="#polarity-the-most-common-fix">Polarità: la soluzione più frequente</a></li><li><a href="#cc-64-in-browser-jazz-apps">Il CC 64 nelle app jazz da browser</a></li><li><a href="#half-damper-setup">Configurazione del mezzo pedale</a></li><li><a href="#troubleshooting-stuck-and-missing-notes">Risolvere note bloccate o mute</a></li><li><a href="#pedal-technique-for-jazz-comping">Tecnica del pedale per il comping jazz</a></li><li><a href="#multiple-pedals-and-assignments">Pedali multipli e assegnazioni</a></li><li><a href="#gear-pairing-tips">Consigli per l’abbinamento dell’attrezzatura</a></li><li><a href="#recording-and-daw-considerations">Registrazione e uso in una DAW</a></li><li><a href="#summary">In sintesi</a></li></ol></nav>

<h2 id="how-digital-sustain-works">Come funziona il sustain digitale</h2>

<p>Su un pianoforte acustico gli smorzatori si sollevano quando premi il pedale di destra. Le tastiere digitali riproducono questo comportamento con il messaggio MIDI Control Change 64 (Sustain Pedal): valore <strong>127</strong> quando è premuto, <strong>0</strong> quando è rilasciato. Alcuni sistemi con mezzo pedale inviano valori intermedi da 1 a 126 per uno smorzamento parziale.</p>

<p>Il tuo software o la lezione nel browser legge il CC 64 e mantiene le note fino al rilascio. Se il valore resta bloccato su 127, ogni nota continua a risuonare all’infinito: è il classico problema del «sustain bloccato».</p>

<h2 id="types-of-pedals-for-midi-keyboards">I tipi di pedali per tastiere MIDI</h2>

<h3>Pedale interruttore semplice (il più diffuso)</h3>

<p>Interruttore a pedale a due posizioni con connettore jack 6,35 mm (1/4 di pollice) TRS o TS. Compatibile con la maggior parte delle tastiere consumer. Esempi: M-Audio SP-2, serie Roland DP o pedali generici stile pianoforte. Economico (20–40 $) e perfettamente adatto al comping jazz.</p>

<h3>Pedale continuo / mezzo pedale</h3>

<p>Invia valori CC variabili in base alla pressione. Presente con Yamaha FC3A, le pedaliere Roland RPU-3 e i pianoforti digitali di fascia alta. Apprezzabile nelle ballad jazz di impronta classica; facoltativo per suonare in combo.</p>

<h3>Pedaliere USB MIDI</h3>

<p>Periferiche USB separate che inviano messaggi CC tramite interruttori assegnabili. Sovradimensionate se ti serve solo il sustain, a meno che tu non voglia assegnare altri comandi (cambio suono, ecc.).</p>

<h2 id="connecting-the-pedal">Collegare il pedale</h2>

<ol>
  <li>Individua la presa <strong>Damper</strong> o <strong>Sustain</strong> sul retro della tastiera, spesso indicata con «DMPR» o l’icona di un pedale da pianoforte.</li>
  <li>Inserisci saldamente il jack da 6,35 mm prima di accendere la tastiera (l’ordine conta raramente, ma una spina ben inserita evita falsi contatti).</li>
  <li>Accendi la tastiera e collegala via USB al computer o al tablet.</li>
  <li>Apri la tua app di pratica e consenti l’accesso MIDI.</li>
  <li>Premi e rilascia il pedale osservando l’indicatore del sustain o ascoltando la tenuta di un Cmaj7 (C–E–G–B).</li>
</ol>

<p>I pianoforti digitali con suoni integrati a volte sostengono le note internamente anche senza USB: fai prima una prova in cuffia per distinguere un problema hardware da un eventuale intoppo del browser.</p>

<h2 id="polarity-the-most-common-fix">Polarità: la soluzione più frequente</h2>

<p>Un pedale può essere <strong>normalmente aperto (NO)</strong> o <strong>normalmente chiuso (NC)</strong>. Se le note risuonano quando rilasci il pedale e si interrompono quando lo premi, la polarità è invertita rispetto a ciò che si aspetta la tastiera.</p>

<p>Soluzioni:</p>

<ul>
  <li>Sposta il selettore fisico di polarità sotto o sul lato del pedale (presente su molti modelli).</li>
  <li>Attiva «invert sustain» nel software editor della tastiera (app Arturia, Native Instruments, Roland).</li>
  <li>Prova un altro pedale noto per essere compatibile con il tuo marchio: Yamaha spesso richiede NC, mentre alcuni modelli M-Audio escono di fabbrica in NO.</li>
</ul>

<p>Una volta corretta la polarità, suona una progressione Dm7–G7–Cmaj7: premi il pedale sul battito 1 di Dm7, poi rilascialo sul battito 1 di Cmaj7. Ogni armonia deve legarsi senza impastare la battuta successiva.</p>

<h2 id="cc-64-in-browser-jazz-apps">Il CC 64 nelle app jazz da browser</h2>

<p>Web MIDI trasmette i messaggi di sustain insieme alle note. Se il pedale funziona in un’app di pianoforte autonoma ma non in Chrome:</p>

<ul>
  <li>Ricarica la scheda della lezione dopo aver collegato il pedale.</li>
  <li>Controlla che il modulo della lezione supporti il sustain (alcune modalità di ear training lo ignorano).</li>
  <li>Assicurati che nessun filtro MIDI stia bloccando i messaggi Control Change.</li>
</ul>

<p>Per la compatibilità tra i browser, consulta <a href="https://it.jazzify.jp/blog/web-midi-browser-support-piano/">compatibilità Web MIDI dei browser per il pianoforte</a>.</p>

<h2 id="half-damper-setup">Configurazione del mezzo pedale</h2>

<p>Collega il pedale alla presa dedicata al mezzo pedale — non a un ingresso separato «FC» o «Assignable», salvo diversa indicazione del manuale. Sulle tastiere Yamaha, gli interruttori semplici FC4/FC5 vanno nella presa sustain; il pedale continuo FC3A usa la stessa presa con una gestione software diversa.</p>

<p>Prova la pressione parziale: premi leggermente a metà corsa su un Gmaj7 e ascolta se la risonanza aumenta in modo graduale. Se l’effetto resta tutto-o-niente, sei in modalità interruttore — più che sufficiente per un comping alla Wynton Kelly.</p>

<h2 id="troubleshooting-stuck-and-missing-notes">Risolvere note bloccate o mute</h2>

<h3>Tutte le note risuonano all’infinito dopo una sola pressione</h3>

<p>Il CC 64 è bloccato su 127. Rilascia del tutto il pedale. Ricarica la scheda del browser per inviare un comando all-notes-off. Controlla la polarità. Sostituisci il pedale se l’interruttore meccanico non si riapre più.</p>

<h3>Il pedale non ha alcun effetto</h3>

<p>Presa sbagliata: prova l’altro ingresso pedale. Controlla che il connettore sia TS mono se la presa richiede il mono (una spina TRS in una presa mono può talvolta non funzionare). Testa il pedale su un’altra tastiera per escludere un guasto hardware.</p>

<h3>Sustain intermittente</h3>

<p>Cavo usurato o connettore allentato. Sostituisci il cavo o l’intera unità. I pedali economici con scocca incrinata cedono spesso all’altezza della cerniera.</p>

<h3>Il sustain funziona in locale ma non via USB MIDI</h3>

<p>Alcune tastiere entry-level disattivano l’invio USB del pedale finché non viene abilitata un’impostazione apposita: cerca «USB MIDI pedal» o «Local Control» nel manuale. Aggiorna il firmware se disponibile.</p>

<h2 id="pedal-technique-for-jazz-comping">Tecnica del pedale per il comping jazz</h2>

<p>Il sustain non dovrebbe restare sempre premuto. Ecco gli approcci più comuni:</p>

<ul>
  <li><strong>Ballad:</strong> cambi di pedale lunghi per ogni armonia, sincronizzati con la nota di basso o con il cambio d’accordo.</li>
  <li><strong>Medium swing:</strong> pressioni più brevi; pulisci il pedale tra il ii e il V per evitare estensioni di dominante fangose.</li>
  <li><strong>Tempi veloci:</strong> pochissimo pedale; privilegia il legato di dita per i temi bebop.</li>
</ul>

<p>Esercitati su un blues in B♭: F7–B♭7–E♭7–E♭7 | B♭7–B♭7–F7–F7. Tieni il pedale su ogni frase di due battute, poi rilascia brevemente sul turnaround prima del giro successivo.</p>

<h2 id="multiple-pedals-and-assignments">Pedali multipli e assegnazioni</h2>

<p>Il pedale una corda (CC 67) e il pedale sostenuto (CC 66) si trovano sulle pedaliere triple. I pianisti jazz li usano saltuariamente per variare i colori nel piano solo. Per seguire lezioni online, il pedale sustain copre il 95% del repertorio.</p>

<p>Non collegare un pedale di espressione (volume) nella presa sustain: messaggi CC irregolari confondono i motori di valutazione delle lezioni.</p>

<h2 id="gear-pairing-tips">Consigli per l’abbinamento dell’attrezzatura</h2>

<p>Quando possibile abbina il pedale alla marca della tastiera: Roland con Roland, interruttori compatibili Yamaha con Yamaha. I pedali universali funzionano, ma spesso richiedono di invertire la polarità.</p>

<p>Se il tuo controller MIDI non dispone di un ingresso pedale, rari modelli accettano interruttori a pedale via accessori USB. Passare a una tastiera con ingresso sustain dedicato di solito costa meno di soluzioni di ripiego complesse.</p>

<p>Per una panoramica completa della configurazione: <a href="https://it.jazzify.jp/blog/connect-midi-keyboard-windows/">collegare una tastiera MIDI a Windows</a> e <a href="https://it.jazzify.jp/blog/midi-keyboard-vs-digital-piano-jazz/">tastiera MIDI o pianoforte digitale</a>.</p>

<h2 id="recording-and-daw-considerations">Registrazione e uso in una DAW</h2>

<p>Quando registri MIDI in una DAW per modificarlo in seguito, registra il sustain su una traccia di automazione CC 64 separata. Molti pianisti scoprono solo dopo che i dati del pedale erano filtrati in ingresso: le note sembrano giuste nel piano roll, ma la riproduzione suona staccata. Attiva esplicitamente la registrazione dei messaggi Control Change in Logic, Reaper o Ableton Live prima di registrare i tuoi esercizi di comping.</p>

<p>Anche nel browser senza DAW, il sustain influisce sul modo in cui le app valutano la condotta delle parti legato. Inserisci questo controllo nella routine iniziale di ogni sessione, proprio come il test di velocity sul C centrale.</p>

<h2 id="summary">In sintesi</h2>

<ul>
  <li>Il sustain invia il messaggio MIDI CC 64: 127 premuto, 0 rilasciato.</li>
  <li>Inverti la polarità se le note risuonano quando il pedale è alzato.</li>
  <li>Usa sempre la presa Damper/Sustain, mai un ingresso volume o espressione.</li>
  <li>Ricarica la scheda del browser e controlla Web MIDI se il pedale risponde solo nelle app native.</li>
  <li>Il mezzo pedale è facoltativo per il jazz; un pedale interruttore basta per la maggior parte delle sessioni.</li>
  <li>Cambia il pedale seguendo il ritmo armonico invece di tenerlo sempre premuto sulle progressioni veloci.</li>
</ul>

<p><a class="blog-cta" href="https://it.jazzify.jp/?utm_source=it_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_bottom" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="bottom" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Offre Coaching : essai gratuit + 2 premiers mois à 13 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
