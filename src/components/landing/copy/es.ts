import type { LandingCopy } from '@/components/landing/landingCopy';
import { HELP_IOS_MIDI_PATH, type AudioInterfaceCopy } from '@/components/landing/landingLinks';

const EARPODS_ES = {
  note: 'En algunos ejercicios necesitas auriculares para que Jazzify no confunda la pista de acompañamiento o la demo con tu interpretación. En un iPhone USB-C recomendamos auriculares con cable y micrófono integrado.',
  label: 'Ver Apple EarPods (USB-C)',
  url: 'https://www.apple.com/es/shop/product/myqy3zm/a/earpods-usb-c',
};

const AMS_22_ES: AudioInterfaceCopy = {
  title: 'Conectar guitarra, bajo o micrófono externo',
  intro: 'Una interfaz de audio te permite conectar guitarra o bajo directamente, o colocar un micrófono externo cerca de tu instrumento.',
  setup: 'En nuestras pruebas, la ZOOM AMS-22 funcionó sin alimentación externa con un iPhone USB-C. Según tu dispositivo, puede hacer falta alimentación DC 5V. Conecta el instrumento o micrófono a MIC/GUITAR, los auriculares a la jack de 3,5 mm y desactiva LOOPBACK.',
  label: 'Ver ZOOM AMS-22 en la web oficial',
  url: 'https://zoomcorp.com/en/interfaces-audio/interfaces-audio/ams-series/',
};

export const ES_OVERSEAS_COACHING = {
  seo: 'Obtén un programa de 14 días y ejercicios diarios según tu cuestionario, con respuestas día a día.',
  solution: 'Respuestas diarias te acompañan en cada bloque de trabajo.',
};

export const ES_JAPAN_COACHING = {
  seo: 'Obtén un programa de 14 días, ejercicios diarios y feedback completo cada 14 días.',
  solution: 'Respondemos mensajes aproximadamente una vez al día. Revisión y siguiente objetivo cada 14 días.',
};

export const COPY_ES: LandingCopy = {
  seo: {
    title: 'Jazzify | Coaching de jazz cada día',
    description: ES_OVERSEAS_COACHING.seo,
  },
  header: {
    nav: [
      { id: 'community', label: 'Comunidad' },
      { id: 'pricing', label: 'Precios' },
      { id: 'faq', label: 'FAQ' },
    ],
    login: 'Iniciar sesión',
    signup: 'Registrarse',
    logoAlt: 'Logo Jazzify',
  },
  hero: {
    titleLines: ['Coaching de jazz', 'cada día'],
    subtitle: ['Sigue tu plan personal de 14 días y supera el reto diario con tu instrumento. Si tienes dudas, pregunta por mensaje.'],
    demoCta: 'Probar',
    signupCta: 'Registrarse',
    appStoreCta: 'App Store',
    note: 'No necesitas tarjeta para registrarte gratis / teclado en pantalla o teclado MIDI',
    videoAlt: 'Gameplay del modo Survival de Jazzify',
    videoBadge: 'Tu interpretación evaluada en tiempo real',
  },
  campaign: null,
  community: {
    eyebrow: 'COMUNIDAD',
    heading: 'Mantén el ritmo junto a otros músicos.',
    lead: 'Comunidad Discord (solo suscripciones de pago)',
    body: [
      'Comparte tu progreso, haz preguntas e intercambia con otros amantes del jazz.',
    ],
    communities: ['Global Discord Community'],
    imageAlt: 'Comunidad Discord Jazzify',
    cta: 'Empezar gratis',
    note: 'El acceso a Discord está incluido en Premium y Premium + Coaching.',
  },
  promoVideo: {
    eyebrow: 'VÍDEO DE PRESENTACIÓN',
    heading: 'Conoce Jazzify en 90 segundos.',
    sub: ['Mira cómo practicar jazz se convierte en un juego con sonido.'],
    videoAlt: 'Vídeo de presentación Jazzify',
  },
  demo: {
    eyebrow: 'DEMO INTERACTIVA',
    heading: 'Toca un minuto antes de seguir leyendo.',
    sub: [
      'Prueba el tutorial del modo Survival en esta página.',
      'Toca con el teclado en pantalla o tu teclado MIDI.',
    ],
    startButton: 'Iniciar demo',
    finishCta: 'Empezar gratis',
    midiLabel: 'Usar teclado MIDI (opcional)',
    midiHelper: '¿Sin dispositivo? Toca o haz clic en las teclas en pantalla.',
    loading: 'Cargando demo…',
    exit: 'Salir',
    lazyPlaceholder: 'La demo se carga cuando llegas hasta aquí.',
  },
  pain: {
    heading: ['Entiendes la teoría.', 'Pero tus manos aún dudan.'],
    cards: [
      'Conoces acordes, pero no sabes meterlos en una canción.',
      'Ves lecciones sin saber qué practicar después.',
      'Cuando llega la improvisación, tus manos se quedan quietas.',
      'Repetir escalas no se siente como hacer música.',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: 'Sabe exactamente qué practicar hoy.',
        paragraphs: ['Tu cuestionario genera un plan de 14 días y tus objetivos del día.'],
        imageAlt: 'Ejemplo de programa de entrenamiento de 14 días',
      },
      {
        title: 'Mejora jugando.',
        paragraphs: ['Practicas directamente a través de modos de juego.'],
        imageAlt: 'Gameplay de Chord Run',
      },
      {
        title: 'Con tu propio instrumento.',
        paragraphs: ['Usa la entrada de micrófono para saxofón, guitarra y otros instrumentos.'],
        imageAlt: 'Gameplay donde repites una frase escuchada',
      },
    ],
  },
  instrumentInput: {
    eyebrow: 'TU INSTRUMENTO',
    headingLines: ['Practica con tu instrumento,', 'tal como es.'],
    lead: 'Piano y teclados se conectan por MIDI. Guitarra, bajo, saxofón, vientos y voz van por micrófono. Cada nota se evalúa en tiempo real.',
    midi: {
      label: 'Conexión MIDI',
      title: 'Piano y teclados',
      instruments: ['Piano', 'Piano digital', 'Teclado MIDI'],
      description: 'Conecta un teclado MIDI o piano digital: cada tecla se detecta con precisión.',
      imageAlt: 'iPhone conectado a teclado MIDI por USB-C',
    },
    audio: {
      label: 'Entrada de micrófono',
      title: 'Guitarra, vientos, voz y más',
      instruments: ['Guitarra', 'Bajo', 'Saxofón', 'Trompeta y otros vientos', 'Voz'],
      description: 'Jazzify detecta tu altura en tiempo real con el micrófono del teléfono u ordenador.',
      accessory: EARPODS_ES,
      audioInterface: AMS_22_ES,
      imageAlt: 'Guitarra acústica junto a un iPhone con auriculares USB-C',
    },
    note: 'Sea cual sea tu entrada, accedes a los mismos cursos y juegos.',
  },
  mainQuest: {
    heading: 'Tu primer objetivo: tocar un blues en C completo.',
    body: [
      'Sigue tu programa a tu ritmo.',
      'La pantalla siempre indica el siguiente paso.',
    ],
    note: 'Tu primera meta: interpretar un blues en C de principio a fin.',
    imageAlt: 'Vista de capítulos del curso',
  },
  roadmap: {
    eyebrow: 'PRIMER OBJETIVO',
    heading: 'El camino hacia tu blues en C',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: 'Paso 1',
        title: 'Improvisar con una o dos notas',
        description: 'Empieza simple y prueba tus primeras frases sobre la pista.',
      },
      {
        blockNumber: 2,
        chapter: 'Paso 2',
        title: 'Añadir acordes esenciales',
        description: 'Entrena acordes de blues hasta que salgan solos.',
      },
      {
        blockNumber: 3,
        chapter: 'Paso 3',
        title: 'Mantener el ritmo',
        description: 'Mantén el groove y las manos en movimiento.',
      },
      {
        blockNumber: 4,
        chapter: 'Paso 4',
        title: 'Seguir la forma del blues',
        description: 'Encadena acordes y frases a lo largo de la progresión.',
      },
      {
        blockNumber: 5,
        chapter: 'Paso 5',
        title: 'Tocar de principio a fin',
        description: 'Interpreta un blues en C completo: tema → improvisación → tema.',
      },
      {
        blockNumber: null,
        chapter: 'Después',
        title: 'Profundizar con cursos específicos',
        description: 'Voicings a dos manos, entrenamiento auditivo, Chord Runs y más — tema a tema.',
      },
    ],
    freeBadge: 'Gratis',
    note: '',
  },
  beforeAfter: {
    heading: 'Cambia tu método — y tu juego mejora.',
    beforeLabel: 'Antes',
    beforeItems: [
      'No sabes qué practicar hoy',
      'No puedes saber si tocas bien',
      'Difícil probar lo aprendido con acompañamiento',
      'Los ejercicios no se vuelven reflejos musicales',
    ],
    afterLabel: 'Después',
    afterItems: [
      'Tu sesión del día ya está lista',
      'Cada nota recibe feedback al instante',
      'Tocas directamente sobre la pista',
      'Cada misión completada refuerza tu juego',
    ],
  },
  courses: {
    heading: 'Qué puedes aprender',
    body: ['Avanza con cursos estructurados en torno a objetivos musicales claros.'],
    items: [
      {
        title: 'Bases de acordes',
        description: 'Entrena acordes esenciales de jazz hasta automatizarlos.',
      },
      {
        title: 'Ritmo y acompañamiento',
        description: 'Mantente en el groove y la fluidez de tus frases.',
      },
      {
        title: 'Entrenamiento auditivo',
        description: 'Repite notas y frases cortas al oído para unir oído y mano.',
      },
      {
        title: 'Improvisación',
        description: 'Parte de pocas notas y construye líneas paso a paso.',
      },
      {
        title: 'Voicings a dos manos',
        description: 'Trabaja voicings ricos para acompañamiento y piano solo.',
      },
    ],
    imageAlt: 'Mapa de misiones para cursos específicos',
  },
  modes: {
    eyebrow: 'CÓMO FUNCIONA',
    heading: 'Mantén la constancia jugando.',
    chordRun: {
      title: 'Chord Run',
      tagline: 'Toca acordes para correr y saltar.',
      description: ['Repite formas de acordes hasta automatizarlas.'],
      imageAlt: 'Gameplay de Chord Run',
    },
    survival: {
      title: 'Survival',
      tagline: 'Toca las notas correctas. Sobrevive.',
      description: ['Encadena notas y acordes hasta que termine el tiempo.'],
      imageAlt: 'Gameplay de Survival',
    },
    battle: {
      title: 'Battle',
      tagline: 'Escucha y responde.',
      description: ['Escucha una frase y repítela en tu instrumento.'],
      imageAlt: 'Gameplay de Battle',
    },
    viralTweet: {
      translationText:
        '¿Y si un juego para aprender jazz se basara solo en la parada? El rival toca una frase → tú repites las mismas notas a tiempo → parada exitosa.',
    },
    chordRunDemo: {
      heading: 'Juega a Chord Run ahora',
      caption: 'Directamente en tu navegador. Elige EASY (notas simples) o NORMAL (voicings ii–V–I).',
      startLabel: 'Jugar a Chord Run',
      thumbnailAlt: 'Vista previa de Chord Run',
      iframeTitle: 'Demo Chord Run',
      midiNote: 'Toca con teclado MIDI o el teclado en pantalla.',
      iosNote: 'Los navegadores en iPhone e iPad no admiten MIDI. Usa la app.',
    },
  },
  platforms: {
    heading: 'Qué necesitas para empezar',
    body: ['Usa Jazzify en ordenador o en la app iPhone/iPad con la misma cuenta.'],
    cards: [
      {
        title: 'En la web',
        description: 'Practica desde un navegador en PC o Mac con micrófono o teclado MIDI.',
      },
      {
        title: 'En iPhone / iPad',
        description: 'Descarga en App Store. Toca por micrófono o MIDI — tu progreso se sincroniza.',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: 'Guía de conexión →',
      },
      {
        title: 'Probar en teclado en pantalla',
        description: '¿Sin teclado MIDI? Varios ejercicios funcionan con el teclado táctil.',
      },
    ],
    appStoreCta: 'Descargar en App Store',
    webCta: 'Empezar gratis',
  },
  requirements: {
    heading: 'Equipo recomendado',
    choiceLinkLabel: 'Elegir teclado MIDI →',
    body: [
      'Con entrada de micrófono, a veces hacen falta auriculares para que la pista no se capture.',
      'Para MIDI recomendamos teclado o piano digital de al menos 49 teclas.',
      '¿Quieres probar primero? Algunos ejercicios se tocan en pantalla.',
    ],
    badges: ['Recomendado: 49+ teclas', 'Compatible MIDI / piano digital', 'Prueba en pantalla'],
  },
  developer: {
    heading: 'Diseñado por un pianista de jazz activo desde la experiencia docente.',
    body: [
      'Jazzify lo desarrolla Toshio Nagayoshi, pianista de jazz y profesor con más de 500 alumnos.',
      'La mayoría no se atascan por falta de talento, sino por no saber qué practicar ni si su interpretación es correcta.',
      'Jazzify quita esos obstáculos para que puedas sentarte con tu instrumento y avanzar al momento.',
    ],
    stats: ['500+ alumnos', 'Pianista de jazz / profesor'],
    name: 'Toshio Nagayoshi',
    role: 'Creador de Jazzify / Pianista de jazz',
    photoAlt: 'El desarrollador en concierto en un club de jazz',
  },
  pricing: {
    eyebrow: 'PRECIOS',
    heading: 'Precios',
    lead: 'Prueba gratis. Pasa a Premium cuando estés listo.',
    freeIntro: [
      'Crea una cuenta gratis, conecta tu instrumento y descubre Jazzify al instante.',
      'No necesitas tarjeta.',
    ],
    trial: {
      heading: 'Prueba gratis de 7 días',
      body: [
        'En la web, la prueba de 7 días es solo para nuevas suscripciones a Premium + Coaching ($59.99/mes) desde cuenta Free. Premium solo, upgrades y cuentas que ya usaron prueba no aplican.',
        'La prueba no empieza al registrarte gratis. Hace falta método de pago al iniciarla; si cancelas antes, no se cobra.',
      ],
    },
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['Experiencia básica', 'Prueba de conexión MIDI', 'Prueba parcial en pantalla'],
      cta: 'Empezar gratis',
    },
    monthly: {
      name: 'Premium Mensual',
      price: '$24.99',
      jpyAmount: null,
      priceSuffix: '/mes',
      badge: null,
      highlights: [],
      features: [
        'Todos los cursos',
        'Todos los modos de juego',
        'Cursos específicos',
        'Progreso y títulos',
        'Comunidad Discord (de pago)',
      ],
      cta: 'Elegir plan mensual',
    },
    coachingBundle: {
      name: 'Premium + Coaching',
      price: '$59.99',
      jpyAmount: null,
      priceSuffix: '/mes',
      badge: '7 días gratis · Nuevo desde Free',
      highlights: [{ text: 'Prueba gratis de 7 días en la primera suscripción desde Free', jpyAmount: null }],
      features: [
        'Todas las funciones Premium',
        'Comunidad Discord (de pago)',
        'Programa de 14 días',
        'Lecciones en diapositivas dedicadas',
        'Seguimiento y mensajería',
      ],
      cta: 'Iniciar prueba de 7 días',
    },
    notes: [
      'Los Premium mensuales en Stripe pueden pasar a Premium + Coaching al instante con prorrateo (sin nueva prueba de 7 días).',
      'Cancelable o cambiable a Premium en cualquier momento. El acceso sigue hasta fin del periodo pagado.',
      'Una cuenta funciona en web e iOS, pero la facturación solo en una plataforma.',
      'Los descuentos de campaña aplican solo al pago por Web y no a las compras dentro de la app de iOS (App Store).',
      'La facturación es en dólares estadounidenses (USD).',
    ],
  },
  fit: {
    heading: '¿Es Jazzify para ti?',
    forYouHeading: 'Jazzify es para ti si:',
    forYouItems: [
      'ya sabes localizar notas en tu instrumento.',
      'quieres improvisar o tocar sobre progresiones.',
      'tienes teclado MIDI o micrófono.',
      'prefieres aprender tocando que viendo vídeos largos.',
    ],
    notForYouHeading: 'Jazzify encaja menos si:',
    notForYouItems: [
      'buscas técnica clásica pura.',
      'descubres el teclado por primera vez.',
      'solo tienes piano acústico sin MIDI.',
    ],
  },
  faq: {
    heading: 'Preguntas frecuentes',
    items: [
      {
        question: '¿Funciona el micrófono con todos los instrumentos?',
        answer: ['Sí.', 'Instrumentos suaves o con altura inestable pueden detectarse peor.'],
      },
      {
        question: '¿Necesito un micrófono especial?',
        answer: [
          'Puedes empezar con el micrófono integrado.',
          'En algunos ejercicios los auriculares son imprescindibles para que la pista no interfiera.',
        ],
      },
      {
        question: 'No detecta bien mi sonido.',
        answer: [
          'Si suenan notas sin tocar, pon auriculares para la pista.',
          'Acerca el micrófono si el volumen es bajo.',
        ],
      },
      {
        question: 'No sé leer música. ¿Es un problema?',
        answer: ['Para nada.', 'Muchos ejercicios usan vista de teclado y oído; la notación se añade poco a poco.'],
      },
      {
        question: '¿Puedo usar MIDI en iPhone / iPad?',
        answer: ['Sí. Conecta tu teclado MIDI por USB en la app iOS Jazzify. Detalles: '],
        inlineLink: { to: HELP_IOS_MIDI_PATH, label: 'MIDI en iPhone / iPad', suffix: '.' },
      },
      {
        question: '¿El plan gratis cobra automáticamente?',
        answer: ['No hace falta tarjeta para el plan gratis.', 'Solo pagas si inicias una suscripción.'],
      },
      {
        question: '¿Quién puede unirse a Discord?',
        answer: ['Solo miembros de pago (Premium o Premium + Coaching).'],
      },
      {
        question: '¿Puedo usar la misma cuenta en web e iOS?',
        answer: [
          'Sí. Progreso y cursos se sincronizan.',
          'La facturación sigue siendo en una sola plataforma.',
        ],
      },
      {
        question: '¿Sirve Jazzify si ya tengo experiencia en jazz?',
        answer: [
          'Sí, para reforzar acordes, oído, frases y ritmo tocando.',
          'El contenido actual apunta sobre todo a bases de principiante a intermedio.',
        ],
      },
    ],
  },
  finalCta: {
    heading: 'Empieza tu sesión de hoy.',
    body: ['Da un salto con un programa de 14 días adaptado a tus objetivos.'],
    cta: 'Conocer el coaching',
    note: 'Disponible al mejorar plan o en el paquete Coaching.',
  },
  footer: {
    blurb: 'Aprende jazz con un programa adaptado a tus objetivos.',
    serviceHeading: 'Servicio',
    signupLink: 'Registrarse',
    loginLink: 'Iniciar sesión',
    supportHeading: 'Soporte',
    followHeading: 'Seguir',
    faqLink: 'FAQ',
    iosMidiLink: 'MIDI en iPhone / iPad',
    midiChoiceLink: 'Elegir teclado MIDI',
    contactLink: 'Contacto',
    termsLink: 'Términos',
    privacyLink: 'Privacidad',
    tokushohoLink: 'Aviso legal',
    appStoreAria: 'Descargar Jazzify en App Store',
    xAria: 'Jazzify en X (@jazz_ad_lib)',
    instagramAria: 'Instagram del creador (@toshio_jazzpiano)',
    youtubeAria: 'YouTube: Jazz Swamp Radio (@jazzswampradio)',
  },
};