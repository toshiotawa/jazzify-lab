# 風船ロングトーン

公開デモは `/games/balloon/`。マイクを使える HTTPS か localhost で開く。単独で動作し、認証も DB 接続も不要。C4 D4 E4 F4 G5 を繰り返す。1個につき1点で、10個以上なら「よっ風船大職人！」。60 BPM の1拍を1秒として青3、黄4、緑5、赤6拍。違う音と無音では半速で縮む。

Web版とiOS版のトレーニングは `balloon_long_tone_presets` の white、black、mixed を読む。変更する項目は notes、note_order（random または ordered）、duration_seconds（本番のみ）、allow_octaves、transpose。練習は終了操作まで続く。ランクとランキングは使わない。

## コーチングの設定例

日別課題の task_type に training を指定し、launch_config に次の JSON を保存する。通常トレーニングの trainingId は不要。clear_conditions は空のオブジェクトにする。既存の課題を転用する場合は過去の完了データを引き継がないよう新しい課題として登録する。

```json
{
  "miniGame": "balloon_long_tone",
  "notes": ["C4", "D4", "E4", "F4", "G5"],
  "order": "ordered",
  "seconds": 60,
  "octaves": true,
  "transpose": 0
}
```

notes は記譜音で1〜128個。C3〜B6の範囲で英字 A〜G、必要に応じて # または b、数字の順に記載する。例は C#4、Eb4。order を random にすると毎回候補から無作為に選ぶ。seconds は1〜3600秒。octaves が true ならオクターブ違いを認める。transpose は記譜音から実音への半音差。B♭クラリネットは -2、アルトサックスは -9。notes 以外の設定を省略すると例の値を使う。

本番の時間が終了し、1個以上完成したら達成。0個の場合も試行を記録する。練習と途中終了では達成にならない。復習では1回の起動につき1項目だけを進める。課題の説明には「制限時間内に風船を1個以上完成させ、最後まで演奏しましょう」と記載できる。

## 確認手順

公開デモでは開始前のマイク許可、設定、しぼみ、音の送り、60秒終了後のXシェアと次への誘導を確認する。実機ではSafariとアプリ内でマイクを拒否した時、再開時と画面離脱時も確認する。端末の音声はブラウザ内で処理する。音声入力はプレイ中のみ描画と同期して約30Hzで取得し、波形、相関バッファと描画要素の参照を再利用する。
