import SwiftUI
import UIKit

enum Maison {
    static let paper = Color(UIColor(red: 0xF6 / 255, green: 0xF3 / 255, blue: 0xED / 255, alpha: 1))
    static let ink = Color(UIColor(red: 0x0D / 255, green: 0x0C / 255, blue: 0x0A / 255, alpha: 1))

    static let background = Color(UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(red: 0x0D / 255, green: 0x0C / 255, blue: 0x0A / 255, alpha: 1)
            : UIColor(red: 0xF6 / 255, green: 0xF3 / 255, blue: 0xED / 255, alpha: 1)
    })
    static let surface = Color(UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(red: 0x1A / 255, green: 0x18 / 255, blue: 0x15 / 255, alpha: 1)
            : UIColor(red: 0xFF / 255, green: 0xFD / 255, blue: 0xF9 / 255, alpha: 1)
    })
    static let text = Color(UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(red: 0xF6 / 255, green: 0xF3 / 255, blue: 0xED / 255, alpha: 1)
            : UIColor(red: 0x0D / 255, green: 0x0C / 255, blue: 0x0A / 255, alpha: 1)
    })
    static let muted = Color(UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(white: 1, alpha: 0.55)
            : UIColor(white: 0, alpha: 0.5)
    })
    static let hairline = Color(UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(white: 1, alpha: 0.12)
            : UIColor(white: 0, alpha: 0.1)
    })
    static let accent = Color(UIColor { t in
        t.userInterfaceStyle == .dark
            ? UIColor(red: 0x5F / 255, green: 0xAE / 255, blue: 0x8F / 255, alpha: 1)
            : UIColor(red: 0x1F / 255, green: 0x6B / 255, blue: 0x52 / 255, alpha: 1)
    })

    static let spring = Animation.spring(response: 0.42, dampingFraction: 0.82)

    static func serif(_ size: CGFloat) -> Font {
        Font.custom("InstrumentSerif-Regular", size: size)
    }

    static func ui(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        Font.custom("Geist", size: size).weight(weight)
    }
}

/// Presses squish a little and spring back.
struct SquishStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(Maison.spring, value: configuration.isPressed)
    }
}
