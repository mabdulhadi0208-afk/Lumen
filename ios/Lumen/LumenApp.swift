import SwiftUI

@main
struct LumenApp: App {
    @StateObject private var settings = SettingsStore()
    @StateObject private var browser = BrowserStore()

    var body: some Scene {
        WindowGroup {
            BrowserView()
                .environmentObject(settings)
                .environmentObject(browser)
                .preferredColorScheme(settings.appearance.colorScheme)
                .tint(Maison.accent)
        }
    }
}

enum Appearance: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }
    var name: String {
        switch self {
        case .system: return "Automatic"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }
    var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

final class SettingsStore: ObservableObject {
    @Published var engine: SearchEngine {
        didSet { UserDefaults.standard.set(engine.rawValue, forKey: "engine") }
    }
    @Published var appearance: Appearance {
        didSet { UserDefaults.standard.set(appearance.rawValue, forKey: "appearance") }
    }

    init() {
        let d = UserDefaults.standard
        engine = SearchEngine(rawValue: d.string(forKey: "engine") ?? "") ?? .google
        appearance = Appearance(rawValue: d.string(forKey: "appearance") ?? "") ?? .system
    }
}
