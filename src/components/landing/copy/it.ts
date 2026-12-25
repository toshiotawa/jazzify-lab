import type { LandingCopy } from '@/components/landing/landingCopy';
import { HELP_IOS_MIDI_PATH, type AudioInterfaceCopy } from '@/components/landing/landingLinks';

const EARPODS_IT = {
  note: 'Per alcuni esercizi servono le cuffie, così Jazzify non confonde la traccia di accompagnamento o la demo con ciò che suoni. Su un iPhone USB-C consigliamo auricolari con filo e microfono integrato.',
  label: 'Scopri gli Apple EarPods (USB-C)',
  url: 'https://www.apple.com/it/shop/product/myqy3zm/a/earpods-usb-c',
};

const AMS_22_IT: AudioInterfaceCopy = {
  title: 'Collegare una chitarra, un basso o un microfono esterno',
  intro: 'Un’interfaccia audio ti permette di collegare direttamente la chitarra o il basso, oppure di posizionare un microfono esterno vicino al tuo strumento.',
  setup: 'Nei nostri test la ZOOM AMS-22 ha funzionato senza alimentazione esterna con un iPhone USB-C. A seconda del dispositivo, potrebbe servire alimentazione via DC 5V. Collega lo strumento o il microfono a MIC/GUITAR, le cuffie alla presa da 3,5 mm e disattiva LOOPBACK.',
  label: 'Scopri la ZOOM AMS-22 sul sito ufficiale',
  url: 'https://zoomcorp.com/en/us/audio-interface/audio-interfaces/ams-series/',
};

export const IT_OVERSEAS_COACHING = {
  seo: 'Ricevi un piano di 14 giorni ed esercizi quotidiani su misura dal tuo questionario, con risposte giorno per giorno.',
  solution: 'Risposte quotidiane ti accompagnano in ogni blocco di studio.',
};

export const IT_JAPAN_COACHING = {
  seo: 'Ricevi un piano di 14 giorni, esercizi quotidiani e un feedback completo ogni 14 giorni.',
  solution: 'Risposte ai messaggi circa una volta al giorno. Un riepilogo e il prossimo obiettivo ogni 14 giorni.',
};

export const COPY_IT: LandingCopy = {
  seo: {
    title: 'Jazzify | Il tuo percorso quotidiano per migliorare nel jazz.',
    description: IT_OVERSEAS_COACHING.seo,
  },
  header: {
    nav: [
      { id: 'community', label: 'Comunità' },
      { id: 'pricing', label: 'Prezzi' },
      { id: 'faq', label: 'FAQ' },
    ],
    login: 'Accedi',
    signup: 'Registrati',
    logoAlt: 'Logo Jazzify',
  },
  hero: {
    titleLines: ['Il tuo percorso quotidiano', 'per migliorare nel jazz.'],
    subtitle: ['Affida la pianificazione dello studio a Jazzify. Suona semplicemente il tuo strumento.'],
    demoCta: 'Prova',
    signupCta: 'Registrati',
    appStoreCta: 'App Store',
    note: 'Nessuna carta di credito richiesta per la registrazione gratuita / tastiera su schermo o tastiera MIDI',
    videoAlt: 'Gameplay della modalità Survival di Jazzify',
    videoBadge: 'Il tuo suono valutato in tempo reale',
  },
  campaign: null,
  community: {
    eyebrow: 'COMUNITÀ',
    heading: 'Mantieni il ritmo insieme ad altri musicisti.',
    lead: 'Comunità Discord (solo abbonamenti a pagamento)',
    body: [
      'Condividi i tuoi progressi, fai domande e confrontati con altri appassionati di jazz.',
    ],
    communities: ['Global Discord Community'],
    imageAlt: 'Comunità Discord Jazzify',
    cta: 'Inizia gratis',
    note: 'L’accesso alla comunità Discord è incluso in Premium e Premium + Coaching.',
  },
  promoVideo: {
    eyebrow: 'VIDEO DI PRESENTAZIONE',
    heading: 'Scopri Jazzify in 90 secondi.',
    sub: ['Guarda come lo studio del jazz diventa un gioco — con l’audio attivo.'],
    videoAlt: 'Video di presentazione Jazzify',
  },
  demo: {
    eyebrow: 'DEMO INTERATTIVA',
    heading: 'Suona un minuto prima di continuare a leggere.',
    sub: [
      'Prova il tutorial della modalità Survival direttamente su questa pagina.',
      'Suona con la tastiera su schermo o con la tua tastiera MIDI.',
    ],
    startButton: 'Avvia la demo',
    finishCta: 'Inizia gratis',
    midiLabel: 'Usa una tastiera MIDI (facoltativo)',
    midiHelper: 'Non hai uno strumento a portata di mano? Tocca o clicca i tasti sullo schermo.',
    loading: 'Caricamento della demo…',
    exit: 'Esci',
    lazyPlaceholder: 'La demo si carica quando scorri fino a qui.',
  },
  pain: {
    heading: ['Capisci la teoria.', 'Ma le tue mani esitano ancora.'],
    cards: [
      'Conosci gli accordi, ma non riesci a inserirli in un brano.',
      'Guardi lezioni, ma non sai cosa studiare dopo.',
      'Quando arriva il momento di improvvisare, le mani si bloccano.',
      'Ripetere scale non ti dà la sensazione di fare musica.',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: 'Sai esattamente cosa studiare oggi.',
        paragraphs: ['Dal tuo questionario nasce un piano di 14 giorni con gli obiettivi quotidiani.'],
        imageAlt: 'Esempio di piano di studio di 14 giorni',
      },
      {
        title: 'Migliora suonando.',
        paragraphs: ['Ti eserciti direttamente attraverso modalità di gioco.'],
        imageAlt: 'Gameplay di Chord Run',
      },
      {
        title: 'Con il tuo strumento.',
        paragraphs: ['Usa l’ingresso microfono per sassofono, chitarra e altri strumenti.'],
        imageAlt: 'Gameplay in cui risuoni una frase ascoltata',
      },
    ],
  },
  instrumentInput: {
    eyebrow: 'IL TUO STRUMENTO',
    headingLines: ['Studia sul tuo strumento,', 'così com’è.'],
    lead: 'Pianoforte e tastiere si collegano via MIDI. Chitarra, basso, sassofono, fiati e voce usano il microfono. Ogni nota è valutata in tempo reale.',
    midi: {
      label: 'Ingresso MIDI',
      title: 'Pianoforte e tastiere',
      instruments: ['Pianoforte', 'Pianoforte digitale', 'Tastiera MIDI'],
      description: 'Collega una tastiera MIDI o un pianoforte digitale: ogni tasto suonato viene rilevato con precisione.',
      imageAlt: 'iPhone collegato a una tastiera MIDI tramite USB-C',
    },
    audio: {
      label: 'Ingresso microfono',
      title: 'Chitarra, fiati, voce e altro',
      instruments: ['Chitarra', 'Basso', 'Sassofono', 'Tromba e altri fiati', 'Voce'],
      description: 'Jazzify rileva l’intonazione in tempo reale tramite il microfono del tuo smartphone o computer.',
      accessory: EARPODS_IT,
      audioInterface: AMS_22_IT,
      imageAlt: 'Chitarra acustica accanto a un iPhone con auricolari USB-C con filo',
    },
    note: 'Qualunque sia il tuo tipo di ingresso, accedi agli stessi corsi e agli stessi giochi.',
  },
  mainQuest: {
    heading: 'Il tuo primo obiettivo: suonare un blues in C completo.',
    body: [
      'Segui il tuo programma al tuo ritmo.',
      'Lo schermo ti mostra sempre con precisione il passo successivo.',
    ],
    note: 'Il tuo primo traguardo: suonare un blues in C dall’inizio alla fine.',
    imageAlt: 'Panoramica dei capitoli del corso',
  },
  roadmap: {
    eyebrow: 'PRIMO OBIETTIVO',
    heading: 'Il percorso verso il tuo blues in C',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: 'Fase 1',
        title: 'Improvvisare con una o due note',
        description: 'Parti in modo semplice e prova le tue prime frasi sulla traccia di accompagnamento.',
      },
      {
        blockNumber: 2,
        chapter: 'Fase 2',
        title: 'Aggiungere gli accordi essenziali',
        description: 'Allena gli accordi del blues finché non arrivano naturali sotto le dita.',
      },
      {
        blockNumber: 3,
        chapter: 'Fase 3',
        title: 'Restare a tempo',
        description: 'Mantieni il groove e tieni le mani sempre in movimento.',
      },
      {
        blockNumber: 4,
        chapter: 'Fase 4',
        title: 'Seguire la forma del blues',
        description: 'Collega accordi e frasi lungo tutta la progressione di accordi.',
      },
      {
        blockNumber: 5,
        chapter: 'Fase 5',
        title: 'Suonare dall’inizio alla fine',
        description: 'Esegui un blues in C completo: tema → improvvisazione → tema.',
      },
      {
        blockNumber: null,
        chapter: 'Poi',
        title: 'Approfondire con corsi mirati',
        description: 'Voicing a due mani, ear training, Chord Run e altro ancora — tema per tema.',
      },
    ],
    freeBadge: 'Gratis',
    note: '',
  },
  beforeAfter: {
    heading: 'Cambia metodo — e cambia il tuo modo di suonare.',
    beforeLabel: 'Prima',
    beforeItems: [
      'Non sai cosa studiare oggi',
      'Non riesci a capire se stai suonando giusto',
      'È difficile mettere alla prova ciò che impari su una base',
      'Gli esercizi non diventano riflessi musicali',
    ],
    afterLabel: 'Dopo',
    afterItems: [
      'La sessione di oggi è già pronta',
      'Ogni nota riceve feedback immediato',
      'Suoni subito sulla traccia di accompagnamento',
      'Ogni missione completata rafforza davvero il tuo suono',
    ],
  },
  courses: {
    heading: 'Cosa puoi imparare',
    body: ['Migliora con corsi strutturati attorno a obiettivi musicali concreti.'],
    items: [
      {
        title: 'Basi degli accordi',
        description: 'Allena gli accordi essenziali del jazz finché non diventano automatici.',
      },
      {
        title: 'Ritmo e timing',
        description: 'Resta dentro il groove e mantieni fluide le tue frasi.',
      },
      {
        title: 'Ear training',
        description: 'Risuona note e brevi frasi a orecchio per collegare orecchio e mani.',
      },
      {
        title: 'Improvvisazione',
        description: 'Parti da poche note e costruisci le tue linee passo dopo passo.',
      },
      {
        title: 'Voicing a due mani',
        description: 'Studia voicing ricchi a due mani per il comping e il piano solo.',
      },
    ],
    imageAlt: 'Mappa delle missioni per i corsi mirati',
  },
  modes: {
    eyebrow: 'COME FUNZIONA',
    heading: 'Resta costante grazie al gioco.',
    chordRun: {
      title: 'Chord Run',
      tagline: 'Suona accordi per correre e saltare.',
      description: ['Ripeti le forme degli accordi giocando finché non diventano automatiche.'],
      imageAlt: 'Gameplay di Chord Run',
    },
    survival: {
      title: 'Survival',
      tagline: 'Suona le note giuste. Sopravvivi.',
      description: ['Incanala note e accordi corretti fino allo scadere del tempo.'],
      imageAlt: 'Gameplay di Survival',
    },
    battle: {
      title: 'Battle',
      tagline: 'Ascolta, poi rispondi.',
      description: ['Ascolta una frase e risuonala subito sul tuo strumento.'],
      imageAlt: 'Gameplay di Battle',
    },
    viralTweet: {
      translationText:
        'E se un gioco per imparare il jazz si basasse solo sulla parata? L’avversario suona una frase → tu risuoni esattamente le stesse note a tempo → parata riuscita.',
    },
    chordRunDemo: {
      heading: 'Gioca a Chord Run ora',
      caption: 'Direttamente nel browser. Scegli EASY (note singole) o NORMAL (voicing ii–V–I).',
      startLabel: 'Gioca a Chord Run',
      thumbnailAlt: 'Anteprima di Chord Run',
      iframeTitle: 'Demo Chord Run',
      midiNote: 'Suona con una tastiera MIDI o con la tastiera su schermo.',
      iosNote: 'I browser su iPhone e iPad non supportano il MIDI. Usa l’app.',
    },
  },
  platforms: {
    heading: 'Cosa ti serve per iniziare',
    body: ['Usa Jazzify su computer o con l’app per iPhone/iPad usando lo stesso account.'],
    cards: [
      {
        title: 'Sul Web',
        description: 'Esercitati dal browser su PC o Mac con un microfono o una tastiera MIDI.',
      },
      {
        title: 'Su iPhone / iPad',
        description: 'Scarica dall’App Store. Suona via microfono o MIDI: i tuoi progressi restano sincronizzati.',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: 'Guida al collegamento →',
      },
      {
        title: 'Prova con la tastiera su schermo',
        description: 'Non hai ancora una tastiera MIDI? Diversi esercizi funzionano con la tastiera touch.',
      },
    ],
    appStoreCta: 'Scarica su App Store',
    webCta: 'Inizia gratis',
  },
  requirements: {
    heading: 'Attrezzatura consigliata',
    choiceLinkLabel: 'Scegliere una tastiera MIDI →',
    body: [
      'Con l’ingresso microfono a volte servono le cuffie per evitare che il microfono capti la traccia di accompagnamento.',
      'Per il MIDI consigliamo una tastiera o un pianoforte digitale con almeno 49 tasti.',
      'Vuoi solo provare prima? Alcuni esercizi si suonano direttamente sulla tastiera su schermo.',
    ],
    badges: ['Consigliato: 49+ tasti', 'Compatibile MIDI / piano digitale', 'Prova possibile su schermo'],
  },
  developer: {
    heading: 'Creato da un pianista jazz attivo sulla base della sua esperienza didattica.',
    body: [
      'Jazzify è sviluppato da Toshio Nagayoshi, pianista jazz e insegnante che ha formato oltre 500 studenti.',
      'La maggior parte degli studenti non si blocca per mancanza di talento, ma perché non sa cosa studiare né se sta suonando correttamente.',
      'Jazzify elimina questi ostacoli così puoi sederti da solo davanti al tuo strumento e progredire subito.',
    ],
    stats: ['500+ studenti formati', 'Pianista jazz / insegnante'],
    name: 'Toshio Nagayoshi',
    role: 'Creatore di Jazzify / Pianista jazz',
    photoAlt: 'Lo sviluppatore in concerto in un jazz club',
  },
  pricing: {
    eyebrow: 'PREZZI',
    heading: 'Prezzi',
    lead: 'Prova gratis. Passa a Premium quando sei pronto.',
    freeIntro: [
      'Crea un account gratuito, collega il tuo strumento e prova subito Jazzify.',
      'Nessuna carta di credito richiesta.',
    ],
    trial: {
      heading: 'Prova gratuita di 7 giorni',
      body: [
        'Sul Web la prova gratuita di 7 giorni è riservata ai nuovi abbonamenti a Premium + Coaching ($59.99/mese) partendo da un account Free. Il solo piano Premium, gli upgrade e gli account che hanno già usato una prova non sono idonei.',
        'La prova non inizia alla registrazione gratuita. Per avviare la prova è richiesto un metodo di pagamento; se disdici prima della fine, non viene addebitato nulla.',
      ],
    },
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['Esperienza di base', 'Test connessione MIDI', 'Prova parziale su tastiera su schermo'],
      cta: 'Inizia gratis',
    },
    monthly: {
      name: 'Premium Mensile',
      price: '$24.99',
      jpyAmount: null,
      priceSuffix: '/mese',
      badge: null,
      highlights: [],
      features: [
        'Tutti i corsi',
        'Tutte le modalità di gioco',
        'Corsi mirati',
        'Progressi e titoli',
        'Comunità Discord (abbonamenti a pagamento)',
      ],
      cta: 'Scegli il piano mensile',
    },
    coachingBundle: {
      name: 'Premium + Coaching',
      price: '$59.99',
      jpyAmount: null,
      priceSuffix: '/mese',
      badge: '7 giorni gratis · Nuovo da Free',
      highlights: [{ text: 'Prova gratuita di 7 giorni per il primo passaggio dal piano Free', jpyAmount: null }],
      features: [
        'Tutte le funzioni Premium',
        'Comunità Discord (abbonamenti a pagamento)',
        'Piano di 14 giorni',
        'Lezioni su slide dedicate',
        'Monitoraggio progressi e messaggi',
      ],
      cta: 'Avvia la prova di 7 giorni',
    },
    notes: [
      'Gli abbonati mensili Stripe Premium possono passare subito a Premium + Coaching con addebito proporzionale (senza una nuova prova di 7 giorni).',
      'Disdicibile o modificabile verso Premium in qualsiasi momento. L’accesso resta attivo fino al termine del periodo pagato.',
      'Lo stesso account funziona su Web e iOS, ma la fatturazione è gestita esclusivamente su una sola piattaforma.',
      'Gli sconti promozionali si applicano solo al pagamento via Web e non agli acquisti in-app su App Store iOS.',
      'La fatturazione avviene in dollari statunitensi (USD).',
    ],
  },
  fit: {
    heading: 'Jazzify fa per te?',
    forYouHeading: 'Jazzify fa per te se:',
    forYouItems: [
      'sai già individuare le note sul tuo strumento.',
      'vuoi improvvisare o suonare leggendo sigle di accordi.',
      'hai una tastiera MIDI o un microfono.',
      'preferisci imparare suonando invece di guardare lunghi video.',
    ],
    notForYouHeading: 'Jazzify è meno adatto se:',
    notForYouItems: [
      'cerchi un percorso di pura tecnica classica.',
      'ti avvicini alla tastiera per la primissima volta.',
      'hai solo un pianoforte acustico senza MIDI.',
    ],
  },
  faq: {
    heading: 'Domande frequenti',
    items: [
      {
        question: 'L’ingresso microfono funziona con tutti gli strumenti?',
        answer: ['Sì.', 'Gli strumenti con volume molto basso o intonazione instabile potrebbero essere rilevati con minore precisione.'],
      },
      {
        question: 'Ho bisogno di un microfono speciale?',
        answer: [
          'Puoi iniziare con il microfono integrato.',
          'Per alcuni esercizi le cuffie sono indispensabili affinché la traccia di accompagnamento non disturbi il rilevamento.',
        ],
      },
      {
        question: 'Il mio suono non viene rilevato bene.',
        answer: [
          'Se compaiono note anche quando non suoni, indossa le cuffie per la traccia di accompagnamento.',
          'Avvicina il microfono allo strumento se il volume è troppo basso.',
        ],
      },
      {
        question: 'Non so leggere la musica. È un problema?',
        answer: ['Nessun problema.', 'Molti esercizi usano la visualizzazione della tastiera e l’ear training; la notazione arriva poco alla volta.'],
      },
      {
        question: 'Posso usare il MIDI su iPhone / iPad?',
        answer: ['Sì. Collega la tastiera MIDI tramite USB nell’app iOS Jazzify. Dettagli: '],
        inlineLink: { to: HELP_IOS_MIDI_PATH, label: 'MIDI su iPhone / iPad', suffix: '.' },
      },
      {
        question: 'Il piano gratuito prevede addebiti automatici?',
        answer: ['Nessuna carta di credito è richiesta per il piano gratuito.', 'Paghi solo se avvii un abbonamento.'],
      },
      {
        question: 'Chi può unirsi alla comunità Discord?',
        answer: ['Solo gli abbonati a pagamento (Premium o Premium + Coaching).'],
      },
      {
        question: 'Posso usare lo stesso account su Web e iOS?',
        answer: [
          'Sì. Progressi e corsi sono sincronizzati.',
          'La fatturazione resta però legata a una sola piattaforma alla volta.',
        ],
      },
      {
        question: 'Jazzify è utile se ho già esperienza con il jazz?',
        answer: [
          'Sì, per consolidare accordi, orecchio, frasi e ritmo direttamente suonando.',
          'I contenuti attuali si concentrano soprattutto sulle basi, da principiante a intermedio.',
        ],
      },
    ],
  },
  finalCta: {
    heading: 'Inizia la tua sessione di oggi.',
    body: ['Fai un salto di qualità con un piano di 14 giorni costruito sui tuoi obiettivi.'],
    cta: 'Scopri il coaching',
    note: 'Disponibile come upgrade o direttamente nel piano Coaching.',
  },
  footer: {
    blurb: 'Impara il jazz con un programma su misura per i tuoi obiettivi.',
    serviceHeading: 'Servizio',
    signupLink: 'Registrati',
    loginLink: 'Accedi',
    supportHeading: 'Supporto',
    followHeading: 'Seguici',
    faqLink: 'FAQ',
    iosMidiLink: 'MIDI su iPhone / iPad',
    midiChoiceLink: 'Scegliere una tastiera MIDI',
    contactLink: 'Contatti',
    termsLink: 'Termini',
    privacyLink: 'Privacy',
    tokushohoLink: 'Note legali',
    appStoreAria: 'Scarica Jazzify su App Store',
    xAria: 'Jazzify su X (@jazz_ad_lib)',
    instagramAria: 'Instagram del creatore (@toshio_jazzpiano)',
    youtubeAria: 'YouTube: Jazz Swamp Radio (@jazzswampradio)',
  },
};
