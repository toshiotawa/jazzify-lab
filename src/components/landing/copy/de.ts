import type { LandingCopy } from '@/components/landing/landingCopy';
import { HELP_IOS_MIDI_PATH, type AudioInterfaceCopy } from '@/components/landing/landingLinks';

const EARPODS_DE = {
  note: 'Bei einigen Übungen sind Kopfhörer nötig, damit Jazzify das Backing-Track oder Demo nicht mit deinem Spiel verwechselt. Für ein iPhone mit USB-C empfehlen wir kabelgebundene Earbuds mit integriertem Mikrofon.',
  label: 'Apple EarPods (USB-C) ansehen',
  url: 'https://www.apple.com/de/shop/product/myqy3zm/a/earpods-usb-c',
};

const AMS_22_DE: AudioInterfaceCopy = {
  title: 'Gitarre, Bass oder externes Mikrofon anschließen',
  intro: 'Mit einem Audio-Interface kannst du Gitarre oder Bass direkt anschließen oder ein externes Mikrofon nah am Instrument platzieren.',
  setup: 'Das ZOOM AMS-22 funktionierte im Test mit einem USB-C-iPhone ohne externe Stromversorgung. Je nach Gerät kann eine Stromversorgung über den DC-5V-Anschluss nötig sein. Schließe Instrument oder Mikrofon an MIC/GUITAR an, Kopfhörer an den 3,5-mm-Ausgang und schalte LOOPBACK aus.',
  label: 'ZOOM AMS-22 auf der Website ansehen',
  url: 'https://zoomcorp.com/de/de/audio-interface/audio-interfaces/ams-series/',
};

export const DE_OVERSEAS_COACHING = {
  seo: 'Erhalte anhand deines Fragebogens einen 14-Tage-Übungsplan und tägliche Aufgaben mit täglichen Antworten.',
  solution: 'Tägliche Antworten begleiten dich beim Üben durch jeden Block.',
};

export const DE_JAPAN_COACHING = {
  seo: 'Erhalte anhand deines Fragebogens einen 14-Tage-Übungsplan, tägliche Aufgaben und alle 14 Tage Feedback.',
  solution: 'Nachrichten werden etwa einmal täglich beantwortet. Alle 14 Tage gibt es Feedback und das nächste Ziel.',
};

export const COPY_DE: LandingCopy = {
  seo: {
    title: 'Jazzify | Jazz-Coaching für jeden Tag',
    description: DE_OVERSEAS_COACHING.seo,
  },
  header: {
    nav: [
      { id: 'community', label: 'Community' },
      { id: 'pricing', label: 'Preise' },
      { id: 'faq', label: 'FAQ' },
    ],
    login: 'Anmelden',
    signup: 'Registrieren',
    logoAlt: 'Jazzify Logo',
  },
  hero: {
    titleLines: ['Jazz-Coaching', 'für jeden Tag'],
    subtitle: ['Übe mit deinem persönlichen 14-Tage-Plan auf deinem Instrument. Spiele die Tagesaufgabe und stelle Fragen per Nachricht.'],
    demoCta: 'Ausprobieren',
    signupCta: 'Registrieren',
    appStoreCta: 'App Store',
    note: 'Keine Kreditkarte für die kostenlose Registrierung nötig / Bildschirmtasten oder MIDI-Keyboard',
    videoAlt: 'Jazzify Survival-Modus Gameplay',
    videoBadge: 'Dein Spiel in Echtzeit bewertet',
  },
  campaign: null,
  community: {
    eyebrow: 'COMMUNITY',
    heading: 'Bleib gemeinsam mit anderen Spielern dran.',
    lead: 'Discord-Community (nur für bezahlte Tarife)',
    body: [
      'Teile deinen Fortschritt, stelle Fragen und bleibe im Austausch mit anderen Jazz-Lernenden.',
    ],
    communities: ['Global Discord Community'],
    imageAlt: 'Jazzify Discord-Community',
    cta: 'Kostenlos starten',
    note: 'Der Zugang zur Discord-Community ist in Premium und Premium + Coaching enthalten.',
  },
  promoVideo: {
    eyebrow: 'PROMO-VIDEO',
    heading: 'Jazzify in 90 Sekunden erleben.',
    sub: ['Sieh dir an, wie sich Jazz-Üben wie ein Spiel anfühlt – mit Ton.'],
    videoAlt: 'Jazzify Werbevideo',
  },
  demo: {
    eyebrow: 'DEMO SPIELEN',
    heading: 'Spiele eine Minute lang, bevor du weiterliest.',
    sub: [
      'Teste das Survival-Tutorial direkt hier auf dieser Seite.',
      'Spiele mit der Bildschirmtastatur oder deinem MIDI-Keyboard.',
    ],
    startButton: 'Demo starten',
    finishCta: 'Kostenlos starten',
    midiLabel: 'MIDI-Keyboard verwenden (optional)',
    midiHelper: 'Kein Gerät dabei? Tippe oder klicke auf die Bildschirmtasten.',
    loading: 'Demo wird geladen...',
    exit: 'Beenden',
    lazyPlaceholder: 'Die Demo lädt, sobald du hierher scrollst.',
  },
  pain: {
    heading: ['Du verstehst die Theorie.', 'Aber deine Hände wissen noch nicht, was sie spielen sollen.'],
    cards: [
      'Du kennst einige Akkorde, kannst sie aber im Song nicht einsetzen.',
      'Du schaust Lektionen, weißt aber nicht, was du als Nächstes üben sollst.',
      'Wenn die Improvisation beginnt, frieren deine Hände ein.',
      'Tonleitern zu wiederholen fühlt sich nicht wie Musikmachen an.',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: 'Wisse, was du heute üben sollst.',
        paragraphs: ['Dein Fragebogen erstellt einen 14-Tage-Plan und deine heutigen Aufgaben.'],
        imageAlt: 'Beispiel eines 14-Tage-Übungsplans',
      },
      {
        title: 'Mach es im Spiel.',
        paragraphs: ['Du übst, indem du das Spiel spielst.'],
        imageAlt: 'Chord Run Gameplay',
      },
      {
        title: 'Auf deinem Instrument.',
        paragraphs: ['Nutze die Mikrofoneingabe für Instrumente wie Saxophon und Gitarre.'],
        imageAlt: 'Gameplay, bei dem du eine gehörte Phrase nachspielst',
      },
    ],
  },
  instrumentInput: {
    eyebrow: 'DEIN INSTRUMENT',
    headingLines: ['Übe auf deinem eigenen Instrument,', 'genau so, wie es ist.'],
    lead: 'Klavier und Keyboards verbindest du per MIDI. Gitarre, Bass, Saxophon, Blasinstrumente und Gesang nutzen das Mikrofon. Jeder Ton wird in Echtzeit bewertet.',
    midi: {
      label: 'MIDI-Verbindung',
      title: 'Klavier & Keyboards',
      instruments: ['Klavier', 'Digitalpiano', 'MIDI-Keyboard'],
      description: 'Schließe ein MIDI-Keyboard oder Digitalpiano an – jede Taste wird präzise erkannt.',
      imageAlt: 'iPhone mit einem MIDI-Keyboard über USB-C verbunden',
    },
    audio: {
      label: 'Mikrofoneingabe',
      title: 'Gitarre, Bläser, Gesang & mehr',
      instruments: ['Gitarre', 'Bass', 'Saxophon', 'Trompete & andere Bläser', 'Gesang'],
      description: 'Jazzify prüft deine Tonhöhe in Echtzeit über das Mikrofon deines Smartphones oder Computers.',
      accessory: EARPODS_DE,
      audioInterface: AMS_22_DE,
      imageAlt: 'Akustikgitarre neben einem iPhone mit kabelgebundenen USB-C-Earbuds',
    },
    note: 'Egal welchen Eingang du nutzt: Du übst mit denselben Kursen und denselben Spielen.',
  },
  mainQuest: {
    heading: 'Dein erstes Ziel: einen kompletten C-Blues spielen.',
    body: [
      'Folge deinem Übungsplan in deinem eigenen Tempo.',
      'Der Bildschirm zeigt dir immer genau, was als Nächstes dran ist.',
    ],
    note: 'Dein erstes Ziel: ein vollständiger C-Blues von Anfang bis Ende.',
    imageAlt: 'Kurskapitel-Ansicht',
  },
  roadmap: {
    eyebrow: 'ERSTES ZIEL',
    heading: 'Der Weg zu deinem C-Blues',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: 'Schritt 1',
        title: 'Mit ein oder zwei Tönen improvisieren',
        description: 'Starte mit wenigen Tönen und probiere eigene Phrasen über dem Backing-Track.',
      },
      {
        blockNumber: 2,
        chapter: 'Schritt 2',
        title: 'Wichtige Akkorde hinzufügen',
        description: 'Übe Blues-Akkorde, bis du sie ohne Nachdenken greifen kannst.',
      },
      {
        blockNumber: 3,
        chapter: 'Schritt 3',
        title: 'Im Rhythmus bleiben',
        description: 'Bleibe im Groove und halte deine Hände in Bewegung.',
      },
      {
        blockNumber: 4,
        chapter: 'Schritt 4',
        title: 'Der Blues-Form folgen',
        description: 'Verbinde Akkorde und Phrasen durch die gesamte Blues-Progression.',
      },
      {
        blockNumber: 5,
        chapter: 'Schritt 5',
        title: 'Von Anfang bis Ende spielen',
        description: 'Spiele einen kompletten C-Blues: Thema → Improvisation → Thema.',
      },
      {
        blockNumber: null,
        chapter: 'Danach',
        title: 'Mit Zielkursen weiterwachsen',
        description: 'Zweihändige Voicings, Gehörbildung, Chord Runs und mehr – Thema für Thema.',
      },
    ],
    freeBadge: 'Kostenlos',
    note: '',
  },
  beforeAfter: {
    heading: 'Verändere dein Üben – und dein Spiel verändert sich.',
    beforeLabel: 'Vorher',
    beforeItems: [
      'Du weißt nicht, was du heute üben sollst',
      'Du erkennst nicht, ob du richtig spielst',
      'Du kannst Gelerntes kaum über einem Backing-Track testen',
      'Übungen werden nicht zu echtem Spielkönnen',
    ],
    afterLabel: 'Nachher',
    afterItems: [
      'Die heutige Aufgabe steht bereits fest',
      'Jeder Ton bekommt sofortiges Feedback',
      'Du probierst alles direkt über dem Backing-Track aus',
      'Jede abgeschlossene Quest stärkt dein Spiel',
    ],
  },
  courses: {
    heading: 'Was du lernen kannst',
    body: ['Übe mit Kursen rund um konkrete musikalische Ziele.'],
    items: [
      {
        title: 'Akkord-Grundlagen',
        description: 'Trainiere die wichtigsten Jazz-Akkorde, bis sie reflexartig sitzen.',
      },
      {
        title: 'Rhythmus & Timing',
        description: 'Bleibe im Groove und halte deine Phrasen über dem Backing-Track flüssig.',
      },
      {
        title: 'Gehörbildung',
        description: 'Spiele Töne und kurze Phrasen nach Gehör nach und verbinde Ohr und Hand.',
      },
      {
        title: 'Improvisation',
        description: 'Beginne mit wenigen Tönen und entwickle Schritt für Schritt eigene Linien.',
      },
      {
        title: 'Zweihändige Voicings',
        description: 'Übe reiche Voicings mit beiden Händen für Comping und Solo-Piano.',
      },
    ],
    imageAlt: 'Quest-Karte für gezielte Kurse',
  },
  modes: {
    eyebrow: 'SO FUNKTIONIERT ES',
    heading: 'Dranbleiben, indem du das Spiel spielst.',
    chordRun: {
      title: 'Chord Run',
      tagline: 'Spiele Akkorde, um zu laufen und zu springen.',
      description: ['Wiederhole Akkordformen im Spiel, bis sie automatisch sitzen.'],
      imageAlt: 'Chord Run Gameplay',
    },
    survival: {
      title: 'Survival',
      tagline: 'Spiele die richtigen Töne. Überlebe.',
      description: ['Spiele passende Töne und Akkorde, bis die Zeit abläuft.'],
      imageAlt: 'Survival Gameplay',
    },
    battle: {
      title: 'Battle',
      tagline: 'Zuhören, dann nachspielen.',
      description: ['Höre eine Phrase und spiele sie direkt auf den Tasten zurück.'],
      imageAlt: 'Battle Gameplay',
    },
    viralTweet: {
      translationText:
        'Was wäre, wenn ein Jazz-Lernspiel nur über Parieren funktioniert? Der Gegner spielt eine Phrase → du spielst exakt dieselben Töne im Takt zurück → Parade gelungen.',
    },
    chordRunDemo: {
      heading: 'Spiele Chord Run sofort',
      caption: 'Direkt im Browser. Wähle EASY (Einzeltöne) oder NORMAL (ii–V–I Voicings).',
      startLabel: 'Chord Run spielen',
      thumbnailAlt: 'Chord Run Vorschau',
      iframeTitle: 'Chord Run Demo',
      midiNote: 'Spiele mit MIDI-Keyboard oder Bildschirmklavier.',
      iosNote: 'Auf iPhone und iPad unterstützen Browser kein MIDI. Bitte nutze die App.',
    },
  },
  platforms: {
    heading: 'Was du zum Start brauchst',
    body: ['Nutze Jazzify im Desktop-Browser oder in der iPhone/iPad-App mit demselben Konto.'],
    cards: [
      {
        title: 'Im Web nutzen',
        description: 'Übe im PC- oder Mac-Browser mit Mikrofon oder MIDI-Keyboard.',
      },
      {
        title: 'Auf iPhone / iPad',
        description: 'Aus dem App Store laden. Mit Mikrofon oder MIDI-Keyboard üben – dein Fortschritt bleibt synchron.',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: 'Verbindungsanleitung →',
      },
      {
        title: 'Mit Bildschirmtasten testen',
        description: 'Noch kein MIDI-Keyboard? Einige Übungen funktionieren auch mit den Bildschirmtasten.',
      },
    ],
    appStoreCta: 'Im App Store laden',
    webCta: 'Kostenlos starten',
  },
  requirements: {
    heading: 'Ausstattung zum Üben',
    choiceLinkLabel: 'MIDI-Keyboard auswählen →',
    body: [
      'Bei der Mikrofoneingabe sind für manche Übungen Kopfhörer erforderlich, damit kein Backing-Track aufgenommen wird.',
      'Für MIDI empfehlen wir ein Keyboard oder Digitalpiano mit mindestens 49 Tasten.',
      'Erst ausprobieren? Einige Übungen lassen sich direkt mit den Bildschirmtasten spielen.',
    ],
    badges: ['Empfohlen: 49+ Tasten', 'Kompatibel mit MIDI / Digitalpiano', 'Teilweise auf Bildschirmtasten'],
  },
  developer: {
    heading: 'Entwickelt von einem aktiven Jazzpianisten aus der Unterrichtspraxis.',
    body: [
      'Jazzify wird von Toshio Nagayoshi entwickelt, einem Jazzpianisten und Lehrer mit über 500 Schülerinnen und Schülern.',
      'Viele Lernende scheitern nicht am Talent, sondern daran, was sie üben sollen und ob sie es richtig machen.',
      'Jazzify beseitigt diese Hürden, damit du dich jederzeit allein ans Instrument setzen und loslegen kannst.',
    ],
    stats: ['500+ Schüler unterrichtet', 'Aktiver Jazzpianist / Dozent'],
    name: 'Toshio Nagayoshi',
    role: 'Jazzify-Entwickler / Jazzpianist',
    photoAlt: 'Der Entwickler bei einem Auftritt im Jazzclub',
  },
  pricing: {
    eyebrow: 'PREISE',
    heading: 'Preise',
    lead: 'Kostenlos testen. Upgrade auf Premium, wenn du mehr möchtest.',
    freeIntro: [
      'Registriere dich kostenlos, verbinde dein Instrument und probiere Jazzify direkt aus.',
      'Keine Kreditkarte erforderlich.',
    ],
    trial: {
      heading: '7 Tage kostenlos testen',
      body: [
        'Im Web gilt die 7-tägige kostenlose Testphase nur für Erst-Abonnenten aus dem Free-Tarif bei Premium + Coaching ($59.99/Monat). Premium allein, Upgrades und Konten mit früherem Testzeitraum sind ausgeschlossen.',
        'Sie startet nicht mit der kostenlosen Registrierung. Bei Start des Testzeitraums ist eine Zahlungsmethode erforderlich; bei Kündigung während der Testphase fallen keine Kosten an.',
      ],
    },
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['Kern-Übungserfahrung', 'MIDI-Verbindungstest', 'Teilweise mit Bildschirmtasten'],
      cta: 'Kostenlos starten',
    },
    monthly: {
      name: 'Premium Monatlich',
      price: '$24.99',
      jpyAmount: null,
      priceSuffix: '/Monat',
      badge: null,
      highlights: [],
      features: [
        'Alle Kurse',
        'Alle Spielmodi',
        'Fokuskurse',
        'Fortschritt & Titel',
        'Discord-Community (bezahlte Tarife)',
      ],
      cta: 'Monatsplan starten',
    },
    coachingBundle: {
      name: 'Premium + Coaching',
      price: '$59.99',
      jpyAmount: null,
      priceSuffix: '/Monat',
      badge: '7 Tage gratis · Neu ab Free',
      highlights: [{ text: '7 Tage kostenlos testen für Erst-Abonnenten ab Free', jpyAmount: null }],
      features: [
        'Alle Premium-Funktionen',
        'Discord-Community (bezahlte Tarife)',
        '14-Tage-Übungsplan',
        'Eigene Slide-Lektionen',
        'Fortschrittsreview & Nachrichten',
      ],
      cta: '7 Tage kostenlos testen',
    },
    notes: [
      'Bestehende monatliche Stripe-Premium-Mitglieder können sofort anteilig auf Premium + Coaching upgraden (ohne erneute 7-tägige Testphase).',
      'Jederzeit kündbar oder auf Premium zurückstufbar. Der Zugang bleibt bis zum Ende des bezahlten Zeitraums erhalten.',
      'Dasselbe Konto gilt für Web und iOS, aber die Abrechnung läuft exklusiv über eine Plattform.',
      'Aktionsrabatte gelten nur für den Web-Checkout und nicht für iOS-App-Store-In-App-Käufe.',
      'Die Abrechnung erfolgt in US-Dollar (USD).',
    ],
  },
  fit: {
    heading: 'Passt Jazzify zu dir?',
    forYouHeading: 'Jazzify passt zu dir, wenn:',
    forYouItems: [
      'du weißt, wo die Töne auf dem Instrument liegen.',
      'du improvisieren oder nach Akkordsymbolen spielen möchtest.',
      'du ein MIDI-Keyboard oder Mikrofon-Setup besitzt.',
      'du lieber spielend lernst statt lange Videos anzusehen.',
    ],
    notForYouHeading: 'Jazzify passt weniger, wenn:',
    notForYouItems: [
      'du klassischen Technikunterricht suchst.',
      'du die Tastatur ganz von Grund auf kennenlernen möchtest.',
      'du nur ein akustisches Klavier ohne MIDI hast.',
    ],
  },
  faq: {
    heading: 'Häufig gestellte Fragen',
    items: [
      {
        question: 'Funktioniert die Mikrofoneingabe mit jedem Instrument?',
        answer: ['Ja.', 'Leise Instrumente oder instabile Tonhöhen können ungenau erkannt werden.'],
      },
      {
        question: 'Brauche ich ein spezielles Mikrofon?',
        answer: [
          'Du kannst mit dem eingebauten Mikrofon starten.',
          'Für manche Übungen sind Kopfhörer nötig, damit Backing-Track oder Demo nicht mit deinem Spiel verwechselt werden.',
        ],
      },
      {
        question: 'Mein Sound wird nicht gut erkannt.',
        answer: [
          'Wenn Töne erkannt werden, obwohl du nicht spielst, nutze Kopfhörer für das Backing-Track.',
          'Bringe das Mikrofon näher an dein Instrument, wenn es zu leise ist.',
        ],
      },
      {
        question: 'Ich kann keine Noten lesen. Ist das ein Problem?',
        answer: ['Überhaupt nicht.', 'Viele Übungen nutzen Tastaturansicht und Gehör; Notation kommt Schritt für Schritt dazu.'],
      },
      {
        question: 'Kann ich MIDI auf iPhone / iPad nutzen?',
        answer: ['Ja. Verbinde dein MIDI-Keyboard per USB in der Jazzify iOS-App. Details: '],
        inlineLink: { to: HELP_IOS_MIDI_PATH, label: 'MIDI auf iPhone / iPad', suffix: '.' },
      },
      {
        question: 'Wird im kostenlosen Tarif automatisch abgebucht?',
        answer: ['Für den kostenlosen Tarif ist keine Kreditkarte nötig.', 'Du wirst nur belastet, wenn du selbst ein Abo startest.'],
      },
      {
        question: 'Wer darf in die Discord-Community?',
        answer: ['Nur bezahlte Tarife (Premium oder Premium + Coaching).'],
      },
      {
        question: 'Kann ich dasselbe Konto im Web und auf iOS nutzen?',
        answer: [
          'Ja. Fortschritt und Kurse werden übernommen.',
          'Die Abrechnung ist jedoch exklusiv auf einer Plattform möglich.',
        ],
      },
      {
        question: 'Lohnt sich Jazzify auch mit Jazz-Erfahrung?',
        answer: [
          'Ja, wenn du Akkordformen, Gehör, Phrasen und Rhythmus spielerisch festigen willst.',
          'Der Schwerpunkt liegt aktuell auf Grundlagen für Einsteiger bis Fortgeschrittene.',
        ],
      },
    ],
  },
  finalCta: {
    heading: 'Starte mit deinem heutigen Training.',
    body: ['Mach den nächsten Schritt mit einem 14-Tage-Plan passend zu deinen Zielen.'],
    cta: 'Coaching entdecken',
    note: 'Verfügbar als Upgrade oder direkt im Coaching-Tarif.',
  },
  footer: {
    blurb: 'Lerne Jazz mit einem Übungsplan passend zu deinen Zielen.',
    serviceHeading: 'Service',
    signupLink: 'Registrieren',
    loginLink: 'Anmelden',
    supportHeading: 'Support',
    followHeading: 'Folgen',
    faqLink: 'FAQ',
    iosMidiLink: 'MIDI auf iPhone / iPad',
    midiChoiceLink: 'MIDI-Keyboard auswählen',
    contactLink: 'Kontakt',
    termsLink: 'Nutzungsbedingungen',
    privacyLink: 'Datenschutz',
    tokushohoLink: 'Rechtliches',
    appStoreAria: 'Jazzify im App Store laden',
    xAria: 'Jazzify auf X (@jazz_ad_lib)',
    instagramAria: 'Instagram des Entwicklers (@toshio_jazzpiano)',
    youtubeAria: 'YouTube: Jazz Swamp Radio (@jazzswampradio)',
  },
};
