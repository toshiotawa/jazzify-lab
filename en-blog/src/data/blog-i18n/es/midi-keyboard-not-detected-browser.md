---
title: "¿El navegador no detecta tu teclado MIDI? Lista de comprobación paso a paso"
slug: "midi-keyboard-not-detected-browser"
translationKey: "midi-keyboard-not-detected-browser"
description: "Soluciona que el navegador no detecte tu teclado MIDI: permisos Web MIDI, cables USB, controladores class-compliant, Safari frente a Chrome y pasos de verificación para practicar jazz."
primaryKeyword: "teclado MIDI no detectado navegador"
secondaryKeywords: ["Web MIDI no funciona","teclado MIDI Safari","piano navegador no responde","solución de problemas MIDI"]
originalUrl: "https://es.jazzify.jp/blog/midi-keyboard-not-detected-browser/"
author: "Toshio Nagayoshi"
publishedAt: "2026-07-15"
updatedAt: "2026-07-15"
category: "gear-setup"
categoryLabel: "Equipo y configuración"
tags: ["teclado MIDI no detectado navegador","Web MIDI no funciona","teclado MIDI Safari","piano navegador no responde","solución de problemas MIDI"]
relatedSlugs: ["49-vs-61-key-midi-keyboard-jazz","61-vs-88-key-midi-keyboard-jazz","reduce-midi-latency-piano"]
ogImage: "https://en.jazzify.jp/newLP/hero-poster.webp"
---

<p>Cuando <strong>el navegador no detecta tu teclado MIDI</strong>, el problema rara vez es que «el sitio web esté roto». Casi siempre se trata de un cable USB solo de carga, un permiso de Web MIDI denegado o un teclado configurado en el puerto MIDI equivocado que bloquea la señal antes de que JavaScript reciba la nota 60. En la práctica de jazz el fallo salta a la vista: pulsas C–E–G–B para un Cmaj7 y no suena nada mientras el metrónomo sigue marcando el swing.</p>

<p>Repasa esta lista de comprobación desde el hardware hasta la configuración del navegador. Cada paso incluye una prueba rápida para saber cuándo avanzar al siguiente.</p>

<p><a class="blog-cta" href="https://es.jazzify.jp/?utm_source=es_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_top" aria-label="Prueba Jazzify gratis — sabe qué practicar en tu instrumento" data-blog-cta="top" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-top-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-top-en.png" alt="Sabe qué practicar en tu instrumento con Jazzify — Plan Coaching: prueba gratuita de 7 días, luego 4,99 $/mes durante el primer mes" width="1280" height="720" loading="lazy" decoding="async"></a></p>
<nav class="article-toc" aria-label="Índice"><strong>Índice</strong><ol><li><a href="#how-web-midi-is-supposed-to-work">Cómo debería funcionar Web MIDI</a></li><li><a href="#step-1-confirm-the-keyboard-works-elsewhere">Paso 1: comprueba que el teclado funciona en otro programa</a></li><li><a href="#step-2-usb-connection-checklist">Paso 2: lista de verificación de la conexión USB</a></li><li><a href="#step-3-browser-permission-safari">Paso 3: permiso del navegador (Safari)</a></li><li><a href="#step-4-browser-permission-chrome-and-edge">Paso 4: permiso del navegador (Chrome y Edge)</a></li><li><a href="#step-5-select-the-correct-input-port">Paso 5: selecciona el puerto de entrada correcto</a></li><li><a href="#step-6-operating-system-settings">Paso 6: ajustes del sistema operativo</a></li><li><a href="#step-7-keyboard-menu-settings">Paso 7: ajustes del menú del teclado</a></li><li><a href="#step-8-test-with-a-minimal-web-midi-page">Paso 8: prueba con una página mínima de Web MIDI</a></li><li><a href="#step-9-latency-vs-detection">Paso 9: latencia frente a detección</a></li><li><a href="#step-10-jazz-specific-verification">Paso 10: verificación específica para jazz</a></li><li><a href="#quick-reference-symptom-fix">Referencia rápida: síntoma → solución</a></li><li><a href="#when-to-replace-hardware">Cuándo reemplazar el hardware</a></li><li><a href="#browser-specific-notes-2026">Notas específicas por navegador (2026)</a></li><li><a href="#preventing-recurrence">Cómo evitar que vuelva a ocurrir</a></li><li><a href="#summary">Resumen</a></li></ol></nav>

<h2 id="how-web-midi-is-supposed-to-work">Cómo debería funcionar Web MIDI</h2>

<p>Los sitios modernos de práctica utilizan la Web MIDI API. El flujo es el siguiente:</p>

<ol>
  <li>El navegador enumera las entradas MIDI conectadas mediante <code>navigator.requestMIDIAccess()</code>.</li>
  <li>Concedes permiso cuando el navegador lo solicita.</li>
  <li>El sitio se suscribe a los eventos <code>midimessage</code> en el puerto de entrada elegido.</li>
  <li>Al pulsar una tecla se envían bytes: byte de estado 0x90 (nota encendida), número de nota y velocidad.</li>
</ol>

<p>Si el paso 1 no devuelve ninguna entrada, el problema está por debajo del navegador: cable, adaptador o reconocimiento del sistema operativo. Si las entradas aparecen pero las notas no se registran, el problema es el permiso, una selección incorrecta del puerto o la lógica de la app.</p>

<h2 id="step-1-confirm-the-keyboard-works-elsewhere">Paso 1: comprueba que el teclado funciona en otro programa</h2>

<p>Antes de depurar Safari, aísla el controlador:</p>

<ul>
  <li>Conéctalo por USB a una app nativa (GarageBand, un DAW o el editor del fabricante).</li>
  <li>Toca el C central y confirma que parpadea el LED de actividad MIDI en el teclado.</li>
  <li>Si no funciona en ningún sitio, cambia el cable o prueba otro puerto USB del ordenador.</li>
</ul>

<p>Los cables solo de carga son la causa número uno. Encienden la pantalla del teclado, pero no transmiten datos. Usa el cable que venía en la caja del teclado.</p>

<h2 id="step-2-usb-connection-checklist">Paso 2: lista de verificación de la conexión USB</h2>

<table>
  <thead>
    <tr><th>Comprobación</th><th>Criterio de éxito</th></tr>
  </thead>
  <tbody>
    <tr><td>Cable bien encajado en el teclado y en el equipo</td><td>Sin holgura; prueba un puerto alternativo</td></tr>
    <tr><td>Conexión directa al ordenador o tableta (sin hub sin alimentación)</td><td>Hub retirado temporalmente</td></tr>
    <tr><td>Teclado encendido después de conectar el cable</td><td>LED fijo, sin parpadeos</td></tr>
    <tr><td>Modo <em>class-compliant</em> (sin necesidad de driver específico)</td><td>Funciona en GarageBand sin instalador</td></tr>
    <tr><td>Un único puerto MIDI seleccionado si el equipo tiene varios</td><td>Puerto «DAW» y no «MIDI Out 2» por error</td></tr>
  </tbody>
</table>

<p>Usuarios de iPad y iPhone: sigan el cableado específico en <a href="https://es.jazzify.jp/blog/connect-midi-keyboard-ipad/">conectar teclado MIDI a iPad</a> y en la guía de conexión para iPhone; los adaptadores Lightning suelen fallar más a menudo que el propio teclado.</p>

<h2 id="step-3-browser-permission-safari">Paso 3: permiso del navegador (Safari)</h2>

<p>Safari en macOS e iOS muestra el aviso: <em>«¿Permitir que este sitio web acceda a dispositivos MIDI?»</em></p>

<ul>
  <li>Haz clic en <strong>Permitir</strong> la primera vez que visites el sitio.</li>
  <li>Si pulsaste No permitir, restablécelo en <strong>Safari → Ajustes → Sitios web → MIDI</strong> (macOS) o borrando los datos del sitio en iOS.</li>
  <li>Recarga la página después de cambiar el permiso.</li>
  <li>Asegúrate de que la página cargue por HTTPS; algunos navegadores restringen MIDI en orígenes no seguros.</li>
</ul>

<h2 id="step-4-browser-permission-chrome-and-edge">Paso 4: permiso del navegador (Chrome y Edge)</h2>

<p>Chrome en escritorio admite Web MIDI con un aviso de permiso en la barra de direcciones. Si está bloqueado:</p>

<ol>
  <li>Haz clic en el icono del candado en la barra de direcciones.</li>
  <li>Busca MIDI o Ajustes del sitio → Dispositivos MIDI → Permitir.</li>
  <li>Recarga la página y abre el panel de ajustes MIDI del sitio si existe.</li>
</ol>

<p>Chrome en iOS utiliza WebKit y puede no exponer MIDI en todas las versiones. Si Chrome falla, prueba Safari en el mismo dispositivo antes de concluir que el teclado es incompatible.</p>

<h2 id="step-5-select-the-correct-input-port">Paso 5: selecciona el puerto de entrada correcto</h2>

<p>Algunas páginas seleccionan automáticamente la primera entrada. Las interfaces multipuerto (Focusrite, Roland) muestran varios nombres:</p>

<ul>
  <li><strong>Usa:</strong> «Keyboard», «USB MIDI» o el nombre del modelo.</li>
  <li><strong>Evita:</strong> «DAW Out», «Thru» o puertos fantasma duplicados de sesiones anteriores.</li>
</ul>

<p>Desconecta temporalmente otros dispositivos MIDI. El orden de enumeración de puertos cambia cuando compiten varias entradas.</p>

<h2 id="step-6-operating-system-settings">Paso 6: ajustes del sistema operativo</h2>

<h3>macOS</h3>

<p>Abre <strong>Configuración de Audio MIDI → Ventana → Mostrar estudio MIDI</strong>. El teclado debería aparecer como un nodo USB. Haz doble clic para ver los puertos activos. Si no aparece aquí, el navegador no puede arreglarlo: vuelve al Paso 2.</p>

<h3>Windows</h3>

<p>Revisa el Administrador de dispositivos en «Controladoras de sonido y video y dispositivos de juego». Debería aparecer «USB MIDI Device» o la marca sin advertencia amarilla. Reinstálalo como dispositivo USB MIDI genérico si se instaló un controlador incorrecto.</p>

<h3>iOS / iPadOS</h3>

<p>Ajustes → Bluetooth puede mostrar teclados <em>class-compliant</em> conectados por cable. Si no aparece nada, apunta a un problema del adaptador o de alimentación, no del navegador.</p>

<h2 id="step-7-keyboard-menu-settings">Paso 7: ajustes del menú del teclado</h2>

<p>Algunos ajustes de fábrica causan fallos silenciosos:</p>

<ul>
  <li><strong>Local Control Off</strong> sin monitorización por software: ves MIDI en la app pero no oyes nada desde el teclado; es normal, no un fallo de detección.</li>
  <li><strong>Modo USB en «Storage» o «Firmware»:</strong> cámbialo a MIDI o modo de interpretación normal.</li>
  <li><strong>Canal MIDI distinto de 1:</strong> algunas apps solo escuchan el canal 1; restablece el teclado al canal MIDI de fábrica.</li>
  <li><strong>Bluetooth emparejado mientras está conectado por USB:</strong> desconecta el Bluetooth para forzar la ruta USB.</li>
</ul>

<h2 id="step-8-test-with-a-minimal-web-midi-page">Paso 8: prueba con una página mínima de Web MIDI</h2>

<p>Si la plataforma de práctica sigue fallando, comprueba Web MIDI de forma general. Busca «Web MIDI test» de un desarrollador de confianza o usa una página de diagnóstico conocida que muestre <code>inputs</code> e imprima los mensajes en hexadecimal al pulsar una tecla.</p>

<p>Resultado esperado al pulsar el C central: algo parecido a <code>90 3C 64</code> (nota encendida, nota 60, velocidad 100). Si la página de diagnóstico funciona pero Jazzify no, borra la caché del sitio e inténtalo de nuevo. Si la página de diagnóstico tampoco muestra entradas, el problema sigue estando en el hardware o en el sistema operativo.</p>

<h2 id="step-9-latency-vs-detection">Paso 9: latencia frente a detección</h2>

<p>Detección significa que las notas aparecen; latencia significa que llegan tarde. No los confundas. Si el swing se siente lento una vez que la detección funciona, consulta <a href="https://es.jazzify.jp/blog/reduce-midi-latency-piano/">reducir la latencia MIDI en el piano</a> en lugar de esta lista.</p>

<h2 id="step-10-jazz-specific-verification">Paso 10: verificación específica para jazz</h2>

<p>Cuando la entrada funcione, confirma que sirve para tocar música:</p>

<ol>
  <li>Toca Cmaj7 (C–E–G–B): cuatro eventos de nota encendida distintos y ninguna nota colgada al soltar.</li>
  <li>Pisa el pedal de sustain (CC 64): todas las notas se sostienen; suéltalo: todas se cortan limpiamente.</li>
  <li>Toca shells de Dm7–G7–Cmaj7 a negra=80 con metrónomo; la respuesta visual coincide con cada ataque.</li>
  <li>Toca un acorde a velocidad 30 y luego a 100: el rango dinámico se registra si tu app lo admite.</li>
</ol>

<h2 id="quick-reference-symptom-fix">Referencia rápida: síntoma → solución</h2>

<table>
  <thead>
    <tr><th>Síntoma</th><th>Solución más probable</th></tr>
  </thead>
  <tbody>
    <tr><td>Cero entradas en cualquier navegador</td><td>Cable de datos o adaptador USB</td></tr>
    <tr><td>Aparecen entradas, sin sonido ni puntuación</td><td>Permiso denegado; recarga tras pulsar Permitir</td></tr>
    <tr><td>Funciona una vez, falla tras reposo</td><td>Desconecta y reconecta; despierta el teclado antes de abrir el navegador</td></tr>
    <tr><td>Funciona en un DAW, no en el navegador</td><td>HTTPS, permiso, prueba Safari frente a Chrome</td></tr>
    <tr><td>Notas erróneas aleatorias</td><td>Interferencia Bluetooth; cambia a USB</td></tr>
    <tr><td>Notas que se quedan pegadas al soltar</td><td>Sustain CC 64 atascado; reconecta y reinicia la pestaña</td></tr>
  </tbody>
</table>

<h2 id="when-to-replace-hardware">Cuándo reemplazar el hardware</h2>

<p>Cambia primero el cable: es lo más barato. Plantéate un adaptador nuevo si:</p>

<ul>
  <li>Un adaptador OTG Lightning genérico no transmite MIDI en ningún dispositivo.</li>
  <li>El hub sirve para cargar, pero el teclado nunca aparece en Estudio MIDI.</li>
  <li>El teclado falla en tres ordenadores distintos con tres cables de datos verificados.</li>
</ul>

<p>El tamaño del teclado no afecta a la detección. Si aprovechas para cambiar de equipo mientras resuelves el problema, consulta <a href="https://es.jazzify.jp/blog/61-vs-88-key-midi-keyboard-jazz/">61 frente a 88 teclas para piano de jazz</a> para valorar el rango musical aparte de la conectividad.</p>

<h2 id="browser-specific-notes-2026">Notas específicas por navegador (2026)</h2>

<p><strong>Safari en macOS:</strong> Web MIDI está activado por defecto en orígenes seguros. Private Relay y los bloqueadores de contenido rara vez bloquean MIDI, aunque pueden bloquear analíticas, algo ajeno a la entrada de notas.</p>

<p><strong>Firefox:</strong> el soporte Web MIDI existe en escritorio, pero viene desactivado por defecto en algunas versiones. Activa <code>dom.webmidi.enabled</code> en about:config si prefieres Firefox frente a Chrome.</p>

<p><strong>Edge:</strong> basado en Chromium; su comportamiento con los avisos de permiso coincide con el de Chrome.</p>

<p>Si tu app principal de práctica está orientada a Safari, pruébalo primero allí antes de asumir que hay fallos entre navegadores.</p>

<h2 id="preventing-recurrence">Cómo evitar que vuelva a ocurrir</h2>

<ul>
  <li>Guarda un cable etiquetado como «MIDI datos» en tu funda de práctica.</li>
  <li>Añade la URL de práctica a favoritos para no teclearla y acabar en una versión HTTP.</li>
  <li>Tras cada actualización del sistema operativo, haz la prueba de 30 segundos del C central antes de una sesión larga.</li>
  <li>Actualiza el firmware mediante la herramienta del fabricante en escritorio, no durante una práctica en el navegador.</li>
</ul>

<h2 id="summary">Resumen</h2>

<ul>
  <li>Comprueba el teclado en una app nativa antes de culpar al navegador.</li>
  <li>Usa cables USB de datos y adaptadores Lightning/USB-C adecuados en móvil.</li>
  <li>Concede permiso Web MIDI en Safari o Chrome y recarga la página.</li>
  <li>Selecciona el puerto de entrada correcto y desactiva conexiones Bluetooth en conflicto.</li>
  <li>Confirma todo con pruebas de acordes y pedal antes de empezar a practicar comping de jazz.</li>
</ul>

<p><a class="blog-cta" href="https://es.jazzify.jp/?utm_source=es_blog&amp;utm_medium=organic&amp;utm_campaign=gear_setup&amp;utm_content=midi-keyboard-not-detected-browser_bottom" aria-label="Prueba Jazzify gratis — sabe qué practicar en tu instrumento" data-blog-cta="bottom" data-article-slug="midi-keyboard-not-detected-browser" data-article-category="gear-setup" data-cta-asset="jazzify-cta-bottom-en.png"><img src="https://jazzify-cdn.com/blog/_shared/cta/jazzify-cta-bottom-en.png" alt="Sabe qué practicar en tu instrumento con Jazzify — Campaña del plan Coaching: prueba gratuita + primer mes por 4,99 $" width="1280" height="720" loading="lazy" decoding="async"></a></p>
