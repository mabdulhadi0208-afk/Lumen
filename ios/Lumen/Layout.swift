import SwiftUI

/// Phone layout (address bar at the bottom) or wide layout (top bar and tab strip, as on iPad).
///
/// The size class alone is not enough: the unfolded iPhone Duo is about 549 pt wide but still reports a compact
/// horizontal size class. So Lumen also goes wide when the window has room for it in both directions. An iPhone in
/// landscape (wide but only about 400 pt tall) and the Duo's folded outer screen (under 500 pt wide) keep the
/// phone layout.
enum LayoutRule {
    static let minWideWidth: CGFloat = 500
    static let minWideHeight: CGFloat = 600

    static func isWide(width: CGFloat, height: CGFloat, sizeClass: UserInterfaceSizeClass?) -> Bool {
        if sizeClass == .regular { return true }
        return width >= minWideWidth && height >= minWideHeight
    }
}

private struct WideLayoutKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// True when Lumen uses the wide (iPad style) layout. Set by BrowserView from the window's size.
    var wideLayout: Bool {
        get { self[WideLayoutKey.self] }
        set { self[WideLayoutKey.self] = newValue }
    }
}
