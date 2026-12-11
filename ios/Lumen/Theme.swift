import SwiftUI
import UIKit

// MARK: - Wisp colour

/// A colour as plain sRGB components, so the theme can mix colours the way CSS `color-mix(in srgb, ...)` does.
struct WispRGBA: Equatable {
    var r: CGFloat
    var g: CGFloat
    var b: CGFloat
    var a: CGFloat = 1

    init(r: CGFloat, g: CGFloat, b: CGFloat, a: CGFloat = 1) {
        self.r = r; self.g = g; self.b = b; self.a = a
    }

    init(_ hex: UInt32, _ alpha: CGFloat = 1) {
        r = CGFloat((hex >> 16) & 0xFF) / 255
        g = CGFloat((hex >> 8) & 0xFF) / 255
        b = CGFloat(hex & 0xFF) / 255
        a = alpha
    }

    var ui: UIColor { UIColor(red: r, green: g, blue: b, alpha: a) }

    /// `color-mix(in srgb, self p, other)`: `p` (0...1) of this colour, the rest of `other`, with premultiplied alpha.
    func mixed(_ p: CGFloat, with other: WispRGBA) -> WispRGBA {
        let w = min(max(p, 0), 1), q = 1 - w, mine = a
        let alpha = mine * w + other.a * q
        guard alpha > 0 else { return WispRGBA(r: 0, g: 0, b: 0, a: 0) }
        func c(_ x: CGFloat, _ y: CGFloat) -> CGFloat { (x * mine * w + y * other.a * q) / alpha }
        return WispRGBA(r: c(r, other.r), g: c(g, other.g), b: c(b, other.b), a: alpha)
    }
}

extension WispIcon {
    /// The icon's accent: deep enough for white text on it. Buttons, toggles, selection, progress and focus use it.
    var accentHex: UInt32 {
        switch self {
        case .violet: return 0x7C3AED
        case .sunset: return 0xD9402A
        case .teal: return 0x0B84A5
        case .emerald: return 0x047857
        case .rose: return 0xDB2777
        case .gold: return 0xB45309
        case .ocean: return 0x2563EB
        case .candy: return 0xA43FD8
        case .berry: return 0xA21CAF
        case .lime: return 0x3F7D12
        case .glacier: return 0x0E7490
        case .graphite: return 0x3F3F46
        }
    }

    /// A deep ink tinted with this colour: the base under the start page.
    var ink: Color { Color(WispRGBA(accentHex).mixed(0.07, with: WispRGBA(0x0B0A10)).ui) }

    /// The top of the Plain wallpaper: a quiet, dark wash of this colour (it fades down to `ink`).
    var plainTop: Color { Color(WispRGBA(accentHex).mixed(0.24, with: WispRGBA(0x0B0A10)).ui) }

    /// The icon the person chose (Settings, App Icon), read from UserDefaults so any code can ask.
    static var current: WispIcon {
        WispIcon(rawValue: UserDefaults.standard.string(forKey: WispIcon.defaultsKey) ?? "") ?? WispIcon.standard
    }
}

/// Every colour of the Wisp look for one icon colour, light and dark. Built once per colour and cached.
struct WispTokens {
    let background, surface, raised: Color
    let text, muted, faint: Color
    let hairline: Color
    let accent, accentSoft, accentFill, accentDeep: Color
    let privateBar, privateField, ink: Color
    let accentUI: UIColor

    private static var cache: [WispIcon: WispTokens] = [:]

    static func of(_ icon: WispIcon) -> WispTokens {
        if let t = cache[icon] { return t }
        let t = WispTokens(icon)
        cache[icon] = t
        return t
    }

    private static func dynamic(_ light: WispRGBA, _ dark: WispRGBA) -> UIColor {
        let l = light.ui, d = dark.ui
        return UIColor { $0.userInterfaceStyle == .dark ? d : l }
    }

    private init(_ icon: WispIcon) {
        let a = WispRGBA(icon.accentHex)
        let white = WispRGBA(0xFFFFFF)
        let black = WispRGBA(0x000000)
        func dyn(_ l: WispRGBA, _ d: WispRGBA) -> Color { Color(WispTokens.dynamic(l, d)) }

        // Cool neutrals with a breath of the accent.
        background = dyn(a.mixed(0.05, with: WispRGBA(0xF7F7FA)), a.mixed(0.07, with: WispRGBA(0x0B0A10)))
        raised = dyn(a.mixed(0.08, with: WispRGBA(0xEFEFF4)), a.mixed(0.10, with: WispRGBA(0x13121A)))
        surface = dyn(a.mixed(0.02, with: WispRGBA(0xFFFFFF)), a.mixed(0.06, with: WispRGBA(0x111018)))
        text = dyn(WispRGBA(0x15131C), WispRGBA(0xF2F1F7))
        muted = dyn(WispRGBA(0x55526A), WispRGBA(0xAEABC0))
        faint = dyn(WispRGBA(0x6B6880), WispRGBA(0x94919F))
        hairline = dyn(a.mixed(0.14, with: WispRGBA(0x15131C, 0.08)), a.mixed(0.18, with: WispRGBA(0xF2F1F7, 0.08)))

        // The accent itself. In dark mode marks and text use a lifted accent so they read on the dark surfaces;
        // fills that carry white text (accentFill) stay deep in both modes.
        let lifted = a.mixed(0.72, with: white)
        let accentLight = a, accentDark = lifted
        accent = dyn(accentLight, accentDark)
        accentUI = WispTokens.dynamic(accentLight, accentDark)
        var softL = a; softL.a = 0.11
        var softD = lifted; softD.a = 0.18
        accentSoft = dyn(softL, softD)
        accentFill = Color(a.ui)
        // Heroes and covers: a deep version of the accent (a soft light from the top is drawn by WispHero).
        accentDeep = Color(a.mixed(0.62, with: black).ui)

        // Private browsing: a deep ink chrome tinted with the accent, in both modes, so it always reads as different.
        ink = Color(a.mixed(0.07, with: WispRGBA(0x0B0A10)).ui)
        privateBar = dyn(a.mixed(0.14, with: WispRGBA(0x0B0A10)), a.mixed(0.26, with: WispRGBA(0x0B0A10)))
        privateField = dyn(a.mixed(0.20, with: WispRGBA(0x1C1A26)), a.mixed(0.32, with: WispRGBA(0x1A1824)))
    }
}

/// The Wisp design tokens. (The namespace keeps its old name, Maison, so every screen picks the new look up.)
/// Surfaces are cool neutrals with a breath of the accent; the accent follows the app icon the person chose and
/// changes live: each token is read for the current icon whenever a view draws.
enum Maison {
    private static var t: WispTokens { WispTokens.of(WispIcon.current) }

    /// Light text on dark (private) surfaces.
    static let paper = Color(WispRGBA(0xF2F1F7).ui)
    /// A deep ink tinted with the accent, for text and fills on light marks over dark surfaces.
    static var ink: Color { t.ink }

    static var background: Color { t.background }
    /// Cards.
    static var surface: Color { t.surface }
    /// Secondary surfaces (grouped rows, chips, wells).
    static var raised: Color { t.raised }
    static var text: Color { t.text }
    /// Secondary text.
    static var muted: Color { t.muted }
    /// Tertiary text.
    static var faint: Color { t.faint }
    static var hairline: Color { t.hairline }
    /// The icon's accent (lifted a little in dark mode so it reads on dark surfaces).
    static var accent: Color { t.accent }
    static var accentSoft: Color { t.accentSoft }
    /// The deep accent for fills that carry white text: buttons, badges.
    static var accentFill: Color { t.accentFill }
    /// Text and icons on accentFill.
    static let onAccent = Color.white
    /// A deep version of the accent, for heroes and covers.
    static var accentDeep: Color { t.accentDeep }
    static let danger: Color = {
        let light = WispRGBA(0xC0263D).ui, dark = WispRGBA(0xF08A98).ui
        return Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
    }()

    /// Private browsing: a deep ink chrome tinted with the accent, darker and more tinted than the normal chrome.
    static var privateBar: Color { t.privateBar }
    static var privateField: Color { t.privateField }
    static let privateText = paper

    static var accentUI: UIColor { t.accentUI }

    /// Calm and springy. Short response, a hint of bounce, settles fast (ProMotion friendly).
    static let spring = Animation.spring(response: 0.38, dampingFraction: 0.84)
    static let snappy = Animation.snappy(duration: 0.28, extraBounce: 0.04)

    /// Instrument Serif for big titles. Scales with Dynamic Type.
    static func serif(_ size: CGFloat, relativeTo style: Font.TextStyle = .title) -> Font {
        Font.custom("InstrumentSerif-Regular", size: size, relativeTo: style)
    }

    /// Geist for the interface. Scales with Dynamic Type.
    static func ui(_ size: CGFloat, _ weight: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> Font {
        Font.custom("Geist", size: size, relativeTo: style).weight(weight)
    }
}

/// The current icon colour in the environment. LumenApp sets it from the "appIcon" default, so the shared pieces
/// below (and any view that reads it) draw again with the new accent the moment the icon changes.
private struct WispIconKey: EnvironmentKey {
    static let defaultValue: WispIcon = WispIcon.standard
}

extension EnvironmentValues {
    var wispIcon: WispIcon {
        get { self[WispIconKey.self] }
        set { self[WispIconKey.self] = newValue }
    }
}

/// A hero or cover in the accent: a deep version of it with a soft light falling from the top.
struct WispHero: View {
    @Environment(\.wispIcon) private var icon
    var cornerRadius: CGFloat = 24

    var body: some View {
        // `icon` (the environment) makes this draw again when the colour changes; the colour itself is read
        // from the saved choice, like every other token.
        let _ = icon
        let current = WispIcon.current
        let tokens = WispTokens.of(current)
        let a = WispRGBA(current.accentHex)
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            .fill(tokens.accentDeep)
            .overlay(
                RadialGradient(colors: [Color(a.mixed(0.55, with: WispRGBA(0xFFFFFF)).ui).opacity(0.55), Color.clear],
                               center: UnitPoint(x: 0.5, y: -0.15), startRadius: 0, endRadius: 320)
                    .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            )
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(Color.white.opacity(0.08), lineWidth: 1)
            )
            .accessibilityHidden(true)
    }
}

/// Presses squish a little and spring back.
struct SquishStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed ? 0.93 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(Maison.snappy, value: configuration.isPressed)
    }
}

/// A row that fills softly with the accent while pressed (the "flow" press of desktop Wisp).
struct RowPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .background(configuration.isPressed ? Maison.accentSoft : Color.clear)
            .animation(Maison.snappy, value: configuration.isPressed)
    }
}

/// Light haptics for tab actions.
enum Haptics {
    static func tap() { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
    static func soft() { UIImpactFeedbackGenerator(style: .soft).impactOccurred() }
    static func success() { UINotificationFeedbackGenerator().notificationOccurred(.success) }
    static func select() { UISelectionFeedbackGenerator().selectionChanged() }
}

/// A capsule label, used for "Private" and small states.
struct Chip: View {
    @Environment(\.wispIcon) private var wispIcon
    let text: String
    var icon: String?
    var foreground: Color = Maison.text
    var background: Color = Maison.raised

    var body: some View {
        HStack(spacing: 5) {
            if let icon { Image(systemName: icon).font(.system(size: 10, weight: .semibold)) }
            Text(text).font(Maison.ui(11, .semibold, relativeTo: .caption))
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, 9)
        .padding(.vertical, 4)
        .background(background, in: Capsule())
    }
}

/// The section caption used across Wisp: small, semibold, muted.
struct SectionCaption: View {
    @Environment(\.wispIcon) private var wispIcon
    let text: String
    var body: some View {
        Text(text)
            .font(Maison.ui(13, .semibold, relativeTo: .footnote))
            .foregroundStyle(Maison.muted)
            .accessibilityAddTraits(.isHeader)
    }
}

/// A monogram tile for a site: the first letter in Instrument Serif, white on the icon's accent.
struct Monogram: View {
    @Environment(\.wispIcon) private var wispIcon
    let name: String
    var size: CGFloat = 40

    var letter: String {
        let s = name.trimmingCharacters(in: .whitespaces)
        return s.first.map { String($0).uppercased() } ?? "W"
    }

    var body: some View {
        Text(letter)
            .font(Maison.serif(size * 0.55))
            .foregroundStyle(Maison.onAccent)
            .frame(width: size, height: size)
            .background(Maison.accentFill, in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
            .accessibilityHidden(true)
    }
}
