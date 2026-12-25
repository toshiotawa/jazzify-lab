import type { LandingCopy } from '@/components/landing/landingCopy';
import { HELP_IOS_MIDI_PATH, type AudioInterfaceCopy } from '@/components/landing/landingLinks';

const EARPODS_FR = {
  note: 'Pour certains exercices, un casque est nécessaire afin que Jazzify ne confonde pas la piste d’accompagnement ou la démo avec votre jeu. Sur un iPhone USB-C, nous recommandons des écouteurs filaires avec micro intégré.',
  label: 'Voir les Apple EarPods (USB-C)',
  url: 'https://www.apple.com/fr/shop/product/myqy3zm/a/earpods-usb-c',
};

const AMS_22_FR: AudioInterfaceCopy = {
  title: 'Connecter une guitare, une basse ou un micro externe',
  intro: 'Une interface audio vous permet de brancher directement votre guitare ou votre basse, ou de placer un micro externe tout près de votre instrument.',
  setup: 'La ZOOM AMS-22 a fonctionné sans alimentation externe avec un iPhone USB-C lors de nos tests. Selon votre appareil, une alimentation via DC 5V peut être nécessaire. Branchez votre instrument ou micro sur MIC/GUITAR, votre casque sur la prise 3,5 mm et désactivez LOOPBACK.',
  label: 'Voir la ZOOM AMS-22 sur le site officiel',
  url: 'https://zoomcorp.com/fr/fr/interfaces-audio/interfaces-audio/ams-series/',
};

export const FR_OVERSEAS_COACHING = {
  seo: 'Obtenez un programme de 14 jours et des exercices quotidiens adaptés à votre questionnaire, avec des réponses au jour le jour.',
  solution: 'Des réponses quotidiennes vous accompagnent à chaque bloc de travail.',
};

export const FR_JAPAN_COACHING = {
  seo: 'Obtenez un programme de 14 jours, des exercices quotidiens et un retour complet tous les 14 jours.',
  solution: 'Réponses aux messages environ une fois par jour. Un bilan et l’objectif suivant tous les 14 jours.',
};

export const COPY_FR: LandingCopy = {
  seo: {
    title: 'Jazzify | Votre parcours quotidien pour progresser en jazz.',
    description: FR_OVERSEAS_COACHING.seo,
  },
  header: {
    nav: [
      { id: 'community', label: 'Communauté' },
      { id: 'pricing', label: 'Tarifs' },
      { id: 'faq', label: 'FAQ' },
    ],
    login: 'Connexion',
    signup: 'S’inscrire',
    logoAlt: 'Logo Jazzify',
  },
  hero: {
    titleLines: ['Votre parcours quotidien', 'pour progresser en jazz.'],
    subtitle: ['Confiez l’organisation de vos séances à Jazzify. Jouez simplement sur votre instrument.'],
    demoCta: 'Essayer',
    signupCta: 'S’inscrire',
    appStoreCta: 'App Store',
    note: 'Aucune carte bancaire requise pour l’inscription gratuite / clavier à l’écran ou clavier MIDI',
    videoAlt: 'Gameplay du mode Survival de Jazzify',
    videoBadge: 'Votre jeu évalué en temps réel',
  },
  campaign: null,
  community: {
    eyebrow: 'COMMUNAUTÉ',
    heading: 'Gardez le rythme aux côtés d’autres musiciens.',
    lead: 'Communauté Discord (abonnements payants uniquement)',
    body: [
      'Partagez vos progrès, posez vos questions et échangez avec d’autres passionnés de jazz.',
    ],
    communities: ['Global Discord Community'],
    imageAlt: 'Communauté Discord Jazzify',
    cta: 'Commencer gratuitement',
    note: 'L’accès à la communauté Discord est inclus dans Premium et Premium + Coaching.',
  },
  promoVideo: {
    eyebrow: 'VIDÉO DE PRÉSENTATION',
    heading: 'Découvrez Jazzify en 90 secondes.',
    sub: ['Regardez comment la pratique du jazz devient un jeu — avec le son.'],
    videoAlt: 'Vidéo de présentation Jazzify',
  },
  demo: {
    eyebrow: 'DÉMO INTERACTIVE',
    heading: 'Jouez une minute avant de lire la suite.',
    sub: [
      'Testez le tutoriel du mode Survival directement sur cette page.',
      'Jouez avec le clavier à l’écran ou votre clavier MIDI.',
    ],
    startButton: 'Lancer la démo',
    finishCta: 'Commencer gratuitement',
    midiLabel: 'Utiliser un clavier MIDI (facultatif)',
    midiHelper: 'Pas d’appareil sous la main ? Touchez ou cliquez sur les touches à l’écran.',
    loading: 'Chargement de la démo…',
    exit: 'Quitter',
    lazyPlaceholder: 'La démo se charge lorsque vous faites défiler jusqu’ici.',
  },
  pain: {
    heading: ['Vous comprenez la théorie.', 'Mais vos mains hésitent encore.'],
    cards: [
      'Vous connaissez des accords, mais vous ne savez pas les placer dans un morceau.',
      'Vous regardez des leçons, sans savoir quoi travailler ensuite.',
      'Quand l’improvisation arrive, vos mains se figent.',
      'Répéter des gammes ne donne pas l’impression de faire de la musique.',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: 'Sachez exactement quoi travailler aujourd’hui.',
        paragraphs: ['Votre questionnaire génère un plan de 14 jours et vos objectifs du jour.'],
        imageAlt: 'Exemple de programme d’entraînement sur 14 jours',
      },
      {
        title: 'Progressez en jouant.',
        paragraphs: ['Vous pratiquez directement à travers des modes de jeu.'],
        imageAlt: 'Gameplay de Chord Run',
      },
      {
        title: 'Avec votre propre instrument.',
        paragraphs: ['Utilisez l’entrée microphone pour le saxophone, la guitare et d’autres instruments.'],
        imageAlt: 'Gameplay où vous rejouez une phrase entendue',
      },
    ],
  },
  instrumentInput: {
    eyebrow: 'VOTRE INSTRUMENT',
    headingLines: ['Pratiquez sur votre instrument,', 'tel qu’il est.'],
    lead: 'Le piano et les claviers se connectent en MIDI. Guitare, basse, saxophone, vents et voix passent par le micro. Chaque note est évaluée en temps réel.',
    midi: {
      label: 'Connexion MIDI',
      title: 'Piano & claviers',
      instruments: ['Piano', 'Piano numérique', 'Clavier MIDI'],
      description: 'Branchez un clavier MIDI ou un piano numérique : chaque touche jouée est détectée avec précision.',
      imageAlt: 'iPhone relié à un clavier MIDI via USB-C',
    },
    audio: {
      label: 'Entrée micro',
      title: 'Guitare, vents, voix & plus',
      instruments: ['Guitare', 'Basse', 'Saxophone', 'Trompette et autres vents', 'Voix'],
      description: 'Jazzify détecte votre hauteur de note en temps réel via le microphone de votre téléphone ou ordinateur.',
      accessory: EARPODS_FR,
      audioInterface: AMS_22_FR,
      imageAlt: 'Guitare acoustique à côté d’un iPhone avec écouteurs USB-C filaires',
    },
    note: 'Quel que soit votre type d’entrée, vous accédez aux mêmes cours et aux mêmes jeux.',
  },
  mainQuest: {
    heading: 'Votre premier objectif : jouer un blues en C complet.',
    body: [
      'Suivez votre programme à votre propre rythme.',
      'L’écran vous indique toujours précisément la prochaine étape.',
    ],
    note: 'Votre premier cap : interpréter un blues en C du début à la fin.',
    imageAlt: 'Vue des chapitres du cours',
  },
  roadmap: {
    eyebrow: 'PREMIER OBJECTIF',
    heading: 'Le chemin vers votre blues en C',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: 'Étape 1',
        title: 'Improviser avec une ou deux notes',
        description: 'Commencez simplement et testez vos premières phrases sur la piste d’accompagnement.',
      },
      {
        blockNumber: 2,
        chapter: 'Étape 2',
        title: 'Ajouter les accords essentiels',
        description: 'Entraînez vos accords de blues jusqu’à ce qu’ils tombent naturellement sous vos doigts.',
      },
      {
        blockNumber: 3,
        chapter: 'Étape 3',
        title: 'Rester dans le rythme',
        description: 'Gardez le groove et maintenez vos mains en mouvement.',
      },
      {
        blockNumber: 4,
        chapter: 'Étape 4',
        title: 'Suivre la forme du blues',
        description: 'Enchaînez accords et phrases tout au long de la progression.',
      },
      {
        blockNumber: 5,
        chapter: 'Étape 5',
        title: 'Jouer du début à la fin',
        description: 'Interprétez un blues en C complet : thème → improvisation → thème.',
      },
      {
        blockNumber: null,
        chapter: 'Ensuite',
        title: 'Approfondir avec des cours ciblés',
        description: 'Voicings à deux mains, formation auditive, Chord Runs et plus encore — thème par thème.',
      },
    ],
    freeBadge: 'Gratuit',
    note: '',
  },
  beforeAfter: {
    heading: 'Changez votre méthode — et votre jeu évolue.',
    beforeLabel: 'Avant',
    beforeItems: [
      'Vous ne savez pas quoi travailler aujourd’hui',
      'Impossible de savoir si vous jouez juste',
      'Difficile de tester vos acquis sur un accompagnement',
      'Les exercices ne se transforment pas en réflexes musicaux',
    ],
    afterLabel: 'Après',
    afterItems: [
      'Votre séance du jour est déjà prête',
      'Chaque note reçoit un retour immédiat',
      'Vous jouez directement sur la piste d’accompagnement',
      'Chaque quête terminée renforce réellement votre jeu',
    ],
  },
  courses: {
    heading: 'Ce que vous pouvez apprendre',
    body: ['Progressez grâce à des cours structurés autour d’objectifs musicaux précis.'],
    items: [
      {
        title: 'Bases des accords',
        description: 'Entraînez les accords essentiels du jazz jusqu’à ce qu’ils deviennent des réflexes.',
      },
      {
        title: 'Rythme & mise en place',
        description: 'Restez ancré dans le groove et maintenez la fluidité de vos phrases.',
      },
      {
        title: 'Formation auditive',
        description: 'Rejouez des notes et courtes phrases à l’oreille pour relier l’oreille à la main.',
      },
      {
        title: 'Improvisation',
        description: 'Partez de quelques notes et construisez vos lignes pas à pas.',
      },
      {
        title: 'Voicings à deux mains',
        description: 'Travaillez des voicings riches à deux mains pour le comping et le piano solo.',
      },
    ],
    imageAlt: 'Carte des quêtes pour les cours ciblés',
  },
  modes: {
    eyebrow: 'COMMENT ÇA MARCHE',
    heading: 'Restez régulier grâce au jeu.',
    chordRun: {
      title: 'Chord Run',
      tagline: 'Jouez des accords pour courir et sauter.',
      description: ['Répétez des formes d’accords en jouant jusqu’à les automatiser.'],
      imageAlt: 'Gameplay de Chord Run',
    },
    survival: {
      title: 'Survival',
      tagline: 'Jouez les bonnes notes. Survivez.',
      description: ['Enchaînez les bonnes notes et accords jusqu’à la fin du chrono.'],
      imageAlt: 'Gameplay de Survival',
    },
    battle: {
      title: 'Battle',
      tagline: 'Écoutez, puis répondez.',
      description: ['Écoutez une phrase et rejouez-la directement sur votre instrument.'],
      imageAlt: 'Gameplay de Battle',
    },
    viralTweet: {
      translationText:
        'Et si un jeu pour apprendre le jazz reposait uniquement sur la parade ? L’adversaire joue une phrase → vous rejouez exactement les mêmes notes en rythme → parade réussie.',
    },
    chordRunDemo: {
      heading: 'Jouez à Chord Run maintenant',
      caption: 'Directement dans votre navigateur. Choisissez EASY (notes simples) ou NORMAL (voicings ii–V–I).',
      startLabel: 'Jouer à Chord Run',
      thumbnailAlt: 'Aperçu de Chord Run',
      iframeTitle: 'Démo Chord Run',
      midiNote: 'Jouez avec un clavier MIDI ou le clavier à l’écran.',
      iosNote: 'Les navigateurs sur iPhone et iPad ne prennent pas en charge le MIDI. Utilisez l’application.',
    },
  },
  platforms: {
    heading: 'Ce qu’il vous faut pour démarrer',
    body: ['Utilisez Jazzify sur ordinateur ou via l’application iPhone/iPad avec le même compte.'],
    cards: [
      {
        title: 'Sur le Web',
        description: 'Pratiquez depuis un navigateur PC ou Mac avec un micro ou un clavier MIDI.',
      },
      {
        title: 'Sur iPhone / iPad',
        description: 'Téléchargez depuis l’App Store. Jouez au micro ou en MIDI — votre progression reste synchronisée.',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: 'Guide de connexion →',
      },
      {
        title: 'Essayer au clavier à l’écran',
        description: 'Pas encore de clavier MIDI ? Plusieurs exercices fonctionnent avec le clavier tactile.',
      },
    ],
    appStoreCta: 'Télécharger dans l’App Store',
    webCta: 'Commencer gratuitement',
  },
  requirements: {
    heading: 'Équipement recommandé',
    choiceLinkLabel: 'Choisir un clavier MIDI →',
    body: [
      'Avec l’entrée micro, un casque est parfois nécessaire pour éviter que la piste d’accompagnement ne soit captée.',
      'Pour le MIDI, nous recommandons un clavier ou piano numérique d’au moins 49 touches.',
      'Envie de tester d’abord ? Certains exercices se jouent directement au clavier à l’écran.',
    ],
    badges: ['Recommandé : 49+ touches', 'Compatible MIDI / piano numérique', 'Test possible à l’écran'],
  },
  developer: {
    heading: 'Conçu par un pianiste de jazz actif à partir de son expérience d’enseignant.',
    body: [
      'Jazzify est développé par Toshio Nagayoshi, pianiste de jazz et professeur ayant formé plus de 500 élèves.',
      'La plupart des élèves ne bloquent pas par manque de talent, mais faute de savoir quoi pratiquer et si leur jeu est juste.',
      'Jazzify supprime ces freins pour que vous puissiez vous asseoir seul devant votre instrument et avancer immédiatement.',
    ],
    stats: ['500+ élèves formés', 'Pianiste de jazz / enseignant'],
    name: 'Toshio Nagayoshi',
    role: 'Créateur de Jazzify / Pianiste de jazz',
    photoAlt: 'Le développeur en concert dans un club de jazz',
  },
  pricing: {
    eyebrow: 'TARIFS',
    heading: 'Tarifs',
    lead: 'Essayez gratuitement. Passez à Premium quand vous êtes prêt.',
    freeIntro: [
      'Créez un compte gratuit, branchez votre instrument et découvrez Jazzify immédiatement.',
      'Aucune carte bancaire requise.',
    ],
    trial: {
      heading: 'Essai gratuit de 7 jours',
      body: [
        'Sur le Web, l’essai gratuit de 7 jours est réservé aux nouveaux abonnements à Premium + Coaching ($59.99/mois) depuis un compte Free. Premium seul, les mises à niveau et les comptes ayant déjà utilisé un essai ne sont pas éligibles.',
        'L’essai ne démarre pas à l’inscription gratuite. Un moyen de paiement est requis au lancement de l’essai ; si vous annulez avant la fin, rien n’est facturé.',
      ],
    },
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['Expérience de base', 'Test de connexion MIDI', 'Essai partiel au clavier à l’écran'],
      cta: 'Commencer gratuitement',
    },
    monthly: {
      name: 'Premium Mensuel',
      price: '$24.99',
      jpyAmount: null,
      priceSuffix: '/mois',
      badge: null,
      highlights: [],
      features: [
        'Tous les cours',
        'Tous les modes de jeu',
        'Cours ciblés',
        'Progression & titres',
        'Communauté Discord (abonnements payants)',
      ],
      cta: 'Choisir le plan mensuel',
    },
    coachingBundle: {
      name: 'Premium + Coaching',
      price: '$59.99',
      jpyAmount: null,
      priceSuffix: '/mois',
      badge: '7 jours gratuits · Nouveau depuis Free',
      highlights: [{ text: 'Essai gratuit de 7 jours pour la première souscription depuis Free', jpyAmount: null }],
      features: [
        'Toutes les fonctionnalités Premium',
        'Communauté Discord (abonnements payants)',
        'Programme de 14 jours',
        'Leçons sur diapositives dédiées',
        'Suivi de progression & messagerie',
      ],
      cta: 'Démarrer l’essai de 7 jours',
    },
    notes: [
      'Les membres mensuels Stripe Premium peuvent passer immédiatement à Premium + Coaching avec facturation au prorata (sans nouvel essai de 7 jours).',
      'Résiliable ou modifiable vers Premium à tout moment. L’accès reste actif jusqu’à la fin de la période payée.',
      'Un seul compte fonctionne sur le Web et iOS, mais la facturation est gérée exclusivement sur une plateforme.',
      'Les remises promotionnelles s’appliquent uniquement au paiement sur le Web et non aux achats intégrés sur l’App Store iOS.',
      'La facturation est effectuée en dollars américains (USD).',
    ],
  },
  fit: {
    heading: 'Jazzify est-il fait pour vous ?',
    forYouHeading: 'Jazzify est fait pour vous si :',
    forYouItems: [
      'vous savez déjà repérer les notes sur votre instrument.',
      'vous souhaitez improviser ou jouer à partir de grilles d’accords.',
      'vous disposez d’un clavier MIDI ou d’un micro.',
      'vous préférez apprendre en jouant plutôt qu’en regardant de longues vidéos.',
    ],
    notForYouHeading: 'Jazzify est moins adapté si :',
    notForYouItems: [
      'vous recherchez un enseignement de technique classique pure.',
      'vous découvrez entièrement le clavier pour la toute première fois.',
      'vous n’avez qu’un piano acoustique sans MIDI.',
    ],
  },
  faq: {
    heading: 'Questions fréquentes',
    items: [
      {
        question: 'L’entrée micro fonctionne-t-elle avec tous les instruments ?',
        answer: ['Oui.', 'Les instruments faibles ou à hauteur instable peuvent être reconnus moins précisément.'],
      },
      {
        question: 'Ai-je besoin d’un microphone spécial ?',
        answer: [
          'Vous pouvez commencer avec le micro intégré.',
          'Pour certains exercices, un casque est indispensable afin que la piste d’accompagnement ne perturbe pas la détection.',
        ],
      },
      {
        question: 'Mon son n’est pas bien détecté.',
        answer: [
          'Si des notes se déclenchent sans que vous jouiez, mettez un casque pour la piste d’accompagnement.',
          'Rapprochez le micro de votre instrument si le volume est trop faible.',
        ],
      },
      {
        question: 'Je ne sais pas lire la musique. Est-ce un problème ?',
        answer: ['Pas du tout.', 'De nombreux exercices utilisent la vue clavier et l’oreille ; la notation s’ajoute progressivement.'],
      },
      {
        question: 'Puis-je utiliser le MIDI sur iPhone / iPad ?',
        answer: ['Oui. Connectez votre clavier MIDI en USB dans l’app iOS Jazzify. Détails : '],
        inlineLink: { to: HELP_IOS_MIDI_PATH, label: 'MIDI sur iPhone / iPad', suffix: '.' },
      },
      {
        question: 'Le forfait gratuit entraîne-t-il une facturation automatique ?',
        answer: ['Aucune carte bancaire n’est requise pour le forfait gratuit.', 'Vous n’êtes facturé que si vous démarrez un abonnement.'],
      },
      {
        question: 'Qui peut rejoindre la communauté Discord ?',
        answer: ['Uniquement les membres payants (Premium ou Premium + Coaching).'],
      },
      {
        question: 'Puis-je utiliser le même compte sur le Web et iOS ?',
        answer: [
          'Oui. Progression et cours sont synchronisés.',
          'La facturation reste toutefois exclusive à une seule plateforme.',
        ],
      },
      {
        question: 'Jazzify est-il utile si j’ai déjà de l’expérience en jazz ?',
        answer: [
          'Oui, pour renforcer vos accords, votre oreille, vos phrases et votre rythme en jouant.',
          'Le contenu actuel cible surtout les bases, de débutant à intermédiaire.',
        ],
      },
    ],
  },
  finalCta: {
    heading: 'Commencez votre séance d’aujourd’hui.',
    body: ['Franchissez un cap avec un programme de 14 jours adapté à vos objectifs.'],
    cta: 'Découvrir le coaching',
    note: 'Disponible en mise à niveau ou directement dans le forfait Coaching.',
  },
  footer: {
    blurb: 'Apprenez le jazz avec un programme adapté à vos objectifs.',
    serviceHeading: 'Service',
    signupLink: 'S’inscrire',
    loginLink: 'Connexion',
    supportHeading: 'Support',
    followHeading: 'Suivre',
    faqLink: 'FAQ',
    iosMidiLink: 'MIDI sur iPhone / iPad',
    midiChoiceLink: 'Choisir un clavier MIDI',
    contactLink: 'Contact',
    termsLink: 'Conditions',
    privacyLink: 'Confidentialité',
    tokushohoLink: 'Mentions légales',
    appStoreAria: 'Télécharger Jazzify dans l’App Store',
    xAria: 'Jazzify sur X (@jazz_ad_lib)',
    instagramAria: 'Instagram du créateur (@toshio_jazzpiano)',
    youtubeAria: 'YouTube : Jazz Swamp Radio (@jazzswampradio)',
  },
};
