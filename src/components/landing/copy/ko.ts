import type { LandingCopy } from '@/components/landing/landingCopy';
import { HELP_IOS_MIDI_PATH, type AudioInterfaceCopy } from '@/components/landing/landingLinks';

const EARPODS_KO = {
  note: '일부 연습의 경우, Jazzify가 반주 트랙이나 데모를 사용자의 연주와 혼동하지 않도록 헤드폰이 필요합니다. USB-C 아이폰의 경우, 내장 마이크가 있는 유선 헤드폰을 권장합니다.',
  label: 'Apple 이어팟(USB-C) 보기',
  url: 'https://www.apple.com/kr/shop/product/myqy3zm/a/earpods-usb-c',
};

const AMS_22_KO: AudioInterfaceCopy = {
  title: '기타, 베이스 또는 외부 마이크 연결',
  intro: '오디오 인터페이스를 사용하면 기타나 베이스를 직접 연결하거나 외부 마이크를 악기 바로 가까이에 놓을 수 있습니다.',
  setup: '저희가 테스트한 결과, ZOOM AMS-22는 USB-C 아이폰과 함께 외부 전원 없이 작동했습니다. 기기에 따라 DC 5V 전원 공급이 필요할 수 있습니다. 악기 또는 마이크를 MIC/GUITAR에 연결하고, 헤드폰을 3.5mm 잭에 연결한 다음 LOOPBACK을 비활성화하세요.',
  label: '공식 웹사이트에서 ZOOM AMS-22 보기',
  url: 'https://zoomcorp.com/en/interfaces-audio/interfaces-audio/ams-series/',
};

export const KO_OVERSEAS_COACHING = {
  seo: '설문 조사에 맞춘 14일 프로그램과 매일 운동을 받고 매일 답변을 얻으세요.',
  solution: '각 작업 블록마다 매일 답변이 제공됩니다.',
};

export const KO_JAPAN_COACHING = {
  seo: '14일 프로그램, 매일 운동, 14일마다 제공되는 종합 피드백을 받아보세요.',
  solution: '하루에 한 번 정도 메시지에 답장합니다. 14일마다 진행 상황 점검 및 다음 목표 설정.',
};

export const COPY_KO: LandingCopy = {
  seo: {
    title: 'Jazzify | 재즈 실력을 향상시키기 위한 매일의 여정.',
    description: KO_OVERSEAS_COACHING.seo,
  },
  header: {
    nav: [
      { id: 'community', label: '커뮤니티' },
      { id: 'pricing', label: '요금' },
      { id: 'faq', label: 'FAQ' },
    ],
    login: '로그인',
    signup: '가입하기',
    logoAlt: 'Jazzify 로고',
  },
  hero: {
    titleLines: ['귀하의 일상 여정', '재즈 실력을 향상시키기 위해 말이죠.'],
    subtitle: ['세션 준비는 Jazzify에 맡기세요. 그냥 악기를 연주하세요.'],
    demoCta: '체험하기',
    signupCta: '가입하기',
    appStoreCta: 'App Store',
    note: '무료 가입에 신용카드 필요 없음 / 온스크린 키보드 또는 MIDI 키보드',
    videoAlt: '재즈파이 서바이벌 모드 게임 플레이',
    videoBadge: '실시간으로 평가되는 귀하의 플레이',
  },
  campaign: null,
  community: {
    eyebrow: '커뮤니티',
    heading: '다른 뮤지션들과 함께 리듬을 유지하세요.',
    lead: '디스코드 커뮤니티(유료 구독 전용)',
    body: [
      '여러분의 발전 과정을 공유하고, 질문을 던지고, 다른 재즈 애호가들과 교류하세요.',
    ],
    communities: ['글로벌 디스코드 커뮤니티'],
    imageAlt: 'Jazzify 디스코드 커뮤니티',
    cta: '무료로 시작하기',
    note: '디스코드 커뮤니티 이용 권한은 프리미엄 및 프리미엄 + 코칭에 포함되어 있습니다.',
  },
  promoVideo: {
    eyebrow: '프레젠테이션 동영상',
    heading: '90초 만에 재즈파이를 알아보세요.',
    sub: ['재즈 연주가 어떻게 소리를 가지고 노는 놀이가 되는지 보세요.'],
    videoAlt: 'Jazzify 소개 동영상',
  },
  demo: {
    eyebrow: '대화형 데모',
    heading: '나머지를 읽기 전에 잠시 플레이해 보세요.',
    sub: [
      '이 페이지에서 바로 서바이벌 모드 튜토리얼을 체험해 보세요.',
      '화면 키보드 또는 MIDI 키보드로 연주하세요.',
    ],
    startButton: '데모 시작하기',
    finishCta: '무료로 시작하기',
    midiLabel: 'MIDI 키보드 사용(선택 사항)',
    midiHelper: '기기가 없으신가요? 화면의 키를 터치하거나 클릭하세요.',
    loading: '데모 로딩 중...',
    exit: 'Quitter',
    lazyPlaceholder: '여기까지 스크롤하면 데모가 로드됩니다.',
  },
  pain: {
    heading: ['이론은 이해하셨죠.', '하지만 당신의 손은 여전히 망설이고 있습니다.'],
    cards: [
      '코드는 알고 있지만 곡에 넣는 방법을 모르겠어요.',
      '다음에는 무엇을 공부해야 할지 모르면서 수업을 보고 계시네요.',
      '즉흥 연주가 시작되면 손이 굳어버립니다.',
      '음계를 반복하는 것은 음악을 하는 것 같은 느낌을 주지 않습니다.',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: '오늘 무엇을 해야 하는지 정확히 파악하세요.',
        paragraphs: ['설문지를 통해 14일 계획과 일일 목표가 생성됩니다.'],
        imageAlt: '14일 트레이닝 프로그램 예시',
      },
      {
        title: '플레이하면서 실력을 향상시키세요.',
        paragraphs: ['게임 모드를 통해 직접 연습합니다.'],
        imageAlt: '코드 런 게임 플레이',
      },
      {
        title: '자신의 악기로.',
        paragraphs: ['색소폰, 기타 및 기타 악기에 마이크 입력을 사용하세요.'],
        imageAlt: '들었던 문장을 다시 말하는 게임 플레이',
      },
    ],
  },
  instrumentInput: {
    eyebrow: '귀하의 악기',
    headingLines: ['악기를 연습하고,', '있는 그대로 말이죠.'],
    lead: '피아노와 키보드는 MIDI로 연결됩니다. 기타, 베이스, 색소폰, 관악기, 보컬은 마이크를 통해 연결됩니다. 각 음표는 실시간으로 평가됩니다.',
    midi: {
      label: 'MIDI 연결',
      title: '피아노 및 키보드',
      instruments: ['Piano', '디지털 피아노', 'MIDI 키보드'],
      description: 'MIDI 키보드 또는 디지털 피아노를 연결하세요. 연주하는 각 건반이 정확하게 감지됩니다.',
      imageAlt: 'USB-C를 통해 MIDI 키보드에 연결된 iPhone',
    },
    audio: {
      label: '마이크 입력',
      title: '기타, 관악기, 보컬 등',
      instruments: ['Guitare', 'Basse', 'Saxophone', '트럼펫 및 기타 관악기', 'Voix'],
      description: '재즈파이는 휴대전화나 컴퓨터의 마이크를 통해 실시간으로 음정을 감지합니다.',
      accessory: EARPODS_KO,
      audioInterface: AMS_22_KO,
      imageAlt: '유선 USB-C 이어폰이 있는 iPhone 옆에 놓인 어쿠스틱 기타',
    },
    note: '입장 유형에 관계없이 동일한 수업과 게임에 액세스할 수 있습니다.',
  },
  mainQuest: {
    heading: '첫 번째 목표: C장조의 완전한 블루스를 연주하세요.',
    body: [
      '본인의 페이스에 맞춰 프로그램을 진행하세요.',
      '화면에는 항상 다음 단계가 정확하게 표시됩니다.',
    ],
    note: '첫 번째 목표: 처음부터 끝까지 C 코드 블루스를 연주하세요.',
    imageAlt: '강좌의 챕터 보기',
  },
  roadmap: {
    eyebrow: '첫 번째 목표',
    heading: 'C 코드 블루스를 위한 길',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: '1단계',
        title: '하나 또는 두 개의 음으로 즉흥 연주하기',
        description: '간단하게 시작하여 반주 트랙에 맞춰 첫 번째 문장을 연습해 보세요.',
      },
      {
        blockNumber: 2,
        chapter: '2단계',
        title: '핵심 계약 추가',
        description: '손가락으로 자연스럽게 연주할 수 있을 때까지 블루스 코드를 연습하세요.',
      },
      {
        blockNumber: 3,
        chapter: '3단계',
        title: '리듬 유지하기',
        description: '그루브를 유지하고 손을 계속 움직이세요.',
      },
      {
        blockNumber: 4,
        chapter: '한 발 나와',
        title: '블루스의 형식을 따르기',
        description: '진행하는 동안 코드와 프레이즈를 연결하세요.',
      },
      {
        blockNumber: 5,
        chapter: '5단계',
        title: '처음부터 끝까지 플레이하기',
        description: 'C장조의 블루스를 전체적으로 연주하세요. 테마 → 즉흥 연주 → 테마.',
      },
      {
        blockNumber: null,
        chapter: 'Ensuite',
        title: '맞춤형 강의로 심화 학습',
        description: '양손 보이싱, 청음 훈련, 코드 런 등 — 주제별로.',
      },
    ],
    freeBadge: 'Gratuit',
    note: '',
  },
  beforeAfter: {
    heading: '방법을 바꾸면 게임이 달라집니다.',
    beforeLabel: 'Avant',
    beforeItems: [
      '오늘 무엇을 해야 할지 모르겠어요',
      '올바르게 연주하고 있는지 알 수 없습니다.',
      '코칭을 통해 학습한 내용을 테스트하기가 어렵습니다.',
      '연습이 음악적 반사로 변하지 않습니다.',
    ],
    afterLabel: '- 나중에 그랬죠',
    afterItems: [
      '오늘의 세션이 이미 준비되어 있습니다.',
      '각 점수에 대해 즉각적인 피드백이 제공됩니다.',
      '반주 트랙에서 바로 연주합니다.',
      '완료한 각 퀘스트는 실제로 게임을 강화합니다.',
    ],
  },
  courses: {
    heading: '배울 수 있는 것',
    body: ['구체적인 음악적 목표를 중심으로 구성된 수업을 통해 실력을 향상시키세요.'],
    items: [
      {
        title: '계약의 근거',
        description: '재즈의 기본 코드가 반사적으로 나올 때까지 연습하세요.',
      },
      {
        title: '리듬 및 배치',
        description: '그루브에 집중하고 문장의 흐름을 유지하세요.',
      },
      {
        title: '청음 훈련',
        description: '귀로 듣고 음표와 짧은 악구를 다시 연주하여 귀와 손을 연결하세요.',
      },
      {
        title: 'Improvisation',
        description: '몇 개의 음표에서 시작하여 단계별로 선을 만드세요.',
      },
      {
        title: '양손 보이싱',
        description: '컴핑과 솔로 피아노를 위한 풍부한 양손 보이싱을 연습하세요.',
      },
    ],
    imageAlt: '대상 수업 퀘스트 지도',
  },
  modes: {
    eyebrow: '어떻게 되어가고 있으세요?&#x0D;',
    heading: '게임을 통해 꾸준히 연습하세요.',
    chordRun: {
      title: 'Chord Run',
      tagline: '화음을 연주하여 달리고 점프하세요.',
      description: ['자동화될 때까지 연주하면서 코드 형태를 반복하세요.'],
      imageAlt: '코드 런 게임 플레이',
    },
    survival: {
      title: 'Survival',
      tagline: '올바른 음을 연주하세요. 살아남으세요.',
      description: ['시간이 다 될 때까지 올바른 음과 화음을 연주하세요.'],
      imageAlt: '서바이벌 게임 플레이',
    },
    battle: {
      title: 'Battle',
      tagline: '경청한 후 답변하세요.',
      description: ['프레이즈를 듣고 바로 악기로 연주해 보세요.'],
      imageAlt: '전투 게임 플레이',
    },
    viralTweet: {
      translationText:
        '재즈를 배우는 게임이 오직 패러디에만 기반한다면 어떨까요? 상대가 프레이즈를 연주합니다 → 여러분은 정확히 동일한 음을 리듬에 맞춰 다시 연주합니다 → 방어 성공.',
    },
    chordRunDemo: {
      heading: '지금 코드 런을 플레이하세요',
      caption: '브라우저에서 바로 이용하세요. EASY(단일 음) 또는 NORMAL(ii–V–I 보이싱)을 선택하세요.',
      startLabel: '코드 런 플레이하기',
      thumbnailAlt: '코드 런 개요',
      iframeTitle: '코드 런 데모',
      midiNote: 'MIDI 키보드 또는 화면 키보드로 연주하세요.',
      iosNote: 'iPhone 및 iPad의 브라우저는 MIDI를 지원하지 않습니다. 앱을 사용하세요.',
    },
  },
  platforms: {
    heading: '시작하는 데 필요한 것',
    body: ['동일한 계정으로 컴퓨터에서 또는 iPhone/iPad 앱을 통해 Jazzify를 사용하세요.'],
    cards: [
      {
        title: '웹에서',
        description: '마이크나 MIDI 키보드가 있는 PC 또는 Mac 브라우저에서 연습하세요.',
      },
      {
        title: 'iPhone/iPad에서',
        description: 'App Store에서 다운로드하세요. 마이크나 MIDI로 연주하세요. 진행 상황이 계속 동기화됩니다.',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: '로그인 가이드 →',
      },
      {
        title: '화면 키보드로 시도하기',
        description: '아직 MIDI 키보드가 없으신가요? 여러 연습이 터치 키보드로 가능합니다.',
      },
    ],
    appStoreCta: 'App Store에서 다운로드',
    webCta: '무료로 시작하기',
  },
  requirements: {
    heading: '권장 장비',
    choiceLinkLabel: 'MIDI 키보드 선택 →',
    body: [
      '마이크 입력이 있는 경우, 반주 트랙이 캡처되는 것을 방지하기 위해 헤드폰이 필요한 경우가 있습니다.',
      'MIDI의 경우, 49키 이상의 키보드 또는 디지털 피아노를 권장합니다.',
      '먼저 체험해보고 싶으신가요? 일부 연습은 화면의 키보드로 바로 진행할 수 있습니다.',
    ],
    badges: ['권장: 49개 이상의 키', 'MIDI/디지털 피아노 호환', '화면에서 테스트 가능'],
  },
  developer: {
    heading: '교사로서의 경험을 바탕으로 활동 중인 재즈 피아니스트가 고안했습니다.',
    body: [
      '재즈파이는 재즈 피아니스트이자 500명 이상의 학생을 가르친 교사인 나카요시 도시오가 개발했습니다.',
      '대부분의 학생들은 재능이 부족해서가 아니라 무엇을 연습해야 할지, 연주가 올바른지 알지 못해서 막힙니다.',
      'Jazzify는 이러한 장애물을 제거하여 여러분이 혼자 악기 앞에 앉아 즉시 연주를 시작할 수 있도록 합니다.',
    ],
    stats: ['500명 이상의 교육생', '재즈 피아니스트 / 강사'],
    name: '나가요시 도시오',
    role: '재즈파이(Jazzify) 창립자 / 재즈 피아니스트',
    photoAlt: '재즈 클럽에서 공연하는 개발자',
  },
  pricing: {
    eyebrow: 'TARIFS',
    heading: '요금',
    lead: '무료로 체험해 보세요. 준비가 되면 프리미엄으로 업그레이드하세요.',
    freeIntro: [
      '무료 계정을 만들고 악기를 연결하여 즉시 재즈파이를 경험해 보세요.',
      '신용카드가 필요하지 않습니다.',
    ],
    trial: {
      heading: '7일 무료 체험',
      body: [
        '웹에서는 7일 무료 체험이 프리 계정에서 프리미엄 + 코칭($59.99/월) 신규 구독에 한해 제공됩니다. 프리미엄 단독, 업그레이드 및 이미 체험판을 사용한 계정은 대상이 아닙니다.',
        '무료 등록 시에는 체험이 시작되지 않습니다. 체험 시작 시 결제 수단이 필요합니다. 체험이 끝나기 전에 취소하시면 요금이 청구되지 않습니다.',
      ],
    },
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['기본 경험', '로그인 시험', '화면 키보드 부분 테스트'],
      cta: '무료로 시작하기',
    },
    monthly: {
      name: '월간 프리미엄',
      price: '$24.99',
      jpyAmount: null,
      priceSuffix: '/mois',
      badge: null,
      highlights: [],
      features: [
        '모든 강좌',
        '모든 게임 모드',
        '맞춤형 강의',
        '진행 상황 및 타이틀',
        '디스코드 커뮤니티(유료 구독)',
      ],
      cta: '월간 플랜 선택',
    },
    coachingBundle: {
      name: '프리미엄 + 코칭',
      price: '$59.99',
      jpyAmount: null,
      priceSuffix: '/mois',
      badge: '7일 무료 · Free 신규 기능',
      highlights: [{ text: 'Free 플랜에서 첫 구독 시 7일 무료 체험', jpyAmount: null }],
      features: [
        '모든 프리미엄 기능',
        '디스코드 커뮤니티(유료 구독)',
        '14일 프로그램',
        '전용 슬라이드의 수업',
        '진행 상황 추적 및 메시지',
      ],
      cta: '7일 무료 체험 시작하기',
    },
    notes: [
      'Stripe 프리미엄 월간 멤버십 가입자는 일할 계산을 통해(7일 무료 체험 없이) 즉시 프리미엄 + 코칭으로 업그레이드할 수 있습니다.',
      '언제든지 해지하거나 프리미엄으로 변경할 수 있습니다. 액세스는 결제된 기간이 끝날 때까지 유효합니다.',
      '하나의 계정으로 웹과 iOS에서 모두 사용할 수 있지만, 청구는 한 플랫폼에서만 관리됩니다.',
      '캠페인 할인은 웹 결제에만 적용되며, iOS 앱 내 결제(App Store)에는 적용되지 않습니다.',
      '청구는 미국 달러(USD)로 이루어집니다.',
    ],
  },
  fit: {
    heading: 'Jazzify가 고객님께 적합한가요?',
    forYouHeading: '다음과 같은 경우 Jazzify가 적합합니다.',
    forYouItems: [
      '이제 악기에서 음을 찾는 방법을 이미 알고 계실 거예요.',
      '즉흥 연주를 하거나 코드 진행을 바탕으로 연주하고 싶으신가요?',
      'MIDI 키보드 또는 마이크가 있습니다.',
      '긴 동영상을 시청하는 것보다 게임을 통해 배우는 것을 선호합니다.',
    ],
    notForYouHeading: '다음과 같은 경우 Jazzify가 적합하지 않습니다.',
    notForYouItems: [
      '순수 클래식 기법 교육을 찾고 계신가요?',
      '처음으로 키보드를 완전히 살펴볼 수 있습니다.',
      'MIDI가 없는 어쿠스틱 피아노만 있으신가요?',
    ],
  },
  faq: {
    heading: '자주 묻는 질문(FAQ)',
    items: [
      {
        question: '마이크 입력은 모든 악기와 호환되나요?',
        answer: ['Oui.', '음량이 낮거나 음높이가 불안정한 악기는 덜 정확하게 인식될 수 있습니다.'],
      },
      {
        question: '특별한 마이크가 필요한가요?',
        answer: [
          '내장 마이크로 시작하실 수 있습니다.',
          '일부 연습의 경우, 반주 트랙이 청력을 방해하지 않도록 헤드폰이 필수적입니다.',
        ],
      },
      {
        question: '제 소리가 잘 인식되지 않습니다.',
        answer: [
          '연주하지 않았는데도 음이 울리면 반주 트랙에 헤드폰을 연결하세요.',
          '음량이 너무 작으면 마이크를 악기에 가까이 대세요.',
        ],
      },
      {
        question: '저는 악보를 읽을 줄 몰라요. 문제가 될까요?',
        answer: ['- No!', '많은 연습이 건반 보기와 청각을 사용합니다. 악보 읽기는 점진적으로 추가됩니다.'],
      },
      {
        question: 'iPhone/iPad에서 MIDI를 사용할 수 있나요?',
        answer: ['예. iOS용 재즈파이 앱에 USB로 MIDI 키보드를 연결하세요. 자세한 내용:'],
        inlineLink: { to: HELP_IOS_MIDI_PATH, label: 'iPhone/iPad에서 MIDI', suffix: '.' },
      },
      {
        question: '무료 플랜은 자동 청구가 되나요?',
        answer: ['무료 플랜에는 신용카드가 필요하지 않습니다.', '구독을 시작하는 경우에만 요금이 청구됩니다.'],
      },
      {
        question: '누가 디스코드 커뮤니티에 가입할 수 있나요?',
        answer: ['유료 회원(프리미엄 또는 프리미엄 + 코칭)만 해당됩니다.'],
      },
      {
        question: '웹과 iOS에서 동일한 계정을 사용할 수 있나요?',
        answer: [
          '예. 학습 진행 상황과 수업이 동기화됩니다.',
          '그러나 청구는 여전히 단일 플랫폼에만 국한됩니다.',
        ],
      },
      {
        question: '이미 재즈 경험이 있는 경우에도 재즈파이가 도움이 되나요?',
        answer: [
          '네, 연주하면서 코드, 음감, 프레이징, 리듬을 강화하기 위해서요.',
          '현재 콘텐츠는 주로 초급에서 중급까지의 기초를 다룹니다.',
        ],
      },
    ],
  },
  finalCta: {
    heading: '오늘 세션을 시작하세요.',
    body: ['여러분의 목표에 맞춘 14일 프로그램을 통해 한 단계 도약하세요.'],
    cta: '코칭 알아보기',
    note: '업그레이드 또는 코칭 패키지에서 바로 이용하실 수 있습니다.',
  },
  footer: {
    blurb: '여러분의 목표에 맞는 커리큘럼으로 재즈를 배워보세요.',
    serviceHeading: 'Service',
    signupLink: '가입하기',
    loginLink: '로그인',
    supportHeading: 'Support',
    followHeading: 'Suivre',
    faqLink: 'FAQ',
    iosMidiLink: 'iPhone/iPad에서 MIDI',
    midiChoiceLink: 'MIDI 키보드 선택',
    contactLink: 'Contact',
    termsLink: 'Conditions',
    privacyLink: '개인정보 보호',
    tokushohoLink: '법적고지',
    appStoreAria: '앱스토어에서 Jazzify 다운로드',
    xAria: 'X의 재지파이(@jazz_ad_lib)',
    instagramAria: '크리에이터의 인스타그램(@toshio_jazzpiano)',
    youtubeAria: '유튜브: 재즈 스웜프 라디오(@jazzswampradio)',
  },
};
