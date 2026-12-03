import XCTest
import WebKit
@testable import Lumen

final class ReaderTests: XCTestCase {
    func testDecodeAndClean() throws {
        let json = """
        {"title":"  The   Aurora ","byline":" Ada ","site":"","blocks":[
          {"kind":"heading","text":"The Aurora","level":1},
          {"kind":"paragraph","text":"  Light   in the  sky. "},
          {"kind":"paragraph","text":"  Light   in the  sky. "},
          {"kind":"paragraph","text":""},
          {"kind":"image","text":"","src":"javascript:alert(1)"},
          {"kind":"image","text":"Green","src":"https://example.com/a.jpg"},
          {"kind":"code","text":"\\nlet x = 1\\n"}
        ]}
        """
        let a = try XCTUnwrap(ReaderArticle.decode(json))
        XCTAssertEqual(a.title, "The Aurora")
        XCTAssertEqual(a.byline, "Ada")
        XCTAssertNil(a.site)
        XCTAssertEqual(a.blocks.map(\.kind), [.paragraph, .image, .code])
        XCTAssertEqual(a.blocks[0].text, "Light in the sky.")
        XCTAssertEqual(a.blocks[2].text, "let x = 1")
        XCTAssertEqual(a.blocks.map(\.id), [0, 1, 2])
    }

    func testReadingTimeAndReadable() {
        let para = String(repeating: "word ", count: 230)
        let a = ReaderArticle(title: "T", byline: nil, site: nil, blocks: [
            ReaderBlock(kind: .paragraph, text: para), ReaderBlock(kind: .paragraph, text: para),
        ])
        XCTAssertEqual(a.readingMinutes, 2)
        XCTAssertTrue(a.isReadable)
        let short = ReaderArticle(title: "T", byline: nil, site: nil, blocks: [ReaderBlock(kind: .paragraph, text: "Hi")])
        XCTAssertFalse(short.isReadable)
        XCTAssertEqual(short.readingMinutes, 1)
    }

    func testReferenceMarkersAreStripped() {
        XCTAssertEqual(ReaderArticle.stripMarkers("Light in the sky.[5] Seen by atoms [12] too[a].[citation needed]"),
                       "Light in the sky. Seen by atoms too.")
        XCTAssertEqual(ReaderArticle.stripMarkers("Keep [x2] and [ab]"), "Keep [x2] and [ab]")
    }

    func testDecodeRejectsGarbage() {
        XCTAssertNil(ReaderArticle.decode("{}"))
        XCTAssertNil(ReaderArticle.decode("nope"))
    }

    /// Runs the real extraction script in a WKWebView on a page with an article and noise around it.
    @MainActor
    func testExtractionScriptInWebView() async throws {
        let p = "Auroras are natural light displays in the sky, seen mostly in high-latitude regions, around the Arctic and Antarctic, caused by the solar wind."
        let html = """
        <html><head><title>Aurora - Test</title><meta property="og:site_name" content="Test Wiki"></head><body>
        <nav class="menu"><a href="/">Home</a> <a href="/a">A</a> <a href="/b">B</a></nav>
        <div class="sidebar"><p>Subscribe to our newsletter for more, today, now, please, thanks, really.</p></div>
        <article><h1>Aurora</h1>
          <p>\(p)</p><h2>Causes</h2><p>\(p) More text, with commas, here.</p>
          <blockquote>A quote about light.</blockquote>
          <ul><li>Green</li><li>Red</li></ul>
          <p>\(p) And the last paragraph, too.</p>
        </article>
        <footer><p>Copyright footer text that should not be in the article at all, ever, no.</p></footer>
        </body></html>
        """
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 400, height: 800))
        let window = UIWindow(frame: web.frame)
        window.addSubview(web)
        let loaded = expectation(description: "loaded")
        let delegate = LoadDelegate { loaded.fulfill() }
        web.navigationDelegate = delegate
        web.loadHTMLString(html, baseURL: URL(string: "https://test.example.com/aurora"))
        await fulfillment(of: [loaded], timeout: 30)

        let extracted = await ReaderScript.extract(from: web)
        let a = try XCTUnwrap(extracted)
        XCTAssertEqual(a.title, "Aurora")
        XCTAssertEqual(a.site, "Test Wiki")
        XCTAssertTrue(a.isReadable)
        XCTAssertEqual(a.blocks.filter { $0.kind == .paragraph }.count, 3)
        XCTAssertTrue(a.blocks.contains { $0.kind == .heading && $0.text == "Causes" })
        XCTAssertTrue(a.blocks.contains { $0.kind == .quote })
        XCTAssertEqual(a.blocks.filter { $0.kind == .item }.map(\.text), ["Green", "Red"])
        XCTAssertFalse(a.plainText.contains("newsletter"))
        XCTAssertFalse(a.plainText.contains("Copyright"))
        withExtendedLifetime(delegate) {}
    }
}

final class LoadDelegate: NSObject, WKNavigationDelegate {
    let done: () -> Void
    init(_ done: @escaping () -> Void) { self.done = done }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { done() }
}
