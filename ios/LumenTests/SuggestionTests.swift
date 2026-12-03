import XCTest
@testable import Lumen

final class SuggestionTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_800_000_000)

    func entry(_ title: String, _ url: String, visits: Int = 1, hoursAgo: Double = 1) -> HistoryEntry {
        HistoryEntry(title: title, url: URL(string: url)!, lastVisit: now.addingTimeInterval(-hoursAgo * 3600), visitCount: visits)
    }

    func testEmptyQueryGivesNothing() {
        XCTAssertTrue(SuggestionRanker.rank(query: "  ", bookmarks: [], history: [], engine: .google, now: now).isEmpty)
    }

    func testHostPrefixIsTopHit() {
        let h = [entry("Wikipedia", "https://en.wikipedia.org/"), entry("GitHub", "https://github.com/")]
        let s = SuggestionRanker.rank(query: "git", bookmarks: [], history: h, engine: .google, now: now)
        XCTAssertEqual(s.first?.kind, .history)
        XCTAssertEqual(s.first?.input, "https://github.com/")
        XCTAssertEqual(s[1].kind, .search)
    }

    func testSearchRowAlwaysPresentWithEngineName() {
        let s = SuggestionRanker.rank(query: "pasta", bookmarks: [], history: [], engine: .duckduckgo, now: now)
        XCTAssertEqual(s.count, 1)
        XCTAssertEqual(s[0].kind, .search)
        XCTAssertEqual(s[0].detail, "Search DuckDuckGo")
        XCTAssertEqual(s[0].input, "pasta")
    }

    func testAddressRowForDomains() {
        let s = SuggestionRanker.rank(query: "apple.com", bookmarks: [], history: [], engine: .google, now: now)
        XCTAssertEqual(s.first?.kind, .address)
        XCTAssertEqual(s.first?.input, "https://apple.com")
    }

    func testBookmarkBeatsHistoryOnSameScore() {
        let b = [Bookmark(title: "Swift Forums", url: URL(string: "https://forums.swift.org/")!)]
        let h = [entry("Swift Blog", "https://blog.example.com/swift", visits: 1, hoursAgo: 24 * 40)]
        let s = SuggestionRanker.rank(query: "swift", bookmarks: b, history: h, engine: .google, now: now)
        let sites = s.filter { $0.kind == .bookmark || $0.kind == .history }
        XCTAssertEqual(sites.first?.kind, .bookmark)
    }

    func testFrequentRecentHistoryRanksHigher() {
        let h = [entry("Recipes old", "https://old.example.com/recipes", visits: 1, hoursAgo: 24 * 60),
                 entry("Recipes new", "https://new.example.com/recipes", visits: 12, hoursAgo: 2)]
        let s = SuggestionRanker.rank(query: "recipes", bookmarks: [], history: h, engine: .google, now: now)
        let sites = s.filter { $0.kind == .history }
        XCTAssertEqual(sites.map(\.title), ["Recipes new", "Recipes old"])
    }

    func testDuplicatesMergeIntoOneBookmarkRow() {
        let b = [Bookmark(title: "Lumen", url: URL(string: "https://getlumen.info/")!)]
        let h = [entry("Lumen", "https://www.getlumen.info", visits: 5)]
        let s = SuggestionRanker.rank(query: "getlumen", bookmarks: b, history: h, engine: .google, now: now)
        let sites = s.filter { $0.kind == .bookmark || $0.kind == .history }
        XCTAssertEqual(sites.count, 1)
        XCTAssertEqual(sites[0].kind, .bookmark)
    }

    func testEngineSuggestionsAreAppendedWithoutRepeats() {
        let s = SuggestionRanker.rank(query: "swift", bookmarks: [], history: [],
                                      engineSuggestions: ["swift", "swift ui", "Swift UI", "swift concurrency", "a", "b", "c"],
                                      engine: .google, now: now)
        let engine = s.filter { $0.kind == .engine }.map(\.title)
        XCTAssertEqual(engine, ["swift ui", "swift concurrency", "a", "b"])
    }

    func testSiteRowsAreCapped() {
        let h = (0..<20).map { entry("Page \($0)", "https://site\($0).example.com/") }
        let s = SuggestionRanker.rank(query: "page", bookmarks: [], history: h, engine: .google, now: now)
        XCTAssertLessThanOrEqual(s.filter { $0.kind == .history }.count, SuggestionRanker.maxSites)
    }

    func testNoMatchMeansNoSiteRows() {
        let h = [entry("Weather", "https://weather.example.com/")]
        let s = SuggestionRanker.rank(query: "zzz", bookmarks: [], history: h, engine: .google, now: now)
        XCTAssertEqual(s.map(\.kind), [.search])
    }

    func testOpenSearchParsing() {
        let data = Data(#"["swi",["swift","swiss cheese"],[],{"x":1}]"#.utf8)
        XCTAssertEqual(SuggestionRanker.parseOpenSearch(data), ["swift", "swiss cheese"])
        XCTAssertEqual(SuggestionRanker.parseOpenSearch(Data("nope".utf8)), [])
    }

    func testSuggestURLsEncodeTheQuery() {
        XCTAssertEqual(SearchEngine.google.suggestURL("a&b c")?.absoluteString,
                       "https://suggestqueries.google.com/complete/search?client=firefox&q=a%26b%20c")
        for e in SearchEngine.allCases { XCTAssertNotNil(e.suggestURL("test")) }
    }

    func testDisplayURL() {
        XCTAssertEqual(SuggestionRanker.displayURL(URL(string: "https://www.example.com/a/")!), "example.com/a")
    }
}
