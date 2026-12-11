import SwiftUI
import WebKit

/// What the chrome is showing on top of the page.
final class ChromeState: ObservableObject {
    enum Sheet: String, Identifiable {
        case tabs, settings, library, command, reader, ai, tips
        var id: String { rawValue }
    }

    @Published var sheet: Sheet?
    @Published var libraryPane: LibraryView.Pane = .bookmarks
    @Published var focusTick = 0
    @Published var toast: String?
    /// True while a normal (not private) New Tab is on screen: the start page is always dark.
    @Published var onStartPage = false
    var pendingFocus = false

    func present(_ s: Sheet) {
        if sheet == s { return }
        if sheet != nil {
            sheet = nil
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self.sheet = s }
        } else {
            sheet = s
        }
    }

    func showLibrary(_ pane: LibraryView.Pane) {
        libraryPane = pane
        present(.library)
    }

    func focusAddress() { sheet = nil; focusTick += 1 }

    func openNewTab(_ browser: BrowserStore, isPrivate: Bool) {
        sheet = nil
        pendingFocus = true
        withAnimation(Maison.spring) { _ = browser.newTab(isPrivate: isPrivate) }
        Haptics.tap()
    }

    func showToast(_ text: String) {
        withAnimation(Maison.spring) { toast = text }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.4) { [weak self] in
            if self?.toast == text { withAnimation(Maison.spring) { self?.toast = nil } }
        }
    }
}

struct BrowserView: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var settings: SettingsStore
    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var chrome: ChromeState
    @EnvironmentObject var downloads: DownloadManager
    @EnvironmentObject var blocker: ContentBlocker
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var area: CGSize = .zero

    /// iPad, and any window with room for it (the unfolded iPhone Duo): top bar and tab strip. Follows the window
    /// live; the tab screen keeps its identity, so nothing typed or loaded is lost when it switches.
    private var wide: Bool {
        area == .zero ? sizeClass == .regular
            : LayoutRule.isWide(width: area.width, height: area.height, sizeClass: sizeClass)
    }

    var body: some View {
        ZStack(alignment: .top) {
            (browser.isPrivateMode ? Maison.privateBar : Maison.background).ignoresSafeArea()
            if let tab = browser.current {
                TabScreen(tab: tab, topBar: wide)
                    .id(tab.id)
                    .transition(.opacity)
            }
            if let toast = chrome.toast {
                Text(toast)
                    .font(Maison.ui(14, .medium))
                    .foregroundStyle(Maison.background)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(Maison.text, in: Capsule())
                    .padding(.top, wide ? 110 : 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .accessibilityAddTraits(.updatesFrequently)
            }
        }
        .animation(Maison.spring, value: browser.selectedID)
        .animation(Maison.spring, value: wide)
        .environment(\.wideLayout, wide)
        .background(
            // The window's usable size (inside the safe area, so the Duo's camera strip is not counted).
            GeometryReader { g in
                Color.clear
                    .onAppear { area = g.size }
                    .onChange(of: g.size) { _, s in area = s }
            }
            // The keyboard must not flip the layout while typing.
            .ignoresSafeArea(.keyboard)
        )
        .sheet(item: sheetBinding) { sheet in
            styled(sheetView(sheet))
                .modifier(LargeSheet(enabled: sheet != .command))
        }
        .fullScreenCover(item: coverBinding) { sheet in
            styled(sheetView(sheet))
        }
        .onReceive(downloads.$lastStarted.compactMap { $0 }) { item in
            chrome.showToast("Downloading \(item.filename)")
        }
        .onAppear(perform: openScreenshotScene)
    }

    /// Reader opens full screen; everything else is a sheet.
    private var sheetBinding: Binding<ChromeState.Sheet?> {
        Binding(get: { chrome.sheet == .reader ? nil : chrome.sheet },
                set: { if chrome.sheet != .reader { chrome.sheet = $0 } })
    }

    private var coverBinding: Binding<ChromeState.Sheet?> {
        Binding(get: { chrome.sheet == .reader ? .reader : nil },
                set: { if chrome.sheet == .reader { chrome.sheet = $0 } })
    }

    private func styled<V: View>(_ v: V) -> some View {
        v.environmentObject(settings)
            .environmentObject(browser)
            .environmentObject(library)
            .environmentObject(chrome)
            .environmentObject(downloads)
            .environmentObject(blocker)
            .preferredColorScheme(settings.appearance.colorScheme)
            .tint(Maison.accent)
            .environment(\.wideLayout, wide)
    }

    @ViewBuilder
    private func sheetView(_ sheet: ChromeState.Sheet) -> some View {
        switch sheet {
        case .tabs: TabGridView()
        case .settings: SettingsView()
        case .library: LibraryView(pane: chrome.libraryPane)
        case .command: CommandBarView()
        case .reader:
            if let tab = browser.current { ReaderView(tab: tab) }
        case .ai:
            if let tab = browser.current { AIView(tab: tab) }
        case .tips: TipJarView()
        }
    }

    /// App Store screenshots (.github/workflows/ios-shots.yml) launch with `-LumenShot <scene>` to open that screen.
    /// Nothing else uses it.
    private func openScreenshotScene() {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-LumenShot"), i + 1 < args.count else { return }
        let scene = args[i + 1]
        if ["library", "command", "newtab"].contains(scene) { ScreenshotSeed.seed(library) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 7) {
            switch scene {
            case "tabs":
                // Show each tab once so every card has a picture, then come back to the first.
                let all = browser.tabs
                for (n, t) in all.enumerated() {
                    DispatchQueue.main.asyncAfter(deadline: .now() + Double(n) * 1.6) { browser.select(t) }
                }
                let back = Double(all.count) * 1.6
                DispatchQueue.main.asyncAfter(deadline: .now() + back) {
                    if let first = all.first { browser.select(first) }
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + back + 1.2) {
                    browser.current?.takeSnapshot()
                    chrome.present(.tabs)
                }
            case "settings": chrome.present(.settings)
            case "reader": chrome.present(.reader)
            case "library": chrome.showLibrary(.bookmarks)
            case "command": chrome.present(.command)
            case "tips": chrome.present(.tips)
            case "private":
                let t = browser.newTab(isPrivate: true)
                if let u = args.drop(while: { $0 != "-LumenShotURL" }).dropFirst().first, let url = URL(string: u) {
                    t.load(url)
                }
            default: break
            }
        }
    }
}

/// On iPad, sheets open page sized (iOS 18 and later) instead of the small form sheet.
struct LargeSheet: ViewModifier {
    let enabled: Bool
    func body(content: Content) -> some View {
        if enabled, #available(iOS 18.0, *) {
            content.presentationSizing(.page)
        } else {
            content
        }
    }
}

/// Sample bookmarks and history for the App Store screenshots only.
enum ScreenshotSeed {
    static func seed(_ library: LibraryStore) {
        guard library.bookmarks.isEmpty else { return }
        let sites: [(String, String)] = [
            ("Aurora - Wikipedia", "https://en.wikipedia.org/wiki/Aurora"),
            ("Hacker News", "https://news.ycombinator.com/"),
            ("Wisp", "https://wisp.getlumen.info/"),
            ("Smithsonian", "https://www.si.edu/"),
            ("The Met Collection", "https://www.metmuseum.org/art/collection"),
            ("BBC Weather", "https://www.bbc.com/weather"),
        ]
        for (t, u) in sites.reversed() { library.addBookmark(url: URL(string: u)!, title: t) }
        let visits: [(String, String, Double)] = [
            ("Northern lights forecast", "https://www.swpc.noaa.gov/products/aurora-30-minute-forecast", 0.2),
            ("Instrument Serif - Google Fonts", "https://fonts.google.com/specimen/Instrument+Serif", 1.5),
            ("Smithsonian", "https://www.si.edu/", 3),
            ("Aurora - Wikipedia", "https://en.wikipedia.org/wiki/Aurora", 5),
            ("Hacker News", "https://news.ycombinator.com/", 26),
            ("Wisp", "https://wisp.getlumen.info/", 30),
        ]
        for (t, u, h) in visits.reversed() {
            library.recordVisit(url: URL(string: u)!, title: t, at: Date().addingTimeInterval(-h * 3600))
        }
    }
}

/// One tab's screen: the page (or New Tab) plus the chrome, at the bottom on iPhone and the top on iPad.
struct TabScreen: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var settings: SettingsStore
    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var chrome: ChromeState
    @EnvironmentObject var blocker: ContentBlocker
    @ObservedObject var tab: BrowserTab
    let topBar: Bool

    @State private var text = ""
    @State private var original = ""
    @State private var swipe: CGFloat = 0
    @State private var engineSuggestions: [String] = []
    @FocusState private var editing: Bool

    private var priv: Bool { tab.isPrivate }
    private var barBG: Color { priv ? Maison.privateBar : Maison.background }
    private var fieldBG: Color { priv ? Maison.privateField : Maison.surface }
    private var fg: Color { priv ? Maison.privateText : Maison.text }
    private var dim: Color { priv ? Maison.paper.opacity(0.6) : Maison.muted }
    private var line: Color { priv ? Color.white.opacity(0.12) : Maison.hairline }
    private var typed: Bool { editing && text != original && !text.trimmingCharacters(in: .whitespaces).isEmpty }
    @Environment(\.colorScheme) private var scheme
    /// The start page: its backdrop runs under the chrome, which floats on it as dark glass.
    private var onStart: Bool { tab.isNewTab && !priv }

    var body: some View {
        VStack(spacing: 0) {
            if topBar {
                topChrome
            }
            ZStack {
                WebContainer(tab: tab)
                    .opacity(tab.isNewTab ? 0 : 1)
                if tab.isNewTab {
                    if priv {
                        NewTabView(isPrivate: true) { go($0) }
                            .transition(.opacity)
                    } else {
                        StartPageView { go($0) }
                            .transition(.opacity)
                    }
                }
                if let err = tab.loadError, !tab.isNewTab {
                    ErrorPanel(message: err, host: URLInput.display(tab.url)) { tab.reload() }
                        .transition(.opacity)
                }
                if typed {
                    SuggestionList(suggestions: suggestions, query: text, dark: priv) { s in go(s.input) }
                        .transition(.opacity)
                }
            }
            .animation(Maison.snappy, value: typed)
            if !topBar { bottomChrome }
        }
        .background {
            if onStart { StartBackdrop(layout: settings.startLayout, wallpaper: settings.wallpaper, icon: settings.appIcon, appearance: settings.appearance) }
            else { barBG.ignoresSafeArea() }
        }
        .environment(\.colorScheme, onStart ? .dark : scheme)
        .onAppear {
            chrome.onStartPage = onStart
            tab.activate()
            if chrome.pendingFocus {
                chrome.pendingFocus = false
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { editing = true }
            }
        }
        .onChange(of: chrome.focusTick) { _, _ in editing = true }
        .onChange(of: onStart) { _, on in chrome.onStartPage = on }
        .task(id: text) { await fetchEngineSuggestions() }
    }

    private var suggestions: [Suggestion] {
        SuggestionRanker.rank(query: text, bookmarks: library.bookmarks, history: library.history,
                              engineSuggestions: settings.searchSuggestions ? engineSuggestions : [],
                              engine: settings.engine)
    }

    private func fetchEngineSuggestions() async {
        let q = text.trimmingCharacters(in: .whitespaces)
        guard typed, settings.searchSuggestions, q.count >= 2, URLInput.asAddress(q) == nil else {
            if !engineSuggestions.isEmpty { engineSuggestions = [] }
            return
        }
        try? await Task.sleep(nanoseconds: 180_000_000)
        if Task.isCancelled { return }
        let found = await settings.engine.fetchSuggestions(q)
        if !Task.isCancelled { engineSuggestions = found }
    }

    // MARK: Chrome

    private var progressLine: some View {
        GeometryReader { g in
            Rectangle()
                .fill(Maison.accent)
                .frame(width: g.size.width * max(0.04, tab.progress))
                .animation(Maison.snappy, value: tab.progress)
        }
        .frame(height: 2)
        .opacity(tab.isLoading ? 1 : 0)
        .animation(.easeOut(duration: 0.25), value: tab.isLoading)
        .accessibilityHidden(true)
    }

    private var topChrome: some View {
        VStack(spacing: 0) {
            HStack(spacing: 16) {
                navButtons
                barButton("arrow.clockwise", "Reload", enabled: !tab.isNewTab) { tab.reload() }
                Spacer(minLength: 8)
                addressField
                    .frame(maxWidth: 680)
                Spacer(minLength: 8)
                shareButton
                bookmarkButton
                barButton("plus", "New tab") { chrome.openNewTab(browser, isPrivate: priv) }
                tabsButton
                menuButton
            }
            .padding(.horizontal, 18)
            .padding(.top, 8)
            .padding(.bottom, 8)
            TabStrip(isPrivate: priv)
            progressLine
            line.frame(height: 1).opacity(onStart ? 0 : 1)
        }
        .background(onStart ? Color.clear : barBG)
    }

    /// iPhone: the address bar and a toolbar capsule, floating. Dark glass on the start page, Maison surfaces on pages.
    private var bottomChrome: some View {
        VStack(spacing: 8) {
            progressLine
            HStack(spacing: 12) {
                addressField
                    .offset(x: swipe)
                    .gesture(swipeGesture)
                if editing {
                    Button("Cancel") { editing = false }
                        .font(Maison.ui(15, .medium))
                        .foregroundStyle(priv || onStart ? Maison.paper : Maison.accent)
                        .transition(.move(edge: .trailing).combined(with: .opacity))
                }
            }
            if !editing {
                HStack {
                    barButton("chevron.left", "Back", enabled: tab.canGoBack) { tab.webView.goBack() }
                    Spacer()
                    barButton("chevron.right", "Forward", enabled: tab.canGoForward) { tab.webView.goForward() }
                    Spacer()
                    shareButton
                    Spacer()
                    tabsButton
                    Spacer()
                    menuButton
                }
                .padding(.horizontal, 18)
                .frame(height: 50)
                .modifier(ChromeSurface(onStart: onStart, fill: fieldBG, line: line, radius: 25))
                .transition(.opacity)
            }
        }
        .padding(.horizontal, 14)
        .padding(.top, 8)
        .padding(.bottom, 4)
        .background(onStart ? Color.clear : barBG)
        .animation(Maison.spring, value: editing)
    }

    private var addressField: some View {
        HStack(spacing: 8) {
            if priv && !editing {
                Chip(text: "Private", icon: "eye.slash", foreground: Maison.ink, background: Maison.paper)
            } else {
                Image(systemName: leadingIcon)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(dim)
                    .accessibilityHidden(true)
            }
            TextField("", text: $text, prompt: Text(priv ? "Search privately" : "Search or enter address").foregroundStyle(dim))
                .font(Maison.ui(15))
                .foregroundStyle(fg)
                .multilineTextAlignment(editing || topBar ? .leading : .center)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.webSearch)
                .submitLabel(.go)
                .focused($editing)
                .onSubmit { go(text) }
                .accessibilityLabel("Address")
            if editing && !text.isEmpty {
                Button { text = "" } label: {
                    Image(systemName: "xmark.circle.fill").font(.system(size: 15)).foregroundStyle(dim)
                }
                .accessibilityLabel("Clear text")
            } else if !editing && !tab.isNewTab {
                Button { chrome.present(.reader) } label: {
                    Image(systemName: "doc.plaintext").font(.system(size: 14, weight: .medium)).foregroundStyle(dim)
                        .frame(minWidth: 28, minHeight: 32)
                }
                .buttonStyle(SquishStyle())
                .accessibilityLabel("Reader")
                if !topBar {
                    Button { tab.isLoading ? tab.webView.stopLoading() : tab.reload() } label: {
                        Image(systemName: tab.isLoading ? "xmark" : "arrow.clockwise")
                            .font(.system(size: 13, weight: .semibold)).foregroundStyle(dim)
                            .frame(minWidth: 28, minHeight: 32)
                    }
                    .buttonStyle(SquishStyle())
                    .accessibilityLabel(tab.isLoading ? "Stop" : "Reload")
                }
            }
        }
        .padding(.horizontal, 16)
        .frame(minHeight: topBar ? 44 : 48)
        .modifier(ChromeSurface(onStart: onStart, fill: fieldBG, line: editing ? Maison.accent : line,
                                radius: topBar ? 14 : 24, lineWidth: editing ? 1.5 : 1))
        .animation(Maison.snappy, value: editing)
        .onAppear { text = editing ? text : URLInput.display(tab.url) }
        .onChange(of: tab.url) { _, url in
            if !editing { text = URLInput.display(url) }
        }
        .onChange(of: editing) { _, on in
            text = on ? (tab.url?.absoluteString ?? "") : URLInput.display(tab.url)
            original = text
        }
    }

    private var leadingIcon: String {
        if editing || tab.isNewTab { return "magnifyingglass" }
        return tab.isSecure ? "lock.fill" : "lock.open"
    }

    private var swipeGesture: some Gesture {
        DragGesture(minimumDistance: 24)
            .onChanged { v in
                guard !editing else { return }
                if abs(v.translation.width) > abs(v.translation.height) { swipe = v.translation.width * 0.4 }
            }
            .onEnded { v in
                let w = v.translation.width
                withAnimation(Maison.spring) { swipe = 0 }
                guard !editing else { return }
                if w < -80 { browser.step(1) } else if w > 80 { browser.step(-1) }
            }
    }

    private var navButtons: some View {
        HStack(spacing: 18) {
            barButton("chevron.left", "Back", enabled: tab.canGoBack) { tab.webView.goBack() }
            barButton("chevron.right", "Forward", enabled: tab.canGoForward) { tab.webView.goForward() }
        }
    }

    @ViewBuilder
    private var shareButton: some View {
        if let url = tab.url {
            ShareLink(item: url) {
                Image(systemName: "square.and.arrow.up")
                    .font(.system(size: 18, weight: .regular))
                    .foregroundStyle(fg)
                    .frame(minWidth: 36, minHeight: 36)
            }
            .accessibilityLabel("Share")
        } else {
            barButton("square.and.arrow.up", "Share", enabled: false) {}
        }
    }

    private var bookmarkButton: some View {
        let on = library.isBookmarked(tab.url)
        return barButton(on ? "star.fill" : "star", on ? "Remove bookmark" : "Add bookmark",
                         enabled: tab.url != nil && !priv, tint: on ? Maison.accent : nil) { toggleBookmark() }
    }

    private var tabsButton: some View {
        Button { tab.takeSnapshot(); chrome.present(.tabs) } label: {
            Text("\(browser.tabs(private: priv).count)")
                .font(Maison.ui(12, .semibold, relativeTo: .caption))
                .foregroundStyle(fg)
                .frame(width: 24, height: 24)
                .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).stroke(fg, lineWidth: 1.5))
                .frame(minWidth: 36, minHeight: 36)
        }
        .buttonStyle(SquishStyle())
        .accessibilityLabel("Tabs")
        .accessibilityValue("\(browser.tabs(private: priv).count) open")
        .contextMenu {
            Button { chrome.openNewTab(browser, isPrivate: false) } label: { Label("New Tab", systemImage: "plus") }
            Button { chrome.openNewTab(browser, isPrivate: true) } label: { Label("New Private Tab", systemImage: "eye.slash") }
            Divider()
            Button(role: .destructive) { browser.close(tab); Haptics.tap() } label: { Label("Close This Tab", systemImage: "xmark") }
        }
    }

    private var menuButton: some View {
        Menu {
            Section {
                Button { chrome.present(.reader) } label: { Label("Reader", systemImage: "doc.plaintext") }
                    .disabled(tab.isNewTab)
                Button { tab.showFind() } label: { Label("Find in Page", systemImage: "text.magnifyingglass") }
                    .disabled(tab.isNewTab)
                if settings.aiEnabled {
                    Button { chrome.present(.ai) } label: { Label("Ask Wisp AI", systemImage: "sparkle") }
                        .disabled(tab.isNewTab)
                }
            }
            Section {
                if !priv {
                    Button { toggleBookmark() } label: {
                        library.isBookmarked(tab.url)
                            ? Label("Remove Bookmark", systemImage: "star.slash")
                            : Label("Add Bookmark", systemImage: "star")
                    }
                    .disabled(tab.url == nil)
                }
                Button { chrome.showLibrary(.bookmarks) } label: { Label("Bookmarks", systemImage: "book") }
                Button { chrome.showLibrary(.history) } label: { Label("History", systemImage: "clock") }
                Button { chrome.showLibrary(.downloads) } label: { Label("Downloads", systemImage: "arrow.down.circle") }
            }
            Section {
                Button { chrome.openNewTab(browser, isPrivate: false) } label: { Label("New Tab", systemImage: "plus.square") }
                Button { chrome.openNewTab(browser, isPrivate: true) } label: { Label("New Private Tab", systemImage: "eye.slash") }
                Button { chrome.present(.command) } label: { Label("Command Bar", systemImage: "command") }
            }
            if let host = tab.url?.host, settings.contentBlocking {
                Section {
                    let on = blocker.isBlocking(on: host)
                    Button {
                        blocker.setBlocking(!on, for: host) { tab.reload() }
                        chrome.showToast(on ? "Blocking off for \(BlockerRules.siteKey(host) ?? host)" : "Blocking on for \(BlockerRules.siteKey(host) ?? host)")
                    } label: {
                        on ? Label("Turn Off Blocking on This Site", systemImage: "shield.slash")
                           : Label("Turn On Blocking on This Site", systemImage: "shield")
                    }
                }
            }
            Section {
                if let u = tab.url {
                    Button { UIPasteboard.general.url = u; chrome.showToast("Link copied") } label: {
                        Label("Copy Link", systemImage: "link")
                    }
                }
                Button { chrome.present(.settings) } label: { Label("Settings", systemImage: "gearshape") }
            }
        } label: {
            Image(systemName: "ellipsis.circle")
                .font(.system(size: 19, weight: .regular))
                .foregroundStyle(fg)
                .frame(minWidth: 36, minHeight: 36)
        }
        .accessibilityLabel("More")
    }

    private func barButton(_ icon: String, _ label: String, enabled: Bool = true, tint: Color? = nil,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .regular))
                .foregroundStyle(enabled ? (tint ?? fg) : dim.opacity(0.5))
                .frame(minWidth: 36, minHeight: 36)
        }
        .buttonStyle(SquishStyle())
        .disabled(!enabled)
        .accessibilityLabel(label)
    }

    private func toggleBookmark() {
        guard let u = tab.url, !priv else { return }
        let added = library.toggleBookmark(url: u, title: tab.title)
        Haptics.success()
        chrome.showToast(added ? "Bookmarked" : "Bookmark removed")
    }

    private func go(_ input: String) {
        guard let url = URLInput.resolve(input, engine: settings.engine) else { return }
        editing = false
        engineSuggestions = []
        tab.load(url)
        browser.save()
    }
}

/// A chrome capsule: dark glass on the start page, a Maison surface with a hairline everywhere else.
struct ChromeSurface: ViewModifier {
    let onStart: Bool
    let fill: Color
    let line: Color
    let radius: CGFloat
    var lineWidth: CGFloat = 1

    @ViewBuilder
    func body(content: Content) -> some View {
        if onStart {
            content.lumenGlass(radius)
        } else {
            content
                .background(fill, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(line, lineWidth: lineWidth))
        }
    }
}

/// iPad: the tabs of the current mode in a row under the address bar, like desktop Lumen's tabs on top.
struct TabStrip: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var chrome: ChromeState
    let isPrivate: Bool

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(browser.tabs(private: isPrivate)) { t in
                        TabPill(tab: t, selected: t.id == browser.selectedID, dark: isPrivate) {
                            browser.select(t); Haptics.select()
                        } onClose: {
                            withAnimation(Maison.spring) { browser.close(t) }
                            Haptics.tap()
                        }
                        .id(t.id)
                        .transition(.scale(scale: 0.9).combined(with: .opacity))
                    }
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 8)
            }
            .onChange(of: browser.selectedID) { _, id in
                withAnimation(Maison.spring) { proxy.scrollTo(id, anchor: .center) }
            }
        }
        .animation(Maison.spring, value: browser.tabs.map(\.id))
    }
}

struct TabPill: View {
    @ObservedObject var tab: BrowserTab
    let selected: Bool
    let dark: Bool
    let onSelect: () -> Void
    let onClose: () -> Void

    var body: some View {
        let fg = dark ? Maison.paper : Maison.text
        HStack(spacing: 8) {
            Monogram(name: tab.isNewTab ? "W" : (tab.title.isEmpty ? URLInput.display(tab.url) : tab.title), size: 18)
            Text(tab.displayTitle)
                .font(Maison.ui(13, selected ? .semibold : .regular, relativeTo: .subheadline))
                .foregroundStyle(fg.opacity(selected ? 1 : 0.7))
                .lineLimit(1)
                .frame(maxWidth: 170, alignment: .leading)
            Button(action: onClose) {
                Image(systemName: "xmark").font(.system(size: 10, weight: .bold)).foregroundStyle(fg.opacity(0.6))
                    .frame(width: 22, height: 22)
            }
            .buttonStyle(SquishStyle())
            .accessibilityLabel("Close \(tab.displayTitle)")
        }
        .padding(.leading, 10)
        .padding(.trailing, 4)
        .frame(height: 34)
        .background(selected ? (dark ? Maison.privateField : Maison.surface) : Color.clear,
                    in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous)
            .stroke(selected ? (dark ? Color.white.opacity(0.14) : Maison.hairline) : Color.clear, lineWidth: 1))
        .contentShape(Rectangle())
        .onTapGesture(perform: onSelect)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
        .accessibilityAction(named: "Close tab", onClose)
    }
}

struct SuggestionList: View {
    let suggestions: [Suggestion]
    let query: String
    let dark: Bool
    let pick: (Suggestion) -> Void

    var body: some View {
        let fg = dark ? Maison.paper : Maison.text
        let dim = dark ? Maison.paper.opacity(0.6) : Maison.muted
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(suggestions) { s in
                    Button { pick(s) } label: {
                        HStack(spacing: 14) {
                            Image(systemName: s.icon)
                                .font(.system(size: 14, weight: .medium))
                                .foregroundStyle(s.kind == .bookmark ? Maison.accent : dim)
                                .frame(width: 22)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(s.title)
                                    .font(Maison.ui(16, s.kind == .search ? .semibold : .regular))
                                    .foregroundStyle(fg)
                                    .lineLimit(1)
                                if !s.detail.isEmpty {
                                    Text(s.detail)
                                        .font(Maison.ui(13, relativeTo: .footnote))
                                        .foregroundStyle(dim)
                                        .lineLimit(1)
                                }
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "arrow.up.left")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundStyle(dim.opacity(0.7))
                                .accessibilityHidden(true)
                        }
                        .padding(.horizontal, 20)
                        .padding(.vertical, 11)
                    }
                    .buttonStyle(RowPressStyle())
                    .accessibilityLabel(s.detail.isEmpty ? s.title : "\(s.title), \(s.detail)")
                }
            }
            .padding(.vertical, 8)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(dark ? Maison.privateBar : Maison.background)
    }
}

struct ErrorPanel: View {
    let message: String
    let host: String
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Text("This page did not open")
                .font(Maison.serif(36))
                .foregroundStyle(Maison.text)
                .multilineTextAlignment(.center)
            if !host.isEmpty {
                Text(host).font(Maison.ui(14, .semibold)).foregroundStyle(Maison.accent)
            }
            Text(message)
                .font(Maison.ui(15))
                .foregroundStyle(Maison.muted)
                .multilineTextAlignment(.center)
            Button(action: retry) {
                Text("Try Again")
                    .font(Maison.ui(15, .semibold))
                    .foregroundStyle(Maison.onAccent)
                    .padding(.horizontal, 22)
                    .padding(.vertical, 12)
                    .background(Maison.accentFill, in: Capsule())
            }
            .buttonStyle(SquishStyle())
            .padding(.top, 6)
        }
        .padding(32)
        .frame(maxWidth: 480)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Maison.background)
    }
}
