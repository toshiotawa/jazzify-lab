import CoreGraphics
import UIKit

/// 耳コピバトル中央の五線譜(OSMD/Canvas)が占有する縦帯と、吹き出し配置の共通計算。
/// SwiftUI 座標系（上端 Y=0、下向き正）で下端 Y を返す。
enum EarTrainingBattleStaffBandLayout {
    static let bandMargin: CGFloat = 10
    /// HUD 直下のコード名 / プロンプト行（padding 含む）の目安高さ。2 行プロンプトも想定。
    static let chordOrPromptLabelBand: CGFloat = 56
    /// ラベル行が無いときの HUD と譜面の間隔。
    static let staffTopGapWithoutLabel: CGFloat = 8
    /// `EarTrainingHUDView` の HP/時間行のみ（Defense 等）の目安高さ。
    static let compactBattleHudHeight: CGFloat = 48
    /// iPad のバトル画面（`.ignoresSafeArea()` 配下）でステータスバーや
    /// マルチタスクバー・コントロールセンター引き下げ領域を避けるための最小セーフエリア高さと追加マージン。
    static let padBattleHudMinimumTopSafeArea: CGFloat = 24
    static let padBattleHudExtraTopMargin: CGFloat = 8
    static let defaultStaffHeightRatio: CGFloat = 0.5
    static let defaultStaffWidthRatio: CGFloat = 0.82
    static let defaultStaffMaxWidth: CGFloat = 720

    /// iPad のバトル画面で上部 HUD（設定／閉じるボタン等）をシステム上部領域より下へ配置するための余白。
    /// iPhone では既存のコンパクト配置を維持するため `0` を返す。
    static func battleHudTopInset(
        isPad: Bool,
        windowSafeAreaTop: CGFloat
    ) -> CGFloat {
        guard isPad else { return 0 }
        return max(windowSafeAreaTop, padBattleHudMinimumTopSafeArea) + padBattleHudExtraTopMargin
    }

    static func currentBattleHudTopInset() -> CGFloat {
        guard UIDevice.current.userInterfaceIdiom == .pad else { return 0 }
        let safeTop = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow)?
            .safeAreaInsets.top ?? 0
        return battleHudTopInset(isPad: true, windowSafeAreaTop: safeTop)
    }

    struct StaffOverlayPlacement {
        let centerY: CGFloat
        let height: CGFloat
    }

    /// HUD とラベル帯の下から譜面を置き、鍵盤に食い込まないよう center Y / 高さを返す。
    static func staffOverlayPlacement(
        sceneHeight: CGFloat,
        hudHeight: CGFloat,
        hasLabelBand: Bool,
        keyboardHeight: CGFloat,
        heightRatio: CGFloat = defaultStaffHeightRatio
    ) -> StaffOverlayPlacement {
        let labelReserve = hasLabelBand ? chordOrPromptLabelBand : staffTopGapWithoutLabel
        let staffTop = hudHeight + labelReserve
        let availableBottom = sceneHeight - keyboardHeight
        let availableHeight = max(0, availableBottom - staffTop)
        let preferredHeight = sceneHeight * heightRatio
        let staffHeight = min(preferredHeight, availableHeight)
        let centerY = staffTop + staffHeight / 2
        return StaffOverlayPlacement(centerY: centerY, height: staffHeight)
    }

    static func staffOverlayCenterY(
        sceneHeight: CGFloat,
        hudHeight: CGFloat,
        hasLabelBand: Bool,
        keyboardHeight: CGFloat,
        heightRatio: CGFloat = defaultStaffHeightRatio
    ) -> CGFloat {
        staffOverlayPlacement(
            sceneHeight: sceneHeight,
            hudHeight: hudHeight,
            hasLabelBand: hasLabelBand,
            keyboardHeight: keyboardHeight,
            heightRatio: heightRatio
        ).centerY
    }

    static func canvasStaffBottomY(
        sceneSize: CGSize,
        centerYRatio: CGFloat = 0.42,
        heightRatio: CGFloat = 0.5
    ) -> CGFloat {
        let centerY = sceneSize.height * centerYRatio
        let bandHeight = sceneSize.height * heightRatio
        return centerY + bandHeight / 2 + bandMargin
    }

    static func phrasePairStaffBottomY(sceneSize: CGSize) -> CGFloat {
        canvasStaffBottomY(sceneSize: sceneSize, centerYRatio: 0.44, heightRatio: 0.5)
    }

    /// `EarTrainingChordOSMDGameView.scoreOverlay` の outer 高さに合わせる。
    static func osmdStaffBottomY(sceneSize: CGSize, multiStaff: Bool = false) -> CGFloat {
        let isPhone = UIDevice.current.userInterfaceIdiom == .phone
        let baseHeight = min(sceneSize.height * 0.55, 360)
        let outerHeight: CGFloat = {
            if multiStaff && isPhone {
                return min(sceneSize.height * 0.82, max(sceneSize.height * 0.34, baseHeight + 48))
            }
            return min(sceneSize.height * 0.72, max(sceneSize.height * 0.26, baseHeight))
        }()
        let centerY = sceneSize.height * 0.36
        return centerY + outerHeight / 2 + bandMargin
    }

    /// デモ吹き出し中心 Y。譜面帯があるときは帯下端より下へクランプする。
    static func demoBubbleCenterY(
        sceneHeight: CGFloat,
        staffBottomY: CGFloat?,
        bubbleHeight: CGFloat
    ) -> CGFloat {
        let fallbackY = max(82, sceneHeight * 0.38)
        guard let staffBottomY else { return fallbackY }
        let belowStaffY = staffBottomY + bubbleHeight / 2 + 4
        return max(belowStaffY, 82)
    }

    enum QuoteBubblePreferredSide {
        case left
        case right
    }

    enum QuoteBubbleTailSide {
        case left
        case right
    }

    struct QuoteBubbleSidePlacement {
        let bubbleCenterOffsetX: CGFloat
        let bubbleCenterOffsetY: CGFloat
        let tailSide: QuoteBubbleTailSide
    }

    /// 台詞吹き出しをキャラ横 × 足元高さへ置く（`footContainer` 原点基準の bubble 中心オフセット）。
    static func quoteBubbleSidePlacement(
        sceneSize: CGSize,
        charXInScene: CGFloat,
        footYFromBottom: CGFloat,
        bubbleWidth: CGFloat,
        bubbleHeight: CGFloat,
        tailLength: CGFloat,
        charHalfWidth: CGFloat,
        preferredSide: QuoteBubblePreferredSide,
        staffBottomY: CGFloat?,
        keyboardVisualTopFromBottom: CGFloat,
        sideSpacing: CGFloat = 4,
        sceneMargin: CGFloat = 12,
        keyboardClearance: CGFloat = 4
    ) -> QuoteBubbleSidePlacement {
        let gap = sideSpacing + tailLength
        let sceneWidth = sceneSize.width
        let sceneHeight = sceneSize.height

        func bubbleCenterX(for side: QuoteBubblePreferredSide) -> CGFloat {
            switch side {
            case .left:
                return -charHalfWidth - gap - bubbleWidth / 2
            case .right:
                return charHalfWidth + gap + bubbleWidth / 2
            }
        }

        func tailSide(for side: QuoteBubblePreferredSide) -> QuoteBubbleTailSide {
            switch side {
            case .left:
                return .right
            case .right:
                return .left
            }
        }

        func fitsHorizontally(_ centerX: CGFloat) -> Bool {
            let left = charXInScene + centerX - bubbleWidth / 2
            let right = charXInScene + centerX + bubbleWidth / 2
            return left >= sceneMargin && right <= sceneWidth - sceneMargin
        }

        func clampedCenterX(_ centerX: CGFloat) -> CGFloat {
            let minCenter = sceneMargin + bubbleWidth / 2 - charXInScene
            let maxCenter = sceneWidth - sceneMargin - bubbleWidth / 2 - charXInScene
            return min(max(centerX, minCenter), maxCenter)
        }

        var chosenSide = preferredSide
        var centerOffsetX = bubbleCenterX(for: chosenSide)
        if !fitsHorizontally(centerOffsetX) {
            let flipped: QuoteBubblePreferredSide = chosenSide == .left ? .right : .left
            let flippedX = bubbleCenterX(for: flipped)
            if fitsHorizontally(flippedX) {
                chosenSide = flipped
                centerOffsetX = flippedX
            } else {
                centerOffsetX = clampedCenterX(centerOffsetX)
            }
        }

        let minCenterY =
            keyboardVisualTopFromBottom + keyboardClearance + bubbleHeight / 2 - footYFromBottom
        var maxCenterY = CGFloat.greatestFiniteMagnitude
        if let staffBottomY {
            maxCenterY = sceneHeight - staffBottomY - footYFromBottom - bubbleHeight / 2
        }

        let centerOffsetY: CGFloat
        if minCenterY <= maxCenterY {
            centerOffsetY = min(max(0, minCenterY), maxCenterY)
        } else {
            centerOffsetY = minCenterY
        }

        return QuoteBubbleSidePlacement(
            bubbleCenterOffsetX: centerOffsetX,
            bubbleCenterOffsetY: centerOffsetY,
            tailSide: tailSide(for: chosenSide)
        )
    }
}
