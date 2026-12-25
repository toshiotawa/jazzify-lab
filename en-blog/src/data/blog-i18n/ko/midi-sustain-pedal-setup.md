---
title: "Pédale de sustain MIDI : branchement, polarité et dépannage"
slug: "midi-sustain-pedal-setup"
translationKey: "midi-sustain-pedal-setup"
description: "Configurer une pédale de sustain MIDI pour le piano jazz : polarité, CC 64, demi-pédale, connexion USB, notes bloquées et dépannage dans le navigateur."
primaryKeyword: "configuration pédale de sustain MIDI"
secondaryKeywords: ["pédale sustain clavier MIDI","pédale CC 64","inverser polarité pédale","sustain piano jazz"]
originalUrl: "https://ko.jazzify.jp/blog/midi-sustain-pedal-setup/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Matériel & config"
tags: ["configuration pédale de sustain MIDI","pédale sustain clavier MIDI","pédale CC 64","inverser polarité pédale","sustain piano jazz"]
relatedSlugs: ["learn-piano-with-midi-keyboard","midi-keyboard-piano-lessons","midi-keyboard-practice"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Une <strong>pédale de sustain MIDI bien configurée</strong> est indispensable au piano jazz : la conduite des voix legato sur un ii–V–I, la liaison des notes d’accords d’une mesure à l’autre et les introductions de ballades reposent toutes sur un contrôle précis de la pédale forte. Un mauvais réglage se traduit par des notes bloquées, une action inversée ou une absence de résonance qui hache tous vos voicings.</p>

<p>Ce guide passe en revue les pédales interrupteurs jack 6,35 mm (1/4 pouce), les pédales continues à demi-pédale, les messages MIDI CC 64, l’inversion de polarité et le dépannage dans les applications d’entraînement sur navigateur.</p>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_top" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="top" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant 2 mois" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Sommaire"><strong>Sommaire</strong><ol><li><a href="#how-digital-sustain-works">Comment fonctionne le sustain numérique</a></li><li><a href="#types-of-pedals-for-midi-keyboards">Les types de pédales pour claviers MIDI</a></li><li><a href="#connecting-the-pedal">Brancher la pédale</a></li><li><a href="#polarity-the-most-common-fix">Polarité : la solution la plus fréquente</a></li><li><a href="#cc-64-in-browser-jazz-apps">Le CC 64 dans les applications jazz sur navigateur</a></li><li><a href="#half-damper-setup">Configuration de la demi-pédale</a></li><li><a href="#troubleshooting-stuck-and-missing-notes">Dépanner les notes bloquées ou muettes</a></li><li><a href="#pedal-technique-for-jazz-comping">Technique de pédale pour le comping jazz</a></li><li><a href="#multiple-pedals-and-assignments">Pédales multiples et affectations</a></li><li><a href="#gear-pairing-tips">Conseils d’association de matériel</a></li><li><a href="#recording-and-daw-considerations">Enregistrement et utilisation dans un DAW</a></li><li><a href="#summary">En résumé</a></li></ol></nav>

<h2 id="how-digital-sustain-works">Comment fonctionne le sustain numérique</h2>

<p>Sur un piano acoustique, les étouffoirs se lèvent lorsque vous enfoncez la pédale de droite. Les claviers numériques reproduisent ce comportement grâce au message MIDI Control Change 64 (Sustain Pedal) : valeur <strong>127</strong> enfoncée, <strong>0</strong> relâchée. Certains systèmes à demi-pédale envoient des valeurs intermédiaires de 1 à 126 pour un étouffement partiel.</p>

<p>Votre logiciel ou votre cours dans le navigateur lit le CC 64 et maintient les notes jusqu’au relâchement. Si la valeur reste coincée sur 127, chaque note résonne indéfiniment : c’est le bug classique du « sustain bloqué ».</p>

<h2 id="types-of-pedals-for-midi-keyboards">Les types de pédales pour claviers MIDI</h2>

<h3>Pédale interrupteur simple (la plus courante)</h3>

<p>Interrupteur au pied à deux positions avec fiche jack 6,35 mm (1/4 pouce) TRS ou TS. Compatible avec la majorité des claviers grand public. Exemples : M-Audio SP-2, série Roland DP ou pédales style piano génériques. Abordable (20–40 $) et tout à fait adaptée au comping jazz.</p>

<h3>Pédale continue / demi-pédale</h3>

<p>Envoie des valeurs CC variables selon l’enfoncement. Présente avec la Yamaha FC3A, les ensembles Roland RPU-3 et les pianos numériques haut de gamme. Appréciable sur les ballades jazz d’inspiration classique ; facultative pour jouer en combo.</p>

<h3>Pédaliers USB MIDI</h3>

<p>Périphériques USB séparés envoyant des messages CC sur des interrupteurs assignables. Surdimensionnés pour un simple besoin de sustain, sauf si vous affectez d’autres commandes (changement de son, etc.).</p>

<h2 id="connecting-the-pedal">Brancher la pédale</h2>

<ol>
  <li>Repérez la prise <strong>Damper</strong> ou <strong>Sustain</strong> à l’arrière du clavier — souvent marquée « DMPR » ou d’un pictogramme de pédale de piano.</li>
  <li>Enfoncez fermement le jack 6,35 mm avant d’allumer le clavier (l’ordre importe rarement, mais une prise bien insérée évite les faux contacts).</li>
  <li>Allumez le clavier et reliez-le en USB à votre ordinateur ou tablette.</li>
  <li>Ouvrez votre application d’entraînement et autorisez l’accès MIDI.</li>
  <li>Actionnez et relâchez la pédale en vérifiant l’indicateur de sustain ou en écoutant la tenue d’un Cmaj7 (C–E–G–B).</li>
</ol>

<p>Les pianos numériques avec sons intégrés tiennent parfois les notes en interne même sans USB : testez d’abord au casque afin d’isoler le matériel d’un éventuel souci navigateur.</p>

<h2 id="polarity-the-most-common-fix">Polarité : la solution la plus fréquente</h2>

<p>Une pédale est soit <strong>normalement ouverte (NO)</strong>, soit <strong>normalement fermée (NC)</strong>. Si les notes résonnent quand vous relâchez la pédale et se coupent quand vous appuyez dessus, la polarité est inversée par rapport à ce qu’attend votre clavier.</p>

<p>Solutions :</p>

<ul>
  <li>Basculez l’interrupteur physique de polarité sous ou sur la pédale (présent sur de nombreux modèles).</li>
  <li>Activez « invert sustain » dans le logiciel éditeur du clavier (applications Arturia, Native Instruments, Roland).</li>
  <li>Essayez une autre pédale reconnue comme compatible avec votre marque — Yamaha attend souvent du NC, tandis que certains modèles M-Audio sont livrés en NO.</li>
</ul>

<p>Une fois la polarité corrigée, jouez une progression Dm7–G7–Cmaj7 : enfoncez la pédale sur le temps 1 de Dm7, puis relâchez sur le temps 1 de Cmaj7. Chaque harmonie doit s’enchaîner sans baver indûment sur la mesure suivante.</p>

<h2 id="cc-64-in-browser-jazz-apps">Le CC 64 dans les applications jazz sur navigateur</h2>

<p>Web MIDI transmet les messages de sustain en parallèle des notes. Si la pédale fonctionne dans une application piano autonome mais pas dans Chrome :</p>

<ul>
  <li>Rechargez l’onglet du cours après avoir branché la pédale.</li>
  <li>Vérifiez que le module du cours gère bien le sustain (certains modes de formation auditive l’ignorent).</li>
  <li>Assurez-vous qu’aucun filtre MIDI ne supprime les messages Control Change.</li>
</ul>

<p>Pour la compatibilité entre navigateurs, consultez <a href="https://ko.jazzify.jp/blog/web-midi-browser-support-piano/">compatibilité Web MIDI des navigateurs pour le piano</a>.</p>

<h2 id="half-damper-setup">Configuration de la demi-pédale</h2>

<p>Branchez la pédale sur la prise dédiée à la demi-pédale — pas sur une entrée séparée « FC » ou « Assignable », sauf mention contraire du manuel. Sur les claviers Yamaha, les interrupteurs simples FC4/FC5 vont sur la prise sustain ; la pédale continue FC3A utilise la même prise avec une gestion logicielle différente.</p>

<p>Testez l’enfoncement partiel : appuyez légèrement à mi-course sur un Gmaj7 et écoutez si la résonance augmente subtilement. Si l’effet reste tout-ou-rien, vous êtes en mode interrupteur — parfaitement suffisant pour du comping à la Wynton Kelly.</p>

<h2 id="troubleshooting-stuck-and-missing-notes">Dépanner les notes bloquées ou muettes</h2>

<h3>Toutes les notes résonnent sans fin après un seul appui</h3>

<p>Le CC 64 est bloqué à 127. Relâchez complètement la pédale. Rechargez l’onglet du navigateur pour envoyer un all-notes-off. Vérifiez la polarité. Remplacez la pédale si l’interrupteur mécanique ne s’ouvre plus.</p>

<h3>La pédale n’a aucun effet</h3>

<p>Mauvaise prise — essayez l’autre entrée pédale. Vérifiez que la fiche est bien TS mono si la prise attend du mono (une fiche TRS dans une prise mono peut parfois échouer). Testez la pédale sur un autre clavier pour écarter une panne matérielle.</p>

<h3>Sustain intermittent</h3>

<p>Câble usé ou fiche lâche. Remplacez le câble ou l’unité complète. Les pédales de cours dont le boîtier est fissuré cèdent souvent au niveau de la charnière.</p>

<h3>Le sustain fonctionne en local mais pas en USB MIDI</h3>

<p>Certains claviers d’entrée de gamme désactivent la transmission USB de la pédale tant qu’un réglage n’est pas activé — cherchez « USB MIDI pedal » ou « Local Control » dans le manuel. Mettez le firmware à jour si disponible.</p>

<h2 id="pedal-technique-for-jazz-comping">Technique de pédale pour le comping jazz</h2>

<p>Le sustain ne doit pas rester constamment enfoncé. Voici les approches courantes :</p>

<ul>
  <li><strong>Ballades :</strong> changements de pédale longs par harmonie, synchronisés avec la note de basse ou le changement d’accord.</li>
  <li><strong>Swing medium :</strong> appuis plus brefs ; nettoyez la pédale entre le ii et le V pour éviter des extensions de dominante boueuses.</li>
  <li><strong>Tempos rapides :</strong> très peu de pédale ; privilégiez le legato aux doigts pour les thèmes bebop.</li>
</ul>

<p>Exercez-vous sur un blues en B♭ : F7–B♭7–E♭7–E♭7 | B♭7–B♭7–F7–F7. Gardez la pédale sur chaque phrase de deux mesures, puis relâchez brièvement au turnaround avant la grille suivante.</p>

<h2 id="multiple-pedals-and-assignments">Pédales multiples et affectations</h2>

<p>La pédale douce (una corda, CC 67) et la pédale sostenuto (CC 66) apparaissent sur les pédaliers triples. Les pianistes jazz les emploient ponctuellement pour varier les couleurs en piano solo. Pour travailler des cours en ligne, la pédale forte couvre 95 % du répertoire.</p>

<p>Ne branchez pas une pédale d’expression (volume) dans la prise sustain : des messages CC erratiques perturbent les moteurs d’évaluation des cours.</p>

<h2 id="gear-pairing-tips">Conseils d’association de matériel</h2>

<p>Associez la pédale à la marque du clavier lorsque c’est possible : Roland avec Roland, interrupteurs compatibles Yamaha avec Yamaha. Les pédales universelles fonctionnent mais exigent parfois de basculer la polarité.</p>

<p>Si votre contrôleur MIDI n’a pas d’entrée pédale, certains rares modèles acceptent des interrupteurs au pied via accessoires USB. Passer à un clavier doté d’une entrée sustain dédiée revient généralement moins cher que des bricolages complexes.</p>

<p>Pour une vision globale de l’installation : <a href="https://ko.jazzify.jp/blog/connect-midi-keyboard-windows/">connecter un clavier MIDI à Windows</a> et <a href="https://ko.jazzify.jp/blog/midi-keyboard-vs-digital-piano-jazz/">clavier MIDI ou piano numérique</a>.</p>

<h2 id="recording-and-daw-considerations">Enregistrement et utilisation dans un DAW</h2>

<p>Lorsque vous enregistrez du MIDI dans un DAW pour l’éditer ensuite, capturez le sustain sur une piste d’automation CC 64 distincte. Beaucoup de pianistes découvrent après coup que les données de pédale étaient filtrées à l’entrée de la piste : les notes paraissent justes dans le piano roll, mais la lecture sonne staccato. Activez explicitement l’enregistrement des messages Control Change dans Logic, Reaper ou Ableton Live avant de capter vos exercices de comping.</p>

<p>Même dans le navigateur sans DAW, le sustain influence la façon dont les applications évaluent la conduite des voix legato. Intégrez ce contrôle au rituel de démarrage de chaque séance, au même titre que le test de vélocité sur le C central.</p>

<h2 id="summary">En résumé</h2>

<ul>
  <li>Le sustain envoie le message MIDI CC 64 : 127 enfoncé, 0 relâché.</li>
  <li>Inversez la polarité si les notes résonnent quand la pédale est relevée.</li>
  <li>Utilisez la prise Damper/Sustain, jamais une entrée volume ou expression.</li>
  <li>Rechargez l’onglet du navigateur et vérifiez Web MIDI si la pédale ne répond que dans les applis natives.</li>
  <li>La demi-pédale est facultative pour le jazz ; une pédale interrupteur suffit pour la plupart des séances.</li>
  <li>Changez la pédale au rythme harmonique plutôt que de la tenir en continu sur des grilles rapides.</li>
</ul>

<p><a class="blog-cta" href="https://ko.jazzify.jp/?utm_source=ko_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_bottom" aria-label="Essayez Jazzify gratuitement — sachez quoi travailler sur votre instrument" data-blog-cta="bottom" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sachez quoi travailler sur votre instrument avec Jazzify — Offre Coaching : essai gratuit + 2 premiers mois à 13 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
