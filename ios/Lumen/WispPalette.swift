import SwiftUI
import UIKit

// MARK: - Icon colours

/// The twelve Wisp app icon colours. Violet is the primary icon (AppIcon); the others are alternate icons
/// named "AppIcon-<Name>" in the asset catalog. The start page takes its colours from the chosen one.
enum WispIcon: String, CaseIterable, Identifiable {
    case sunset, teal, violet, emerald, rose, gold, ocean, candy, berry, lime, glacier, graphite

    var id: String { rawValue }

    /// The colour every new install starts with (the primary app icon).
    static let standard: WispIcon = .violet

    /// The UserDefaults key that keeps the choice.
    static let defaultsKey = "appIcon"

    var name: String {
        switch self {
        case .sunset: return "Sunset"
        case .teal: return "Teal"
        case .violet: return "Violet"
        case .emerald: return "Emerald"
        case .rose: return "Rose"
        case .gold: return "Gold"
        case .ocean: return "Ocean"
        case .candy: return "Candy"
        case .berry: return "Berry"
        case .lime: return "Lime"
        case .glacier: return "Glacier"
        case .graphite: return "Graphite"
        }
    }

    /// The name for UIApplication.setAlternateIconName: nil means the primary icon (Violet).
    var alternateIconName: String? { self == WispIcon.standard ? nil : "AppIcon-" + name }

    /// A small image of the icon (app icon sets cannot be loaded as images).
    var preview: String { "IconPreview-" + rawValue }

    /// The icon that matches what iOS currently shows on the Home Screen, if any.
    static func matching(alternateIconName current: String?) -> WispIcon? {
        WispIcon.allCases.first { $0.alternateIconName == current }
    }

    var palette: WispPalette {
        switch self {
        case .sunset:
            return WispPalette(light: [0xE11D48, 0xFF7A2F, 0xFFD24A], dark: [0xFF4F6D, 0xFF9A4F, 0xFFE27A],
                               lightTile: [0xFFECCC, 0xFFD3DB], darkTile: [0x2E1712, 0x12090D])
        case .teal:
            return WispPalette(light: [0x3B4FE0, 0x1FA3D8, 0x2EE6C8], dark: [0x6F86FF, 0x4CC0F0, 0x6FF2DC],
                               lightTile: [0xD6F7F0, 0xD8E0FF], darkTile: [0x0D2229, 0x0A0E22])
        case .violet:
            return WispPalette(light: [0x3730A3, 0x8B5CF6, 0xD79CFF], dark: [0x7C6CFF, 0xB28BFF, 0xF0D0FF],
                               lightTile: [0xF1DFFF, 0xDCD8FF], darkTile: [0x211633, 0x0E0B1C])
        case .emerald:
            return WispPalette(light: [0x065F46, 0x10B981, 0x5EEAA8], dark: [0x1FBF86, 0x4FE0A8, 0xA6F5CF],
                               lightTile: [0xDBFBEA, 0xCFEEE1], darkTile: [0x0C241A, 0x06120D])
        case .rose:
            return WispPalette(light: [0xBE123C, 0xEC4899, 0xF9A8D4], dark: [0xFF5C8A, 0xFF7AC0, 0xFFC4E4],
                               lightTile: [0xFFE4EE, 0xFFD9F0], darkTile: [0x2E1220, 0x13070E])
        case .gold:
            return WispPalette(light: [0xC2410C, 0xF59E0B, 0xFDE047], dark: [0xFF8A3D, 0xFFC24D, 0xFFF07A],
                               lightTile: [0xFFF6D6, 0xFFE9C2], darkTile: [0x2A1C08, 0x120C04])
        case .ocean:
            return WispPalette(light: [0x1E3A8A, 0x2563EB, 0x38BDF8], dark: [0x5B7CFF, 0x4F8DFF, 0x7FD6FF],
                               lightTile: [0xDDE9FF, 0xD6F0FF], darkTile: [0x0B1730, 0x050A18])
        case .candy:
            return WispPalette(light: [0xEC4899, 0xA855F7, 0x3B82F6], dark: [0xFF6FB5, 0xC084FC, 0x6FA8FF],
                               lightTile: [0xFFE0F2, 0xDFE6FF], darkTile: [0x24112E, 0x0C0816])
        case .berry:
            return WispPalette(light: [0x7E22CE, 0xDB2777, 0xFB923C], dark: [0xA855F7, 0xF0508F, 0xFFB070],
                               lightTile: [0xF6E0FF, 0xFFE2E0], darkTile: [0x26102A, 0x100710])
        case .lime:
            return WispPalette(light: [0x047857, 0x65C32A, 0xFACC15], dark: [0x22C38A, 0x8EE04A, 0xFFE04D],
                               lightTile: [0xE8FBD8, 0xFBF6CF], darkTile: [0x0E2410, 0x060F06])
        case .glacier:
            return WispPalette(light: [0x4338CA, 0x06B6D4, 0xA5F3FC], dark: [0x7A70FF, 0x35D3EE, 0xC8FBFF],
                               lightTile: [0xE2F7FF, 0xE4E4FF], darkTile: [0x0B1C2A, 0x060B16])
        case .graphite:
            return WispPalette(light: [0x18181B, 0x52525B, 0xA1A1AA], dark: [0xA1A1AA, 0xE4E4E7, 0xFFFFFF],
                               lightTile: [0xF4F4F5, 0xE4E4E7], darkTile: [0x1C1C20, 0x0B0B0D])
        }
    }
}

// MARK: - Palette

/// One icon colour family: the W's gradient in light and dark (three stops each) and the icon's tile (two stops).
struct WispPalette {
    let light: [Color]
    let dark: [Color]
    let lightTile: [Color]
    let darkTile: [Color]

    init(light: [UInt32], dark: [UInt32], lightTile: [UInt32], darkTile: [UInt32]) {
        self.light = light.map(WispPalette.color)
        self.dark = dark.map(WispPalette.color)
        self.lightTile = lightTile.map(WispPalette.color)
        self.darkTile = darkTile.map(WispPalette.color)
    }

    static func color(_ v: UInt32) -> Color {
        Color(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }

    /// A bright tint that reads on the dark start page (dots, rings, small marks).
    var glow: Color { dark[2] }

    /// The middle of the W: the colour's own accent.
    var accent: Color { dark[1] }

    /// Whether the start page should draw its light or dark gradient. The start page itself always runs in dark
    /// mode (white text on it), so this reads the chosen appearance, or the system's when it is Automatic.
    static func prefersDark(_ appearance: Appearance) -> Bool {
        switch appearance {
        case .light: return false
        case .dark: return true
        case .system:
            let screen = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.screen }.first
            return (screen?.traitCollection.userInterfaceStyle ?? .dark) != .light
        }
    }
}

// MARK: - Gradient

/// The start page background in the icon's colours: a rich multi-stop gradient with soft, mesh-like blobs and
/// light falling from the top. `vivid` is the hero look (the photo slot); `deep` is a darker wash that keeps white
/// text and the quiet tiles readable on the plain layouts.
struct WispGradient: View {
    enum Style { case vivid, deep }

    let palette: WispPalette
    var dark: Bool = true
    var style: Style = .vivid

    var body: some View {
        GeometryReader { g in
            let s = max(g.size.width, g.size.height)
            ZStack {
                base
                blob(blobColors[0], at: UnitPoint(x: 0.08, y: 0.02), radius: s * 0.72, opacity: blobOpacity[0])
                blob(blobColors[1], at: UnitPoint(x: 0.98, y: 0.38), radius: s * 0.62, opacity: blobOpacity[1])
                blob(blobColors[2], at: UnitPoint(x: 0.12, y: 0.92), radius: s * 0.66, opacity: blobOpacity[2])
                // Light from the top.
                blob(topLight, at: UnitPoint(x: 0.5, y: -0.08), radius: s * 0.55, opacity: topLightOpacity)
            }
            .frame(width: g.size.width, height: g.size.height)
        }
        .drawingGroup()
        .accessibilityHidden(true)
    }

    private var stops: [Color] { dark || style == .deep ? palette.dark : palette.light }

    @ViewBuilder
    private var base: some View {
        switch style {
        case .vivid:
            if dark {
                LinearGradient(colors: [palette.darkTile[0], palette.dark[0].opacity(0.85), palette.darkTile[1]],
                               startPoint: .top, endPoint: .bottom)
            } else {
                LinearGradient(colors: [palette.light[2], palette.light[1], palette.light[0]],
                               startPoint: .top, endPoint: .bottom)
            }
        case .deep:
            LinearGradient(colors: [palette.darkTile[0], palette.darkTile[1], Color(red: 0.03, green: 0.03, blue: 0.035)],
                           startPoint: .top, endPoint: .bottom)
        }
    }

    private var blobColors: [Color] {
        let c = stops
        return dark || style == .deep ? [c[1], c[0], c[2]] : [c[2], c[1], c[0]]
    }

    private var blobOpacity: [Double] {
        switch style {
        case .vivid: return dark ? [0.75, 0.6, 0.45] : [0.95, 0.85, 0.9]
        case .deep: return [0.34, 0.24, 0.16]
        }
    }

    private var topLight: Color { dark || style == .deep ? stops[2] : .white }

    private var topLightOpacity: Double {
        switch style {
        case .vivid: return dark ? 0.32 : 0.42
        case .deep: return 0.12
        }
    }

    private func blob(_ color: Color, at center: UnitPoint, radius: CGFloat, opacity: Double) -> some View {
        RadialGradient(colors: [color.opacity(opacity), color.opacity(opacity * 0.45), color.opacity(0)],
                       center: center, startRadius: 0, endRadius: max(radius, 1))
    }
}
