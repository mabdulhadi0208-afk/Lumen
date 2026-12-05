import XCTest
@testable import Lumen

/// A stand-in for the App Store, so these tests never call StoreKit.
@MainActor
final class FakeTipBackend: TipStoreBackend {
    var list: [TipProduct] = []
    var loadError: Error?
    var outcome: Result<TipPurchaseOutcome, Error> = .success(.success)
    private(set) var loads = 0
    private(set) var bought: [String] = []

    func products(for ids: [String]) async throws -> [TipProduct] {
        loads += 1
        if let loadError { throw loadError }
        return list.filter { ids.contains($0.id) }
    }

    func purchase(_ id: String) async throws -> TipPurchaseOutcome {
        bought.append(id)
        return try outcome.get()
    }
}

@MainActor
final class TipJarTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "lumen.tests.tipjar"

    override func setUp() async throws {
        UserDefaults().removePersistentDomain(forName: suite)
        defaults = UserDefaults(suiteName: suite)
    }

    override func tearDown() async throws {
        UserDefaults().removePersistentDomain(forName: suite)
    }

    nonisolated private static let small = TipProduct(id: TipID.small, displayName: "Small tip", displayPrice: "1,99 EUR", price: Decimal(string: "1.99")!)
    nonisolated private static let medium = TipProduct(id: TipID.medium, displayName: "Medium tip", displayPrice: "4,99 EUR", price: Decimal(string: "4.99")!)
    nonisolated private static let large = TipProduct(id: TipID.large, displayName: "Large tip", displayPrice: "9,99 EUR", price: Decimal(string: "9.99")!)

    private func jar(_ products: [TipProduct] = [large, small, medium]) -> (TipJar, FakeTipBackend) {
        let b = FakeTipBackend()
        b.list = products
        return (TipJar(backend: b, defaults: defaults), b)
    }

    func testProductIDs() {
        XCTAssertEqual(TipID.all, ["com.getlumen.info.lumen.tip.small",
                                   "com.getlumen.info.lumen.tip.medium",
                                   "com.getlumen.info.lumen.tip.large"])
        XCTAssertEqual(Set(TipID.all).count, 3)
        for id in TipID.all {
            XCTAssertTrue(id.hasPrefix("com.getlumen.info.lumen.tip."))
            XCTAssertFalse(TipID.blurb(id).isEmpty)
        }
    }

    func testOrderingIsByPriceThenSmallMediumLarge() {
        XCTAssertEqual(TipJar.ordered([Self.large, Self.small, Self.medium]).map(\.id), TipID.all)
        // Same price in some storefront: keep small, medium, large.
        let a = TipProduct(id: TipID.large, displayName: "L", displayPrice: "1", price: 1)
        let b = TipProduct(id: TipID.small, displayName: "S", displayPrice: "1", price: 1)
        XCTAssertEqual(TipJar.ordered([a, b]).map(\.id), [TipID.small, TipID.large])
    }

    func testLoadOrdersProductsAndKeepsStorePrices() async {
        let (j, b) = jar()
        XCTAssertEqual(j.state, .idle)
        await j.load()
        XCTAssertEqual(j.state, .ready)
        XCTAssertEqual(j.products.map(\.id), TipID.all)
        XCTAssertEqual(j.products.map(\.displayPrice), ["1,99 EUR", "4,99 EUR", "9,99 EUR"])
        await j.load()
        XCTAssertEqual(b.loads, 1, "products are loaded once")
    }

    func testUnknownProductsAreIgnored() async {
        let stray = TipProduct(id: "com.example.other", displayName: "Other", displayPrice: "0,99", price: Decimal(string: "0.99")!)
        let (j, _) = jar([Self.medium, stray])
        await j.load()
        XCTAssertEqual(j.products.map(\.id), [TipID.medium])
    }

    func testNoProductsIsUnavailableThenRetryWorks() async {
        let (j, b) = jar([])
        await j.load()
        XCTAssertEqual(j.state, .unavailable)
        XCTAssertTrue(j.products.isEmpty)
        b.list = [Self.small]
        await j.load()
        XCTAssertEqual(j.state, .ready)
        XCTAssertEqual(j.products.count, 1)
    }

    func testLoadErrorIsUnavailable() async {
        let (j, b) = jar()
        b.loadError = URLError(.notConnectedToInternet)
        await j.load()
        XCTAssertEqual(j.state, .unavailable)
    }

    func testSuccessfulTipThanksAndIsRemembered() async {
        let (j, b) = jar()
        await j.load()
        await j.buy(TipID.medium)
        XCTAssertEqual(b.bought, [TipID.medium])
        XCTAssertEqual(j.state, .thanked)
        XCTAssertEqual(j.tipCount, 1)
        XCTAssertEqual(defaults.integer(forKey: TipJar.countKey), 1)
        j.reset()
        XCTAssertEqual(j.state, .ready)
        await j.buy(TipID.large)
        XCTAssertEqual(j.tipCount, 2)
        // A new jar (next launch) reads the count back.
        XCTAssertEqual(TipJar(backend: FakeTipBackend(), defaults: defaults).tipCount, 2)
    }

    func testCancelledGoesBackQuietly() async {
        let (j, b) = jar()
        await j.load()
        b.outcome = .success(.cancelled)
        await j.buy(TipID.small)
        XCTAssertEqual(j.state, .ready)
        XCTAssertEqual(j.tipCount, 0)
    }

    func testFailedPurchase() async {
        let (j, b) = jar()
        await j.load()
        b.outcome = .failure(TipError.unverified)
        await j.buy(TipID.small)
        XCTAssertEqual(j.state, .failed)
        XCTAssertEqual(j.tipCount, 0)
        j.reset()
        XCTAssertEqual(j.state, .ready)
    }

    func testPendingThenApprovedThroughUpdates() async {
        let (j, b) = jar()
        await j.load()
        b.outcome = .success(.pending)
        await j.buy(TipID.large)
        XCTAssertEqual(j.state, .pending)
        XCTAssertEqual(j.tipCount, 0)
        j.noteCompletedTip()
        XCTAssertEqual(j.state, .thanked)
        XCTAssertEqual(j.tipCount, 1)
    }

    func testCompletedTipFromUpdatesWhileIdleOnlyCounts() async {
        let (j, _) = jar()
        await j.load()
        j.noteCompletedTip()
        XCTAssertEqual(j.state, .ready)
        XCTAssertEqual(j.tipCount, 1)
    }

    func testBuyingBeforeLoadingOrAnUnknownTipDoesNothing() async {
        let (j, b) = jar()
        await j.buy(TipID.small)
        XCTAssertTrue(b.bought.isEmpty)
        XCTAssertEqual(j.state, .idle)
        await j.load()
        await j.buy("com.example.other")
        XCTAssertTrue(b.bought.isEmpty)
        XCTAssertEqual(j.state, .ready)
    }

    func testShowcaseBackendFormatsStorePrices() async throws {
        let list = try await ShowcaseTipBackend().products(for: TipID.all)
        XCTAssertEqual(TipJar.ordered(list).map(\.displayPrice), ["$1.99", "$4.99", "$9.99"])
    }

    func testStoreKitConfigurationListsTheThreeTips() throws {
        // ios/Lumen.storekit, read from the source tree next to this file.
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("Lumen.storekit")
        let data = try Data(contentsOf: url)
        let obj = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        let products = try XCTUnwrap(obj["products"] as? [[String: Any]])
        XCTAssertEqual(products.compactMap { $0["productID"] as? String }, TipID.all)
        XCTAssertEqual(products.compactMap { $0["type"] as? String }, ["Consumable", "Consumable", "Consumable"])
        XCTAssertEqual(products.compactMap { $0["displayPrice"] as? String }, ["1.99", "4.99", "9.99"])
    }
}
