import XCTest
@testable import Lumen

final class MemoryGrantStore: LegacyGrantStore {
    var grant: LegacyGrant?
    private(set) var writes = 0
    init(_ g: LegacyGrant? = nil) { grant = g }
    func read() -> LegacyGrant? { grant }
    func write(_ g: LegacyGrant) { grant = g; writes += 1 }
}

@MainActor
final class AIEntitlementTests: XCTestCase {
    private let day1 = Date(timeIntervalSince1970: 1_790_000_000)
    private let day2 = Date(timeIntervalSince1970: 1_790_086_400)

    func testNothingSetByDefault() {
        let local = MemoryGrantStore(), cloud = MemoryGrantStore()
        let e = AIEntitlement(stores: [local, cloud], now: { self.day1 })
        XCTAssertFalse(e.legacyFree)
        XCTAssertNil(e.grantedAt)
        e.check { false }
        XCTAssertFalse(e.legacyFree)
        XCTAssertNil(local.grant)
        XCTAssertNil(cloud.grant)
    }

    func testGrantWritesBothPlacesWithTheDate() {
        let local = MemoryGrantStore(), cloud = MemoryGrantStore()
        let e = AIEntitlement(stores: [local, cloud], now: { self.day1 })
        e.grant()
        XCTAssertTrue(e.legacyFree)
        XCTAssertEqual(e.grantedAt, day1)
        XCTAssertEqual(local.grant, LegacyGrant(since: day1))
        XCTAssertEqual(cloud.grant, LegacyGrant(since: day1))
    }

    func testSecondGrantKeepsTheFirstDate() {
        let local = MemoryGrantStore(), cloud = MemoryGrantStore()
        var clock = day1
        let e = AIEntitlement(stores: [local, cloud], now: { clock })
        e.grant()
        clock = day2
        e.grant()
        XCTAssertEqual(e.grantedAt, day1)
        XCTAssertEqual(local.grant?.since, day1)
        XCTAssertEqual(local.writes, 1)
    }

    func testLaunchCheckGrantsWhenAKeyIsSaved() {
        let local = MemoryGrantStore(), cloud = MemoryGrantStore()
        let e = AIEntitlement(stores: [local, cloud], now: { self.day2 })
        e.check { true }
        XCTAssertTrue(e.legacyFree)
        XCTAssertEqual(cloud.grant?.since, day2)
    }

    func testNeverRevokedWhenTheKeyIsRemoved() {
        let local = MemoryGrantStore(), cloud = MemoryGrantStore()
        AIEntitlement(stores: [local, cloud], now: { self.day1 }).grant()
        let next = AIEntitlement(stores: [local, cloud], now: { self.day2 })
        next.check { false }
        XCTAssertTrue(next.legacyFree)
        XCTAssertEqual(next.grantedAt, day1)
    }

    func testReinstallRestoresFromICloudAndHealsTheKeychain() {
        let local = MemoryGrantStore(), cloud = MemoryGrantStore(LegacyGrant(since: day1))
        let e = AIEntitlement(stores: [local, cloud], now: { self.day2 })
        XCTAssertTrue(e.legacyFree)
        XCTAssertEqual(e.grantedAt, day1)
        XCTAssertEqual(local.grant, LegacyGrant(since: day1))
    }

    func testKeychainOnlyIsCopiedToICloud() {
        let local = MemoryGrantStore(LegacyGrant(since: day2)), cloud = MemoryGrantStore()
        let e = AIEntitlement(stores: [local, cloud])
        XCTAssertTrue(e.legacyFree)
        XCTAssertEqual(cloud.grant, LegacyGrant(since: day2))
    }

    func testEarliestDateWins() {
        let local = MemoryGrantStore(LegacyGrant(since: day2)), cloud = MemoryGrantStore(LegacyGrant(since: day1))
        let e = AIEntitlement(stores: [local, cloud])
        XCTAssertEqual(e.grantedAt, day1)
        XCTAssertEqual(local.grant?.since, day1)
        XCTAssertEqual(cloud.writes, 0)
    }

    func testAFlagWithoutADateStillCounts() {
        let local = MemoryGrantStore(LegacyGrant(since: nil)), cloud = MemoryGrantStore()
        let e = AIEntitlement(stores: [local, cloud], now: { self.day2 })
        XCTAssertTrue(e.legacyFree)
        XCTAssertNil(e.grantedAt)
        e.grant()
        XCTAssertNil(e.grantedAt, "an existing grant is never re-dated")
    }

    func testKeychainEncodingRoundTrip() {
        XCTAssertEqual(KeychainGrantStore.decode(KeychainGrantStore.encode(LegacyGrant(since: day1))), LegacyGrant(since: day1))
        XCTAssertEqual(KeychainGrantStore.decode(KeychainGrantStore.encode(LegacyGrant(since: nil))), LegacyGrant(since: nil))
        XCTAssertNil(KeychainGrantStore.decode(Data("nope".utf8)))
    }

    func testKeyValueStoreUsesTheFlagAndDateKeys() {
        let suite = "lumen.tests.aientitlement"
        UserDefaults().removePersistentDomain(forName: suite)
        defer { UserDefaults().removePersistentDomain(forName: suite) }
        let d = UserDefaults(suiteName: suite)!
        let store = KeyValueGrantStore(d)
        XCTAssertNil(store.read())
        store.write(LegacyGrant(since: day1))
        XCTAssertTrue(d.bool(forKey: "aiLegacyFree"))
        XCTAssertEqual(d.double(forKey: "aiLegacyFreeSince"), day1.timeIntervalSince1970)
        XCTAssertEqual(store.read(), LegacyGrant(since: day1))
    }
}
