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

    private var locale: AppLocale { appState.locale }

    /// 講師の記載は日本向けのみ（海外向けは講師を明記しない中立表現に揃える）。
    private var coachingInJapan: Bool {
        CoachingAccess.isJapanCoachingCopyRegion(profileCountry: appState.profile?.country)
    }

    /// ライブラリ単体は海外ストアフロントのみ新規販売する。
    private var allowsLibraryOnlyPurchase: Bool {
        appState.offerRegion == .overseas
    }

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
        if CoachingPaywallSelection.fallbackProductID(
            coachingProductID: store.coachingProduct?.id
        ) == Config.iapCoachingProductID {
            return store.coachingProduct
        }
        return nil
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
                    .jazzifyPadReadableWidth()
                }
                .safeAreaInset(edge: .bottom) {
                    if showsStickyPurchaseBar, let product = selectedProduct {
                        stickyPurchaseBar(for: product)
                    }
                }
            }
            .navigationTitle(L10n.t("sub.title", locale: locale, namespace: "billing"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbarColorScheme(.dark, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(L10n.t("sub.done", locale: locale, namespace: "billing")) {
                        dismiss()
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
                .font(.jazzifySystem(size: 48))
                .foregroundStyle(
                    LinearGradient(colors: [.purple, .pink], startPoint: .leading, endPoint: .trailing)
                )

            Text("Jazzify Library")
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
            text: L10n.t("sub.featDefenseBlock2", locale: locale, namespace: "billing")
        )
        featureRow(icon: "music.note.list", text: L10n.t("sub.featQuests", locale: locale, namespace: "billing"))
        featureRow(icon: "dumbbell.fill", text: L10n.t("sub.featTraining", locale: locale, namespace: "billing"))
    }

    @ViewBuilder
    private var coachingBenefitRows: some View {
        featureRow(
            icon: "calendar.badge.clock",
            text: L10n.t("sub.featPersonalPlan", locale: locale, namespace: "billing")
        )
        featureRow(
            icon: "message.fill",
            text: coachingInJapan
                ? (L10n.t("sub.featInstructorMsg", locale: locale, namespace: "billing"))
                : (L10n.t("sub.featPracticeMsg", locale: locale, namespace: "billing"))
        )
        featureRow(
            icon: "book.pages.fill",
            text: L10n.t("sub.featAllSlides", locale: locale, namespace: "billing")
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
                     ? (L10n.t("sub.activeBundle", locale: locale, namespace: "billing"))
                     : (L10n.t("sub.activePremium", locale: locale, namespace: "billing")))
                    .font(.title2.bold())
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)

                Text(hasCoaching
                     ? (L10n.t("sub.activeBundleDesc", locale: locale, namespace: "billing"))
                     : (L10n.t("sub.activePremiumDesc", locale: locale, namespace: "billing")))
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
                Text(L10n.t("sub.activeBenefits", locale: locale, namespace: "billing"))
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
                        Text(L10n.t("sub.restoreSync", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.continueLearning", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.priceRegionNote", locale: locale, namespace: "billing"))
                    .font(.caption2)
                    .foregroundStyle(.gray.opacity(0.9))
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func coachingUpgradeCard(product: Product) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(L10n.t("sub.upgradeBadge", locale: locale, namespace: "billing"))
                .font(.caption2.bold())
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color(hex: "a78bfa").opacity(0.25))
                .foregroundStyle(Color(hex: "ddd6fe"))
                .cornerRadius(4)

            Text(L10n.t("sub.upgradeToBundle", locale: locale, namespace: "billing"))
                .font(.headline)
                .foregroundStyle(.white)

            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(product.displayPrice)
                    .font(.jazzifySystem(size: 22, weight: .bold))
                    .foregroundStyle(.white)
                Text(pricePeriodSuffix(for: product))
                    .font(.subheadline)
                    .foregroundStyle(.gray)
            }

            VStack(alignment: .leading, spacing: 6) {
                coachingBenefitRows
            }

            Text(L10n.t("sub.trialFirstTimeNote", locale: locale, namespace: "billing"))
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
                            Text(L10n.t("sub.upgradeNow", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.pendingApproval", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.bundleUnavailable", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.reloadPlans", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.statusUnverified", locale: locale, namespace: "billing"))
                    .font(.headline)
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                Text(L10n.t("sub.statusPausedNote", locale: locale, namespace: "billing"))
                    .font(.subheadline)
                    .foregroundStyle(.gray)
                    .multilineTextAlignment(.center)
                Button {
                    Task {
                        await appState.refreshBillingStatus()
                    }
                } label: {
                    Text(L10n.t("sub.retryStatus", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.checkingStatus", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.activeBadge", locale: locale, namespace: "billing"))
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
                                    .font(.jazzifySystem(size: 24, weight: .bold))
                                    .foregroundStyle(.white)
                                Text(pricePeriodSuffix(for: product))
                                    .font(.subheadline)
                                    .foregroundStyle(.gray)
                            }
                        }
                    }

                    if let ends = store.currentSubscription?.expirationDate {
                        Text(L10n.t("sub.nextRenewal", locale: locale, namespace: "billing", params: ["date": formatSubscriptionDate(ends)]))
                            .font(.subheadline)
                            .foregroundStyle(.gray)
                    }

                    HStack(spacing: 6) {
                        Image(systemName: "arrow.triangle.2.circlepath")
                            .font(.caption)
                            .foregroundStyle(.gray)
                        Text(L10n.t("sub.autoRenewManage", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.loadingPlan", locale: locale, namespace: "billing"))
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
                        Text(L10n.t("sub.tryAgain", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.loadingPlan", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.subscribedWebTitle", locale: locale, namespace: "billing"))
                        .font(.subheadline.bold())
                        .foregroundStyle(.white)
                    Spacer()
                }

                Text(L10n.t("sub.subscribedWebBody", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.restorePurchases", locale: locale, namespace: "billing"))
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
                    Text(L10n.t("sub.pendingApproval", locale: locale, namespace: "billing"))
                        .font(.caption)
                        .foregroundStyle(.orange)
                }

                if let onContinueFree {
                    Button(action: onContinueFree) {
                        Text(L10n.t("sub.continueCodeRunFree", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.loading", locale: locale, namespace: "billing"))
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
                        Text(L10n.t("sub.tryAgain", locale: locale, namespace: "billing"))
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
                Text(L10n.t("sub.loading", locale: locale, namespace: "billing"))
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
                if product.id == Config.iapProductID && !allowsLibraryOnlyPurchase { return }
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
            Text(L10n.t("sub.heroHeadline", locale: locale, namespace: "billing"))
                .font(.title2.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)

            Text(L10n.t("sub.heroSub", locale: locale, namespace: "billing"))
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
            if store.coachingProduct == nil && !store.isLoadingProduct {
                coachingPreparingNotice
            }
            if let coaching = store.coachingProduct {
                planCard(product: coaching, isSelected: selectedPlanID == coaching.id)
            }
            if allowsLibraryOnlyPurchase, let monthly = store.monthlyProduct {
                Button {
                    selectedPlanID = monthly.id
                } label: {
                    Text(
                        L10n.t(
                            "sub.premiumOnlyLink",
                            locale: locale,
                            namespace: "billing",
                            params: ["price": monthly.displayPrice]
                        )
                    )
                    .font(.caption)
                    .underline()
                    .foregroundStyle(.gray)
                }
                .buttonStyle(.plain)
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
                        Text(L10n.t("sub.fullPlan", locale: locale, namespace: "billing"))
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
                            .font(.jazzifySystem(size: 20, weight: .bold))
                            .foregroundStyle(.white)
                        Text(pricePeriodSuffix(for: product))
                            .font(.caption)
                            .foregroundStyle(.gray)
                    }
                }

                Text(isCoaching
                     ? (coachingInJapan
                        ? L10n.t("sub.bundleFeaturesJp", locale: locale, namespace: "billing")
                        : L10n.t("sub.bundleFeaturesGlobal", locale: locale, namespace: "billing"))
                     : L10n.t("sub.premiumFeaturesShort", locale: locale, namespace: "billing"))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.8))
                    .multilineTextAlignment(.leading)

                if !showsIntroPaywallDetails(for: product) {
                    Text(L10n.t("sub.cancelAnytime", locale: locale, namespace: "billing"))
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
            if allowsLibraryOnlyPurchase, id == Config.iapProductID, store.monthlyProduct != nil { return }
            selectedPlanID = nil
        }
        selectedPlanID = store.coachingProduct?.id
    }

    private func planName(for product: Product) -> String {
        switch product.id {
        case Config.iapCoachingProductID:
            return L10n.t("sub.planBundle", locale: locale, namespace: "billing")
        case Config.iapYearlyProductID:
            return L10n.t("sub.planYearly", locale: locale, namespace: "billing")
        case Config.iapProductID:
            return L10n.t("sub.planMonthly", locale: locale, namespace: "billing")
        default:
            return product.displayName
        }
    }

    private func pricePeriodSuffix(for product: Product) -> String {
        guard let unit = product.subscription?.subscriptionPeriod.unit else {
            return L10n.t("sub.perMonth", locale: locale, namespace: "billing")
        }
        switch unit {
        case .month:
            return L10n.t("sub.perMonth", locale: locale, namespace: "billing")
        case .year:
            return L10n.t("sub.perYear", locale: locale, namespace: "billing")
        default:
            return ""
        }
    }

    private func productFetchFailureMessage(_ failure: ProductFetchFailure) -> String {
        switch failure {
        case .timedOut:
            return L10n.t("sub.loadTimeout", locale: locale, namespace: "billing")
        case .noProducts:
            return L10n.t("sub.loadErrorGeneric", locale: locale, namespace: "billing")
        case .storeError(let message):
            return L10n.t("sub.loadErrorWithMessage", locale: locale, namespace: "billing", params: ["message": message])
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
                Link(L10n.t("sub.terms", locale: locale, namespace: "billing"),
                     destination: Config.termsIosURL)
                    .font(.caption2)

                Link(L10n.t("sub.privacy", locale: locale, namespace: "billing"),
                     destination: Config.privacyIosURL)
                    .font(.caption2)
            }
        }
        .padding(.top, 8)
    }

    /// 下部は1行のみ（トライアル時は初回限定・無料終了前のキャンセル、それ以外は更新前のキャンセル）
    private var legalFooterNote: String {
        if showIntroPaywallDetails {
            return L10n.t("sub.trialFinePrint", locale: locale, namespace: "billing")
        }
        return L10n.t("sub.autoRenewFinePrint", locale: locale, namespace: "billing")
    }

    private var appleLinkedToOtherAccountSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: "person.crop.circle.badge.exclamationmark")
                    .foregroundStyle(.orange)
                Text(L10n.t("sub.otherAccountTitle", locale: locale, namespace: "billing"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
                Spacer()
            }
            Text(L10n.t("sub.otherAccountBody", locale: locale, namespace: "billing"))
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
            return L10n.t("sub.reviewPlan", locale: locale, namespace: "billing")
        }

        if entry == .chapterComplete {
            if showIntroPaywallDetails, let offer = product.subscription?.introductoryOffer {
                return introTrialCTA(offer)
            }
            if product.id == Config.iapCoachingProductID {
                return L10n.t("sub.startBundle", locale: locale, namespace: "billing")
            }
            return L10n.t("sub.startPremium", locale: locale, namespace: "billing")
        }

        if showIntroPaywallDetails, let offer = product.subscription?.introductoryOffer {
            return introTrialCTA(offer)
        }

        if locale == .ja {
            switch periodUnit {
            case .year:
                L10n.t("sub.startYearly", locale: locale, namespace: "billing", params: ["price": displayPrice])
            default:
                L10n.t("sub.startMonthly", locale: locale, namespace: "billing", params: ["price": displayPrice])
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
            return L10n.t("sub.priceOnStoreNote", locale: locale, namespace: "billing")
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
                ?? (L10n.t("sub.days7", locale: locale, namespace: "billing"))
            if locale == .ja {
                switch periodUnit {
                case .year:
                    L10n.t("sub.ctaNoteTrialZeroYearly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
                default:
                    L10n.t("sub.ctaNoteTrialZeroMonthly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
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
                ?? (L10n.t("sub.days7", locale: locale, namespace: "billing"))
            if locale == .ja {
                switch periodUnit {
                case .year:
                    L10n.t("sub.ctaNoteTrialYearly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
                default:
                    L10n.t("sub.ctaNoteTrialMonthly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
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
                L10n.t("sub.ctaNoteYearly", locale: locale, namespace: "billing", params: ["price": displayPrice])
            default:
                L10n.t("sub.ctaNoteMonthly", locale: locale, namespace: "billing", params: ["price": displayPrice])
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
                L10n.t("sub.periodDays", locale: locale, namespace: "billing", params: ["val": String(value)])
            case .week:
                return value == 1 ? L10n.t("sub.periodWeek1", locale: locale, namespace: "billing") : L10n.t("sub.periodWeeks", locale: locale, namespace: "billing", params: ["val": String(value)])
            case .month:
                return value == 1 ? L10n.t("sub.periodMonth1", locale: locale, namespace: "billing") : L10n.t("sub.periodMonths", locale: locale, namespace: "billing", params: ["val": String(value)])
            case .year:
                return value == 1 ? L10n.t("sub.periodYear1", locale: locale, namespace: "billing") : L10n.t("sub.periodYears", locale: locale, namespace: "billing", params: ["val": String(value)])
            @unknown default:
                L10n.t("sub.freePeriod", locale: locale, namespace: "billing")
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
                L10n.t("sub.freeSuffix", locale: locale, namespace: "billing", params: ["period": L10n.t("sub.periodDays", locale: locale, namespace: "billing", params: ["val": String(value)])])
            case .week:
                L10n.t("sub.freeSuffix", locale: locale, namespace: "billing", params: ["period": (value == 1 ? L10n.t("sub.periodWeek1", locale: locale, namespace: "billing") : L10n.t("sub.periodWeeks", locale: locale, namespace: "billing", params: ["val": String(value)]))])
            case .month:
                L10n.t("sub.freeSuffix", locale: locale, namespace: "billing", params: ["period": (value == 1 ? L10n.t("sub.periodMonth1", locale: locale, namespace: "billing") : L10n.t("sub.periodMonths", locale: locale, namespace: "billing", params: ["val": String(value)]))])
            case .year:
                L10n.t("sub.freeSuffix", locale: locale, namespace: "billing", params: ["period": (value == 1 ? L10n.t("sub.periodYear1", locale: locale, namespace: "billing") : L10n.t("sub.periodYears", locale: locale, namespace: "billing", params: ["val": String(value)]))])
            @unknown default:
                L10n.t("sub.freeTrialFallback", locale: locale, namespace: "billing")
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
                L10n.t("sub.startFreePeriod", locale: locale, namespace: "billing", params: ["period": L10n.t("sub.periodDays", locale: locale, namespace: "billing", params: ["val": String(value)])])
            case .week:
                L10n.t("sub.startFreePeriod", locale: locale, namespace: "billing", params: ["period": (value == 1 ? L10n.t("sub.periodWeek1", locale: locale, namespace: "billing") : L10n.t("sub.periodWeeks", locale: locale, namespace: "billing", params: ["val": String(value)]))])
            case .month:
                L10n.t("sub.startFreePeriod", locale: locale, namespace: "billing", params: ["period": (value == 1 ? L10n.t("sub.periodMonth1", locale: locale, namespace: "billing") : L10n.t("sub.periodMonths", locale: locale, namespace: "billing", params: ["val": String(value)]))])
            case .year:
                L10n.t("sub.startFreePeriod", locale: locale, namespace: "billing", params: ["period": (value == 1 ? L10n.t("sub.periodYear1", locale: locale, namespace: "billing") : L10n.t("sub.periodYears", locale: locale, namespace: "billing", params: ["val": String(value)]))])
            @unknown default:
                L10n.t("sub.startFree", locale: locale, namespace: "billing")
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
                ? L10n.t("sub.trialUsedYearly", locale: locale, namespace: "billing", params: ["price": displayPrice])
                : L10n.t("sub.trialUsedMonthly", locale: locale, namespace: "billing", params: ["price": displayPrice])
        }
        return isYearly
            ? "Your free trial has already been used. You will be charged \(displayPrice)/year at purchase."
            : "Your free trial has already been used. You will be charged \(displayPrice)/month at purchase."
    }
}
