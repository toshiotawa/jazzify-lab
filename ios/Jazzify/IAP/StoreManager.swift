import Foundation
import StoreKit

@MainActor
final class StoreManager: ObservableObject {
    static let shared = StoreManager()

    @Published var monthlyProduct: Product?
    @Published var coachingProduct: Product?
    @Published var yearlyProduct: Product?
    /// 商品カタログ取得中（初回オープン前の分岐用に、未取得かつ失敗なしのときも true 扱いで UI 側がスピナーにできるよう loadProducts 先頭で立てる）
    @Published private(set) var isLoadingProduct = false
    /// 取得失敗（タイムアウト・0件・StoreKit エラー）。成功時は nil
    @Published private(set) var productFetchFailure: ProductFetchFailure?
    @Published var purchaseState: PurchaseState = .idle
    @Published var isSubscribed = false
    @Published var hasActiveCoachingIAP = false
    @Published var currentSubscription: Transaction?
    /// サーバー側 (`apple-webhook` `client_sync`) で署名検証・同期が完了した最新のコーチング取引ID
    @Published private(set) var lastServerSyncedCoachingTransactionID: UInt64?
    /// Apple ID には有効な購読があるが、`appAccountToken` がログイン中の会員と一致しない
    @Published var subscriptionBelongsToOtherAccount = false

    private var transactionListener: Task<Void, Error>?
    private var currentUserId: UUID?

    private init() {}

    /// ログイン中の Supabase ユーザー ID（購入・エンタイトルメント照合に使用）
    func setCurrentUserId(_ id: UUID?) {
        currentUserId = id
        if id == nil {
            subscriptionBelongsToOtherAccount = false
            isSubscribed = false
            hasActiveCoachingIAP = false
            currentSubscription = nil
            lastServerSyncedCoachingTransactionID = nil
        }
    }

    /// StoreKit からサブスク商品を取得する。タイムアウト・0件・エラー時は `productFetchFailure` を設定し、無限ローディングにしない。
    func loadProducts() async {
        isLoadingProduct = true
        productFetchFailure = nil

        let timeoutNs: UInt64 = 25 * 1_000_000_000

        let raceResult: ProductFetchRaceResult = await withTaskGroup(of: ProductFetchRaceResult.self) { group in
            group.addTask { @MainActor in
                do {
                    let products = try await Product.products(for: [
                        Config.iapProductID,
                        Config.iapCoachingProductID,
                        Config.iapYearlyProductID,
                    ])
                    return .fetched(.success(products))
                } catch {
                    return .fetched(.failure(error))
                }
            }
            group.addTask {
                try? await Task.sleep(nanoseconds: timeoutNs)
                return .timedOut
            }

            let first = await group.next()!
            group.cancelAll()
            return first
        }

        defer { isLoadingProduct = false }

        switch raceResult {
        case .timedOut:
            monthlyProduct = nil
            coachingProduct = nil
            yearlyProduct = nil
            productFetchFailure = .timedOut
        case .fetched(let result):
            switch result {
            case .success(let products):
                monthlyProduct = products.first { $0.id == Config.iapProductID }
                coachingProduct = products.first { $0.id == Config.iapCoachingProductID }
                yearlyProduct = products.first { $0.id == Config.iapYearlyProductID }
                if monthlyProduct == nil && yearlyProduct == nil && coachingProduct == nil {
                    productFetchFailure = .noProducts
                } else {
                    productFetchFailure = nil
                }
            case .failure(let error):
                monthlyProduct = nil
                coachingProduct = nil
                yearlyProduct = nil
                productFetchFailure = .storeError(error.localizedDescription)
            }
        }
    }

    private enum ProductFetchRaceResult: Sendable {
        case fetched(Result<[Product], Error>)
        case timedOut
    }

    func listenForTransactions() async {
        transactionListener?.cancel()
        transactionListener = Task.detached { [weak self] in
            for await result in Transaction.updates {
                guard let self else { return }
                await self.handleTransactionResult(result)
            }
        }

        _ = await checkCurrentEntitlements()
    }

    /// 商品IDから取得済みの Product を引く
    func product(for id: String) -> Product? {
        switch id {
        case Config.iapProductID: return monthlyProduct
        case Config.iapYearlyProductID: return yearlyProduct
        case Config.iapCoachingProductID: return coachingProduct
        default: return nil
        }
    }

    func purchase(_ product: Product, locale: AppLocale = Config.appLocale) async throws {
        guard let userId = currentUserId else {
            throw StoreError.notSignedIn
        }

        purchaseState = .purchasing

        do {
            let region = PhraseOfferRegion.fromStorefront(await Storefront.current?.countryCode)
            guard SalesPlan.productIDs(for: region, locale: locale).contains(product.id) else {
                throw StoreError.notSoldInRegion
            }
            let result = try await product.purchase(options: [.appAccountToken(userId)])

            switch result {
            case .success(let verification):
                let transaction = try checkVerified(verification)
                try await syncWithServer(
                    jwsRepresentation: verification.jwsRepresentation,
                    transaction: transaction
                )
                await transaction.finish()
                handleSuccessfulPurchase(transaction, product: product)
                purchaseState = .purchased

            case .userCancelled:
                purchaseState = .idle

            case .pending:
                purchaseState = .pending

            @unknown default:
                purchaseState = .idle
            }
        } catch {
            purchaseState = .failed(error.localizedDescription)
            throw error
        }
    }

    /// App Store とローカル購入履歴を同期し、有効な Apple 購読があれば必ずサーバーへ JWS を再送信して権限を復旧する。
    @discardableResult
    func restorePurchases() async -> Bool {
        purchaseState = .restoring
        do {
            try await AppStore.sync()
            let matched = await checkCurrentEntitlements()
            if let matched {
                try await syncWithServer(
                    jwsRepresentation: matched.jwsRepresentation,
                    transaction: matched.transaction
                )
                if matched.transaction.productID == Config.iapCoachingProductID {
                    lastServerSyncedCoachingTransactionID = matched.transaction.id
                }
                purchaseState = .purchased
                return true
            }
            purchaseState = .idle
            return false
        } catch {
            purchaseState = .failed(error.localizedDescription)
            return false
        }
    }

    private func isJazzifyProductID(_ id: String) -> Bool {
        id == Config.iapProductID
            || id == Config.iapCoachingProductID
            || id == Config.iapYearlyProductID
    }

    private func productPriority(_ productID: String) -> Int {
        switch productID {
        case Config.iapCoachingProductID: return 3
        case Config.iapYearlyProductID: return 2
        case Config.iapProductID: return 1
        default: return 0
        }
    }

    private func isHigherPriorityTransaction(_ candidate: Transaction, than current: Transaction?) -> Bool {
        guard let current else { return true }
        let candidatePriority = productPriority(candidate.productID)
        let currentPriority = productPriority(current.productID)
        if candidatePriority != currentPriority {
            return candidatePriority > currentPriority
        }
        let candidateExpiry = candidate.expirationDate ?? .distantPast
        let currentExpiry = current.expirationDate ?? .distantPast
        return candidateExpiry > currentExpiry
    }

    private struct VerifiedEntitlement {
        let transaction: Transaction
        let jwsRepresentation: String
    }

    @discardableResult
    private func checkCurrentEntitlements() async -> VerifiedEntitlement? {
        var foundActive = false
        var foundCoaching = false
        var mismatch = false
        var matchedEntitlement: VerifiedEntitlement?
        let now = Date()

        for await result in Transaction.currentEntitlements {
            guard let transaction = try? checkVerified(result) else { continue }
            guard isJazzifyProductID(transaction.productID),
                  transaction.revocationDate == nil else { continue }
            if let expiration = transaction.expirationDate, expiration <= now {
                continue
            }
            switch entitlementAlignment(for: transaction) {
            case .matches:
                foundActive = true
                if transaction.productID == Config.iapCoachingProductID {
                    foundCoaching = true
                }
                if isHigherPriorityTransaction(transaction, than: matchedEntitlement?.transaction) {
                    matchedEntitlement = VerifiedEntitlement(
                        transaction: transaction,
                        jwsRepresentation: result.jwsRepresentation
                    )
                }
            case .wrongAccount:
                mismatch = true
            case .notForThisProduct:
                break
            }
        }

        subscriptionBelongsToOtherAccount = mismatch && !foundActive
        isSubscribed = foundActive
        hasActiveCoachingIAP = foundCoaching
        currentSubscription = matchedEntitlement?.transaction
        if !foundCoaching {
            lastServerSyncedCoachingTransactionID = nil
        }
        return matchedEntitlement
    }

    private enum EntitlementAlignment {
        case matches
        case wrongAccount
        case notForThisProduct
    }

    private func entitlementAlignment(for transaction: Transaction) -> EntitlementAlignment {
        guard isJazzifyProductID(transaction.productID) else {
            return .notForThisProduct
        }
        guard let uid = currentUserId else {
            return .notForThisProduct
        }
        if let token = transaction.appAccountToken {
            if token != uid {
                return .wrongAccount
            }
            return .matches
        }
        // トークンなし（移行前の取引など）はサーバー側の所有権照合で検証する
        return .matches
    }

    private func handleTransactionResult(_ result: VerificationResult<Transaction>) async {
        guard let transaction = try? checkVerified(result) else { return }

        let now = Date()
        let isActiveForThisUser =
            isJazzifyProductID(transaction.productID)
            && transaction.revocationDate == nil
            && (transaction.expirationDate.map { $0 > now } ?? true)
            && entitlementAlignment(for: transaction) == .matches

        if isActiveForThisUser {
            do {
                try await syncWithServer(
                    jwsRepresentation: result.jwsRepresentation,
                    transaction: transaction
                )
                if transaction.productID == Config.iapCoachingProductID {
                    lastServerSyncedCoachingTransactionID = transaction.id
                }
                await transaction.finish()
            } catch {
                // サーバー同期失敗時は finish せず StoreKit の未完了取引として保持し、次回再送・復元で救済する
            }
        } else {
            await transaction.finish()
        }

        if isJazzifyProductID(transaction.productID) {
            _ = await checkCurrentEntitlements()
        }
    }

    private func handleSuccessfulPurchase(_ transaction: Transaction, product: Product? = nil) {
        isSubscribed = true
        if transaction.productID == Config.iapCoachingProductID {
            hasActiveCoachingIAP = true
            lastServerSyncedCoachingTransactionID = transaction.id
        }
        if isHigherPriorityTransaction(transaction, than: currentSubscription) {
            currentSubscription = transaction
        }
        subscriptionBelongsToOtherAccount = false
        if let userId = currentUserId {
            let resolvedProduct: Product? = product ?? {
                switch transaction.productID {
                case Config.iapCoachingProductID: return coachingProduct
                case Config.iapYearlyProductID: return yearlyProduct
                case Config.iapProductID: return monthlyProduct
                default: return nil
                }
            }()
            let price = resolvedProduct.map { NSDecimalNumber(decimal: $0.price).doubleValue } ?? 0
            let currency = resolvedProduct?.priceFormatStyle.currencyCode ?? "JPY"
            AnalyticsTracker.trackPurchase(
                userId: userId,
                transactionId: String(transaction.id),
                value: price,
                currency: currency
            )
        }
    }

    private func syncWithServer(
        jwsRepresentation: String,
        transaction: Transaction
    ) async throws {
        guard currentUserId != nil else {
            throw StoreError.notSignedIn
        }
        let token = try await SupabaseService.shared.accessToken()
        let url = Config.supabaseURL
            .appendingPathComponent("functions")
            .appendingPathComponent("v1")
            .appendingPathComponent("apple-webhook")

        struct SyncPayload: Encodable {
            let action: String
            let signedTransactionInfo: String
        }

        struct SyncResponse: Decodable {
            let success: Bool?
            let error: String?
            let skipped: String?
        }

        let payload = SyncPayload(
            action: "client_sync",
            signedTransactionInfo: jwsRepresentation
        )

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(payload)

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw StoreError.serverSyncFailed("Invalid server response")
        }

        let decoded = try? JSONDecoder().decode(SyncResponse.self, from: data)

        if http.statusCode == 409 {
            let reason = decoded?.error ?? ""
            if reason == "active_other_provider" || reason == "active_other_provider_coaching" {
                throw StoreError.syncBlockedByOtherProvider
            }
            throw StoreError.serverSyncFailed(reason.isEmpty ? "Conflict (\(http.statusCode))" : reason)
        }

        guard (200..<300).contains(http.statusCode) else {
            let detail = decoded?.error ?? "HTTP \(http.statusCode)"
            throw StoreError.serverSyncFailed(detail)
        }

        if let errorMessage = decoded?.error, !errorMessage.isEmpty {
            throw StoreError.serverSyncFailed(errorMessage)
        }

        if transaction.productID == Config.iapCoachingProductID {
            lastServerSyncedCoachingTransactionID = transaction.id
        }
    }

    private func checkVerified<T>(_ result: VerificationResult<T>) throws -> T {
        switch result {
        case .unverified:
            throw StoreError.verificationFailed
        case .verified(let value):
            return value
        }
    }

    deinit {
        transactionListener?.cancel()
    }
}

/// サブスク商品カタログ取得の失敗理由（UI でメッセージ分岐に使用）
enum ProductFetchFailure: Equatable {
    /// `Product.products` が制限時間内に完了しなかった
    case timedOut
    /// 返却配列が空（Product ID 未設定・未販売・環境不整合など）
    case noProducts
    /// StoreKit がエラーを返した
    case storeError(String)
}

enum PurchaseState: Equatable {
    case idle
    case purchasing
    case restoring
    case pending
    case purchased
    case failed(String)
}

enum StoreError: LocalizedError {
    case verificationFailed
    case notSignedIn
    case serverSyncFailed(String)
    case syncBlockedByOtherProvider
    case notSoldInRegion

    var errorDescription: String? {
        switch self {
        case .verificationFailed:
            return "購入情報の検証に失敗しました。しばらくしてから「購入を復元」をお試しください。"
        case .notSignedIn:
            return "ログイン状態を確認できませんでした。再度ログインしてお試しください。"
        case .serverSyncFailed(let detail):
            return "購入内容のサーバー反映に失敗しました（\(detail)）。通信状況を確認のうえ「購入を復元」をお試しください。"
        case .syncBlockedByOtherProvider:
            return "Web版で有効なご契約があるため、アプリ内購入を反映できませんでした。二重課金防止のため、Web版またはApp Storeの契約状況をご確認ください。"
        case .notSoldInRegion:
            let saved = UserDefaults.standard.string(forKey: "preferred_locale")
            return L10n.t(
                "pricing.salesRegionUnconfirmed",
                locale: saved.flatMap { AppLocale.normalize($0) } ?? Config.appLocale,
                namespace: "billing"
            )
        }
    }
}
