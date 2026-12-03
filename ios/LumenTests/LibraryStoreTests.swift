import XCTest
@testable import Lumen

final class LibraryStoreTests: XCTestCase {
    var dir: URL!

    override func setUp() {
        dir = FileManager.default.temporaryDirectory.appendingPathComponent("lumen-tests-\(UUID().uuidString)")
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: dir)
    }

    func testBookmarksRoundTrip() {
        let a = LibraryStore(directory: dir)
        XCTAssertTrue(a.toggleBookmark(url: URL(string: "https://getlumen.info/")!, title: "Lumen"))
        a.addBookmark(url: URL(string: "https://swift.org")!, title: "  ")
        a.flush()
        let b = LibraryStore(directory: dir)
        XCTAssertEqual(b.bookmarks.map(\.title), ["swift.org", "Lumen"])
        XCTAssertTrue(b.isBookmarked(URL(string: "http://www.getlumen.info")))
        XCTAssertFalse(b.toggleBookmark(url: URL(string: "https://getlumen.info")!, title: "Lumen"))
        b.flush()
        XCTAssertEqual(LibraryStore(directory: dir).bookmarks.count, 1)
    }

    func testRenameAndRemoveBookmark() {
        let a = LibraryStore(directory: dir)
        a.addBookmark(url: URL(string: "https://a.example.com")!, title: "A")
        a.renameBookmark(a.bookmarks[0], to: "Alpha")
        a.flush()
        let b = LibraryStore(directory: dir)
        XCTAssertEqual(b.bookmarks.first?.title, "Alpha")
        b.removeBookmark(b.bookmarks[0])
        b.flush()
        XCTAssertTrue(LibraryStore(directory: dir).bookmarks.isEmpty)
    }

    func testHistoryCountsVisitsAndMovesToFront() {
        let a = LibraryStore(directory: dir)
        let t0 = Date(timeIntervalSince1970: 1_000)
        a.recordVisit(url: URL(string: "https://one.example.com/")!, title: "One", at: t0)
        a.recordVisit(url: URL(string: "https://two.example.com/")!, title: "Two", at: t0.addingTimeInterval(10))
        a.recordVisit(url: URL(string: "https://one.example.com")!, title: "One again", at: t0.addingTimeInterval(20))
        a.flush()
        let b = LibraryStore(directory: dir)
        XCTAssertEqual(b.history.map(\.title), ["One again", "Two"])
        XCTAssertEqual(b.history[0].visitCount, 2)
        XCTAssertEqual(b.history[0].lastVisit.timeIntervalSince1970, 1_020, accuracy: 1)
    }

    func testHistorySkipsNonWebAddresses() {
        let a = LibraryStore(directory: dir)
        a.recordVisit(url: URL(string: "about:blank")!, title: "")
        a.recordVisit(url: URL(string: "data:text/plain,hi")!, title: "")
        XCTAssertTrue(a.history.isEmpty)
    }

    func testTitleUpdateAndClear() {
        let a = LibraryStore(directory: dir)
        let u = URL(string: "https://news.example.com/")!
        a.recordVisit(url: u, title: "")
        XCTAssertEqual(a.history[0].title, "news.example.com")
        a.updateTitle(url: u, title: "News")
        XCTAssertEqual(a.history[0].title, "News")
        a.clearHistory()
        a.flush()
        XCTAssertTrue(LibraryStore(directory: dir).history.isEmpty)
    }

    func testHistoryIsCapped() {
        let saved = LibraryStore.historyLimit
        LibraryStore.historyLimit = 40
        defer { LibraryStore.historyLimit = saved }
        let a = LibraryStore(directory: dir)
        for i in 0..<(LibraryStore.historyLimit + 5) {
            a.recordVisit(url: URL(string: "https://e\(i).example.com/")!, title: "\(i)")
        }
        XCTAssertEqual(a.history.count, LibraryStore.historyLimit)
        XCTAssertEqual(a.history.first?.title, "\(LibraryStore.historyLimit + 4)")
    }

    func testKeyIgnoresSchemeWWWSlashAndFragment() {
        XCTAssertEqual(LibraryStore.key(URL(string: "https://www.Example.com/a/#top")!),
                       LibraryStore.key(URL(string: "http://example.com/a")!))
    }

    func testBrokenFileIsIgnored() throws {
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try Data("not json".utf8).write(to: dir.appendingPathComponent("bookmarks.json"))
        XCTAssertTrue(LibraryStore(directory: dir).bookmarks.isEmpty)
    }

    func testHistoryGroups() {
        let cal = Calendar(identifier: .gregorian)
        let now = Date()
        let e = { (h: Double) in HistoryEntry(title: "x", url: URL(string: "https://x.com/\(h)")!, lastVisit: now.addingTimeInterval(-h * 3600), visitCount: 1) }
        let groups = HistoryGroup.group([e(0), e(24 * 3), e(24 * 30)], now: now, calendar: cal)
        XCTAssertEqual(groups.first?.title, "Today")
        XCTAssertEqual(groups.last?.title, "Earlier")
    }
}
