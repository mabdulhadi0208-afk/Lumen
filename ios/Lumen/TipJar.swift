import Foundation
import StoreKit

/// The tip jar's products. They are consumables in App Store Connect under exactly these ids.
enum TipID {
    static let small = "com.getlumen.info.lumen.tip.small"
    static let medium = "com.getlumen.info.lumen.tip.medium"
    static let large = "com.getlumen.info.lumen.tip.large"
    static let all = [small, medium, large]

    /// A short line under each tip's name.
    static func blurb(_ id: String) -> String {
        switch id {
        case small: return "A small thank you"
        case medium: return "Helps keep Lumen going"
        case large: return "A big boost for what comes next"
        default: return ""
        }
    }

    static func icon(_ id: String) -> String {
        switch id {
        case small: return "cup.and.saucer"
        case medium: return "leaf"
        default: return "heart"
        }
    }
}

/// One tip as the store describes it. `displayPrice` is the localized price from StoreKit; Lumen never writes
/// a price of its own.
struct TipProduct: Identifiable, Equatable {
    let id: String
    let displayName: String
    let displayPrice: String
    let price: Decimal
}

enum TipPurchaseOutcome: Equatable { case success, pending, cancelled }

enum TipError: Error { case notLoaded, unverified }

/// What the tip jar needs from the App Store. `StoreKitTipBackend` is the real one; the unit tests use a fake, so
/// they never call StoreKit.
@MainActor
protocol TipStoreBackend: AnyObject {
    func products(for ids: [String]) async throws -> [TipProduct]
    func purchase(_ id: String) async throws -> TipPurchaseOutcome
}

/// The tip jar: loads the three tips, buys one, remembers how many tips were left on this device.
@MainActor
final class TipJar: ObservableObject {
    enum State: Equatable {
        case idle, loading, ready, unavailable, purchasing(String), pending, thanked, failed
    }

    nonisolated static let countKey = "tipCount"

    static let shared: TipJar = {
        // The App Store screenshots show the sheet with the tips in place, without reaching the App Store.
        let shots = ProcessInfo.processInfo.arguments.contains("-LumenShot")
        return TipJar(backend: shots ? ShowcaseTipBackend() : StoreKitTipBackend())
    }()

    @Published private(set) var state: State = .idle
    @Published private(set) var products: [TipProduct] = []
    @Published private(set) var tipCount: Int

    private let backend: TipStoreBackend
    private let defaults: UserDefaults
    private var updates: Task<Void, Never>?

    init(backend: TipStoreBackend, defaults: UserDefaults = .standard) {
        self.backend = backend
        self.defaults = defaults
        tipCount = defaults.integer(forKey: Self.countKey)
    }

    var isBusy: Bool {
        if case .purchasing = state { return true }
        return state == .loading
    }

    /// Cheapest first; ties keep the small, medium, large order.
    static func ordered(_ list: [TipProduct]) -> [TipProduct] {
        func rank(_ p: TipProduct) -> Int { TipID.all.firstIndex(of: p.id) ?? TipID.all.count }
        return list.sorted { a, b in a.price != b.price ? a.price < b.price : rank(a) < rank(b) }
    }

    /// Loads the tips once. Called when the sheet opens; a second call after a failure tries again.
    func load() async {
        if isBusy { return }
        if !products.isEmpty {
            if state == .idle || state == .unavailable { state = .ready }
            return
        }
        state = .loading
        do {
            let list = try await backend.products(for: TipID.all)
            products = Self.ordered(list.filter { TipID.all.contains($0.id) })
        } catch {
            products = []
        }
        state = products.isEmpty ? .unavailable : .ready
    }

    func buy(_ id: String) async {
        guard !isBusy, products.contains(where: { $0.id == id }) else { return }
        state = .purchasing(id)
        do {
            switch try await backend.purchase(id) {
            case .success:
                recordTip()
                state = .thanked
            case .pending:
                state = .pending
            case .cancelled:
                state = .ready
            }
        } catch {
            state = .failed
        }
    }

    /// Back to the list when the sheet closes or the person wants to leave another tip.
    func reset() {
        switch state {
        case .thanked, .failed, .pending: state = products.isEmpty ? .idle : .ready
        default: break
        }
    }

    /// A tip that completed outside `buy`: an Ask to Buy approval, or one finished after a relaunch.
    func noteCompletedTip() {
        recordTip()
        if state == .pending { state = .thanked }
    }

    private func recordTip() {
        tipCount += 1
        defaults.set(tipCount, forKey: Self.countKey)
    }

    /// Listens to `Transaction.updates` for the life of the app (started at launch). Every transaction is
    /// finished; verified tips are counted. Unfinished transactions arrive here right after launch too.
    func listenForTransactions() {
        guard updates == nil, !ProcessInfo.processInfo.arguments.contains("-LumenShot") else { return }
        updates = Task.detached(priority: .background) { [weak self] in
            for await result in Transaction.updates {
                switch result {
                case .verified(let t):
                    if TipID.all.contains(t.productID), t.revocationDate == nil {
                        await self?.noteCompletedTip()
                    }
                    await t.finish()
                case .unverified(let t, _):
                    await t.finish()
                }
            }
        }
    }
}

/// The App Store, through StoreKit 2.
@MainActor
final class StoreKitTipBackend: TipStoreBackend {
    private var cache: [String: Product] = [:]

    func products(for ids: [String]) async throws -> [TipProduct] {
        let list = try await Product.products(for: ids)
        cache = Dictionary(list.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        return list.map { TipProduct(id: $0.id, displayName: $0.displayName, displayPrice: $0.displayPrice, price: $0.price) }
    }

    func purchase(_ id: String) async throws -> TipPurchaseOutcome {
        guard let product = cache[id] else { throw TipError.notLoaded }
        switch try await product.purchase() {
        case .success(.verified(let t)):
            await t.finish()
            return .success
        case .success(.unverified(let t, _)):
            await t.finish()
            throw TipError.unverified
        case .pending:
            return .pending
        case .userCancelled:
            return .cancelled
        @unknown default:
            return .cancelled
        }
    }
}

/// For the App Store screenshots only (`-LumenShot`): the three tips as the US store shows them. Buying does nothing.
@MainActor
final class ShowcaseTipBackend: TipStoreBackend {
    func products(for ids: [String]) async throws -> [TipProduct] {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.locale = Locale(identifier: "en_US")
        let items: [(String, String, Decimal)] = [
            (TipID.small, "Small tip", Decimal(string: "1.99")!),
            (TipID.medium, "Medium tip", Decimal(string: "4.99")!),
            (TipID.large, "Large tip", Decimal(string: "9.99")!),
        ]
        return items.map { TipProduct(id: $0.0, displayName: $0.1, displayPrice: f.string(from: $0.2 as NSDecimalNumber) ?? "", price: $0.2) }
    }

    func purchase(_ id: String) async throws -> TipPurchaseOutcome { .cancelled }
}
