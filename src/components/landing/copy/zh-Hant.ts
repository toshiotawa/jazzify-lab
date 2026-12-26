import type { LandingCopy } from '@/components/landing/landingCopy';
import { HELP_IOS_MIDI_PATH, type AudioInterfaceCopy } from '@/components/landing/landingLinks';

const EARPODS_ZH_HANT = {
  note: '部分練習需要配戴耳機，避免 Jazzify 將伴奏音軌或示範音訊誤判成你的演奏。若使用 USB-C 介面 iPhone，建議搭配內建麥克風的有線耳機。',
  label: '查看 Apple EarPods (USB-C)',
  url: 'https://www.apple.com/tw/shop/product/myqy3fe/a/earpods-usb-c',
};

const AMS_22_ZH_HANT: AudioInterfaceCopy = {
  title: '連接吉他、貝斯或外接麥克風',
  intro: '透過錄音介面，你可以直接接入吉他或貝斯，或將外接麥克風擺在樂器近處收音。',
  setup: '實測中 ZOOM AMS-22 搭配 USB-C iPhone 無需外接電源即可運作；依裝置不同，有時仍可能需要 DC 5V 供電。請將樂器或麥克風接至 MIC/GUITAR、耳機接至 3.5 mm 孔，並關閉 LOOPBACK。',
  label: '前往官網查看 ZOOM AMS-22',
  url: 'https://zoomcorp.com/tw/interfaces-audio/interfaces-audio/ams-series/',
};

export const ZH_HANT_OVERSEAS_COACHING = {
  seo: '依問卷量身打造的 14 天計畫、每日練習，並可獲得每日回覆。',
  solution: '每個學習區塊都有每日回覆陪伴你。',
};

export const ZH_HANT_JAPAN_COACHING = {
  seo: '14 天計畫、每日練習，並每 14 天獲得一次完整回饋。',
  solution: '訊息大約每天回覆一次；每 14 天檢視進度並設定下一個目標。',
};

export const COPY_ZH_HANT: LandingCopy = {
  seo: {
    title: 'Jazzify | 自學爵士，每天都有教練陪你。',
    description: ZH_HANT_OVERSEAS_COACHING.seo,
  },
  header: {
    nav: [
      { id: 'community', label: '社群' },
      { id: 'pricing', label: '方案價格' },
      { id: 'faq', label: 'FAQ' },
    ],
    login: '登入',
    signup: '免費註冊',
    logoAlt: 'Jazzify 標誌',
  },
  hero: {
    titleLines: ['自學爵士，', '每天都有教練陪你。'],
    subtitle: ['跟著專屬的 14 天練習計畫，用自己的樂器挑戰每日遊戲。練習遇到困難，隨時可以傳訊息提問。'],
    demoCta: '立即試玩',
    signupCta: '免費註冊',
    appStoreCta: 'App Store',
    note: '免費註冊免填信用卡 / 支援螢幕鍵盤或 MIDI 鍵盤',
    videoAlt: 'Jazzify Survival 模式實機畫面',
    videoBadge: '即時判定你的演奏',
  },
  campaign: null,
  community: {
    eyebrow: '社群',
    heading: '和志同道合的樂手一起保持練習節奏。',
    lead: 'Discord 社群（限付費會員）',
    body: [
      '分享練習成果、提出疑問，和其他爵士愛好者互相交流。',
    ],
    communities: ['Global Discord Community'],
    imageAlt: 'Jazzify Discord 社群',
    cta: '免費開始',
    note: 'Premium 與 Premium + Coaching 皆包含 Discord 社群權限。',
  },
  promoVideo: {
    eyebrow: '介紹影片',
    heading: '90 秒認識 Jazzify。',
    sub: ['開啟聲音，看看爵士練習如何變成一場遊戲。'],
    videoAlt: 'Jazzify 介紹影片',
  },
  demo: {
    eyebrow: '互動試玩',
    heading: '先彈一分鐘，再繼續往下看。',
    sub: [
      '直接在本頁體驗 Survival 模式教學關卡。',
      '可用螢幕鍵盤或你的 MIDI 鍵盤演奏。',
    ],
    startButton: '開始試玩',
    finishCta: '免費開始',
    midiLabel: '使用 MIDI 鍵盤（選用）',
    midiHelper: '手邊沒有設備嗎？直接點擊或輕觸螢幕上的琴鍵即可。',
    loading: '正在載入試玩…',
    exit: '結束',
    lazyPlaceholder: '捲動到此處時將載入試玩。',
  },
  pain: {
    heading: ['樂理都懂了，', '雙手卻還是跟不上。'],
    cards: [
      '背了和弦，卻不知道怎麼放進實際樂曲裡。',
      '看了很多教學影片，還是不知道下一步該練什麼。',
      '輪到即興時，雙手瞬間僵住。',
      '反覆彈音階，卻完全沒有在玩音樂的感覺。',
    ],
    body: [],
  },
  solution: {
    highlights: [
      {
        title: '清楚知道今天該練什麼。',
        paragraphs: ['依你的問卷內容產生 14 天練習計畫與每日目標。'],
        imageAlt: '14 天練習計畫範例',
      },
      {
        title: '邊玩邊進步。',
        paragraphs: ['直接透過各種遊戲模式累積實戰手感。'],
        imageAlt: 'Chord Run 遊戲畫面',
      },
      {
        title: '用你自己的樂器練習。',
        paragraphs: ['薩克斯風、吉他等樂器皆可透過麥克風收音練習。'],
        imageAlt: '聽音並重現樂句的遊戲畫面',
      },
    ],
  },
  instrumentInput: {
    eyebrow: '你的樂器',
    headingLines: ['拿起你手邊的樂器，', '立刻開練。'],
    lead: '鋼琴與鍵盤可透過 MIDI 連接；吉他、貝斯、薩克斯風、管樂與人聲則用麥克風收音，每個音都即時判定。',
    midi: {
      label: 'MIDI 輸入',
      title: '鋼琴與鍵盤',
      instruments: ['鋼琴', '電鋼琴', 'MIDI 鍵盤'],
      description: '連接 MIDI 鍵盤或電鋼琴，精準偵測你按下的每一個琴鍵。',
      imageAlt: '透過 USB-C 連接 MIDI 鍵盤的 iPhone',
    },
    audio: {
      label: '麥克風輸入',
      title: '吉他、管樂、人聲與更多樂器',
      instruments: ['吉他', '貝斯', '薩克斯風', '小號與其他管樂', '人聲'],
      description: 'Jazzify 透過手機或電腦麥克風即時辨識你的音高。',
      accessory: EARPODS_ZH_HANT,
      audioInterface: AMS_22_ZH_HANT,
      imageAlt: '木吉他與接上 USB-C 有線耳機的 iPhone',
    },
    note: '不論使用哪種輸入方式，都能體驗相同的課程與遊戲模式。',
  },
  mainQuest: {
    heading: '第一個目標：完整彈完一首 C 調藍調。',
    body: [
      '照著自己的步調推進練習計畫。',
      '畫面隨時清楚指引下一步該做什麼。',
    ],
    note: '你的第一個里程碑：從頭到尾完整演奏一首 C 調藍調。',
    imageAlt: '課程章節總覽',
  },
  roadmap: {
    eyebrow: '第一個目標',
    heading: '邁向 C 調藍調的路線',
    body: [],
    steps: [
      {
        blockNumber: 1,
        chapter: '步驟 1',
        title: '用 1 到 2 個音開始即興',
        description: '從簡單起步，跟著伴奏音軌試著彈出你的第一段樂句。',
      },
      {
        blockNumber: 2,
        chapter: '步驟 2',
        title: '加入核心和弦',
        description: '反覆練習藍調必備和弦，直到手指自然到位。',
      },
      {
        blockNumber: 3,
        chapter: '步驟 3',
        title: '穩住節奏律動',
        description: '跟緊 groove，讓雙手流暢銜接不停頓。',
      },
      {
        blockNumber: 4,
        chapter: '步驟 4',
        title: '跟著藍調曲式行進',
        description: '順著整個和弦進行，自然串聯和弦與樂句。',
      },
      {
        blockNumber: 5,
        chapter: '步驟 5',
        title: '從頭到尾完整演奏',
        description: '完整演繹一首 C 調藍調：主題 → 即興 → 主題。',
      },
      {
        blockNumber: null,
        chapter: '下一步',
        title: '透過主題課程深入精進',
        description: '雙手 Voicing、聽力訓練、Chord Run 等專項課程，逐一突破。',
      },
    ],
    freeBadge: '免費',
    note: '',
  },
  beforeAfter: {
    heading: '換對練習方式，演奏自然改變。',
    beforeLabel: '使用前',
    beforeItems: [
      '每天坐下來不知道該練什麼',
      '不確定自己彈得到底對不對',
      '很難在伴奏裡驗證學過的內容',
      '練了一堆題目卻轉化不成演奏反射',
    ],
    afterLabel: '使用後',
    afterItems: [
      '今天的練習內容已經幫你排好',
      '每個音都有即時回饋',
      '直接在伴奏音軌上實戰練習',
      '每完成一個任務，實力就紮實往前一步',
    ],
  },
  courses: {
    heading: '你可以學到什麼',
    body: ['透過目標明確的系統課程，穩健累積爵士實力。'],
    items: [
      {
        title: '和弦基礎',
        description: '反覆訓練爵士必備和弦，養成直覺反應。',
      },
      {
        title: '節奏與律動',
        description: '緊扣拍點與 groove，讓樂句更流暢自然。',
      },
      {
        title: '聽力訓練',
        description: '靠耳朵聽出單音與短樂句並重現，打通耳朵與雙手的連結。',
      },
      {
        title: '即興演奏',
        description: '從少數幾個音出發，一步步建立自己的即興線條。',
      },
      {
        title: '雙手 Voicing',
        description: '練習飽滿的雙手聲位配置，應用於伴奏與獨奏鋼琴。',
      },
    ],
    imageAlt: '專項課程任務地圖',
  },
  modes: {
    eyebrow: '運作方式',
    heading: '用遊戲讓練習變得容易堅持。',
    chordRun: {
      title: 'Chord Run',
      tagline: '彈出和弦來奔跑與跳躍。',
      description: ['在遊戲中不斷重複和弦指型，直到變成肌肉記憶。'],
      imageAlt: 'Chord Run 遊戲畫面',
    },
    survival: {
      title: 'Survival',
      tagline: '彈對音符，撐到最後。',
      description: ['在倒數結束前連續彈出正確的音符與和弦。'],
      imageAlt: 'Survival 遊戲畫面',
    },
    battle: {
      title: 'Battle',
      tagline: '先聆聽，再回應。',
      description: ['聽完一段樂句，立刻在你的樂器上彈回來。'],
      imageAlt: 'Battle 遊戲畫面',
    },
    viralTweet: {
      translationText:
        '如果有一款爵士學習遊戲只靠「格擋」來玩會怎樣？對手彈一段樂句 → 你照節奏彈出完全一樣的音 → 格擋成功。',
    },
    chordRunDemo: {
      heading: '現在就玩 Chord Run',
      caption: '直接在瀏覽器開玩。可選 EASY（單音）或 NORMAL（ii–V–I Voicing）。',
      startLabel: '開始玩 Chord Run',
      thumbnailAlt: 'Chord Run 預覽圖',
      iframeTitle: 'Chord Run 試玩',
      midiNote: '支援 MIDI 鍵盤或螢幕鍵盤遊玩。',
      iosNote: 'iPhone 與 iPad 的瀏覽器不支援 MIDI，請使用 iOS App。',
    },
  },
  platforms: {
    heading: '開始前需要準備什麼',
    body: ['同一組帳號可在電腦瀏覽器或 iPhone / iPad App 上無縫使用 Jazzify。'],
    cards: [
      {
        title: '網頁版 (WEB)',
        description: '在 PC 或 Mac 瀏覽器搭配麥克風或 MIDI 鍵盤練習。',
      },
      {
        title: 'iPhone / iPad',
        description: '從 App Store 下載，支援麥克風或 MIDI，進度自動同步。',
        linkTo: HELP_IOS_MIDI_PATH,
        linkLabel: '連線指南 →',
      },
      {
        title: '先用螢幕鍵盤試玩',
        description: '還沒有 MIDI 鍵盤嗎？多項練習都能直接用觸控鍵盤體驗。',
      },
    ],
    appStoreCta: '前往 App Store 下載',
    webCta: '免費開始',
  },
  requirements: {
    heading: '建議設備',
    choiceLinkLabel: '如何挑選 MIDI 鍵盤 →',
    body: [
      '使用麥克風輸入時，部分練習需要配戴耳機，以免麥克風收到伴奏音軌。',
      '若使用 MIDI，建議選擇 49 鍵以上的 MIDI 鍵盤或電鋼琴。',
      '想先體驗看看？部分練習可直接使用螢幕鍵盤操作。',
    ],
    badges: ['建議 49 鍵以上', '支援 MIDI / 電鋼琴', '可用螢幕鍵盤試玩'],
  },
  developer: {
    heading: '由現役爵士鋼琴家結合教學實戰打造。',
    body: [
      'Jazzify 由爵士鋼琴家暨教師永吉俊雄（Toshio Nagayoshi）開發，累積指導超過 500 位學生。',
      '多數學生卡關並不是因為沒有天分，而是不知道每天該練什麼，也不確定自己彈得對不對。',
      'Jazzify 幫你排除這些阻礙，讓你獨自坐在樂器前也能立刻有效進步。',
    ],
    stats: ['指導超過 500 位學生', '爵士鋼琴家 / 教師'],
    name: 'Toshio Nagayoshi',
    role: 'Jazzify 開發者 / 爵士鋼琴家',
    photoAlt: '開發者在爵士俱樂部現場演出',
  },
  pricing: {
    eyebrow: '方案價格',
    heading: '方案價格',
    lead: '先免費體驗，準備好再升級 Premium。',
    freeIntro: [
      '建立免費帳號、接上樂器，馬上開始體驗 Jazzify。',
      '無需填寫信用卡。',
    ],
    trial: {
      heading: '7 天免費試用',
      body: [
        '網頁版的 7 天免費試用僅限 Free 帳號首次訂閱 Premium + Coaching（$59.99/月）。單獨訂閱 Premium、從其他付費方案升級或曾使用過試用的帳號不適用。',
        '免費註冊不會自動開始試用。啟動試用時需綁定付款方式，只要在試用結束前取消就不會扣款。',
      ],
    },
    free: {
      name: 'Free',
      price: '$0',
      jpyAmount: null,
      priceSuffix: '',
      badge: null,
      highlights: [],
      features: ['基礎體驗', 'MIDI 連線測試', '部分練習支援螢幕鍵盤試玩'],
      cta: '免費開始',
    },
    monthly: {
      name: 'Premium 月繳方案',
      price: '$24.99',
      jpyAmount: null,
      priceSuffix: '/月',
      badge: null,
      highlights: [],
      features: [
        '所有課程',
        '所有遊戲模式',
        '專項主題課程',
        '進度追蹤與稱號',
        'Discord 社群（付費會員）',
      ],
      cta: '選擇月繳方案',
    },
    coachingBundle: {
      name: 'Premium + Coaching',
      price: '$59.99',
      jpyAmount: null,
      priceSuffix: '/月',
      badge: '7 天免費 · Free 首次訂閱',
      highlights: [{ text: '從 Free 首次訂閱享 7 天免費試用', jpyAmount: null }],
      features: [
        '包含所有 Premium 功能',
        'Discord 社群（付費會員）',
        '14 天專屬練習計畫',
        '專屬投影片課程',
        '進度追蹤與訊息回饋',
      ],
      cta: '開始 7 天免費試用',
    },
    notes: [
      '透過 Stripe 訂閱 Premium 月繳的會員，可隨時依比例計費立即升級至 Premium + Coaching（不另附 7 天免費試用）。',
      '隨時可取消或切換回 Premium，權限將維持至目前計費週期結束。',
      '同一組帳號可跨網頁版與 iOS 同步使用，但訂閱扣款僅限於單一平台管理。',
      '優惠活動折扣僅適用於網頁版結帳，不適用於 iOS App Store 應用程式內購買。',
      '結帳幣別為美元（USD）。',
    ],
  },
  fit: {
    heading: 'Jazzify 適合你嗎？',
    forYouHeading: 'Jazzify 特別適合這樣的你：',
    forYouItems: [
      '已經能在自己的樂器上找出音符位置。',
      '想學會即興演奏或看懂和弦進行來彈奏。',
      '手邊有 MIDI 鍵盤或麥克風。',
      '喜歡透過實際演奏來學，而不是一直看冗長的教學影片。',
    ],
    notForYouHeading: '以下情況可能較不適合 Jazzify：',
    notForYouItems: [
      '想專注學習純古典演奏技巧。',
      '完全第一次接觸鍵盤、尚未認識基本音位。',
      '只有無法連接 MIDI 的傳統原聲鋼琴。',
    ],
  },
  faq: {
    heading: '常見問題',
    items: [
      {
        question: '麥克風輸入支援所有樂器嗎？',
        answer: ['支援。', '但音量極小或音高較不穩定的樂器，辨識精準度可能會略為下降。'],
      },
      {
        question: '需要準備專用麥克風嗎？',
        answer: [
          '直接用裝置內建麥克風就能開始。',
          '部分練習必須配戴耳機，以免伴奏音軌干擾收音判定。',
        ],
      },
      {
        question: '聲音辨識不太準確怎麼辦？',
        answer: [
          '若沒彈奏卻出現誤判，請戴上耳機聆聽伴奏音軌。',
          '若音量太小，請將麥克風再靠近樂器一些。',
        ],
      },
      {
        question: '看不懂五線譜也沒關係嗎？',
        answer: ['完全沒關係。', '許多練習都搭配鍵盤畫面與聽力訓練，你會自然而然逐漸熟悉記譜。'],
      },
      {
        question: '可以在 iPhone / iPad 上使用 MIDI 嗎？',
        answer: ['可以。在 Jazzify iOS App 中透過 USB 連接 MIDI 鍵盤即可。詳情請見：'],
        inlineLink: { to: HELP_IOS_MIDI_PATH, label: 'iPhone / iPad 上的 MIDI 連線', suffix: '。' },
      },
      {
        question: '免費方案會自動扣款嗎？',
        answer: ['免費方案不需要輸入信用卡。', '只有在你主動訂閱付費方案時才會產生費用。'],
      },
      {
        question: '誰可以加入 Discord 社群？',
        answer: ['僅限付費會員（Premium 或 Premium + Coaching）。'],
      },
      {
        question: '網頁版與 iOS 可以使用同一個帳號嗎？',
        answer: [
          '可以，課程與練習進度都會同步。',
          '但付費訂閱只能由單一平台（網頁版或 App Store）管理。',
        ],
      },
      {
        question: '已經有爵士經驗的話，Jazzify 也有幫助嗎？',
        answer: [
          '有幫助，可以透過實戰遊戲強化和弦、聽力、樂句與節奏感。',
          '目前內容主要聚焦於入門到中階的核心基礎。',
        ],
      },
    ],
  },
  finalCta: {
    heading: '開始今天的練習吧。',
    body: ['用為你目標量身打造的 14 天練習計畫，突破下一個關卡。'],
    cta: '認識個人教練方案',
    note: '可從現有方案升級，或直接訂閱 Coaching 方案。',
  },
  footer: {
    blurb: '用為你目標量身打造的練習計畫學習爵士。',
    serviceHeading: '服務',
    signupLink: '免費註冊',
    loginLink: '登入',
    supportHeading: '支援',
    followHeading: '追蹤我們',
    faqLink: 'FAQ',
    iosMidiLink: 'iPhone / iPad 上的 MIDI',
    midiChoiceLink: '挑選 MIDI 鍵盤',
    contactLink: '聯絡我們',
    termsLink: '服務條款',
    privacyLink: '隱私權政策',
    tokushohoLink: '特定商業交易法標示',
    appStoreAria: '前往 App Store 下載 Jazzify',
    xAria: 'Jazzify 的 X (@jazz_ad_lib)',
    instagramAria: '開發者的 Instagram (@toshio_jazzpiano)',
    youtubeAria: 'YouTube：Jazz Swamp Radio (@jazzswampradio)',
  },
};
