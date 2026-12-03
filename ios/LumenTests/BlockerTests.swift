import XCTest
import WebKit
@testable import Lumen

final class BlockerTests: XCTestCase {
    func testEntriesSkipCommentsBlanksAndDuplicates() {
        let e = BlockerRules.entries(from: "# c\n\nDoubleClick.net\ndoubleclick.net\n  example.com/ads \nbad host\n")
        XCTAssertEqual(e, ["doubleclick.net", "example.com/ads"])
    }

    func testURLFilters() {
        XCTAssertEqual(BlockerRules.urlFilter("doubleclick.net"), "^[^:]+://+([^:/]+\\.)?doubleclick\\.net[:/]")
        XCTAssertEqual(BlockerRules.urlFilter("t.co/i/adsct"), "^[^:]+://+([^:/]+\\.)?t\\.co/i/adsct")
    }

    func testURLFilterMatchesSubdomainsButNotLookalikes() throws {
        let re = try NSRegularExpression(pattern: BlockerRules.urlFilter("doubleclick.net"))
        func hit(_ s: String) -> Bool { re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil }
        XCTAssertTrue(hit("https://doubleclick.net/x"))
        XCTAssertTrue(hit("https://ad.doubleclick.net/x"))
        XCTAssertTrue(hit("https://doubleclick.net:443/x"))
        XCTAssertFalse(hit("https://notdoubleclick.net/x"))
        XCTAssertFalse(hit("https://example.com/?u=doubleclick.net"))
    }

    func testRulesShape() throws {
        let rules = BlockerRules.rules(entries: ["a.com", "b.com"], exceptions: ["Example.com", "example.com"])
        XCTAssertEqual(rules.count, 4)
        let last = try XCTUnwrap(rules.last)
        XCTAssertEqual((last["action"] as? [String: Any])?["type"] as? String, "ignore-previous-rules")
        XCTAssertEqual(((last["trigger"] as? [String: Any])?["if-top-url"] as? [String])?.count, 1)
        let first = rules[0]
        XCTAssertEqual((first["trigger"] as? [String: Any])?["load-type"] as? [String], ["third-party"])
        XCTAssertEqual(BlockerRules.rules(entries: ["a.com"], exceptions: []).count, 2)
    }

    func testBundledListIsSolidAndUnderTheLimit() throws {
        let entries = BlockerRules.bundledEntries()
        XCTAssertGreaterThan(entries.count, 300)
        XCTAssertLessThan(entries.count, BlockerRules.ruleLimit)
        XCTAssertTrue(entries.contains("doubleclick.net"))
        XCTAssertFalse(entries.contains("google.com"))
        let json = BlockerRules.json(entries: entries, exceptions: ["example.com"])
        let parsed = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [[String: Any]]
        XCTAssertEqual(parsed?.count, entries.count + 2)
    }

    func testFingerprintIsStable() {
        XCTAssertEqual(BlockerRules.fingerprint("abc"), BlockerRules.fingerprint("abc"))
        XCTAssertNotEqual(BlockerRules.fingerprint("abc"), BlockerRules.fingerprint("abd"))
        XCTAssertEqual(BlockerRules.fingerprint(""), "cbf29ce484222325")
    }

    func testSiteKey() {
        XCTAssertEqual(BlockerRules.siteKey("WWW.Example.com"), "example.com")
        XCTAssertNil(BlockerRules.siteKey(nil))
    }

    /// WebKit itself compiles the whole bundled list, with a per-site exception.
    @MainActor
    func testWebKitCompilesTheList() async throws {
        let json = BlockerRules.json(entries: BlockerRules.bundledEntries(), exceptions: ["example.com"])
        let store = try XCTUnwrap(WKContentRuleListStore.default())
        let id = "lumen-test-\(UUID().uuidString)"
        let list = try await store.compileContentRuleList(forIdentifier: id, encodedContentRuleList: json)
        XCTAssertNotNil(list)
        try await store.removeContentRuleList(forIdentifier: id)
    }
}
