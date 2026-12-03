import SwiftUI
import UIKit

/// Maison: warm paper and deep ink, hairlines, one emerald accent. No gradients, blur or glow.
enum Maison {
    static let paper = Color(UIColor(red: 0xF6 / 255, green: 0xF3 / 255, blue: 0xED / 255, alpha: 1))
    static let ink = Color(UIColor(red: 0x0D / 255, green: 0x0C / 255, blue: 0x0A / 255, alpha: 1))

    private static func dynamic(_ light: UIColor, _ dark: UIColor) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
    }

    private static func hex(_ v: UInt32, _ a: CGFloat = 1) -> UIColor {
        UIColor(red: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255,
                blue: CGFloat(v & 0xFF) / 255, alpha: a)
    }

    static let background = dynamic(hex(0xF6F3ED), hex(0x0D0C0A))
    static let surface = dynamic(hex(0xFFFDF9), hex(0x1A1815))
    static let raised = dynamic(hex(0xEFEBE3), hex(0x24211D))
    static let text = dynamic(hex(0x0D0C0A), hex(0xF6F3ED))
    static let muted = dynamic(UIColor(white: 0, alpha: 0.55), UIColor(white: 1, alpha: 0.58))
    static let hairline = dynamic(UIColor(white: 0, alpha: 0.1), UIColor(white: 1, alpha: 0.12))
    static let accent = dynamic(hex(0x1F6B52), hex(0x5FAE8F))
    static let accentSoft = dynamic(hex(0x1F6B52, 0.1), hex(0x5FAE8F, 0.16))
    static let danger = dynamic(hex(0xA23B2A), hex(0xE08A78))

    /// Private browsing: an ink chrome in light mode, a deep emerald ink in dark mode, so it always reads as different.
    static let privateBar = dynamic(hex(0x0D0C0A), hex(0x14251E))
    static let privateField = dynamic(hex(0x24211D), hex(0x1D3329))
    static let privateText = paper

    static let accentUI = UIColor { $0.userInterfaceStyle == .dark ? hex(0x5FAE8F) : hex(0x1F6B52) }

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

/// A row that fills softly with the accent while pressed (the "flow" press of desktop Lumen).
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

/// The section caption used across Lumen: small, medium weight, muted.
struct SectionCaption: View {
    let text: String
    var body: some View {
        Text(text)
            .font(Maison.ui(13, .semibold, relativeTo: .footnote))
            .foregroundStyle(Maison.muted)
            .accessibilityAddTraits(.isHeader)
    }
}

/// A monogram tile for a site: the first letter in Instrument Serif on ink (paper in dark).
struct Monogram: View {
    let name: String
    var size: CGFloat = 40

    var letter: String {
        let s = name.trimmingCharacters(in: .whitespaces)
        return s.first.map { String($0).uppercased() } ?? "L"
    }

    var body: some View {
        Text(letter)
            .font(Maison.serif(size * 0.55))
            .foregroundStyle(Maison.background)
            .frame(width: size, height: size)
            .background(Maison.text, in: RoundedRectangle(cornerRadius: size * 0.28, style: .continuous))
            .accessibilityHidden(true)
    }
}
