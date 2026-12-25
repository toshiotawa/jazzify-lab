-- Add Traditional Chinese (zh-Hant) automated coaching welcome & resume messages.
-- Non-Japanese locales without an explicit translation continue to fall back to English.

create or replace function public.coaching_insert_welcome_messages(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text;
  v_country text;
  v_pref_locale text;
  v_target_locale text;
  v_coach_sender_id uuid;
  v_base_ts timestamptz := pg_catalog.now();
  v_msg1 text;
  v_msg2 text;
  v_msg3 text;
  v_msg4 text;
begin
  select
    nullif(btrim(p.nickname), ''),
    upper(coalesce(nullif(btrim(p.country), ''), '')),
    lower(coalesce(nullif(btrim(p.preferred_locale), ''), ''))
  into v_nickname, v_country, v_pref_locale
  from public.profiles p
  where p.id = p_user_id;

  if v_pref_locale = 'ja' then
    v_target_locale := 'ja';
  elsif v_pref_locale = 'de' then
    v_target_locale := 'de';
  elsif v_pref_locale = 'fr' then
    v_target_locale := 'fr';
  elsif v_pref_locale = 'ko' then
    v_target_locale := 'ko';
  elsif v_pref_locale = 'it' then
    v_target_locale := 'it';
  elsif v_pref_locale in ('zh-hant', 'zh-tw', 'zh-hk', 'zh-mo') or v_pref_locale like 'zh-hant-%' or v_pref_locale like 'zh-tw-%' then
    v_target_locale := 'zh-Hant';
  elsif v_pref_locale = 'es' then
    v_target_locale := 'es';
  elsif v_pref_locale <> '' then
    v_target_locale := 'en';
  elsif v_country <> '' and v_country <> 'JP' then
    v_target_locale := 'en';
  else
    v_target_locale := 'ja';
  end if;

  select u.id into v_coach_sender_id
  from auth.users u
  where lower(u.email) = 'toshiotawa@me.com'
  limit 1;

  if v_coach_sender_id is null then
    select p.id into v_coach_sender_id
    from public.profiles p
    where p.is_admin is true
    order by p.created_at asc nulls last
    limit 1;
  end if;

  if v_coach_sender_id is null then
    v_coach_sender_id := p_user_id;
  end if;

  if v_target_locale = 'zh-Hant' then
    v_nickname := coalesce(v_nickname, '會員');
    v_msg1 := format(
      E'您好，%s！\n歡迎加入 Jazzify 個人教練。\n\n讓我們一步步建立你的爵士演奏。\n請先在「練習計畫」分頁開啟第 1 天並完成「初次問卷」，告訴我們你的樂器、經驗與目標。\n\n接著我們會為你規劃第一個 14 天區塊與長期路線！\n\n在「投影片」分頁可開啟教練方案課程中已公開的第 1–5 課，無需先完成前面的課程。若有感興趣的課程，請在問卷中寫下課程名稱。',
      v_nickname
    );
    v_msg2 := E'訊息每天回覆一次。\n依你的訊息、每日筆記與課程進度，我們會調整計畫與接下來的作業。';
    v_msg3 := E'隔日的練習計畫會在你當地時區 0:00 解鎖。\n依序完成每一天才能解鎖下一天，無法提前練習未來日期。';
    v_msg4 := E'若漏掉一天也沒關係，之後仍可回頭補練（未來日期仍會鎖定到該日）。\n若有時間限制（例如只有特定日期能大聲練習），也請告訴我們，我們會把演奏作業安排在那些日子。\n\n期待你的問卷回覆！';
  elsif v_target_locale = 'es' then
    v_nickname := coalesce(v_nickname, 'ahí');
    v_msg1 := format(
      E'¡Hola %s!\nBienvenido al coaching personal de Jazzify.\n\nConstruyamos tu jazz paso a paso.\nAbre primero el Día 1 en la pestaña «Plan de práctica» y completa el «Cuestionario inicial» para contarnos tu instrumento, experiencia y objetivos.\n\nA partir de ahí prepararemos tu primer bloque de 14 días y tu hoja de ruta a largo plazo.\n\nEn la pestaña «Diapositivas» puedes abrir las lecciones 1–5 publicadas de los cursos disponibles para coaching sin terminar lecciones anteriores. Si te interesa un curso, indica su nombre en el cuestionario.',
      v_nickname
    );
    v_msg2 := E'Los mensajes se responden una vez al día.\nTu plan y las siguientes tareas se ajustan según tus mensajes, notas diarias y progreso.';
    v_msg3 := E'El plan del día siguiente se desbloquea a las 0:00 en tu zona horaria.\nCompleta cada día en orden para desbloquear el siguiente; no puedes adelantar fechas futuras.';
    v_msg4 := E'Si te saltas un día, puedes recuperarlo más tarde (las fechas futuras siguen bloqueadas hasta su día).\nTambién puedes indicarnos tus horarios: por ejemplo, si solo puedes tocar fuerte ciertos días, colocaremos tareas esos días.\n\n¡Esperamos tu cuestionario!';
  elsif v_target_locale = 'it' then
    v_nickname := coalesce(v_nickname, 'a te');
    v_msg1 := format(
      E'Ciao %s!\nBenvenuto nel coaching personale Jazzify.\n\nCostruiamo il tuo jazz passo dopo passo.\nApri prima il Giorno 1 nella scheda « Piano di pratica » e completa il « Questionario iniziale » per raccontarci strumento, esperienza e obiettivi.\n\nDa lì prepareremo il tuo primo blocco di 14 giorni e la roadmap a lungo termine!\n\nNella scheda « Slide » puoi aprire le lezioni 1–5 pubblicate di tutti i corsi disponibili per i membri Coaching senza dover completare le lezioni precedenti. Se un corso ti interessa, indicane il nome nel questionario.',
      v_nickname
    );
    v_msg2 := E'I messaggi ricevono una risposta al giorno.\nIl tuo programma e i prossimi compiti si aggiornano in base ai messaggi, alle note quotidiane e ai progressi nelle lezioni.';
    v_msg3 := E'Il piano del giorno successivo si sblocca alle 0:00 nel tuo fuso orario locale.\nCompletando ogni giorno in ordine sblocchi il successivo: le date future non si possono giocare in anticipo.';
    v_msg4 := E'Se salti un giorno, nessun problema: potrai recuperare i giorni passati più avanti (le date future restano bloccate).\nPuoi anche indicarci i vincoli di orario: ad esempio, se puoi suonare forte solo in certi giorni, metteremo lì gli esercizi strumentali.\n\nNon vediamo l’ora di leggere le tue risposte al questionario!';
  elsif v_target_locale = 'ko' then
    v_nickname := coalesce(v_nickname, '회원님');
    v_msg1 := format(
      E'안녕하세요, %s님!\nJazzify 개인 코칭에 오신 것을 환영해요.\n\n함께 단계별로 재즈 연주를 쌓아 가요.\n먼저 「연습 플랜」 탭에서 1일차를 열고 「첫 설문」을 작성해 주세요. 악기, 경험, 목표를 알려주시면 됩니다.\n\n그다음 첫 14일 블록과 장기 로드맵을 만들어 드릴게요!\n\n「슬라이드」 탭에서는 코칭 회원용 코스의 공개된 레슨 1~5를 이전 레슨을 끝내지 않아도 열 수 있어요. 관심 있는 코스가 있으면 설문에 코스 이름을 적어 주세요.',
      v_nickname
    );
    v_msg2 := E'메시지는 하루에 한 번 답변해요.\n메시지, 일일 메모, 레슨 진행에 따라 플랜과 다음 과제가 조정돼요.';
    v_msg3 := E'다음 날 연습 플랜은 현지 시간 0:00에 열려요.\n순서대로 완료하면 다음 날이 열리며, 미래 날짜는 미리 플레이할 수 없어요.';
    v_msg4 := E'하루를 놓쳐도 괜찮아요. 지난 날은 나중에 따라잡을 수 있어요(미래 날짜는 해당 날짜까지 잠겨 있어요).\n연습 가능한 시간대가 있으면 알려 주세요. 예를 들어 특정 요일에만 크게 연주할 수 있다면 그날에 연주 과제를 배치할 수 있어요.\n\n설문 답변을 기다리고 있을게요!';
  elsif v_target_locale = 'fr' then
    v_nickname := coalesce(v_nickname, 'à vous');
    v_msg1 := format(
      E'Bonjour %s !\nBienvenue dans le coaching personnel Jazzify.\n\nConstruisons votre jeu jazz étape par étape.\nOuvrez d''abord le Jour 1 dans l''onglet « Programme » et complétez le « Questionnaire initial » pour nous présenter votre instrument, votre expérience et vos objectifs.\n\nÀ partir de là, nous préparerons votre premier bloc de 14 jours ainsi que votre feuille de route à long terme !\n\nDans l''onglet « Diapositives », vous pouvez ouvrir les leçons 1 à 5 publiées de tous les cours accessibles aux membres Coaching sans devoir terminer les leçons précédentes. Si un cours vous intéresse, indiquez son nom dans le questionnaire.',
      v_nickname
    );
    v_msg2 := E'Les messages reçoivent une réponse par jour.\nVotre programme et vos prochains exercices évoluent en fonction de vos messages, de vos notes quotidiennes et de votre progression.';
    v_msg3 := E'Le programme du jour suivant se débloque à 0h00 dans votre fuseau horaire local.\nTerminer chaque jour dans l''ordre débloque le suivant : les jours futurs ne peuvent pas être joués à l''avance.';
    v_msg4 := E'Si vous manquez une journée, aucun souci : vous pourrez toujours rattraper les jours passés plus tard (les dates futures restent verrouillées).\nVous pouvez aussi nous indiquer vos contraintes d''horaire : par exemple, si vous ne pouvez jouer à fort volume que certains jours, nous placerons les exercices instrumentaux ces jours-là.\n\nNous avons hâte de lire vos réponses au questionnaire !';
  elsif v_target_locale = 'de' then
    v_nickname := coalesce(v_nickname, 'du');
    v_msg1 := format(
      E'Hallo %s!\nWillkommen beim persönlichen Jazzify Coaching.\n\nLass uns dein Jazz-Spiel Schritt für Schritt gemeinsam aufbauen.\nÖffne bitte zuerst Tag 1 im Tab „Übungsplan“ und fülle den „Ersten Fragebogen“ aus, damit wir dein Instrument, deine Erfahrung und deine Ziele kennenlernen.\n\nDarauf aufbauend erstellen wir deinen ersten 14-Tage-Block sowie deinen langfristigen Fahrplan!\n\nIm Tab „Folien“ kannst du veröffentlichte Lektionen 1–5 aller für Coaching-Mitglieder freigegebenen Kurse öffnen, ohne vorherige Lektionen abschließen zu müssen. Wenn dich ein Kurs besonders interessiert, schreib den Namen einfach in den Fragebogen, damit wir ihn bei der Planung berücksichtigen können.',
      v_nickname
    );
    v_msg2 := E'Nachrichten werden einmal täglich beantwortet.\nBasierend auf deinen Nachrichten, täglichen Notizen und deinem Lektionsfortschritt werden dein Lehrplan und deine kommenden Aufgaben laufend angepasst.';
    v_msg3 := E'Der Übungsplan für den nächsten Tag wird um 0:00 Uhr in deiner lokalen Zeitzone freigeschaltet.\nWenn du jeden Tag der Reihe nach abschließt, schaltest du den nächsten frei – zukünftige Tage können nicht im Voraus gespielt werden.';
    v_msg4 := E'Falls du einen Tag verpasst, kein Problem – vergangene Tage kannst du jederzeit später nachholen (zukünftige Tage bleiben bis zu ihrem Datum gesperrt).\nDu kannst uns auch gerne deine Zeitwünsche mitteilen: Wenn du etwa nur an bestimmten Tagen laut spielen kannst, legen wir Spielaufgaben genau auf diese Tage.\n\nWir freuen uns auf deine Antworten im Fragebogen!';
  elsif v_target_locale = 'en' then
    v_nickname := coalesce(v_nickname, 'there');
    v_msg1 := format(
      E'Hi %s!\nWelcome to Jazzify Personal Coaching.\n\nLet''s build your jazz playing together, step by step.\nFirst, please open Day 1 in the "Practice plan" tab and complete the "Initial Questionnaire" so we can get to know your instrument, experience, and goals.\n\nFrom there, we''ll shape your first 14-day block as well as your longer-term roadmap!\n\nIn the "Slides" tab, you can open published Lessons 1–5 in any course available to coaching members, without completing earlier lessons. If a course catches your eye, tell us its name in the Initial Questionnaire so we can take it into account when planning your practice.',
      v_nickname
    );
    v_msg2 := E'Messages are answered once a day.\nBased on your messages, daily notes, and lesson progress, your curriculum and upcoming assignments are updated.';
    v_msg3 := E'Your next day''s practice plan unlocks at 0:00 in your local timezone.\nCompleting each day in order unlocks the next one—future dates cannot be played ahead of time.';
    v_msg4 := E'If you miss a day, no worries—you can always catch up and complete past days together later (future dates remain locked until their date arrives).\nYou can also let us know schedule preferences—for example, if you can only play out loud on certain days, we can place playing assignments on those days.\n\nWe look forward to your questionnaire response!';
  else
    v_nickname := coalesce(v_nickname, 'あなた');
    v_msg1 := format(
      E'%sさん、こんにちは！\n永吉俊雄です。\n\nこれから一緒にジャズの練習を頑張っていきましょう。\nまずは「練習プラン」タブの1日目、「初回アンケート」を書いて、%sさんのことを教えてください。\n\n最初のブロックの14日間分のプランや、もっと大きなスパンでの目標を考えていきましょう！\n\n「スライド」タブでは、受講者向けに公開されている各コースのレッスン1〜5を、前のレッスンをクリアしていなくても開けます。気になるコースがあれば、初回アンケートにコース名を書いてください。練習プランを考えるときの参考にします。',
      v_nickname,
      v_nickname
    );
    v_msg2 := E'メッセージの返信は1日1回をめどに行います。\n約2週間に1度、ブロックが変わるタイミングで私（永吉俊雄）がカリキュラムの調整や個別の返信も行います。';
    v_msg3 := E'練習プランは、お使いのタイムゾーンの0:00に次の日の分が開放されます。\n順番にクリアしていくことで次の日が開放され、未来の日付の課題を先にプレイすることはできません。';
    v_msg4 := E'練習ができなかった日があっても、後からまとめてプレイできます（未来の日付の課題はプレイできません）。\n「音が出せるのがこの曜日だけなので、その日に演奏課題を作ってほしい」といったご要望にもお応えできます。\n\nまずは初回アンケートのご回答をお待ちしています！';
  end if;

  insert into public.coaching_messages (user_id, sender_id, sender_role, body, created_at)
  values
    (p_user_id, v_coach_sender_id, 'coach', v_msg1, v_base_ts),
    (p_user_id, v_coach_sender_id, 'coach', v_msg2, v_base_ts + interval '1 second'),
    (p_user_id, v_coach_sender_id, 'coach', v_msg3, v_base_ts + interval '2 seconds'),
    (p_user_id, v_coach_sender_id, 'coach', v_msg4, v_base_ts + interval '3 seconds');
end;
$$;

create or replace function public.coaching_insert_resume_message(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text;
  v_country text;
  v_pref_locale text;
  v_target_locale text;
  v_coach_sender_id uuid;
  v_msg text;
begin
  select
    nullif(btrim(p.nickname), ''),
    upper(coalesce(nullif(btrim(p.country), ''), '')),
    lower(coalesce(nullif(btrim(p.preferred_locale), ''), ''))
  into v_nickname, v_country, v_pref_locale
  from public.profiles p
  where p.id = p_user_id;

  if v_pref_locale = 'ja' then
    v_target_locale := 'ja';
  elsif v_pref_locale = 'de' then
    v_target_locale := 'de';
  elsif v_pref_locale = 'fr' then
    v_target_locale := 'fr';
  elsif v_pref_locale = 'ko' then
    v_target_locale := 'ko';
  elsif v_pref_locale = 'it' then
    v_target_locale := 'it';
  elsif v_pref_locale in ('zh-hant', 'zh-tw', 'zh-hk', 'zh-mo') or v_pref_locale like 'zh-hant-%' or v_pref_locale like 'zh-tw-%' then
    v_target_locale := 'zh-Hant';
  elsif v_pref_locale = 'es' then
    v_target_locale := 'es';
  elsif v_pref_locale <> '' then
    v_target_locale := 'en';
  elsif v_country <> '' and v_country <> 'JP' then
    v_target_locale := 'en';
  else
    v_target_locale := 'ja';
  end if;

  select u.id into v_coach_sender_id
  from auth.users u
  where lower(u.email) = 'toshiotawa@me.com'
  limit 1;

  if v_coach_sender_id is null then
    select p.id into v_coach_sender_id
    from public.profiles p
    where p.is_admin is true
    order by p.created_at asc nulls last
    limit 1;
  end if;

  if v_coach_sender_id is null then
    v_coach_sender_id := p_user_id;
  end if;

  if v_target_locale = 'zh-Hant' then
    v_nickname := coalesce(v_nickname, '會員');
    v_msg := format(
      E'歡迎回來，%s！\n我們已還原你先前的練習進度與已解鎖的投影片，你可以從上次停下的地方繼續。\n\n若目標或每週練習節奏有變，隨時在這裡告訴我們。',
      v_nickname
    );
  elsif v_target_locale = 'es' then
    v_nickname := coalesce(v_nickname, 'ahí');
    v_msg := format(
      E'¡Bienvenido de nuevo, %s!\nHemos restaurado tu progreso anterior y las diapositivas desbloqueadas para que puedas continuar donde lo dejaste.\n\nSi tus objetivos o ritmo semanal han cambiado, escríbenos aquí cuando quieras.',
      v_nickname
    );
  elsif v_target_locale = 'it' then
    v_nickname := coalesce(v_nickname, 'a te');
    v_msg := format(
      E'Bentornato, %s!\nAbbiamo ripristinato i tuoi progressi di pratica e le slide sbloccate così puoi riprendere esattamente da dove avevi lasciato.\n\nSe obiettivi o ritmo settimanale sono cambiati, scrivici qui quando vuoi.',
      v_nickname
    );
  elsif v_target_locale = 'ko' then
    v_nickname := coalesce(v_nickname, '회원님');
    v_msg := format(
      E'다시 오신 것을 환영해요, %s님!\n이전 연습 진행도와 열린 슬라이드를 복원했어요. 멈춘 곳부터 이어서 연습할 수 있어요.\n\n목표나 주간 연습 리듬이 바뀌었다면 언제든 메시지로 알려 주세요.',
      v_nickname
    );
  elsif v_target_locale = 'fr' then
    v_nickname := coalesce(v_nickname, 'à vous');
    v_msg := format(
      E'Bon retour, %s !\nVotre progression précédente et vos diapositives débloquées ont été restaurées afin que vous puissiez reprendre exactement là où vous vous étiez arrêté.\n\nSi vos objectifs ou votre rythme hebdomadaire ont changé, n''hésitez pas à nous écrire ici à tout moment.',
      v_nickname
    );
  elsif v_target_locale = 'de' then
    v_nickname := coalesce(v_nickname, 'du');
    v_msg := format(
      E'Willkommen zurück, %s!\nDein bisheriger Übungsfortschritt und deine freigeschalteten Folien wurden wiederhergestellt, sodass du genau dort weitermachen kannst, wo du aufgehört hast.\n\nFalls sich deine aktuellen Ziele oder dein wöchentlicher Übungsplan geändert haben, schreib uns hier jederzeit gerne.',
      v_nickname
    );
  elsif v_target_locale = 'en' then
    v_nickname := coalesce(v_nickname, 'there');
    v_msg := format(
      E'Welcome back, %s!\nYour previous practice progress and unlocked slides have been restored, so you can pick up right where you left off.\n\nIf your current goals or weekly practice schedule have changed, feel free to let us know here anytime.',
      v_nickname
    );
  else
    v_nickname := coalesce(v_nickname, 'あなた');
    v_msg := format(
      E'%sさん、おかえりなさい！\nこれまでの練習進捗や解放済みスライドを引き継いで、前回の続きから練習を再開できます。\n\n現在の目標や練習ペースに変更があれば、いつでもメッセージで教えてください。',
      v_nickname
    );
  end if;

  insert into public.coaching_messages (user_id, sender_id, sender_role, body, created_at)
  values (p_user_id, v_coach_sender_id, 'coach', v_msg, pg_catalog.now());
end;
$$;