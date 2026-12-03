import XCTest
@testable import Lumen

final class URLInputTests: XCTestCase {
    func testFullURLStaysAsIs() {
        XCTAssertEqual(URLInput.resolve("https://example.com/a?b=1", engine: .google)?.absoluteString,
                       "https://example.com/a?b=1")
    }

    func testBareDomainGetsHTTPS() {
        XCTAssertEqual(URLInput.resolve("getlumen.info", engine: .google)?.absoluteString, "https://getlumen.info")
        XCTAssertEqual(URLInput.resolve("  apple.com/iphone ", engine: .google)?.absoluteString, "https://apple.com/iphone")
    }

    func testLocalAddressesUseHTTP() {
        XCTAssertEqual(URLInput.resolve("localhost:3000", engine: .google)?.absoluteString, "http://localhost:3000")
        XCTAssertEqual(URLInput.resolve("192.168.1.1", engine: .google)?.absoluteString, "http://192.168.1.1")
    }

    func testWordsBecomeASearch() {
        XCTAssertEqual(URLInput.resolve("best pasta recipe", engine: .duckduckgo)?.absoluteString,
                       "https://duckduckgo.com/?q=best%20pasta%20recipe")
        XCTAssertEqual(URLInput.resolve("swift", engine: .google)?.absoluteString,
                       "https://www.google.com/search?q=swift")
    }

    func testSearchEscapesSpecialCharacters() {
        XCTAssertEqual(URLInput.resolve("a&b=c", engine: .google)?.absoluteString,
                       "https://www.google.com/search?q=a%26b%3Dc")
    }

    func testNotADomain() {
        XCTAssertNil(URLInput.asAddress("version1.2"))
        XCTAssertNil(URLInput.asAddress("hello"))
        XCTAssertFalse(URLInput.isIPv4("1.2.3.256"))
    }

    func testEmptyIsNil() {
        XCTAssertNil(URLInput.resolve("   ", engine: .google))
    }

    func testDisplayDropsWWW() {
        XCTAssertEqual(URLInput.display(URL(string: "https://www.example.com/x")), "example.com")
        XCTAssertEqual(URLInput.display(nil), "")
    }
}

final class URLInputMoreTests: XCTestCase {
    func testEveryEngineBuildsASearch() {
        for e in SearchEngine.allCases {
            let u = URLInput.resolve("lumen browser", engine: e)
            XCTAssertNotNil(u)
            XCTAssertTrue(u!.absoluteString.hasPrefix(e.base))
            XCTAssertTrue(u!.absoluteString.hasSuffix("lumen%20browser"))
        }
    }

    func testPortsAndPaths() {
        XCTAssertEqual(URLInput.resolve("example.com:8080/a", engine: .google)?.absoluteString, "https://example.com:8080/a")
        XCTAssertEqual(URLInput.resolve("10.0.0.2:8000", engine: .google)?.absoluteString, "http://10.0.0.2:8000")
    }

    func testQuestionsAreSearches() {
        XCTAssertTrue(URLInput.resolve("what is swift.org", engine: .google)!.absoluteString.contains("search?q="))
        XCTAssertNil(URLInput.asAddress("http://"))
    }
}
