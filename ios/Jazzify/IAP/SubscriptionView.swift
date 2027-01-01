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
    case phraseLibrary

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
        case .phraseLibrary:
            return "phrase_library"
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
    /// 商品ごとの無料トライアル適格性（StoreKit の isEligibleForIntroOffer が正本）
    @State private var introEligibilityByProductID: [String: Bool] = [:]
    @State private var selectedProductID: String?
    @State private var introEligibilityChecked = false
    @State private var didTrackPaywallView = false
    @State private var didTrackPaywallDismiss = false

    private var locale: AppLocale { appState.locale }

    /// 講師の記載は日本向けのみ（海外向けは講師を明記しない中立表現に揃える）。
    private var coachingInJapan: Bool {
        CoachingAccess.isJapanCoachingCopyRegion(profileCountry: appState.profile?.country)
    }

    private static let paywallAccent = Color(hex: "2dd4bf")

    private var hasAnyActivePlan: Bool {
        appState.isPremium || appState.isCoachingSubscribed
    }

    private var hasCoaching: Bool {
        appState.isCoachingSubscribed
    }

    private var isRegionLanguageUnavailable: Bool {
        SalesPlan.isRegionLanguageUnavailable(region: appState.offerRegion, locale: locale)
    }

    /// ストアの国・UI言語で新規販売している商品（日本+日本語はレッスン、海外は年額→月額、それ以外は無し）
    private var saleProducts: [Product] {
        SalesPlan.productIDs(for: appState.offerRegion, locale: locale).compactMap { store.product(for: $0) }
    }

    private var selectedSaleProduct: Product? {
        saleProducts.first { $0.id == selectedProductID } ?? saleProducts.first
    }

    private var hasLoadedProducts: Bool {
        store.monthlyProduct != nil || store.yearlyProduct != nil || store.coachingProduct != nil
    }

    /// 年額の割引率（StoreKit の価格から算出。月額・年額が両方揃うときのみ）
    private var yearlyDiscountBadgePercent: Int? {
        guard let monthly = store.monthlyProduct, let yearly = store.yearlyProduct else { return nil }
        return SalesPlan.yearlyDiscountPercent(monthlyPrice: monthly.price, yearlyPrice: yearly.price)
    }

    /// 年額プランの月あたり換算価格（通貨書式は StoreKit に従う）
    private func yearlyMonthlyEquivalentText(for product: Product) -> String? {
        guard let monthly = SalesPlan.yearlyMonthlyEquivalentPrice(yearlyPrice: product.price) else { return nil }
        return product.priceFormatStyle.format(monthly)
    }

    /// StoreKit に設定された無料トライアル（.freeTrial 以外は扱わない）
    private func freeTrialOffer(for product: Product) -> Product.SubscriptionOffer? {
        guard let offer = product.subscription?.introductoryOffer,
              offer.paymentMode == .freeTrial
        else { return nil }
        return offer
    }

    /// トライアルUIを出すか（StoreKit の .freeTrial intro offer × StoreKit 資格）。コーチングは従来どおりサーバー側の初回未利用も条件。
    private func showsIntroPaywallDetails(for product: Product) -> Bool {
        guard appState.billingStatus != nil,
              appState.canShowIAP,
              !hasAnyActivePlan,
              freeTrialOffer(for: product) != nil,
              introEligibilityByProductID[product.id] == true
        else { return false }
        if product.id == Config.iapCoachingProductID, appState.billingStatus?.trialUsed == true {
            return false
        }
        return true
    }

    /// 購入ブロックでトライアル説明を出すか（選択中の商品。フッター文言の切替にも使用）
    private var showIntroPaywallDetails: Bool {
        guard let product = selectedSaleProduct else { return false }
        return showsIntroPaywallDetails(for: product)
    }

    private var isCheckingIntroEligibility: Bool {
        selectedSaleProduct != nil && !introEligibilityChecked
    }

    private var showsStickyPurchaseBar: Bool {
        appState.billingStatus != nil
            && appState.canShowIAP
            && !hasAnyActivePlan
            && !isRegionLanguageUnavailable
            && selectedSaleProduct != nil
    }

    private func isEligibleForIntro(_ product: Product) async -> Bool {
        guard let sub = product.subscription,
              freeTrialOffer(for: product) != nil
        else { return false }
        if await sub.isEligibleForIntroOffer { return true }
        // 偽陰性対策はコーチング商品のみ（海外ライブラリは App Store の決済シートと一致させるため StoreKit のみ）
        guard product.id == Config.iapCoachingProductID else { return false }
        // isEligibleForIntroOffer の偽陰性対策: グループ履歴ゼロかつサーバー未利用なら eligible
        guard appState.billingStatus?.trialUsed != true else { return false }
        return !(await hasTransactionHistory(inGroup: sub.subscriptionGroupID))
    }

    /// サブスクリプショングループ内に検証済みトランザクションが存在するか
    private func hasTransactionHistory(inGroup groupID: String) async -> Bool {
        for await result in Transaction.all {
            if case .verified(let txn) = result, txn.subscriptionGroupID == groupID { return true }
        }
        return false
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
                    if showsStickyPurchaseBar, let product = selectedSaleProduct {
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
                   !isRegionLanguageUnavailable,
                   let userId = appState.profile?.id {
                    didTrackPaywallView = true
                    AnalyticsTracker.trackPaywallView(userId: userId, source: entry.analyticsSource)
                }
            }
            .onDisappear {
                trackPaywallDismissIfNeeded()
            }
            .task(id: "\(appState.offerRegion)-\(locale.rawValue)-\(saleProducts.map(\.id).joined(separator: ","))") {
                let products = saleProducts
                let ids = products.map(\.id)
                if selectedProductID == nil || !ids.contains(selectedProductID ?? "") {
                    let preferred = SalesPlan.defaultProductID(for: appState.offerRegion, locale: locale)
                    selectedProductID = preferred.flatMap { ids.contains($0) ? $0 : nil } ?? ids.first
                }
                introEligibilityChecked = false
                introEligibilityByProductID = [:]
                await appState.refreshBillingIfNeeded()
                var result: [String: Bool] = [:]
                for product in products {
                    result[product.id] = await isEligibleForIntro(product)
                }
                guard !Task.isCancelled else { return }
                introEligibilityByProductID = result
                introEligibilityChecked = true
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
        featureRow(icon: "square.grid.2x2.fill", text: L10n.t("pricing.libraryFeature1", locale: locale, namespace: "billing"))
        featureRow(icon: "metronome.fill", text: L10n.t("pricing.libraryFeature2", locale: locale, namespace: "billing"))
        featureRow(icon: "music.note.list", text: L10n.t("pricing.libraryFeature3", locale: locale, namespace: "billing"))
        featureRow(icon: "star.fill", text: L10n.t("pricing.libraryFeature4", locale: locale, namespace: "billing"))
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
                     : (L10n.t("pricing.libraryLead", locale: locale, namespace: "billing")))
                    .font(.subheadline)
                    .foregroundStyle(.gray)
                    .multilineTextAlignment(.center)
            }
            .padding(.top, 8)

            activePlanCard

            if !hasCoaching && appState.offerRegion == .japan && locale == .ja {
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
                        try await store.purchase(product, locale: locale)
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
                Task { await store.loadProducts() }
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
            if !isRegionLanguageUnavailable {
                purchaseHeaderSection
            }

            if store.subscriptionBelongsToOtherAccount {
                appleLinkedToOtherAccountSection
            }

            if isRegionLanguageUnavailable {
                regionLanguageUnavailableNotice
            } else if appState.offerRegion == .unknown {
                salesUnavailableNotice(L10n.t("pricing.salesRegionUnconfirmed", locale: locale, namespace: "billing"))
            } else if !saleProducts.isEmpty {
                VStack(spacing: 12) {
                    ForEach(saleProducts, id: \.id) { product in
                        Button {
                            selectedProductID = product.id
                        } label: {
                            planCard(product: product)
                        }
                        .buttonStyle(.plain)
                    }
                }
            } else if store.isLoadingProduct {
                loadingPlanNotice
            } else if let failure = store.productFetchFailure {
                salesUnavailableNotice(productFetchFailureMessage(failure))
            } else if hasLoadedProducts {
                salesUnavailableNotice(productFetchFailureMessage(.noProducts))
            } else {
                loadingPlanNotice
            }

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
        }
    }

    private var loadingPlanNotice: some View {
        VStack(spacing: 8) {
            ProgressView()
                .tint(Self.paywallAccent)
            Text(L10n.t("sub.loading", locale: locale, namespace: "billing"))
                .font(.subheadline)
                .foregroundStyle(.gray)
        }
    }

    /// 日本ストア × 非日本語UI: 購入・再試行の導線を出さず案内のみ（復元ボタンは purchaseSection 側に残す）
    private var regionLanguageUnavailableNotice: some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(.orange)
            Text(L10n.t("sub.unavailableInRegionLanguage", locale: locale, namespace: "billing"))
                .font(.subheadline)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 24)
    }

    private func salesUnavailableNotice(_ message: String) -> some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(.orange)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.gray)
                .multilineTextAlignment(.center)

            Button {
                Task {
                    await appState.refreshOfferRegion()
                    await store.loadProducts()
                }
            } label: {
                Text(L10n.t("sub.tryAgain", locale: locale, namespace: "billing"))
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .frame(height: 48)
            }
            .buttonStyle(.borderedProminent)
            .tint(Self.paywallAccent)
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
                        try await store.purchase(product, locale: locale)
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

            Text(L10n.t("pricing.libraryLead", locale: locale, namespace: "billing"))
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

    private func planCard(product: Product) -> some View {
        let isCoaching = product.id == Config.iapCoachingProductID
        let isYearly = product.id == Config.iapYearlyProductID
        let isSelectable = saleProducts.count > 1
        let isSelected = product.id == selectedSaleProduct?.id
        return VStack(alignment: .leading, spacing: 8) {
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
                if isYearly && isSelectable {
                    Text(L10n.t("sub.bestValueBadge", locale: locale, namespace: "billing"))
                        .font(.caption.bold())
                        .padding(.horizontal, 10)
                        .padding(.vertical, 4)
                        .background(Self.paywallAccent)
                        .foregroundStyle(.black)
                        .cornerRadius(4)
                    if let percent = yearlyDiscountBadgePercent {
                        Text(L10n.t("sub.savePercentBadge", locale: locale, namespace: "billing", params: ["percent": String(percent)]))
                            .font(.caption2.bold())
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(Color.orange.opacity(0.25))
                            .foregroundStyle(Color.orange)
                            .cornerRadius(4)
                    }
                }
                if showsIntroPaywallDetails(for: product),
                   let offer = freeTrialOffer(for: product) {
                    Text(introTrialBadge(offer))
                        .font(.caption2.bold())
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(Color.green.opacity(0.2))
                        .foregroundStyle(.green)
                        .cornerRadius(4)
                }
            }

            HStack(alignment: .firstTextBaseline) {
                if isSelectable {
                    Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(isSelected ? Self.paywallAccent : Color.white.opacity(0.4))
                }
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

            if isYearly, let equivalent = yearlyMonthlyEquivalentText(for: product) {
                Text(L10n.t("sub.monthlyEquivalent", locale: locale, namespace: "billing", params: ["price": equivalent]))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.8))
            }

            if isCoaching {
                Text(L10n.t(
                    coachingInJapan ? "sub.bundleFeaturesJp" : "sub.bundleFeaturesGlobal",
                    locale: locale,
                    namespace: "billing"
                ))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.8))
                .multilineTextAlignment(.leading)
            }

            if !showsIntroPaywallDetails(for: product) {
                Text(L10n.t("sub.cancelAnytime", locale: locale, namespace: "billing"))
                    .font(.caption2)
                    .foregroundStyle(.gray)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(isSelected ? Self.paywallAccent.opacity(0.12) : Color.white.opacity(0.06))
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(isSelected ? Self.paywallAccent : Color.white.opacity(0.18), lineWidth: 2)
        )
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
            if showsIntroPaywallDetails(for: product), let offer = freeTrialOffer(for: product) {
                return introTrialCTA(offer)
            }
            if product.id == Config.iapCoachingProductID {
                return L10n.t("sub.startBundle", locale: locale, namespace: "billing")
            }
            return L10n.t("sub.startPremium", locale: locale, namespace: "billing")
        }

        if showsIntroPaywallDetails(for: product), let offer = freeTrialOffer(for: product) {
            return introTrialCTA(offer)
        }

        return periodUnit == .year
            ? L10n.t("sub.startYearly", locale: locale, namespace: "billing", params: ["price": displayPrice])
            : L10n.t("sub.startMonthly", locale: locale, namespace: "billing", params: ["price": displayPrice])
    }

    private func purchaseSubtitle(for product: Product) -> String {
        let periodUnit = product.subscription?.subscriptionPeriod.unit ?? .month
        let displayPrice = product.displayPrice

        if isCheckingIntroEligibility {
            return L10n.t("sub.priceOnStoreNote", locale: locale, namespace: "billing")
        }

        if entry == .chapterComplete && !showsIntroPaywallDetails(for: product) && product.id == Config.iapCoachingProductID {
            return SubscriptionCopy.chapterCompleteTrialUsedSubtitle(
                locale: locale,
                isYearly: periodUnit == .year,
                displayPrice: displayPrice
            )
        }

        if showsIntroPaywallDetails(for: product), let offer = freeTrialOffer(for: product) {
            let periodLabel = introTrialDurationText(offer)
            if entry == .chapterComplete {
                return periodUnit == .year
                    ? L10n.t("sub.ctaNoteTrialZeroYearly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
                    : L10n.t("sub.ctaNoteTrialZeroMonthly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
            }
            return periodUnit == .year
                ? L10n.t("sub.ctaNoteTrialYearly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
                : L10n.t("sub.ctaNoteTrialMonthly", locale: locale, namespace: "billing", params: ["period": periodLabel, "price": displayPrice])
        }

        return periodUnit == .year
            ? L10n.t("sub.ctaNoteYearly", locale: locale, namespace: "billing", params: ["price": displayPrice])
            : L10n.t("sub.ctaNoteMonthly", locale: locale, namespace: "billing", params: ["price": displayPrice])
    }

    /// トライアル期間の表記（例: 7日間 / 7 days）
    private func introTrialDurationText(_ offer: Product.SubscriptionOffer) -> String {
        let value = offer.period.value
        switch offer.period.unit {
        case .day:
            return L10n.t("sub.periodDays", locale: locale, namespace: "billing", params: ["val": String(value)])
        case .week:
            return value == 1 ? L10n.t("sub.periodWeek1", locale: locale, namespace: "billing") : L10n.t("sub.periodWeeks", locale: locale, namespace: "billing", params: ["val": String(value)])
        case .month:
            return value == 1 ? L10n.t("sub.periodMonth1", locale: locale, namespace: "billing") : L10n.t("sub.periodMonths", locale: locale, namespace: "billing", params: ["val": String(value)])
        case .year:
            return value == 1 ? L10n.t("sub.periodYear1", locale: locale, namespace: "billing") : L10n.t("sub.periodYears", locale: locale, namespace: "billing", params: ["val": String(value)])
        @unknown default:
            return L10n.t("sub.freePeriod", locale: locale, namespace: "billing")
        }
    }

    /// プランカード用の短いトライアル表記（例: 7日間無料）
    private func introTrialBadge(_ offer: Product.SubscriptionOffer) -> String {
        L10n.t("sub.freeSuffix", locale: locale, namespace: "billing", params: ["period": introTrialDurationText(offer)])
    }

    /// トライアル対象者向けCTA（例: 7日間無料で始める）
    private func introTrialCTA(_ offer: Product.SubscriptionOffer) -> String {
        L10n.t("sub.startFreePeriod", locale: locale, namespace: "billing", params: ["period": introTrialDurationText(offer)])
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
