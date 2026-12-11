import SwiftUI
import XCTest
@testable import Lumen

final class LayoutTests: XCTestCase {
    private func wide(_ w: CGFloat, _ h: CGFloat, _ c: UserInterfaceSizeClass? = .compact) -> Bool {
        LayoutRule.isWide(width: w, height: h, sizeClass: c)
    }

    func testIPadIsAlwaysWide() {
        XCTAssertTrue(wide(1032, 1376, .regular))
        XCTAssertTrue(wide(375, 1000, .regular), "regular size class wins")
    }

    func testIPhonesKeepThePhoneLayout() {
        XCTAssertFalse(wide(402, 874 - 116), "iPhone 17 Pro portrait")
        XCTAssertFalse(wide(440, 956 - 116), "Pro Max portrait")
        XCTAssertFalse(wide(874 - 124, 402 - 21), "iPhone Pro landscape: wide but short")
        XCTAssertFalse(wide(375, 667 - 20), "iPhone SE")
    }

    func testUnfoldedIPhoneDuoIsWide() {
        // Inner screen, about 549 pt wide inside the safe area, with a compact size class.
        XCTAssertTrue(wide(549, 780))
        XCTAssertTrue(wide(549, 780, nil))
    }

    func testFoldedIPhoneDuoKeepsThePhoneLayout() {
        // Outer screen 1398 x 2034 px at 3x: 466 x 678 pt.
        XCTAssertFalse(wide(466, 678 - 100))
    }

    func testThresholds() {
        XCTAssertTrue(wide(LayoutRule.minWideWidth, LayoutRule.minWideHeight))
        XCTAssertFalse(wide(LayoutRule.minWideWidth - 1, 2000))
        XCTAssertFalse(wide(2000, LayoutRule.minWideHeight - 1))
    }
}
