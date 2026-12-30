import SwiftUI
import UIKit

/// 音声入力（マイク）の使い方ガイド。
/// MIDIキーボード接続ガイドと同じダークトーン・カード構成で、
/// 伴奏の回り込みを防ぐ方法とマイクの位置を説明する。
struct AudioInputGuideView: View {
    let locale: AppLocale

    private var isEnglish: Bool { locale != .ja }

    private var tips: [String] {
        if isEnglish {
            return [
                "For some exercises, use headphones so the mic won’t pick up the backing track or demo.",
                "If your guitar sounds too quiet, move the active mic closer to the strings and check the input level.",
                "On EarPods, the microphone is in the remote on the cable.",
            ]
        }
        return [
            "一部の課題では、マイクが伴奏やお手本を拾わないよう、イヤホンを使ってください。",
            "ギターの音を拾いにくいときは、使用中のマイクを弦に近づけ、入力レベルを確認してください。",
            "EarPodsのマイクは、ケーブルのリモコン部分にあります。",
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
                        .font(.jazzifySystem(size: 22, weight: .semibold))
                        .foregroundStyle(.purple)
                }

                Text(isEnglish
                     ? "Setting up your microphone"
                     : "マイクで演奏を判定するには")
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
                     ? "An acoustic guitar next to an iPhone connected to wired USB-C earbuds with an inline microphone"
                     : "アコースティックギターと、マイク付きの有線イヤホンをUSB-CでつないだiPhone")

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
            Text(isEnglish ? "Getting started with wired earbuds" : "手軽に始めるなら、マイク付きの有線イヤホン")
                .font(.subheadline.bold())
                .foregroundStyle(.white)

            Text(isEnglish
                 ? "You can start with the built-in microphone. If your iPhone or iPad has a USB-C port, you can also plug in EarPods to hear the backing track and use the inline mic."
                 : "内蔵マイクでも始められます。USB-C端子のあるiPhoneやiPadなら、EarPodsで伴奏を聴きながら、ケーブルのマイクで演奏を拾えます。")
                .font(.caption)
                .foregroundStyle(.gray)
                .fixedSize(horizontal: false, vertical: true)

            EarPodsProductLink(isEnglish: isEnglish)

            Divider().overlay(Color.white.opacity(0.18))

            AudioInterfaceGuide(isEnglish: isEnglish)
                .foregroundStyle(.white)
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

struct AudioInterfaceGuide: View {
    let isEnglish: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(isEnglish ? "Connecting a guitar, bass or external mic" : "ギター・ベースを直接つなぐ／外部マイクを使う")
                .font(.subheadline.bold())
            Text(isEnglish
                 ? "An audio interface lets you plug in a guitar or bass with an output jack or place an external mic close to your instrument."
                 : "オーディオインターフェースを使うと、出力端子のあるギターやベースを直接つないだり、外部マイクを楽器の近くに置いたりできます。")
            Text(isEnglish
                 ? "The ZOOM AMS-22 worked without external power in a test with a USB-C iPhone. Depending on your device and setup, you may need to supply power through the DC 5V port. Plug your instrument or mic into MIC/GUITAR, connect 3.5 mm headphones to the headphone jack and turn LOOPBACK off."
                 : "ZOOM AMS-22は、USB-C搭載のiPhoneに直結して外部電源なしで使えた例があります。端末や接続環境によっては、DC 5V端子への給電が必要です。楽器やマイクはMIC/GUITAR端子に、3.5 mmのイヤホンはヘッドホン端子に接続し、LOOPBACKをOFFにします。")
            if let url = URL(string: isEnglish
                ? "https://zoomcorp.com/en/us/audio-interface/audio-interfaces/ams-series/"
                : "https://zoomcorp.com/ja/jp/audio-interface/audio-interfaces/ams-series/") {
                Link(destination: url) {
                    Label(isEnglish ? "View the AMS-22 at ZOOM" : "ZOOM AMS-22を公式サイトで見る",
                          systemImage: "arrow.up.right.square")
                        .font(.subheadline)
                        .multilineTextAlignment(.leading)
                        .frame(minHeight: 44)
                }
                .foregroundStyle(Color.accentColor)
            }
        }
        .font(.caption)
        .fixedSize(horizontal: false, vertical: true)
    }
}

struct EarPodsProductLink: View {
    let isEnglish: Bool

    var body: some View {
        if let url = URL(string: isEnglish
            ? "https://www.apple.com/shop/product/myqy3am/a/earpods-usb-c"
            : "https://www.apple.com/jp/shop/product/myqy3fe/a/earpodsusb-c") {
            Link(destination: url) {
                Label(isEnglish ? "View EarPods (USB-C) at Apple" : "Apple EarPods（USB-C）を見る",
                      systemImage: "arrow.up.right.square")
                    .font(.subheadline)
                    .multilineTextAlignment(.leading)
                    .frame(minHeight: 44)
            }
        }
    }
}

#Preview {
    NavigationStack {
        AudioInputGuideView(locale: .ja)
    }
}
