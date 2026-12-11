import XCTest
import UIKit
@testable import Lumen

final class StartPageTests: XCTestCase {
    func testLayoutsAndPreviews() {
        XCTAssertEqual(StartLayout.featured, [.cards, .smoked, .bento])
        XCTAssertEqual(Set(StartLayout.featured + StartLayout.more), Set(StartLayout.allCases))
        for l in StartLayout.allCases {
            XCTAssertEqual(StartLayout(rawValue: l.rawValue), l)
            XCTAssertNotNil(UIImage(named: l.preview), "missing preview for \(l.rawValue)")
            XCTAssertFalse(l.detail.isEmpty)
        }
        for w in Wallpaper.allCases where w.image != nil {
            XCTAssertNotNil(UIImage(named: w.image!), "missing wallpaper \(w.rawValue)")
        }
        XCTAssertNotNil(UIImage(named: "LumenMark"))
    }

    func testWispIconsPreviewsAndPalettes() {
        XCTAssertEqual(WispIcon.allCases.count, 12)
        XCTAssertEqual(WispIcon.standard, .violet)
        XCTAssertNil(WispIcon.violet.alternateIconName)
        XCTAssertEqual(WispIcon.sunset.alternateIconName, "AppIcon-Sunset")
        XCTAssertEqual(Set(WispIcon.allCases.compactMap(\.alternateIconName)).count, 11)
        for icon in WispIcon.allCases {
            XCTAssertEqual(WispIcon(rawValue: icon.rawValue), icon)
            XCTAssertEqual(WispIcon.matching(alternateIconName: icon.alternateIconName), icon)
            XCTAssertNotNil(UIImage(named: icon.preview), "missing preview for \(icon.rawValue)")
            let p = icon.palette
            XCTAssertEqual(p.light.count, 3)
            XCTAssertEqual(p.dark.count, 3)
            XCTAssertEqual(p.lightTile.count, 2)
            XCTAssertEqual(p.darkTile.count, 2)
        }
        XCTAssertNil(Wallpaper.colour.image)
    }

    func testDefaultBrowserPromptStaysHiddenUntilEntitled() {
        // The build ships without Apple's browser entitlement, so no default browser prompt may show.
        XCTAssertFalse(DefaultBrowser.ready)
    }

    func testFaviconLinkParsing() {
        let html = """
        <html><head>
        <link rel="icon" href="/favicon-32.png" sizes="32x32">
        <LINK REL='apple-touch-icon' sizes='180x180' href='/touch.png?v=2&amp;x=1'>
        <link rel="mask-icon" href="/mask.svg">
        </head></html>
        """
        let links = FaviconStore.links(in: html)
        XCTAssertEqual(links.count, 3)
        XCTAssertEqual(links[1]["rel"], "apple-touch-icon")
        XCTAssertEqual(links[1]["href"], "/touch.png?v=2&x=1")
        XCTAssertEqual(links[0]["sizes"], "32x32")
        XCTAssertEqual(FaviconStore.key(URL(string: "https://www.Example.com/a")!), "example.com")
    }

    func testGeneralQuestionPromptHasNoPage() {
        let p = LumenAI.prompt(title: "New Tab", url: "", pageText: "", history: [], question: "Hi")
        XCTAssertFalse(p.contains("<page"))
        XCTAssertTrue(p.hasSuffix("Hi"))
        let q = LumenAI.prompt(title: "A", url: "https://a.example", pageText: "text", history: [], question: "Q")
        XCTAssertTrue(q.contains("<page title=\"A\""))
    }

    func testGreeting() {
        var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 10
        c.hour = 9; XCTAssertEqual(StartPageView.greeting(Calendar.current.date(from: c)!), "Good morning")
        c.hour = 20; XCTAssertEqual(StartPageView.greeting(Calendar.current.date(from: c)!), "Good evening")
    }
}
