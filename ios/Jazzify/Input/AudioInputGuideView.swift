import SwiftUI
import UIKit

/// 音声入力（マイク）の使い方ガイド。
/// MIDIキーボード接続ガイドと同じダークトーン・カード構成で、
/// 楽器へのマイクの近づけ方とワイヤレスピンマイクの利用を説明する。
struct AudioInputGuideView: View {
    let locale: AppLocale

    private var isEnglish: Bool { locale == .en }

    private var tips: [String] {
        if isEnglish {
            return [
                "Move your iPhone / iPad microphone close to where your instrument produces sound.",
                "Even if you can hear it clearly, the microphone may not pick it up well.",
                "Acoustic guitar, bass, and similar instruments can be hard to capture with the built-in microphone of an iPhone.",
                "If that's difficult, use a USB-C wireless (Bluetooth) lavalier microphone.",
            ]
        }
        return [
            "楽器の音が出るところに、iPhone / iPad のマイクを近づけてください。",
            "人間には聞こえていても、マイクにはうまく集音できないことがあります。",
            "特にギターやベースの生音などは、iPhone本体のマイクだけでは拾いきれないことがあります。",
            "難しい場合は、USB-C接続のワイヤレス（Bluetooth）ピンマイクをご使用ください。",
        ]
    }

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(hex: "0f172a"), .black],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    guideCard

                    microphoneRecommendationCard
                }
                .padding(.horizontal, 20)
                .padding(.top, 18)
                .padding(.bottom, 28)
            }
        }
        .navigationTitle(isEnglish ? "Audio Input Guide" : "音声入力ガイド")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbarBackground(Color(hex: "0f172a"), for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
    }

    private var guideCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                ZStack {
                    RoundedRectangle(cornerRadius: 12)
                        .fill(Color.purple.opacity(0.18))
                        .frame(width: 44, height: 44)
                    Image(systemName: "mic.fill")
                        .font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(.purple)
                }

                Text(isEnglish
                     ? "Bring the microphone close to your instrument"
                     : "楽器の音が出るところにマイクを近づける")
                    .font(.title3.bold())
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Image("audio_input_guide")
                .resizable()
                .scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: 260)
                .padding(10)
                .background(
                    RoundedRectangle(cornerRadius: 14)
                        .fill(Color.white.opacity(0.04))
                )
                .accessibilityLabel(isEnglish
                     ? "An iPhone placed near an acoustic guitar, with a wireless lavalier microphone clipped to the guitar and a USB-C receiver plugged into the iPhone"
                     : "アコースティックギターの近くに置いたiPhoneと、ギターに付けたワイヤレスピンマイク、iPhoneに挿したUSB-Cレシーバーの図")

            Text(isEnglish
                 ? "With audio input, Jazzify listens to your instrument through the microphone. You can use pitched instruments such as saxophone and guitar without a MIDI keyboard."
                 : "音声入力では、マイクで楽器の音を拾って演奏を判定します。MIDIキーボードがなくても、サックスやギターなど音程のある楽器で練習できます。")
                .font(.subheadline)
                .foregroundStyle(.gray)
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: 10) {
                ForEach(tips, id: \.self) { tip in
                    HStack(alignment: .top, spacing: 8) {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                            .font(.caption)
                            .padding(.top, 2)
                        Text(tip)
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.86))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(
            RoundedRectangle(cornerRadius: 16)
                .fill(Color(hex: "1e293b"))
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(Color.white.opacity(0.08), lineWidth: 1)
                )
        )
    }

    private var microphoneRecommendationCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(isEnglish ? "Recommended microphone" : "おすすめのマイク")
                .font(.subheadline.bold())
                .foregroundStyle(.white)

            Text(isEnglish
                 ? "No special microphone is required: the microphone on your device works. If it doesn't pick up your instrument well, a USB-C wireless (Bluetooth) lavalier microphone is recommended."
                 : "特別なマイクは必要なく、端末のマイクで使えます。本体のマイクで音がうまく拾えないときは、USB-C接続のワイヤレス（Bluetooth）ピンマイクがおすすめです。")
                .font(.caption)
                .foregroundStyle(.gray)
                .fixedSize(horizontal: false, vertical: true)

            Text(isEnglish ? "Example (search by name):" : "商品例（名前で検索できます）：")
                .font(.caption2)
                .foregroundStyle(.gray)

            Text("BILIWAL【360°集音ピンマイク】type-C ピンマイク ワイヤレス iPhone/Android対応 瞬時接続 ノイズ軽減 7時間連続使用")
                .font(.caption)
                .foregroundStyle(.white.opacity(0.86))
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color(hex: "111827").opacity(0.92))
                .overlay(
                    RoundedRectangle(cornerRadius: 14)
                        .stroke(Color.white.opacity(0.08), lineWidth: 1)
                )
        )
    }
}

#Preview {
    NavigationStack {
        AudioInputGuideView(locale: .ja)
    }
}
