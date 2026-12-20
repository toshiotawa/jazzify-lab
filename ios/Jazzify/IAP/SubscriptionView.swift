import SwiftUI
import StoreKit

enum SubscriptionEntry {
    case `default`
    case chapterComplete
    case mainQuest
    case lessonList
    case dashboard
    case resumeModal
    case accountModal
    case softLanding
    case phraseDefense
    case coaching

    var analyticsSource: String {
        switch self {
        case .default:
            return "subscription_sheet"
        case .chapterComplete:
            return "chapter_complete"
        case .mainQuest:
            return "main_quest"
        case .lessonList:
            return "lesson_list"
        case .dashboard:
            return "dashboard"
        case .resumeModal:
            return "resume_modal"
        case .accountModal:
            return "account_modal"
        case .softLanding:
            return "soft_landing"
        case .phraseDefense:
            return "phrase_defense"
        case .coaching:
            return "coaching"
        }
    }
}

struct SubscriptionView: View {
    var entry: SubscriptionEntry = .default
    var onContinueFree: (() -> Void)? = nil
    var onCoachingPurchased: (() -> Void)? = nil
    @EnvironmentObject var appState: AppState
    @StateObject private var store = StoreManager.shared
    @Environment(\.dismiss) private var dismiss
    @State private var introEligibleProductIDs: Set<String> = []
    @State private var introEligibilityChecked = false
    @State private var selectedPlanID: String?
    @State private var didTrackPaywallView = false
    @State private var didTrackPaywallDismiss = false
    @State private var showManageSubscriptions = false

    private var locale: AppLocale { appState.locale }

    private static let paywallAccent = Color(hex: "2dd4bf")

    private var hasAnyActivePlan: Bool {
        appState.isPremium || appState.isCoachingSubscribed
    }

    private var hasCoaching: Bool {
        appState.isCoachingSubscribed
    }

    private var selectedProduct: Product? {
        if let id = selectedPlanID {
            if id == Config.iapCoachingProductID { return store.coachingProduct }
            if id == Config.iapProductID { return store.monthlyProduct }
        }
        if entry == .coaching {
            return store.coachingProduct
        }
        return store.monthlyProduct ?? store.coachingProduct
    }

    private var hasAnyProduct: Bool {
        store.monthlyProduct != nil || store.coachingProduct != nil
    }

    private var loadedProducts: [Product] {
        [store.monthlyProduct, store.coachingProduct].compactMap { $0 }
    }

    /// 選択プラン向けにトライアルUIを出すか（コーチング上位プラン限定 × intro offer × StoreKit 資格 × 初回未利用）
    private func showsIntroPaywallDetails(for product: Product) -> Bool {
        guard appState.billingStatus != nil,
              appState.canShowIAP,
              appState.billingStatus?.trialUsed != true,
              !hasAnyActivePlan,
              product.id == Config.iapCoachingProductID,
              product.subscription?.introductoryOffer != nil,
              introEligibleProductIDs.contains(product.id)
        else { return false }
        return true
    }

    /// 購入ブロックでトライアル説明を出すか（フッター文言の切替にも使用）
    private var showIntroPaywallDetails: Bool {
        guard let product = selectedProduct else { return false }
        return showsIntroPaywallDetails(for: product)
    }

    private var introEligibilityTaskID: String {
        "\(store.monthlyProduct?.id ?? "")|\(store.coachingProduct?.id ?? "")"
    }

    private var isCheckingIntroEligibility: Bool {
        hasAnyProduct && selectedProduct != nil && !introEligibilityChecked
    }

    private var showsStickyPurchaseBar: Bool {
        appState.billingStatus != nil
            && appState.canShowIAP
            && !hasAnyActivePlan
            && hasAnyProduct
            && selectedProduct != nil
    }

    /// サブスクリプショングループ内に検証済みトランザクションが存在するか
    private func hasTransactionHistory(inGroup groupID: String, cache: inout [String: Bool]) async -> Bool {
        if let cached = cache[groupID] {
            return cached
        }
        var found = false
        for await result in Transaction.all {
            guard case .verified(let txn) = result else { continue }
            if txn.subscriptionGroupID == groupID {
                found = true
                break
            }
        }
        cache[groupID] = found
        return found
    }

    private func trackPaywallDismissIfNeeded() {
        guard didTrackPaywallView,
              !didTrackPaywallDismiss,
              appState.canShowIAP,
              !hasAnyActivePlan,
              appState.profile != nil
        else { return }
        didTrackPaywallDismiss = true
        AnalyticsTracker.trackPaywallDismiss(source: entry.analyticsSource)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                LinearGradient(
                    colors: [Color(hex: "0f172a"), .black],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                .ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 18) {
                        if let bannerKind = appState.paymentIssueBannerKind {
                            PaymentIssueBannerView(kind: bannerKind, locale: locale)
                                .padding(.horizontal, 4)
                        }
                        if appState.billingStatus == nil {
                            billingStatusUnavailableSection
                        } else if !appState.canShowIAP {
                            webSubscribedHeaderSection
                            webSubscribedSection
                        } else if hasAnyActivePlan {
                            activeSubscriptionSection
                        } else {
                            purchaseSection
                        }
                        legalSection
                    }
                    .padding()
                }
                .safeAreaInset(edge: .bottom) {
                    if showsStickyPurchaseBar, let product = selectedProduct {
                        stickyPurchaseBar(for: product)
                    }
                }
            }
            .navigationTitle(locale == .ja ? "サブスクリプション" : "Subscriptions")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(locale == .ja ? "閉じる" : "Done") {
                        dismiss()
                    }
                }
            }
            .manageSubscriptionsSheet(isPresented: $showManageSubscriptions)
            .onChange(of: showManageSubscriptions) { isPresented in
                if !isPresented {
                    Task {
                        await appState.refreshBillingStatus()
                    }
                }
            }
            .task {
                await store.loadProducts()
                if appState.billingStatus == nil || appState.billingStatusLoadFailed {
                    await appState.refreshBillingStatus()
                } else {
                    await appState.refreshBillingIfNeeded()
                }
            }
            .onAppear {
                if appState.canShowIAP,
                   !hasAnyActivePlan,
                   let userId = appState.profile?.id {
                    didTrackPaywallView = true
                    AnalyticsTracker.trackPaywallView(userId: userId, source: entry.analyticsSource)
                }
            }
            .onDisappear {
                trackPaywallDismissIfNeeded()
            }
            .task(id: introEligibilityTaskID) {
                introEligibilityChecked = false
                introEligibleProductIDs = []
                await appState.refreshBillingIfNeeded()
                guard !loadedProducts.isEmpty else {
                    introEligibilityChecked = true
                    ensureDefaultPlanSelection()
                    return
                }
                var groupHistoryCache: [String: Bool] = [:]
                var eligibleIDs: Set<String> = []
                for product in loadedProducts {
                    guard product.id == Config.iapCoachingProductID,
                          let sub = product.subscription,
                          sub.introductoryOffer != nil
                    else { continue }
                    var eligible = await sub.isEligibleForIntroOffer
                    if !eligible, appState.billingStatus?.trialUsed != true {
                        // isEligibleForIntroOffer の偽陰性対策: グループ履歴ゼロかつサーバー未利用なら eligible
                        eligible = !(await hasTransactionHistory(
                            inGroup: sub.subscriptionGroupID,
                            cache: &groupHistoryCache
                        ))
                    }
                    guard eligible else { continue }
                    eligibleIDs.insert(product.id)
                }
                introEligibleProductIDs = eligibleIDs
                introEligibilityChecked = true
                ensureDefaultPlanSelection()
            }
        }
    }

    // MARK: - Web-Subscribed Header (Lemon / Stripe)

    private var webSubscribedHeaderSection: some View {
        VStack(spacing: 12) {
            Image(systemName: "crown.fill")
                .font(.system(size: 48))
                .foregroundStyle(
                    LinearGradient(colors: [.purple, .pink], startPoint: .leading, endPoint: .trailing)
                )

            Text("Jazzify Premium")
                .font(.title.bold())
                .foregroundStyle(.white)

            VStack(spacing: 4) {
                premiumBenefitRows
            }
        }
        .padding(.top, 12)
    }

    private func featureRow(icon: String, text: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: icon)
                .foregroundStyle(Self.paywallAccent)
                .frame(width: 20)
            Text(text)
                .font(.subheadline)
                .foregroundStyle(.white)
            Spacer()
        }
        .padding(.horizontal, 4)
    }

    @ViewBuilder
    private var premiumBenefitRows: some View {
        featureRow(
            icon: "shield.fill",
            text: locale == .ja ? "フレーズディフェンスの第2ブロック以降" : "Phrase Defense from Block 2 on"
        )
        featureRow(icon: "music.note.list", text: locale == .ja ? "クエスト" : "Quests")
        featureRow(icon: "dumbbell.fill", text: locale == .ja ? "トレーニング" : "Training")
    }

    @ViewBuilder
    private var coachingBenefitRows: some View {
        featureRow(
            icon: "calendar.badge.clock",
            text: locale == .ja ? "あなた専用の個別練習プラン" : "Personalized practice plan"
        )
        featureRow(
            icon: "message.fill",
            text: locale == .ja ? "AI・講師メッセージ相談" : "AI & instructor messaging"
        )
        featureRow(
            icon: "book.pages.fill",
            text: locale == .ja ? "コーチング全スライド教材" : "All coaching slide lessons"
        )
    }

    // MARK: - Already Active

    private var isYearlySubscription: Bool {
        store.currentSubscription?.productID == Config.iapYearlyProductID
            || appState.billingStatus?.planCode == "core_yearly"
    }

    private var isAppleManagedSubscription: Bool {
        appState.billingStatus?.provider == .apple || store.currentSubscription != nil
    }

    private var activeSubscriptionSection: some View {
        VStack(spacing: 20) {
            VStack(spacing: 8) {
                Text(hasCoaching
                     ? (locale == .ja ? "プレミアム＋コーチングをご利用中です" : "You're on Premium + Coaching")
                     : (locale == .ja ? "Jazzify Premiumをご利用中です" : "You're on Jazzify Premium"))
                    .font(.title2.bold())
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)

                Text(hasCoaching
                     ? (locale == .ja
                        ? "プレミアムの全機能と個別コーチング機能がすべて利用できます"
                        : "All Premium features and personal coaching are available")
                     : (locale == .ja
                        ? "フレーズディフェンス第2ブロック以降・クエスト・トレーニングが利用できます"
                        : "Phrase Defense from Block 2, Quests, and Training are available"))
                    .font(.subheadline)
                    .foregroundStyle(.gray)
                    .multilineTextAlignment(.center)
            }
            .padding(.top, 8)

            activePlanCard

            if !hasCoaching {
                if let coachingProduct = store.coachingProduct {
                    coachingUpgradeCard(product: coachingProduct)
                } else if entry == .coaching && !store.isLoadingProduct {
                    coachingPreparingNotice
                }
            }

            VStack(alignment: .leading, spacing: 10) {
                Text(locale == .ja ? "ご利用中の特典" : "Your active benefits")
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)

                premiumBenefitRows
                if hasCoaching {
                    coachingBenefitRows
                }
            }
            .padding()
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white.opacity(0.06))
            .cornerRadius(12)

            if isAppleManagedSubscription {
                Button {
                    showManageSubscriptions = true
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.triangle.2.circlepath")
                        Text(isYearlySubscription
                             ? (locale == .ja ? "月額プランへの変更・解約手続き" : "Switch to monthly or manage subscription")
                             : (locale == .ja ? "プラン変更・解約手続き" : "Change plan or cancel"))
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption.bold())
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .padding(.horizontal, 14)
                }
                .buttonStyle(.plain)
                .background(Color.white.opacity(0.1))
                .cornerRadius(10)
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.24), lineWidth: 1)
                )

                Button {
                    Task {
                        let restored = await store.restorePurchases()
                        await appState.refreshBillingStatus()
                        if restored && appState.isCoachingSubscribed {
                            onCoachingPurchased?()
                        }
                    }
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.clockwise")
                        Text(locale == .ja ? "購入情報を再同期・復元" : "Restore & Sync Purchases")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        if store.purchaseState == .restoring {
                            ProgressView()
                                .tint(.white)
                        }
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
                    .padding(.horizontal, 14)
                }
                .buttonStyle(.plain)
                .background(Color.white.opacity(0.08))
                .cornerRadius(10)
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.2), lineWidth: 1)
                )
                .disabled(store.purchaseState == .restoring)

                if case .failed(let message) = store.purchaseState {
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(.red)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }

            Button {
                dismiss()
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "music.note")
                    Text(locale == .ja ? "学習を続ける" : "Continue Learning")
                        .font(.headline)
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.subheadline.bold())
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .padding(.horizontal, 16)
            }
            .buttonStyle(.borderedProminent)
            .tint(Self.paywallAccent)

            if activeSubscriptionProduct != nil {
                Text(locale == .ja
                     ? "表示価格は国・地域により異なる場合があります。最新はApp Storeの表示に従います。"
                     : "Pricing may vary by region. See the App Store for the current price in your country or region.")
                    .font(.caption2)
                    .foregroundStyle(.gray.opacity(0.9))
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func coachingUpgradeCard(product: Product) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(locale == .ja ? "上位プラン" : "Upgrade")
                .font(.caption2.bold())
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color(hex: "a78bfa").opacity(0.25))
                .foregroundStyle(Color(hex: "ddd6fe"))
                .cornerRadius(4)

            Text(locale == .ja
                 ? "上位プラン（プレミアム＋コーチング）にアップグレード"
                 : "Upgrade to Premium + Coaching")
                .font(.headline)
                .foregroundStyle(.white)

            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(product.displayPrice)
                    .font(.system(size: 22, weight: .bold))
                    .foregroundStyle(.white)
                Text(pricePeriodSuffix(for: product))
                    .font(.subheadline)
                    .foregroundStyle(.gray)
            }

            VStack(alignment: .leading, spacing: 6) {
                coachingBenefitRows
            }

            Text(locale == .ja
                 ? "※7日間無料トライアルは初回お申し込み限定のため、既存プレミアムからの変更時は対象外です。"
                 : "Note: The 7-day free trial is for first-time subscribers only and does not apply when upgrading from Premium.")
                .font(.caption2)
                .foregroundStyle(.white.opacity(0.75))

            Button {
                guard appState.billingStatus != nil && appState.canShowIAP else { return }
                if let userId = appState.profile?.id {
                    AnalyticsTracker.trackBeginCheckout(userId: userId, source: SubscriptionEntry.coaching.analyticsSource)
                }
                Task {
                    do {
                        try await store.purchase(product)
                        await appState.refreshBillingStatus()
                        if appState.isCoachingSubscribed {
                            onCoachingPurchased?()
                        }
                    } catch {
                        // Error state is published on store.purchaseState
                    }
                }
            } label: {
                Group {
                    switch store.purchaseState {
                    case .purchasing:
                        ProgressView()
                            .tint(.white)
                    default:
                        HStack(spacing: 8) {
                            Text(locale == .ja ? "アップグレードする" : "Upgrade Now")
                                .font(.headline)
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.subheadline.bold())
                        }
                        .padding(.horizontal, 12)
                    }
                }
                .frame(maxWidth: .infinity)
                .frame(height: 48)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color(hex: "059669"))
            .disabled(store.purchaseState == .purchasing)

            if case .failed(let message) = store.purchaseState {
                Text(message)
                    .font(.caption)
                    .foregroundStyle(.red)
            }

            if store.purchaseState == .pending {
                Text(locale == .ja
                     ? "購入の承認待ちです。承認後に有効になります。"
                     : "Your purchase is pending approval. It will activate once approved.")
                    .font(.caption)
                    .foregroundStyle(.orange)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: "064e3b").opacity(0.28))
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color(hex: "34d399").opacity(0.45), lineWidth: 1.5)
        )
    }

    private var coachingPreparingNotice: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(.orange)
                Text(locale == .ja
                     ? "プレミアム＋コーチングプランの情報を取得できませんでした（または現在準備中です）。再読み込みをお試しいただくか、通常プレミアムプラン（月額・7日間無料対象外）をご希望の場合は下のプランを選択してください。"
                     : "Unable to load the Premium + Coaching plan (or it is currently being prepared). Please reload, or explicitly select the regular Premium plan below (no 7-day free trial).")
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.92))
                Spacer()
            }
            Button {
                Task {
                    await store.loadProducts()
                    ensureDefaultPlanSelection()
                }
            } label: {
                Text(locale == .ja ? "プラン情報を再読み込み" : "Reload Plans")
                    .font(.caption.bold())
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
            }
            .buttonStyle(.bordered)
            .tint(.orange)
        }
        .padding(12)
        .background(Color.orange.opacity(0.12))
        .cornerRadius(10)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.orange.opacity(0.3), lineWidth: 1)
        )
    }

    private var billingStatusUnavailableSection: some View {
        VStack(spacing: 16) {
            if appState.billingStatusLoadFailed {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.largeTitle)
                    .foregroundStyle(.orange)
                Text(locale == .ja ? "契約状態を確認できませんでした" : "Could Not Verify Subscription Status")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                Text(locale == .ja
                     ? "二重課金を防ぐため、現在の契約状態を確認できるまで購入手続きを一時停止しています。通信環境をご確認のうえ再読み込みしてください。"
                     : "To prevent duplicate billing, purchases are paused until we can confirm your current subscription status. Please check your connection and try again.")
                    .font(.subheadline)
                    .foregroundStyle(.gray)
                    .multilineTextAlignment(.center)
                Button {
                    Task {
                        await appState.refreshBillingStatus()
                    }
                } label: {
                    Text(locale == .ja ? "契約状態を再読み込み" : "Retry Status Check")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .frame(height: 48)
                }
                .buttonStyle(.borderedProminent)
                .tint(Self.paywallAccent)
                .disabled(appState.isRefreshingBillingStatus)
            } else {
                ProgressView()
                    .tint(Self.paywallAccent)
                Text(locale == .ja ? "契約状態を確認中…" : "Checking subscription status…")
                    .font(.subheadline)
                    .foregroundStyle(.gray)
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity)
        .background(Color.white.opacity(0.06))
        .cornerRadius(12)
        .padding(.top, 24)
    }

    private var activeSubscriptionProduct: Product? {
        if let productID = store.currentSubscription?.productID {
            if productID == Config.iapCoachingProductID { return store.coachingProduct }
            if productID == Config.iapYearlyProductID { return store.yearlyProduct }
            if productID == Config.iapProductID { return store.monthlyProduct }
        }
        if hasCoaching {
            return store.coachingProduct
        }
        if isYearlySubscription {
            return store.yearlyProduct
        }
        return store.monthlyProduct
    }

    private var activePlanCard: some View {
        Group {
            if let product = activeSubscriptionProduct {
                VStack(alignment: .leading, spacing: 12) {
                    Text(locale == .ja ? "利用中" : "Active")
                        .font(.caption2.bold())
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(Color.green.opacity(0.2))
                        .foregroundStyle(.green)
                        .cornerRadius(4)

                    HStack(spacing: 10) {
                        Image(systemName: "crown.fill")
                            .font(.title2)
                            .foregroundStyle(Self.paywallAccent)

                        VStack(alignment: .leading, spacing: 4) {
                            Text(planName(for: product))
                                .font(.headline)
                                .foregroundStyle(.white)

                            HStack(alignment: .firstTextBaseline, spacing: 4) {
                                Text(product.displayPrice)
                                    .font(.system(size: 24, weight: .bold))
                                    .foregroundStyle(.white)
                                Text(pricePeriodSuffix(for: product))
                                    .font(.subheadline)
                                    .foregroundStyle(.gray)
                            }
                        }
                    }

                    if let ends = store.currentSubscription?.expirationDate {
                        Text(locale == .ja
                             ? "次回更新日 \(formatSubscriptionDate(ends))"
                             : "Next renewal: \(formatSubscriptionDate(ends))")
                            .font(.subheadline)
                            .foregroundStyle(.gray)
                    }

                    HStack(spacing: 6) {
                        Image(systemName: "arrow.triangle.2.circlepath")
                            .font(.caption)
                            .foregroundStyle(.gray)
                        Text(locale == .ja
                             ? "自動更新中・いつでもストア側で管理できます"
                             : "Auto-renewing. Manage anytime in the App Store.")
                            .font(.caption)
                            .foregroundStyle(.gray)
                    }
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.06))
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(Self.paywallAccent.opacity(0.5), lineWidth: 1.5)
                )
            } else if store.isLoadingProduct {
                VStack(spacing: 8) {
                    ProgressView()
                        .tint(Self.paywallAccent)
                    Text(locale == .ja ? "プラン情報を読み込み中…" : "Loading plan details…")
                        .font(.caption)
                        .foregroundStyle(.gray)
                }
                .padding()
                .frame(maxWidth: .infinity)
                .background(Color.white.opacity(0.06))
                .cornerRadius(12)
            } else if let failure = store.productFetchFailure {
                VStack(spacing: 10) {
                    Text(productFetchFailureMessage(failure))
                        .font(.caption)
                        .foregroundStyle(.gray)
                        .multilineTextAlignment(.leading)
                    Button {
                        Task { await store.loadProducts() }
                    } label: {
                        Text(locale == .ja ? "再試行" : "Try Again")
                            .font(.subheadline.bold())
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 10)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Self.paywallAccent)
                }
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.06))
                .cornerRadius(12)
            } else {
                VStack(spacing: 8) {
                    ProgressView()
                        .tint(Self.paywallAccent)
                    Text(locale == .ja ? "プラン情報を読み込み中…" : "Loading plan details…")
                        .font(.caption)
                        .foregroundStyle(.gray)
                }
                .padding()
                .frame(maxWidth: .infinity)
                .background(Color.white.opacity(0.06))
                .cornerRadius(12)
            }
        }
    }

    private func formatSubscriptionDate(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.dateStyle = .medium
        formatter.timeStyle = .none
        formatter.locale = locale == .ja ? Locale(identifier: "ja_JP") : Locale(identifier: "en_US_POSIX")
        return formatter.string(from: date)
    }

    private var webSubscribedSection: some View {
        VStack(spacing: 12) {
            VStack(spacing: 8) {
                HStack {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange)
                    Text(locale == .ja ? "Web版で手続き済み" : "Subscribed via Web")
                        .font(.subheadline.bold())
                        .foregroundStyle(.white)
                    Spacer()
                }

                Text(locale == .ja
                     ? "Web版でサブスクリプションの手続き済みのため、アプリ内購入はご利用いただけません。サブスクリプションの管理はWeb版から行ってください。"
                     : "Your subscription was purchased on the web. In-app purchase is not available. Please manage your subscription from the web version.")
                    .font(.caption)
                    .foregroundStyle(.gray)
            }
            .padding()
            .background(Color.orange.opacity(0.1))
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color.orange.opacity(0.3), lineWidth: 1)
            )
        }
    }

    // MARK: - Purchase

    private var purchaseSection: some View {
        VStack(spacing: 20) {
            purchaseHeaderSection

            if store.subscriptionBelongsToOtherAccount {
                appleLinkedToOtherAccountSection
            }

            if hasAnyProduct {
                planSelectionSection

                Button {
                    Task {
                        let restored = await store.restorePurchases()
                        await appState.refreshBillingStatus()
                        if restored && appState.isCoachingSubscribed {
                            onCoachingPurchased?()
                        }
                    }
                } label: {
                    Text(locale == .ja ? "購入を復元" : "Restore Purchases")
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 12)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.white)
                .background(Color.white.opacity(0.14))
                .cornerRadius(10)
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.38), lineWidth: 1)
                )

                if case .failed(let message) = store.purchaseState {
                    Text(message)
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                if store.purchaseState == .pending {
                    Text(locale == .ja
                         ? "購入の承認待ちです。承認後に有効になります。"
                         : "Your purchase is pending approval. It will activate once approved.")
                        .font(.caption)
                        .foregroundStyle(.orange)
                }

                if let onContinueFree {
                    Button(action: onContinueFree) {
                        Text(locale == .ja
                             ? "まずはコードランを無料で続ける"
                             : "Continue free with Chord Run")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color(hex: "6ee7b7"))
                }
            } else if store.isLoadingProduct {
                ProgressView()
                    .tint(Self.paywallAccent)
                Text(locale == .ja ? "読み込み中..." : "Loading...")
                    .font(.subheadline)
                    .foregroundStyle(.gray)
            } else if let failure = store.productFetchFailure {
                VStack(spacing: 12) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange)
                    Text(productFetchFailureMessage(failure))
                        .font(.subheadline)
                        .foregroundStyle(.gray)
                        .multilineTextAlignment(.center)

                    Button {
                        Task { await store.loadProducts() }
                    } label: {
                        Text(locale == .ja ? "再試行" : "Try Again")
                            .font(.headline)
                            .frame(maxWidth: .infinity)
                            .frame(height: 48)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Self.paywallAccent)
                }
            } else {
                ProgressView()
                    .tint(Self.paywallAccent)
                Text(locale == .ja ? "読み込み中..." : "Loading...")
                    .font(.subheadline)
                    .foregroundStyle(.gray)
            }
        }
        .onAppear {
            ensureDefaultPlanSelection()
        }
    }

    private func stickyPurchaseBar(for product: Product) -> some View {
        VStack(spacing: 10) {
            Text(purchaseSubtitle(for: product))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.9))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            Button {
                guard appState.billingStatus != nil && appState.canShowIAP else { return }
                if let userId = appState.profile?.id {
                    AnalyticsTracker.trackBeginCheckout(userId: userId, source: entry.analyticsSource)
                }
                Task {
                    do {
                        try await store.purchase(product)
                        await appState.refreshBillingStatus()
                        if product.id == Config.iapCoachingProductID,
                           appState.isCoachingSubscribed {
                            onCoachingPurchased?()
                        }
                    } catch {
                        // Error state is published on store.purchaseState
                    }
                }
            } label: {
                Group {
                    switch store.purchaseState {
                    case .purchasing:
                        ProgressView()
                            .tint(.white)
                    default:
                        HStack(spacing: 8) {
                            Image(systemName: "music.note")
                            Text(purchaseButtonTitle(for: product))
                                .font(.headline)
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.subheadline.bold())
                        }
                        .padding(.horizontal, 16)
                    }
                }
                .frame(maxWidth: .infinity)
                .frame(height: 52)
            }
            .buttonStyle(.borderedProminent)
            .tint(Self.paywallAccent)
            .disabled(store.purchaseState == .purchasing)
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 10)
        .background(
            LinearGradient(
                colors: [Color(hex: "0f172a").opacity(0.96), .black.opacity(0.98)],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea(edges: .bottom)
        )
        .overlay(alignment: .top) {
            Rectangle()
                .fill(Color.white.opacity(0.12))
                .frame(height: 1)
        }
    }

    private var purchaseHeaderSection: some View {
        VStack(spacing: 16) {
            defaultPurchaseHeaderSection
            defaultFeatureSection
        }
    }

    private var defaultPurchaseHeaderSection: some View {
        VStack(spacing: 8) {
            Text(locale == .ja ? "もっと弾ける。もっと続く。" : "Play more. Keep going.")
                .font(.title2.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)

            Text(locale == .ja
                 ? "プレミアムで、フレーズディフェンス第2ブロック以降・クエスト・トレーニングを開放"
                 : "Unlock Phrase Defense from Block 2, Quests, and Training with Premium")
                .font(.subheadline)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)
        }
        .padding(.top, 8)
    }

    private var defaultFeatureSection: some View {
        VStack(spacing: 8) {
            premiumBenefitRows
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.06))
        .cornerRadius(12)
    }

    private var planSelectionSection: some View {
        VStack(spacing: 12) {
            if entry == .coaching && store.coachingProduct == nil {
                coachingPreparingNotice
            }
            if let monthly = store.monthlyProduct {
                planCard(product: monthly, isSelected: selectedPlanID == monthly.id)
            }
            if let coaching = store.coachingProduct {
                planCard(product: coaching, isSelected: selectedPlanID == coaching.id)
            }
        }
    }

    private func planCard(
        product: Product,
        isSelected: Bool
    ) -> some View {
        let isCoaching = product.id == Config.iapCoachingProductID
        return Button {
            selectedPlanID = product.id
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    if isCoaching {
                        Text(locale == .ja ? "上位プラン" : "Full Plan")
                            .font(.caption2.bold())
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(Color(hex: "a78bfa").opacity(0.25))
                            .foregroundStyle(Color(hex: "ddd6fe"))
                            .cornerRadius(4)
                    }
                    if showsIntroPaywallDetails(for: product),
                       let offer = product.subscription?.introductoryOffer {
                        Text(introTrialBadge(offer))
                            .font(.caption2.bold())
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(Color.green.opacity(0.2))
                            .foregroundStyle(.green)
                            .cornerRadius(4)
                    }
                    Spacer()
                    Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                        .font(.title3)
                        .foregroundStyle(isSelected ? Self.paywallAccent : .gray)
                }

                HStack(alignment: .firstTextBaseline) {
                    Text(planName(for: product))
                        .font(.headline)
                        .foregroundStyle(.white)
                    Spacer()
                    HStack(alignment: .firstTextBaseline, spacing: 2) {
                        Text(product.displayPrice)
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(.white)
                        Text(pricePeriodSuffix(for: product))
                            .font(.caption)
                            .foregroundStyle(.gray)
                    }
                }

                Text(isCoaching
                     ? (locale == .ja
                        ? "プレミアム全機能 ＋ 個別練習プラン ＋ AI・講師メッセージ相談 ＋ コーチング全スライド教材"
                        : "All Premium features + personalized practice plan + AI & instructor messaging + all coaching slide lessons")
                     : (locale == .ja
                        ? "第2ブロック以降・クエスト・トレーニング解放"
                        : "Unlocks Block 2+, Quests, and Training"))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.8))
                    .multilineTextAlignment(.leading)

                if !showsIntroPaywallDetails(for: product) {
                    Text(locale == .ja ? "いつでも解約できます" : "Cancel anytime")
                        .font(.caption2)
                        .foregroundStyle(.gray)
                }
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .topLeading)
            .background(Color.white.opacity(isSelected ? 0.1 : 0.06))
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(
                        isSelected ? Self.paywallAccent : Color.white.opacity(0.12),
                        lineWidth: isSelected ? 2 : 1
                    )
            )
        }
        .buttonStyle(.plain)
    }

    private func ensureDefaultPlanSelection() {
        if let id = selectedPlanID {
            if id == Config.iapCoachingProductID, store.coachingProduct != nil { return }
            if id == Config.iapProductID, store.monthlyProduct != nil { return }
            selectedPlanID = nil
        }
        if entry == .coaching {
            selectedPlanID = store.coachingProduct?.id
            return
        }
        selectedPlanID = store.monthlyProduct?.id ?? store.coachingProduct?.id
    }

    private func planName(for product: Product) -> String {
        switch product.id {
        case Config.iapCoachingProductID:
            return locale == .ja ? "プレミアム＋コーチング" : "Premium + Coaching"
        case Config.iapYearlyProductID:
            return locale == .ja ? "プレミアム（年額）" : "Premium (Yearly)"
        case Config.iapProductID:
            return locale == .ja ? "プレミアム（月額）" : "Premium (Monthly)"
        default:
            return product.displayName
        }
    }

    private func pricePeriodSuffix(for product: Product) -> String {
        guard let unit = product.subscription?.subscriptionPeriod.unit else {
            return locale == .ja ? "/ 月" : "/ month"
        }
        switch unit {
        case .month:
            return locale == .ja ? "/ 月" : "/ month"
        case .year:
            return locale == .ja ? "/ 年" : "/ year"
        default:
            return ""
        }
    }

    private func productFetchFailureMessage(_ failure: ProductFetchFailure) -> String {
        switch failure {
        case .timedOut:
            return locale == .ja
                ? "読み込みがタイムアウトしました。ネットワークを確認してから再試行してください。"
                : "The request timed out. Check your network connection and try again."
        case .noProducts:
            return locale == .ja
                ? "サブスクリプション情報を読み込めませんでした。しばらくしてから再試行するか、App Store の表示をご確認ください。"
                : "Unable to load subscription options. Please try again in a moment, or verify your App Store settings."
        case .storeError(let message):
            return locale == .ja
                ? "読み込みに失敗しました: \(message)"
                : "Could not load subscription information: \(message)"
        }
    }

    // MARK: - Legal

    private var legalSection: some View {
        VStack(spacing: 8) {
            Text(legalFooterNote)
                .font(.caption2)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)

            HStack(spacing: 16) {
                Link(locale == .ja ? "利用規約" : "Terms of Use",
                     destination: Config.termsIosURL)
                    .font(.caption2)

                Link(locale == .ja ? "プライバシーポリシー" : "Privacy Policy",
                     destination: Config.privacyIosURL)
                    .font(.caption2)
            }
        }
        .padding(.top, 8)
    }

    /// 下部は1行のみ（トライアル時は初回限定・無料終了前のキャンセル、それ以外は更新前のキャンセル）
    private var legalFooterNote: String {
        if showIntroPaywallDetails {
            return locale == .ja
                ? "無料トライアルは初回お申し込み限定（同一サブスクリプショングループで過去にご利用済みの場合は対象外）です。無料期間終了の24時間前までにキャンセルすると、次回の請求は発生しません。"
                : "Free trial is for first-time subscribers only (not available if previously used in the same subscription group). Cancel at least 24 hours before the trial ends to avoid the next charge."
        }
        return locale == .ja
            ? "更新日の24時間前までにキャンセルしない限り、自動更新されます。"
            : "Auto-renews unless canceled at least 24 hours before renewal."
    }

    private var appleLinkedToOtherAccountSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "person.crop.circle.badge.exclamationmark")
                    .foregroundStyle(.orange)
                Text(locale == .ja ? "別の会員に紐づいた購読" : "Subscription linked to another account")
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
                Spacer()
            }
            Text(locale == .ja
                 ? "この Apple ID のサブスクリプションは、別の Jazzify アカウントで購入されています。購入時にログインしていたアカウントでログインするか、必要に応じて「購入を復元」をお試しください。"
                 : "This Apple ID’s subscription was purchased with a different Jazzify account. Sign in with that account, or try Restore Purchases if needed.")
                .font(.caption)
                .foregroundStyle(.gray)
        }
        .padding()
        .background(Color.orange.opacity(0.12))
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.orange.opacity(0.35), lineWidth: 1)
        )
    }

    private func purchaseButtonTitle(for product: Product) -> String {
        let periodUnit = product.subscription?.subscriptionPeriod.unit ?? .month
        let displayPrice = product.displayPrice

        if isCheckingIntroEligibility {
            return locale == .ja ? "プランを確認する" : "Review Plan"
        }

        if entry == .chapterComplete {
            if showIntroPaywallDetails, let offer = product.subscription?.introductoryOffer {
                return introTrialCTA(offer)
            }
            if product.id == Config.iapCoachingProductID {
                return locale == .ja ? "プレミアム＋コーチングを始める" : "Start Premium + Coaching"
            }
            return locale == .ja ? "プレミアムを始める" : "Start Premium"
        }

        if showIntroPaywallDetails, let offer = product.subscription?.introductoryOffer {
            return introTrialCTA(offer)
        }

        if locale == .ja {
            switch periodUnit {
            case .year:
                return "年額\(displayPrice)で始める"
            default:
                return "月額\(displayPrice)で始める"
            }
        }
        switch periodUnit {
        case .year:
            return "Start for \(displayPrice)/year"
        default:
            return "Start for \(displayPrice)/month"
        }
    }

    private func purchaseSubtitle(for product: Product) -> String {
        let periodUnit = product.subscription?.subscriptionPeriod.unit ?? .month
        let displayPrice = product.displayPrice

        if isCheckingIntroEligibility {
            return locale == .ja
                ? "価格と無料トライアルの有無はApp Storeの確認画面で表示されます。"
                : "Pricing and free trial availability will be shown on the App Store confirmation screen."
        }

        if entry == .chapterComplete && !showIntroPaywallDetails && product.id == Config.iapCoachingProductID {
            return SubscriptionCopy.chapterCompleteTrialUsedSubtitle(
                locale: locale,
                isYearly: periodUnit == .year,
                displayPrice: displayPrice
            )
        }

        if entry == .chapterComplete && showIntroPaywallDetails {
            let periodLabel = product.subscription?.introductoryOffer.map { introTrialDurationText($0) }
                ?? (locale == .ja ? "7日間" : "7 days")
            if locale == .ja {
                switch periodUnit {
                case .year:
                    return "初回お申し込み限定・本日のお支払いはありません。\(periodLabel)の無料期間後は年額\(displayPrice)。いつでもApp Storeで解約できます。"
                default:
                    return "初回お申し込み限定・本日のお支払いはありません。\(periodLabel)の無料期間後は月額\(displayPrice)。いつでもApp Storeで解約できます。"
                }
            }
            switch periodUnit {
            case .year:
                return "First-time subscribers only · No charge today. \(displayPrice)/year after \(periodLabel). Cancel anytime in the App Store."
            default:
                return "First-time subscribers only · No charge today. \(displayPrice)/month after \(periodLabel). Cancel anytime in the App Store."
            }
        }

        if showIntroPaywallDetails {
            let periodLabel = product.subscription?.introductoryOffer.map { introTrialDurationText($0) }
                ?? (locale == .ja ? "7日間" : "7 days")
            if locale == .ja {
                switch periodUnit {
                case .year:
                    return "初回お申し込み限定（\(periodLabel)無料）。無料期間後は年額\(displayPrice)。いつでもApp Storeで解約できます。"
                default:
                    return "初回お申し込み限定（\(periodLabel)無料）。無料期間後は月額\(displayPrice)。いつでもApp Storeで解約できます。"
                }
            }
            switch periodUnit {
            case .year:
                return "First-time subscribers only (\(periodLabel) free). After the free period, \(displayPrice)/year. Cancel anytime in the App Store."
            default:
                return "First-time subscribers only (\(periodLabel) free). After the free period, \(displayPrice)/month. Cancel anytime in the App Store."
            }
        }

        if locale == .ja {
            switch periodUnit {
            case .year:
                return "年額\(displayPrice)。いつでもApp Storeで解約できます。"
            default:
                return "月額\(displayPrice)。いつでもApp Storeで解約できます。"
            }
        }
        switch periodUnit {
        case .year:
            return "\(displayPrice)/year. Cancel anytime in the App Store."
        default:
            return "\(displayPrice)/month. Cancel anytime in the App Store."
        }
    }

    /// トライアル期間の表記（例: 7日間 / 7 days）
    private func introTrialDurationText(_ offer: Product.SubscriptionOffer) -> String {
        let unit = offer.period.unit
        let value = offer.period.value
        if locale == .ja {
            switch unit {
            case .day:
                return "\(value)日間"
            case .week:
                return value == 1 ? "1週間" : "\(value)週間"
            case .month:
                return value == 1 ? "1か月" : "\(value)か月"
            case .year:
                return value == 1 ? "1年" : "\(value)年"
            @unknown default:
                return "無料期間"
            }
        }
        switch unit {
        case .day:
            return value == 1 ? "1 day" : "\(value) days"
        case .week:
            return value == 1 ? "1 week" : "\(value) weeks"
        case .month:
            return value == 1 ? "1 month" : "\(value) months"
        case .year:
            return value == 1 ? "1 year" : "\(value) years"
        @unknown default:
            return "the trial period"
        }
    }

    /// プランカード用の短いトライアル表記（例: 7日間無料）
    private func introTrialBadge(_ offer: Product.SubscriptionOffer) -> String {
        let unit = offer.period.unit
        let value = offer.period.value
        if locale == .ja {
            switch unit {
            case .day:
                return "\(value)日間無料"
            case .week:
                return value == 1 ? "1週間無料" : "\(value)週間無料"
            case .month:
                return value == 1 ? "1か月無料" : "\(value)か月無料"
            case .year:
                return value == 1 ? "1年無料" : "\(value)年無料"
            @unknown default:
                return "無料トライアル"
            }
        }
        switch unit {
        case .day:
            return value == 1 ? "1-day free" : "\(value)-day free"
        case .week:
            return value == 1 ? "1-week free" : "\(value)-week free"
        case .month:
            return value == 1 ? "1-month free" : "\(value)-month free"
        case .year:
            return value == 1 ? "1-year free" : "\(value)-year free"
        @unknown default:
            return "Free trial"
        }
    }

    /// トライアル対象者向けCTA（例: 7日間無料で始める）
    private func introTrialCTA(_ offer: Product.SubscriptionOffer) -> String {
        let unit = offer.period.unit
        let value = offer.period.value
        if locale == .ja {
            switch unit {
            case .day:
                return "\(value)日間無料で始める"
            case .week:
                return value == 1 ? "1週間無料で始める" : "\(value)週間無料で始める"
            case .month:
                return value == 1 ? "1か月無料で始める" : "\(value)か月無料で始める"
            case .year:
                return value == 1 ? "1年無料で始める" : "\(value)年無料で始める"
            @unknown default:
                return "無料で始める"
            }
        }
        switch unit {
        case .day:
            return value == 1 ? "Start free for 1 day" : "Start free for \(value) days"
        case .week:
            return value == 1 ? "Start free for 1 week" : "Start free for \(value) weeks"
        case .month:
            return value == 1 ? "Start free for 1 month" : "Start free for \(value) months"
        case .year:
            return value == 1 ? "Start free for 1 year" : "Start free for \(value) years"
        @unknown default:
            return "Start for free"
        }
    }
}

enum SubscriptionCopy {
    static func chapterCompleteTrialUsedSubtitle(
        locale: AppLocale,
        isYearly: Bool,
        displayPrice: String
    ) -> String {
        if locale == .ja {
            return isYearly
                ? "無料トライアルは利用済みです。購入時に年額\(displayPrice)が請求されます。"
                : "無料トライアルは利用済みです。購入時に月額\(displayPrice)が請求されます。"
        }
        return isYearly
            ? "Your free trial has already been used. You will be charged \(displayPrice)/year at purchase."
            : "Your free trial has already been used. You will be charged \(displayPrice)/month at purchase."
    }
}
