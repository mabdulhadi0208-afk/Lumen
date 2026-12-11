import SwiftUI

@main
struct LumenApp: App {
    @StateObject private var settings: SettingsStore
    @StateObject private var library: LibraryStore
    @StateObject private var browser: BrowserStore
    @StateObject private var chrome = ChromeState()
    @Environment(\.scenePhase) private var scenePhase
    /// The Wisp icon colour. The accent everywhere follows it, live.
    @AppStorage(WispIcon.defaultsKey) private var appIcon: String = WispIcon.standard.rawValue

    init() {
        let s = SettingsStore()
        let l = LibraryStore()
        _settings = StateObject(wrappedValue: s)
        _library = StateObject(wrappedValue: l)
        _browser = StateObject(wrappedValue: BrowserStore(library: l, settings: s))
        // Tips: finish every transaction, also ones that complete while Lumen is closed (Ask to Buy).
        TipJar.shared.listenForTransactions()
        // Lumen AI stays free for good for anyone who already has a key (1.1) or uses it.
        AIEntitlement.shared.check { Keychain.read() != nil }
    }

    var body: some Scene {
        WindowGroup {
            BrowserView()
                .environmentObject(settings)
                .environmentObject(library)
                .environmentObject(browser)
                .environmentObject(chrome)
                .environmentObject(DownloadManager.shared)
                .environmentObject(ContentBlocker.shared)
                .preferredColorScheme(chrome.onStartPage ? .dark : settings.appearance.colorScheme)
                .tint(Maison.accent)
                .environment(\.wispIcon, WispIcon(rawValue: appIcon) ?? WispIcon.standard)
                // Links from other apps once Lumen is the default browser: each opens in a new tab.
                .onOpenURL { url in
                    guard let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return }
                    chrome.sheet = nil
                    browser.newTab(url: url, isPrivate: false)
                }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, !AIEntitlement.shared.legacyFree {
                AIEntitlement.shared.check { Keychain.read() != nil }
            }
            if phase == .background {
                browser.save()
                library.flush()
            }
        }
        .commands { LumenCommands(browser: browser, chrome: chrome) }
    }
}

/// Keyboard shortcuts on iPad (hold Command to see them).
struct LumenCommands: Commands {
    @ObservedObject var browser: BrowserStore
    @ObservedObject var chrome: ChromeState

    var body: some Commands {
        CommandGroup(replacing: .newItem) {
            Button("New Tab") { chrome.openNewTab(browser, isPrivate: false) }
                .keyboardShortcut("t", modifiers: .command)
            Button("New Private Tab") { chrome.openNewTab(browser, isPrivate: true) }
                .keyboardShortcut("n", modifiers: [.command, .shift])
            Button("Close Tab") {
                if let t = browser.current { browser.close(t); Haptics.tap() }
            }
            .keyboardShortcut("w", modifiers: .command)
        }
        CommandMenu("Browse") {
            Button("Open Location") { chrome.focusAddress() }
                .keyboardShortcut("l", modifiers: .command)
            Button("Command Bar") { chrome.present(.command) }
                .keyboardShortcut("k", modifiers: .command)
            Button("Find in Page") { browser.current?.showFind() }
                .keyboardShortcut("f", modifiers: .command)
            Divider()
            Button("Reload") { browser.current?.reload() }
                .keyboardShortcut("r", modifiers: .command)
            Button("Back") { browser.current?.webView.goBack() }
                .keyboardShortcut("[", modifiers: .command)
            Button("Forward") { browser.current?.webView.goForward() }
                .keyboardShortcut("]", modifiers: .command)
            Divider()
            Button("Reader") { chrome.present(.reader) }
                .keyboardShortcut("r", modifiers: [.command, .shift])
            Button("Add Bookmark") {
                if let t = browser.current, let u = t.url { browser.library.toggleBookmark(url: u, title: t.title) }
            }
            .keyboardShortcut("d", modifiers: .command)
            Button("Show Tabs") { chrome.present(.tabs) }
                .keyboardShortcut("\\", modifiers: [.command, .shift])
            Button("Bookmarks and History") { chrome.present(.library) }
                .keyboardShortcut("y", modifiers: .command)
            Button("Next Tab") { browser.step(1) }
                .keyboardShortcut("]", modifiers: [.command, .shift])
            Button("Previous Tab") { browser.step(-1) }
                .keyboardShortcut("[", modifiers: [.command, .shift])
        }
        CommandGroup(replacing: .appSettings) {
            Button("Settings") { chrome.present(.settings) }
                .keyboardShortcut(",", modifiers: .command)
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
    private let d = UserDefaults.standard

    @Published var engine: SearchEngine { didSet { d.set(engine.rawValue, forKey: "engine") } }
    @Published var appearance: Appearance { didSet { d.set(appearance.rawValue, forKey: "appearance") } }
    @Published var contentBlocking: Bool { didSet { d.set(contentBlocking, forKey: "contentBlocking") } }
    @Published var searchSuggestions: Bool { didSet { d.set(searchSuggestions, forKey: "searchSuggestions") } }
    @Published var readerSize: Double { didSet { d.set(readerSize, forKey: "readerSize") } }
    @Published var aiEnabled: Bool { didSet { d.set(aiEnabled, forKey: "aiEnabled") } }
    @Published var startLayout: StartLayout { didSet { d.set(startLayout.rawValue, forKey: "startLayout") } }
    @Published var wallpaper: Wallpaper { didSet { d.set(wallpaper.rawValue, forKey: "wallpaper") } }
    @Published var defaultPromptDone: Bool { didSet { d.set(defaultPromptDone, forKey: "defaultPromptDone") } }
    /// The Wisp icon colour (Settings, App Icon). The start page follows it.
    @Published var appIcon: WispIcon { didSet { d.set(appIcon.rawValue, forKey: WispIcon.defaultsKey) } }

    init() {
        engine = SearchEngine(rawValue: d.string(forKey: "engine") ?? "") ?? .google
        appearance = Appearance(rawValue: d.string(forKey: "appearance") ?? "") ?? .system
        contentBlocking = d.object(forKey: "contentBlocking") as? Bool ?? true
        searchSuggestions = d.object(forKey: "searchSuggestions") as? Bool ?? true
        let size = d.double(forKey: "readerSize")
        readerSize = size == 0 ? 20 : min(max(size, 15), 30)
        aiEnabled = d.object(forKey: "aiEnabled") as? Bool ?? true
        startLayout = StartLayout(rawValue: d.string(forKey: "startLayout") ?? "") ?? .cards
        // A photo someone picked themselves stays; everyone else gets the icon's colours.
        wallpaper = Wallpaper(rawValue: d.string(forKey: "wallpaper") ?? "") ?? .colour
        defaultPromptDone = d.bool(forKey: "defaultPromptDone")
        appIcon = WispIcon(rawValue: d.string(forKey: WispIcon.defaultsKey) ?? "") ?? WispIcon.standard
    }
}
