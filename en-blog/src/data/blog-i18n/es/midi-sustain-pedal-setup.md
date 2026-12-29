---
title: "Configuración del pedal de sustain MIDI: conexión y solución de problemas"
slug: "midi-sustain-pedal-setup"
translationKey: "midi-sustain-pedal-setup"
description: "Configuración del pedal de sustain MIDI para piano de jazz: polaridad, CC 64, medio pedal, conexión USB, notas colgadas y solución de problemas en navegador."
primaryKeyword: "configuración pedal sustain MIDI"
secondaryKeywords: ["pedal sustain teclado MIDI","pedal CC 64","polaridad invertida pedal","sustain piano jazz"]
originalUrl: "https://es.jazzify.jp/blog/midi-sustain-pedal-setup/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Equipo y configuración"
tags: ["configuración pedal sustain MIDI","pedal sustain teclado MIDI","pedal CC 64","polaridad invertida pedal","sustain piano jazz"]
relatedSlugs: ["learn-piano-with-midi-keyboard","midi-keyboard-piano-lessons","midi-keyboard-practice"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Una buena <strong>configuración del pedal de sustain MIDI</strong> es esencial para el piano de jazz: la conducción de voces legato en un ii–V–I, enlazar notas del acorde entre compases y dar forma a las introducciones de baladas dependen de un control limpio del damper. Cuando el pedal falla aparecen notas colgadas, comportamiento invertido o ausencia total de sustain que hace que cada voicing suene cortado.</p>

<p>Esta guía cubre pedales de interruptor de 1/4 de pulgada, pedales continuos de medio pedal, mensajes MIDI CC 64, ajustes de polaridad y solución de problemas en apps de práctica desde navegador.</p>

<p><a class="blog-cta" href="https://es.jazzify.jp/?utm_source=es_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_top" aria-label="Prueba Jazzify gratis — sabe qué practicar en tu instrumento" data-blog-cta="top" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sabe qué practicar en tu instrumento con Jazzify — Plan Coaching: prueba gratuita de 7 días, luego 4,99 $/mes durante el primer mes" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Índice"><strong>Índice</strong><ol><li><a href="#how-digital-sustain-works">Cómo funciona el sustain digital</a></li><li><a href="#types-of-pedals-for-midi-keyboards">Tipos de pedales para teclados MIDI</a></li><li><a href="#connecting-the-pedal">Cómo conectar el pedal</a></li><li><a href="#polarity-the-most-common-fix">Polaridad: la solución más habitual</a></li><li><a href="#cc-64-in-browser-jazz-apps">CC 64 en apps de jazz en navegador</a></li><li><a href="#half-damper-setup">Configuración de medio pedal</a></li><li><a href="#troubleshooting-stuck-and-missing-notes">Solución de notas colgadas y ausentes</a></li><li><a href="#pedal-technique-for-jazz-comping">Técnica de pedal para el comping de jazz</a></li><li><a href="#multiple-pedals-and-assignments">Múltiples pedales y asignaciones</a></li><li><a href="#gear-pairing-tips">Consejos para combinar equipo</a></li><li><a href="#recording-and-daw-considerations">Consideraciones de grabación y DAW</a></li><li><a href="#summary">Resumen</a></li></ol></nav>

<h2 id="how-digital-sustain-works">Cómo funciona el sustain digital</h2>

<p>En un piano acústico, los apagadores se levantan de las cuerdas al pisar el pedal derecho. Los teclados digitales imitan este mecanismo enviando el Control Change MIDI 64 (Sustain Pedal): valor <strong>127</strong> al pisar y <strong>0</strong> al soltar. Algunos sistemas de medio pedal envían valores intermedios entre 1 y 126 para un apagado parcial.</p>

<p>Tu software o lección en navegador lee el CC 64 y mantiene las notas hasta que sueltas el pedal. Si el mensaje se queda clavado en 127, todas las notas siguen sonando indefinidamente: el clásico fallo de «sustain bloqueado».</p>

<h2 id="types-of-pedals-for-midi-keyboards">Tipos de pedales para teclados MIDI</h2>

<h3>Pedal de interruptor simple (el más común)</h3>

<p>Interruptor de pie de dos posiciones con conector TRS o TS de 1/4 de pulgada. Compatible con la mayoría de los teclados domésticos. Ejemplos: M-Audio SP-2, serie Roland DP y pedales genéricos estilo piano. Económicos (20–40 $) y suficientes para hacer comping de jazz.</p>

<h3>Pedal continuo / medio pedal</h3>

<p>Envía valores CC variables según la profundidad de pisada. Presente en el Yamaha FC3A, configuraciones Roland RPU-3 y pianos digitales de gama alta. Útil para baladas de jazz con influencia clásica; opcional para tocar en combo.</p>

<h3>Pedaleras MIDI por USB</h3>

<p>Dispositivos USB independientes que envían CC mediante interruptores asignables. Excesivo si solo necesitas damper, salvo que quieras mapear funciones adicionales como cambio de patch.</p>

<h2 id="connecting-the-pedal">Cómo conectar el pedal</h2>

<ol>
  <li>Localiza la entrada <strong>Damper</strong> o <strong>Sustain</strong> en el panel trasero del teclado; suele venir etiquetada como «DMPR» o con el icono de un pedal de piano.</li>
  <li>Inserta firmemente el conector de 1/4 de pulgada antes de encender el equipo (el orden rara vez importa, pero un conector bien asentado evita falsos contactos).</li>
  <li>Enciende el teclado y conecta el USB al ordenador o tableta.</li>
  <li>Abre tu app de práctica y concede acceso MIDI.</li>
  <li>Pisa y suelta el pedal mientras observas el indicador de sustain o escuchas si se mantiene la resonancia de un Cmaj7 (C–E–G–B).</li>
</ol>

<p>Los pianos digitales con sonido integrado pueden sostener internamente incluso sin USB: prueba primero con auriculares para distinguir fallos de hardware de problemas del navegador.</p>

<h2 id="polarity-the-most-common-fix">Polaridad: la solución más habitual</h2>

<p>Los pedales son <strong>normalmente abiertos (NO)</strong> o <strong>normalmente cerrados (NC)</strong>. Si las notas se sostienen con el pedal suelto y se cortan al pisarlo, la polaridad está invertida respecto a lo que espera tu teclado.</p>

<p>Soluciones:</p>

<ul>
  <li>Cambia el interruptor físico de polaridad en la carcasa del pedal (muchos modelos incluyen uno).</li>
  <li>Activa «invert sustain» en el software editor del teclado (apps de Arturia, Native Instruments o Roland).</li>
  <li>Prueba otro pedal compatible con tu marca: Yamaha suele requerir NC y algunas unidades M-Audio vienen como NO.</li>
</ul>

<p>Tras corregir la polaridad, toca una progresión Dm7–G7–Cmaj7: pisa el pedal en el tiempo 1 de Dm7 y suelta en el tiempo 1 de Cmaj7. Cada armonía debe enlazarse sin invadir indebidamente el compás siguiente.</p>

<h2 id="cc-64-in-browser-jazz-apps">CC 64 en apps de jazz en navegador</h2>

<p>Web MIDI transmite los mensajes de sustain junto con los datos de notas. Si el pedal funciona en una app independiente pero no en Chrome:</p>

<ul>
  <li>Recarga la pestaña de la lección después de conectar el pedal.</li>
  <li>Confirma que la lección soporte sustain (algunos modos de entrenamiento auditivo ignoran el pedal).</li>
  <li>Comprueba que ningún filtro MIDI esté eliminando mensajes de Control Change.</li>
</ul>

<p>Para verificar la compatibilidad entre navegadores, consulta <a href="https://es.jazzify.jp/blog/web-midi-browser-support-piano/">soporte de Web MIDI en navegadores para piano</a>.</p>

<h2 id="half-damper-setup">Configuración de medio pedal</h2>

<p>Conecta el pedal a la entrada específica marcada para medio pedal, no al puerto «FC» o «Assignable» salvo que el manual lo indique. En teclados Yamaha, el interruptor simple FC4/FC5 va a la toma de sustain; el pedal continuo FC3A usa esa misma entrada con un tratamiento de firmware distinto.</p>

<p>Prueba a pisar parcialmente: mantén el pedal a mitad de recorrido sobre un Gmaj7 y escucha si aumenta ligeramente la resonancia. Si la respuesta es todo o nada, solo dispones de modo interruptor, algo perfectamente válido para el comping al estilo Wynton Kelly.</p>

<h2 id="troubleshooting-stuck-and-missing-notes">Solución de notas colgadas y ausentes</h2>

<h3>Todas las notas se sostienen sin parar tras pisar una vez</h3>

<p>CC 64 se ha quedado en 127. Suelta el pedal por completo. Recarga la pestaña del navegador para enviar «all notes off». Revisa la polaridad. Sustituye el pedal si el interruptor falla y ya no abre el circuito.</p>

<h3>El pedal no hace nada</h3>

<p>Entrada incorrecta: prueba el otro jack de pedal. Comprueba si la entrada exige conector TS mono (a veces un TRS falla en una toma mono). Prueba el pedal en otro teclado para descartar un interruptor dañado.</p>

<h3>Sustain intermitente</h3>

<p>Cable desgastado o conector flojo. Sustituye el cable o el pedal completo. Los pedales de aula con carcasas agrietadas suelen romperse en la bisagra.</p>

<h3>Funciona en local pero no por USB MIDI</h3>

<p>Algunos teclados económicos desactivan el envío del pedal por USB salvo que actives un ajuste: busca en el manual «USB MIDI pedal» o «Local Control». Actualiza el firmware si hay versión nueva.</p>

<h2 id="pedal-technique-for-jazz-comping">Técnica de pedal para el comping de jazz</h2>

<p>El sustain no debe estar «siempre pisado». Enfoques habituales:</p>

<ul>
  <li><strong>Baladas:</strong> cambios largos de pedal por cada armonía, sincronizados con el bajo o el cambio de acorde.</li>
  <li><strong>Swing medio:</strong> toques de pedal más cortos; limpia entre el ii y el V para evitar extensiones dominantes emborronadas.</li>
  <li><strong>Temas rápidos:</strong> pedal mínimo; apóyate en el legato de los dedos para las melodías bebop.</li>
</ul>

<p>Practica con un blues en B♭: F7–B♭7–E♭7–E♭7 | B♭7–B♭7–F7–F7. Usa el pedal a lo largo de cada frase de dos compases y suelta brevemente en el turnaround hacia el siguiente chorus.</p>

<h2 id="multiple-pedals-and-assignments">Múltiples pedales y asignaciones</h2>

<p>El pedal suave (una corda, CC 67) y el sostenuto (CC 66) aparecen en pedaleras de tres pedales. Los pianistas de jazz los usan ocasionalmente para añadir color en actuaciones solistas. Para practicar con lecciones online, el damper cubre el 95 % del repertorio.</p>

<p>No conectes un pedal de expresión (volumen) en la entrada de sustain: sus mensajes CC erráticos confunden a los sistemas de puntuación de las lecciones.</p>

<h2 id="gear-pairing-tips">Consejos para combinar equipo</h2>

<p>Siempre que sea posible, combina el pedal con la misma marca del teclado: Roland con Roland, e interruptores compatibles con Yamaha para teclados Yamaha. Los pedales universales sirven, aunque pueden requerir ajustar la polaridad.</p>

<p>Si usas un controlador MIDI sin entrada de pedal, algunos modelos admiten interruptores de pie asignables mediante accesorios USB, aunque es raro en gamas de entrada. Pasar a un teclado con entrada damper dedicada suele ser más barato que buscar soluciones rebuscadas.</p>

<p>Más contexto de configuración: <a href="https://es.jazzify.jp/blog/connect-midi-keyboard-windows/">conectar un teclado MIDI a Windows</a> y <a href="https://es.jazzify.jp/blog/midi-keyboard-vs-digital-piano-jazz/">teclado MIDI vs. piano digital</a>.</p>

<h2 id="recording-and-daw-considerations">Consideraciones de grabación y DAW</h2>

<p>Cuando grabes MIDI en un DAW para editarlo después, captura el sustain en un carril separado de CC 64. Muchos pianistas descubren tras grabar que los datos de pedal estaban desactivados en el filtro de entrada de la pista: las notas se ven bien en el piano roll, pero la reproducción suena staccato. Activa expresamente la grabación de Control Change en Logic, Reaper o Ableton Live antes de grabar tus ejercicios de comping.</p>

<p>Para practicar solo en navegador sin DAW, el sustain sigue influyendo en cómo las apps valoran la conducción de voces legato. Trata la comprobación del pedal como parte de tu rutina de arranque junto con la prueba de velocidad en el C central.</p>

<h2 id="summary">Resumen</h2>

<ul>
  <li>El sustain envía MIDI CC 64: 127 al pisar, 0 al soltar.</li>
  <li>Invierte la polaridad si las notas resuenan cuando el pedal está suelto.</li>
  <li>Usa la entrada de damper, no las de volumen o expresión.</li>
  <li>Recarga la pestaña del navegador y revisa Web MIDI si el pedal solo funciona en apps nativas.</li>
  <li>El medio pedal es opcional en jazz; los pedales de interruptor bastan para la mayor parte del estudio.</li>
  <li>Practica los cambios de pedal siguiendo el ritmo armónico, no de forma continua en cambios rápidos.</li>
</ul>

<p><a class="blog-cta" href="https://es.jazzify.jp/?utm_source=es_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-sustain-pedal-setup_bottom" aria-label="Prueba Jazzify gratis — sabe qué practicar en tu instrumento" data-blog-cta="bottom" data-article-slug="midi-sustain-pedal-setup" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sabe qué practicar en tu instrumento con Jazzify — Campaña del plan Coaching: prueba gratuita + primer mes por 4,99 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
