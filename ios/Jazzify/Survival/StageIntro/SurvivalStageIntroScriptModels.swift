import Foundation

/// Web / Supabase の `survival_stage_intro_scripts.script` と同等。
struct SurvivalStageIntroScriptPayload: Codable, Sendable {
    let lineDurationSeconds: Double
    let lines: [SurvivalStageIntroLinePayload]
}

enum SurvivalStageIntroSpeaker: String, Codable, Sendable {
    case fai
    case jajii
}

struct SurvivalStageIntroLinePayload: Codable, Sendable {
    let atSeconds: Double
    let text: SurvivalStageIntroLocalizedTextPayload
    let speaker: SurvivalStageIntroSpeaker?

    var resolvedSpeaker: SurvivalStageIntroSpeaker {
        speaker ?? .fai
    }
}

struct SurvivalStageIntroLocalizedTextPayload: Codable, Sendable {
    let ja: String
    let en: String
    let de: String?
    let fr: String?
    let ko: String?
    let zhHant: String?
    let it: String?
    let es: String?

    enum CodingKeys: String, CodingKey {
        case ja, en, de, fr, ko
        case zhHant = "zh-Hant"
        case it, es
    }

    init(
        ja: String,
        en: String,
        de: String? = nil,
        fr: String? = nil,
        ko: String? = nil,
        zhHant: String? = nil,
        it: String? = nil,
        es: String? = nil
    ) {
        self.ja = ja
        self.en = en
        self.de = de
        self.fr = fr
        self.ko = ko
        self.zhHant = zhHant
        self.it = it
        self.es = es
    }

    func resolved(for locale: AppLocale) -> String {
        let candidate: String? = {
            switch locale {
            case .ja: return ja
            case .en: return en
            case .de: return de
            case .fr: return fr
            case .ko: return ko
            case .zhHant: return zhHant
            case .it: return it
            case .es: return es
            }
        }()
        if let candidate, !candidate.isEmpty { return candidate }
        if !en.isEmpty { return en }
        return ja
    }
}

enum SurvivalStageIntroBundledPayloads {
    private static let lineDuration: Double =
        Double(SurvivalTutorialV3Constants.dialogueLineSeconds)

    private static func line(
        _ at: Double,
        speaker: SurvivalStageIntroSpeaker? = nil,
        ja: String,
        en: String,
        de: String? = nil,
        fr: String? = nil,
        ko: String? = nil,
        zhHant: String? = nil,
        it: String? = nil,
        es: String? = nil
    ) -> SurvivalStageIntroLinePayload {
        SurvivalStageIntroLinePayload(
            atSeconds: at,
            text: SurvivalStageIntroLocalizedTextPayload(
                ja: ja,
                en: en,
                de: de,
                fr: fr,
                ko: ko,
                zhHant: zhHant,
                it: it,
                es: es
            ),
            speaker: speaker
        )
    }

    private static let jajiiGreeting = line(
        4,
        speaker: .jajii,
        ja: "大魔導師、ジャ爺もいるぞい。",
        en: "Grand Archmage, Old Man Jajii is here too.",
        de: "Der Großerzmagier, der alte Jajii, ist auch hier.",
        fr: "Le Grand Archimage, le vieux Jajii, est là aussi.",
        ko: "대마도사, 자지이 할아버지도 여기 있다네.",
        zhHant: "大魔導師，賈爺也在這裡喔。",
        it: "C'è anche il Grande Arcimago, il vecchio Jajii.",
        es: "El Gran Archimago, el viejo Jajii, también está aquí."
    )

    private static let octaveOk = line(
        24,
        ja: "オクターブ違いもOK。",
        en: "Octave differences are OK too.",
        de: "Andere Oktaven sind auch OK.",
        fr: "Les autres octaves sont acceptées aussi.",
        ko: "다른 옥타브도 괜찮아요.",
        zhHant: "不同八度也沒關係。",
        it: "Vanno bene anche ottave diverse.",
        es: "También valen otras octavas."
    )

    static func payload(for category: SurvivalMapCategory) -> SurvivalStageIntroScriptPayload {
        switch category {
        case .lesson:
            return basic()
        case .basic:
            return basic()
        case .songs:
            return songs()
        case .phrases:
            return phrases()
        }
    }

    /// Basic / Songs 共通構成（進行コード系）
    private static func chordMapBody(courseLine: SurvivalStageIntroLinePayload) -> SurvivalStageIntroScriptPayload {
        SurvivalStageIntroScriptPayload(
            lineDurationSeconds: lineDuration,
            lines: [
                line(
                    2,
                    ja: "また会ったね、ファイだよ。",
                    en: "Hey again — it's Fai.",
                    de: "Schön, dich wiederzusehen — ich bin Fai.",
                    fr: "Content de te revoir — c'est Fai.",
                    ko: "또 만났네, 파이라고 해.",
                    zhHant: "又見面了，我是 Fai。",
                    it: "Ehi, ci rivediamo — sono Fai.",
                    es: "¡Hola de nuevo! Soy Fai."
                ),
                jajiiGreeting,
                courseLine,
                line(
                    10,
                    ja: "ブロックごとの最終ステージにボスがいるよ。",
                    en: "Each block ends with a boss stage.",
                    de: "Am Ende jedes Blocks wartet ein Boss-Stage.",
                    fr: "Chaque bloc se termine par un combat de boss.",
                    ko: "각 블록의 마지막 스테이지에는 보스가 있어.",
                    zhHant: "每個區塊的最後一關都有頭目喔。",
                    it: "Ogni blocco termina con uno stage boss.",
                    es: "Cada bloque termina con una fase de jefe."
                ),
                line(
                    14,
                    ja: "HINTありモードと挑戦モードが切り替えられる。クリア記録は挑戦モードのみだよ。",
                    en: "Switch between HINT practice and performance mode. Clears are saved in performance mode only.",
                    de: "Wechsle zwischen HINT-Übungsmodus und Herausforderungsmodus. Siege werden nur im Herausforderungsmodus gespeichert.",
                    fr: "Passe du mode pratique HINT au mode défi. Les réussites ne sont enregistrées qu'en mode défi.",
                    ko: "HINT 연습 모드와 도전 모드를 전환할 수 있어. 클리어 기록은 도전 모드에서만 저장돼.",
                    zhHant: "可以切換 HINT 練習模式與挑戰模式。通關紀錄只會儲存在挑戰模式中喔。",
                    it: "Passa dalla modalità pratica HINT alla modalità sfida. I completamenti vengono salvati solo in modalità sfida.",
                    es: "Cambia entre el modo de práctica HINT y el modo desafío. Las victorias solo se guardan en el modo desafío."
                ),
                line(
                    18,
                    ja: "バーチャルスティックで移動しよう。",
                    en: "Move with the virtual stick.",
                    de: "Bewege dich mit dem virtuellen Stick.",
                    fr: "Déplace-toi avec le stick virtuel.",
                    ko: "가상 스틱으로 이동해 보자.",
                    zhHant: "用虛擬搖桿移動吧。",
                    it: "Muoviti con lo stick virtuale.",
                    es: "Muévete con el stick virtual."
                ),
                line(
                    22,
                    ja: "光っている鍵盤の色を演奏しよう。",
                    en: "Play the highlighted key colors on the keyboard.",
                    de: "Spiele die hervorgehobenen Tastenfarben auf der Klaviatur.",
                    fr: "Joue les touches colorées mises en surbrillance sur le clavier.",
                    ko: "빛나는 건반 색깔을 연주해 보자.",
                    zhHant: "彈奏發光顏色的琴鍵吧。",
                    it: "Suona i tasti evidenziati a colori sulla tastiera.",
                    es: "Toca las teclas de color resaltadas en el teclado."
                ),
                octaveOk,
                line(
                    26,
                    ja: "正解したら緑色になるよ。（正解したら次の音へ）",
                    en: "Correct notes turn green. (Then you move to the next note.)",
                    de: "Richtige Töne werden grün. (Dann geht es zum nächsten Ton.)",
                    fr: "Les bonnes notes deviennent vertes. (Puis tu passes à la note suivante.)",
                    ko: "정답이면 초록색이 돼. (맞히면 다음 음으로 넘어가.)",
                    zhHant: "彈對會變成綠色喔。（答對就進入下一個音）",
                    it: "Le note corrette diventano verdi. (Poi passi alla nota successiva.)",
                    es: "Las notas correctas se vuelven verdes. (Luego pasas a la siguiente nota.)"
                ),
                line(
                    30,
                    ja: "5秒以内に正解し続けるとコンボゲージが溜まるよ。",
                    en: "Keep answering within 5 seconds to build the combo gauge.",
                    de: "Antworte weiter innerhalb von 5 Sekunden, um die Kombo-Anzeige zu füllen.",
                    fr: "Continue de répondre en moins de 5 secondes pour remplir la jauge de combo.",
                    ko: "5초 안에 계속 맞히면 콤보 게이지가 차올라.",
                    zhHant: "在 5 秒內連續答對就能累積連擊量表喔。",
                    it: "Continua a rispondere entro 5 secondi per caricare la barra combo.",
                    es: "Sigue respondiendo en menos de 5 segundos para llenar el medidor de combo."
                ),
                line(
                    34,
                    ja: "コンボゲージがMAXになるとゲージ技が発動するよ。",
                    en: "When the combo gauge maxes out, your gauge skill triggers.",
                    de: "Wenn die Kombo-Anzeige voll ist, wird deine Spezialtechnik ausgelöst.",
                    fr: "Quand la jauge de combo est pleine, ta technique spéciale se déclenche.",
                    ko: "콤보 게이지가 MAX가 되면 게이지 스킬이 발동돼.",
                    zhHant: "連擊量表滿了就會發動必殺技喔。",
                    it: "Quando la barra combo è al massimo, si attiva la tua tecnica speciale.",
                    es: "Cuando el medidor de combo se llena, se activa tu habilidad especial."
                ),
                line(
                    38,
                    ja: "90秒間生き残ったらクリアだ。",
                    en: "Survive for 90 seconds to clear.",
                    de: "Überlebe 90 Sekunden, um das Stage zu schaffen.",
                    fr: "Survis pendant 90 secondes pour réussir.",
                    ko: "90초 동안 살아남으면 클리어야.",
                    zhHant: "存活 90 秒就通關了。",
                    it: "Sopravvivi per 90 secondi per completare lo stage.",
                    es: "Sobrevive 90 segundos para superar la fase."
                ),
                line(
                    42,
                    ja: "全ステージ制覇目指して頑張ろう。",
                    en: "Let's aim to conquer every stage!",
                    de: "Lass uns jedes Stage meistern!",
                    fr: "Visons la conquête de chaque niveau !",
                    ko: "모든 스테이지 제패를 목표로 힘내 보자!",
                    zhHant: "以制霸所有關卡為目標加油吧！",
                    it: "Puntiamo a conquistare ogni stage!",
                    es: "¡Vamos a conquistar todas las fases!"
                ),
            ]
        )
    }

    static func basic() -> SurvivalStageIntroScriptPayload {
        chordMapBody(
            courseLine: line(
                6,
                ja: "ここは Basic コース。コードの種類ごとに基礎を鍛える場所だよ。",
                en: "This is the Basic course — train fundamentals chord by chord.",
                de: "Das ist der Basic-Kurs — trainiere die Grundlagen Akkord für Akkord.",
                fr: "Voici le cours Basic — travaille les bases accord par accord.",
                ko: "여기는 Basic 코스야. 코드 종류별로 기초를 다지는 곳이지.",
                zhHant: "這裡是 Basic 課程。依和弦類型打好基礎的地方喔。",
                it: "Questo è il corso Basic — allena le basi accordo dopo accordo.",
                es: "Este es el curso Basic: entrena los fundamentos acorde por acorde."
            )
        )
    }

    static func songs() -> SurvivalStageIntroScriptPayload {
        chordMapBody(
            courseLine: line(
                6,
                ja: "ここは Songs コース。ジャズスタンダードのコード進行を演奏する場所だよ。",
                en: "This is the Songs course — play jazz standard progressions.",
                de: "Das ist der Songs-Kurs — spiele Akkordfolgen aus Jazz-Standards.",
                fr: "Voici le cours Songs — joue des progressions de standards de jazz.",
                ko: "여기는 Songs 코스야. 재즈 스탠다드의 코드 진행을 연주하는 곳이지.",
                zhHant: "這裡是 Songs 課程。演奏爵士標準曲和弦進行的地方喔。",
                it: "Questo è il corso Songs — suona le progressioni degli standard jazz.",
                es: "Este es el curso Songs: toca progresiones de estándares de jazz."
            )
        )
    }

    static func phrases() -> SurvivalStageIntroScriptPayload {
        SurvivalStageIntroScriptPayload(
            lineDurationSeconds: lineDuration,
            lines: [
                line(
                    2,
                    ja: "また会ったね、ファイだよ。",
                    en: "Hey again — it's Fai.",
                    de: "Schön, dich wiederzusehen — ich bin Fai.",
                    fr: "Content de te revoir — c'est Fai.",
                    ko: "또 만났네, 파이라고 해.",
                    zhHant: "又見面了，我是 Fai。",
                    it: "Ehi, ci rivediamo — sono Fai.",
                    es: "¡Hola de nuevo! Soy Fai."
                ),
                jajiiGreeting,
                line(
                    6,
                    ja: "ここは Phrases コース。小節ごとにコードを演奏するフレーズモードだよ。",
                    en: "This is the Phrases course — chord-by-measure phrase battles.",
                    de: "Das ist der Phrases-Kurs — Phrasen-Kämpfe mit Akkorden pro Takt.",
                    fr: "Voici le cours Phrases — des combats de phrases accord par mesure.",
                    ko: "여기는 Phrases 코스야. 마디마다 코드를 연주하는 프레이즈 모드지.",
                    zhHant: "這裡是 Phrases 課程。依小節演奏和弦的樂句模式喔。",
                    it: "Questo è il corso Phrases — battaglie di frasi con accordi misura per misura.",
                    es: "Este es el curso Phrases: batallas de frases con acordes por compás."
                ),
                line(
                    10,
                    ja: "ブロックごとの最終ステージにボスがいるよ。",
                    en: "Each block ends with a boss stage.",
                    de: "Am Ende jedes Blocks wartet ein Boss-Stage.",
                    fr: "Chaque bloc se termine par un combat de boss.",
                    ko: "각 블록의 마지막 스테이지에는 보스가 있어.",
                    zhHant: "每個區塊的最後一關都有頭目喔。",
                    it: "Ogni blocco termina con uno stage boss.",
                    es: "Cada bloque termina con una fase de jefe."
                ),
                line(
                    14,
                    ja: "HINTありモードと挑戦モードが切り替えられる。クリア記録は挑戦モードのみだよ。",
                    en: "Switch between HINT practice and performance mode. Clears are saved in performance mode only.",
                    de: "Wechsle zwischen HINT-Übungsmodus und Herausforderungsmodus. Siege werden nur im Herausforderungsmodus gespeichert.",
                    fr: "Passe du mode pratique HINT au mode défi. Les réussites ne sont enregistrées qu'en mode défi.",
                    ko: "HINT 연습 모드와 도전 모드를 전환할 수 있어. 클리어 기록은 도전 모드에서만 저장돼.",
                    zhHant: "可以切換 HINT 練習模式與挑戰模式。通關紀錄只會儲存在挑戰模式中喔。",
                    it: "Passa dalla modalità pratica HINT alla modalità sfida. I completamenti vengono salvati solo in modalità sfida.",
                    es: "Cambia entre el modo de práctica HINT y el modo desafío. Las victorias solo se guardan en el modo desafío."
                ),
                line(
                    18,
                    ja: "バーチャルスティックで移動しよう。",
                    en: "Move with the virtual stick.",
                    de: "Bewege dich mit dem virtuellen Stick.",
                    fr: "Déplace-toi avec le stick virtuel.",
                    ko: "가상 스틱으로 이동해 보자.",
                    zhHant: "用虛擬搖桿移動吧。",
                    it: "Muoviti con lo stick virtuale.",
                    es: "Muévete con el stick virtual."
                ),
                line(
                    22,
                    ja: "光っている鍵盤の色を演奏しよう。",
                    en: "Play the highlighted key colors on the keyboard.",
                    de: "Spiele die hervorgehobenen Tastenfarben auf der Klaviatur.",
                    fr: "Joue les touches colorées mises en surbrillance sur le clavier.",
                    ko: "빛나는 건반 색깔을 연주해 보자.",
                    zhHant: "彈奏發光顏色的琴鍵吧。",
                    it: "Suona i tasti evidenziati a colori sulla tastiera.",
                    es: "Toca las teclas de color resaltadas en el teclado."
                ),
                octaveOk,
                line(
                    26,
                    ja: "小節が弾けると強い攻撃が発動するよ。",
                    en: "Clear a measure to unleash a strong attack.",
                    de: "Schaffe einen Takt, um einen starken Angriff auszulösen.",
                    fr: "Réussis une mesure pour déclencher une attaque puissante.",
                    ko: "마디를 연주하면 강한 공격이 발동돼.",
                    zhHant: "彈完一小節就能發動強力攻擊喔。",
                    it: "Completa una misura per sferrare un attacco potente.",
                    es: "Completa un compás para desatar un ataque poderoso."
                ),
                line(
                    30,
                    ja: "90秒間生き残ったらクリアだ。",
                    en: "Survive for 90 seconds to clear.",
                    de: "Überlebe 90 Sekunden, um das Stage zu schaffen.",
                    fr: "Survis pendant 90 secondes pour réussir.",
                    ko: "90초 동안 살아남으면 클리어야.",
                    zhHant: "存活 90 秒就通關了。",
                    it: "Sopravvivi per 90 secondi per completare lo stage.",
                    es: "Sobrevive 90 segundos para superar la fase."
                ),
                line(
                    34,
                    ja: "全ステージ制覇目指して頑張ろう。",
                    en: "Let's aim to conquer every stage!",
                    de: "Lass uns jedes Stage meistern!",
                    fr: "Visons la conquête de chaque niveau !",
                    ko: "모든 스테이지 제패를 목표로 힘내 보자!",
                    zhHant: "以制霸所有關卡為目標加油吧！",
                    it: "Puntiamo a conquistare ogni stage!",
                    es: "¡Vamos a conquistar todas las fases!"
                ),
            ]
        )
    }
}

// MARK: - Block 1 boss (timed lines, survival_block_boss_intro_scripts)

enum SurvivalBlockBossIntroBundledPayloads {
    private static let lineDuration: Double =
        Double(SurvivalTutorialV3Constants.dialogueLineSeconds)

    private static func line(
        _ at: Double,
        ja: String,
        en: String,
        de: String,
        fr: String,
        ko: String,
        zhHant: String,
        it: String,
        es: String
    ) -> SurvivalStageIntroLinePayload {
        SurvivalStageIntroLinePayload(
            atSeconds: at,
            text: SurvivalStageIntroLocalizedTextPayload(
                ja: ja,
                en: en,
                de: de,
                fr: fr,
                ko: ko,
                zhHant: zhHant,
                it: it,
                es: es
            ),
            speaker: nil
        )
    }

    /// 第一ブロック末尾ボス（各 descent / lesson 共通台本）。
    static func sharedPayload() -> SurvivalStageIntroScriptPayload {
        SurvivalStageIntroScriptPayload(
            lineDurationSeconds: lineDuration,
            lines: [
                line(
                    2,
                    ja: "ボス戦だよ！",
                    en: "It's boss time!",
                    de: "Zeit für den Bosskampf!",
                    fr: "C'est l'heure du boss !",
                    ko: "보스전이야!",
                    zhHant: "是頭目戰喔！",
                    it: "È il momento del boss!",
                    es: "¡Es la batalla contra el jefe!"
                ),
                line(
                    6,
                    ja: "ボスの予備動作をきちんと見て、避けながら弾こう！",
                    en: "Watch the boss telegraphs closely — dodge and keep playing your chords!",
                    de: "Achte genau auf die Ankündigungen des Bosses — weiche aus und spiele weiter deine Akkorde!",
                    fr: "Observe bien les signes avant-coureurs du boss : esquive et continue de jouer tes accords !",
                    ko: "보스의 예비 동작을 잘 보고 피하면서 연주하자!",
                    zhHant: "仔細看清楚頭目的預備動作，邊閃避邊彈奏和弦吧！",
                    it: "Osserva bene i segnali del boss: schiva e continua a suonare i tuoi accordi!",
                    es: "Observa bien las señales del jefe: ¡esquiva y sigue tocando tus acordes!"
                ),
                line(
                    10,
                    ja: "難しかったら前のステージに戻って復習しよう。",
                    en: "If it's rough, jump back earlier and rehearse.",
                    de: "Wenn es zu schwer ist, geh zu einem früheren Stage zurück und übe noch einmal.",
                    fr: "Si c'est difficile, retourne à un niveau précédent pour réviser.",
                    ko: "어려우면 이전 스테이지로 돌아가 복습해 보자.",
                    zhHant: "如果覺得太難，就回到前面的關卡複習吧。",
                    it: "Se è difficile, torna a uno stage precedente per ripassare.",
                    es: "Si te cuesta, vuelve a una fase anterior para repasar."
                ),
                line(
                    14,
                    ja: "MIDIキーボードでのプレイがおすすめ",
                    en: "We recommend playing with a MIDI keyboard.",
                    de: "Wir empfehlen das Spielen mit einem MIDI-Keyboard.",
                    fr: "Nous recommandons de jouer avec un clavier MIDI.",
                    ko: "MIDI 키보드로 플레이하는 것을 추천해요.",
                    zhHant: "建議使用 MIDI 鍵盤遊玩。",
                    it: "Consigliamo di suonare con una tastiera MIDI.",
                    es: "Recomendamos jugar con un teclado MIDI."
                ),
            ]
        )
    }
}

// MARK: - Per-stage play dialogue (survival_stage_play_dialogues)

enum SurvivalStagePlayDialogueBundledPayloads {
    private static let lineDuration: Double =
        Double(SurvivalTutorialV3Constants.dialogueLineSeconds)

    private static func line(
        _ at: Double,
        speaker: SurvivalStageIntroSpeaker,
        ja: String,
        en: String,
        de: String,
        fr: String,
        ko: String,
        zhHant: String,
        it: String,
        es: String
    ) -> SurvivalStageIntroLinePayload {
        SurvivalStageIntroLinePayload(
            atSeconds: at,
            text: SurvivalStageIntroLocalizedTextPayload(
                ja: ja,
                en: en,
                de: de,
                fr: fr,
                ko: ko,
                zhHant: zhHant,
                it: it,
                es: es
            ),
            speaker: speaker
        )
    }

    static func payload(mapCategory: SurvivalMapCategory, stageNumber: Int) -> SurvivalStageIntroScriptPayload? {
        guard mapCategory == .basic, stageNumber == 9901 else { return nil }
        return SurvivalStageIntroScriptPayload(
            lineDurationSeconds: lineDuration,
            lines: [
                line(
                    2,
                    speaker: .fai,
                    ja: "やあ、ファイだよ。2人でしゃべるテストだね。",
                    en: "Hey, it's Fai. This is a two-character dialogue test.",
                    de: "Hey, ich bin Fai. Das ist ein Dialogtest für zwei Figuren.",
                    fr: "Salut, c'est Fai. C'est un test de dialogue à deux personnages.",
                    ko: "안녕, 파이라고 해. 둘이서 대화하는 테스트네.",
                    zhHant: "嗨，我是 Fai。這是兩人對話測試喔。",
                    it: "Ehi, sono Fai. Questo è un test di dialogo tra due personaggi.",
                    es: "Hola, soy Fai. Esta es una prueba de diálogo entre dos personajes."
                ),
                line(
                    6,
                    speaker: .jajii,
                    ja: "わしはジャ爺じゃ。吹き出しは細めで頭の上じゃ。",
                    en: "I'm Old Man Jajii. My bubble is narrower, above my head.",
                    de: "Ich bin der alte Jajii. Meine Sprechblase ist schmaler, über meinem Kopf.",
                    fr: "Je suis le vieux Jajii. Ma bulle est plus étroite, au-dessus de ma tête.",
                    ko: "나는 자지이 할아버지라네. 말풍선이 좁고 머리 위에 뜨지.",
                    zhHant: "老夫是賈爺。對話框比較窄，會出現在頭上喔。",
                    it: "Sono il vecchio Jajii. La mia nuvoletta è più stretta, sopra la mia testa.",
                    es: "Soy el viejo Jajii. Mi globo es más estrecho y sale sobre mi cabeza."
                ),
                line(
                    10,
                    speaker: .fai,
                    ja: "ジャ爺が歩き回ると、吹き出しもついてくるよ。",
                    en: "When Jajii drifts around, the bubble follows him.",
                    de: "Wenn Jajii herumwandert, folgt ihm die Sprechblase.",
                    fr: "Quand Jajii se déplace, sa bulle le suit.",
                    ko: "자지이 할아버지가 돌아다니면 말풍선도 따라와.",
                    zhHant: "賈爺走來走去的時候，對話框也會跟著移動喔。",
                    it: "Quando Jajii si sposta, la nuvoletta lo segue.",
                    es: "Cuando Jajii camina, el globo lo sigue."
                ),
                line(
                    14,
                    speaker: .jajii,
                    ja: "ほほう、バッチリじゃな。では戦いも続けるかのう。",
                    en: "Ho ho, looks good. Shall we keep fighting, then?",
                    de: "Hoho, sieht gut aus. Wollen wir dann weiterkämpfen?",
                    fr: "Ho ho, parfait ! On continue le combat, alors ?",
                    ko: "호호, 완벽하구먼. 그럼 계속 싸워 볼까나.",
                    zhHant: "呵呵，非常順利呢。那我們就繼續戰鬥吧。",
                    it: "Oh oh, perfetto! Continuiamo a combattere, allora?",
                    es: "Jo, jo, ¡se ve muy bien! ¿Seguimos luchando entonces?"
                ),
            ]
        )
    }
}
