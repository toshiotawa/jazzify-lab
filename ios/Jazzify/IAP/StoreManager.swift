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
                if monthlyProduct == nil && coachingProduct == nil {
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

        await checkCurrentEntitlements()
    }

    func purchase(_ product: Product) async throws {
        guard let userId = currentUserId else {
            throw StoreError.notSignedIn
        }

        purchaseState = .purchasing

        do {
            let result = try await product.purchase(options: [.appAccountToken(userId)])

            switch result {
            case .success(let verification):
                let transaction = try checkVerified(verification)
                await transaction.finish()
                await handleSuccessfulPurchase(transaction, product: product)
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

    func restorePurchases() async {
        purchaseState = .restoring
        do {
            try await AppStore.sync()
            await checkCurrentEntitlements()
            purchaseState = isSubscribed ? .purchased : .idle
        } catch {
            purchaseState = .failed(error.localizedDescription)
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
        case Config.iapProductID: return 2
        case Config.iapYearlyProductID: return 1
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

    private func checkCurrentEntitlements() async {
        var foundActive = false
        var foundCoaching = false
        var mismatch = false
        var matchedTransaction: Transaction?

        for await result in Transaction.currentEntitlements {
            if let transaction = try? checkVerified(result) {
                guard isJazzifyProductID(transaction.productID),
                      transaction.revocationDate == nil else { continue }
                switch entitlementAlignment(for: transaction) {
                case .matches:
                    foundActive = true
                    if transaction.productID == Config.iapCoachingProductID {
                        foundCoaching = true
                    }
                    if isHigherPriorityTransaction(transaction, than: matchedTransaction) {
                        matchedTransaction = transaction
                    }
                case .wrongAccount:
                    mismatch = true
                case .notForThisProduct:
                    break
                }
            }
        }

        subscriptionBelongsToOtherAccount = mismatch && !foundActive
        isSubscribed = foundActive
        hasActiveCoachingIAP = foundCoaching
        currentSubscription = matchedTransaction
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
        // トークンなし（移行前の取引など）はエンタイトルメントは信頼し、サーバー同期で整合を取る
        return .matches
    }

    private func handleTransactionResult(_ result: VerificationResult<Transaction>) async {
        guard let transaction = try? checkVerified(result) else { return }
        await transaction.finish()

        if isJazzifyProductID(transaction.productID) {
            await checkCurrentEntitlements()
        }

        if transaction.revocationDate == nil,
           entitlementAlignment(for: transaction) == .matches {
            await syncWithServer(transaction)
        }
    }

    private func handleSuccessfulPurchase(_ transaction: Transaction, product: Product? = nil) async {
        isSubscribed = true
        if transaction.productID == Config.iapCoachingProductID {
            hasActiveCoachingIAP = true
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
        await syncWithServer(transaction)
    }

    private func syncWithServer(_ transaction: Transaction) async {
        do {
            let token = try await SupabaseService.shared.accessToken()
            guard let userId = currentUserId else { return }
            let url = Config.supabaseURL
                .appendingPathComponent("functions")
                .appendingPathComponent("v1")
                .appendingPathComponent("apple-webhook")

            struct SyncPayload: Encodable {
                let transactionId: String
                let productId: String
                let originalTransactionId: String
                let appAccountToken: String
                let expiresDate: Int?
                let action: String
            }

            let expiresDateMs = transaction.expirationDate.map { Int($0.timeIntervalSince1970 * 1000) }
            let payload = SyncPayload(
                transactionId: String(transaction.id),
                productId: transaction.productID,
                originalTransactionId: String(transaction.originalID),
                appAccountToken: userId.uuidString.lowercased(),
                expiresDate: expiresDateMs,
                action: "client_sync"
            )

            var request = URLRequest(url: url)
            request.httpMethod = "POST"
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(payload)

            _ = try await URLSession.shared.data(for: request)
        } catch {
            // server sync failure is non-fatal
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

    var errorDescription: String? {
        switch self {
        case .verificationFailed:
            return "Transaction verification failed"
        case .notSignedIn:
            return "Not signed in"
        }
    }
}
