import SwiftUI
import UIKit

// MARK: - Choices

/// The New Tab layouts. Cards, Smoked Glass and Bento lead; the rest are extra looks to pick from in Settings.
enum StartLayout: String, CaseIterable, Identifiable {
    case cards, smoked, bento, centre, editorial, sheet, tabs, clock

    var id: String { rawValue }
    static let featured: [StartLayout] = [.cards, .smoked, .bento]
    static let more: [StartLayout] = [.centre, .editorial, .sheet, .tabs, .clock]

    var name: String {
        switch self {
        case .cards: return "Cards"
        case .smoked: return "Smoked Glass"
        case .bento: return "Bento"
        case .centre: return "Centre"
        case .editorial: return "Editorial"
        case .sheet: return "Sheet"
        case .tabs: return "Tabs First"
        case .clock: return "Clock"
        }
    }

    var detail: String {
        switch self {
        case .cards: return "A photo card up top, favourites and recent pages to swipe through."
        case .smoked: return "Your wallpaper behind dark glass panels."
        case .bento: return "Everything in tidy boxes, like widgets."
        case .centre: return "Just the search bar and a dock of favourites."
        case .editorial: return "Reads like a magazine, with your pages numbered."
        case .sheet: return "Your wallpaper, with a glass sheet that slides up."
        case .tabs: return "Your open tabs, big and ready."
        case .clock: return "A big clock and a few round gauges."
        }
    }

    var preview: String { "StartPreview-" + (self == .clock ? "lock" : rawValue) }
}

enum Wallpaper: String, CaseIterable, Identifiable {
    /// `colour` (the default) paints the start page in the chosen Wisp icon's colours (WispGradient).
    case colour, lake, city, plain
    var id: String { rawValue }
    var name: String {
        switch self {
        case .colour: return "Icon Colours"
        case .lake: return "Lake at Dusk"
        case .city: return "City at Night"
        case .plain: return "Plain"
        }
    }
    var image: String? { self == .plain || self == .colour ? nil : "Wallpaper-" + rawValue }
}

/// Making Wisp the default browser needs Apple's browser entitlement. Until the build carries it (Info.plist key
/// LumenDefaultBrowserReady set to YES alongside the entitlement), Wisp shows no default browser prompt anywhere.
enum DefaultBrowser {
    static var ready: Bool { Bundle.main.object(forInfoDictionaryKey: "LumenDefaultBrowserReady") as? Bool ?? false }

    static func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }
}

// MARK: - Glass

extension View {
    /// Dark smoked glass: the system's Liquid Glass on iOS 26 and later, a dark material before that.
    #if compiler(>=6.2)
    @ViewBuilder
    func lumenGlass(_ radius: CGFloat) -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffect(.regular.tint(Color.black.opacity(0.24)), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
        } else {
            self.smokedGlass(radius)
        }
    }
    #else
    func lumenGlass(_ radius: CGFloat) -> some View {
        self.smokedGlass(radius)
    }
    #endif

    func smokedGlass(_ radius: CGFloat) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return self
            .background(Color.black.opacity(0.28), in: shape)
            .background(.ultraThinMaterial, in: shape)
            .overlay(shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.34), .white.opacity(0.06), .white.opacity(0.18)],
                                                       startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1))
            .shadow(color: .black.opacity(0.28), radius: 14, y: 8)
    }

    /// A quiet tile on the plain dark pages.
    func startTile(_ radius: CGFloat) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return self
            .background(Color.white.opacity(0.06), in: shape)
            .overlay(shape.strokeBorder(Color.white.opacity(0.09), lineWidth: 1))
    }
}

/// The full-bleed backdrop behind the start page and its chrome. Always dark: white text sits on it.
struct StartBackdrop: View {
    let layout: StartLayout
    let wallpaper: Wallpaper
    var icon: WispIcon = .standard
    var appearance: Appearance = .system

    private var usesPhoto: Bool { [.smoked, .centre, .sheet, .clock].contains(layout) }

    var body: some View {
        ZStack {
            Color(red: 0.04, green: 0.04, blue: 0.047)
            if usesPhoto && wallpaper == .colour {
                WispGradient(palette: icon.palette, dark: WispPalette.prefersDark(appearance), style: .vivid)
                LinearGradient(stops: [.init(color: .black.opacity(0.18), location: 0),
                                       .init(color: .clear, location: 0.3),
                                       .init(color: .black.opacity(0.12), location: 0.6),
                                       .init(color: .black.opacity(0.5), location: 1)],
                               startPoint: .top, endPoint: .bottom)
            } else if !usesPhoto && wallpaper == .colour {
                WispGradient(palette: icon.palette, style: .deep)
            } else if usesPhoto {
                if let name = wallpaper.image {
                    GeometryReader { g in
                        Image(name).resizable().scaledToFill()
                            .frame(width: g.size.width, height: g.size.height).clipped()
                    }
                    LinearGradient(stops: [.init(color: .black.opacity(0.42), location: 0),
                                           .init(color: .black.opacity(0.08), location: 0.32),
                                           .init(color: .black.opacity(0.18), location: 0.6),
                                           .init(color: .black.opacity(0.66), location: 1)],
                                   startPoint: .top, endPoint: .bottom)
                } else {
                    LinearGradient(colors: [Color(red: 0.10, green: 0.11, blue: 0.14), Color(red: 0.03, green: 0.03, blue: 0.04)],
                                   startPoint: .top, endPoint: .bottom)
                }
            }
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

// MARK: - Start page

/// The New Tab page for normal tabs (private tabs keep their own quiet page, NewTabView).
struct StartPageView: View {
    let open: (String) -> Void
    @EnvironmentObject var settings: SettingsStore
    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var chrome: ChromeState
    @EnvironmentObject var blocker: ContentBlocker
    @EnvironmentObject var downloads: DownloadManager
    @Environment(\.wideLayout) private var wide
    @State private var query = ""
    @StateObject private var voice = VoiceSearch()
    @State private var appeared = false

    static let defaults = [
        Favourite(name: "Apple", url: "https://www.apple.com"),
        Favourite(name: "YouTube", url: "https://www.youtube.com"),
        Favourite(name: "GitHub", url: "https://github.com"),
        Favourite(name: "Wikipedia", url: "https://en.wikipedia.org"),
        Favourite(name: "Maps", url: "https://maps.apple.com"),
        Favourite(name: "BBC", url: "https://www.bbc.com"),
        Favourite(name: "News", url: "https://news.ycombinator.com"),
        Favourite(name: "Lumen", url: "https://getlumen.info"),
    ]

    // MARK: Data

    var favourites: [Favourite] {
        let marks = library.bookmarks.prefix(8).map { Favourite(name: StartPageView.shortName($0.title, $0.url), url: $0.url.absoluteString) }
        return marks.isEmpty ? StartPageView.defaults : Array(marks)
    }

    var openTabs: [BrowserTab] {
        browser.tabs(private: false).filter { !$0.isNewTab && $0.id != browser.selectedID }
    }

    var recents: [HistoryEntry] { Array(library.history.prefix(8)) }

    /// What to pick up again: the newest other open tab, else the last page in history.
    var resume: (title: String, site: String, image: UIImage?, url: URL?, tab: BrowserTab?)? {
        if let t = openTabs.last {
            return (t.displayTitle, URLInput.display(t.url), t.snapshot, t.url, t)
        }
        if let e = library.history.first {
            return (e.title, URLInput.display(e.url), nil, e.url, nil)
        }
        return nil
    }

    var blockingLine: (number: String, caption: String) {
        guard settings.contentBlocking else { return ("Off", "ad and tracker blocking") }
        let n = blocker.ruleCount
        return (n > 0 ? n.formatted() : "On", n > 0 ? "blocking rules on" : "ads and trackers blocked")
    }

    var showDefaultPrompt: Bool { DefaultBrowser.ready && !settings.defaultPromptDone }

    /// The chosen icon's colours: the start page's tints and, with the Icon Colours wallpaper, its background.
    var palette: WispPalette { settings.appIcon.palette }

    /// The photo slot (the Cards hero, a resume card without a screenshot): the wallpaper, or the icon's gradient.
    @ViewBuilder
    private var heroFill: some View {
        if settings.wallpaper == .colour {
            WispGradient(palette: palette, dark: WispPalette.prefersDark(settings.appearance), style: .vivid)
        } else if let w = settings.wallpaper.image ?? Wallpaper.lake.image {
            Image(w).resizable().scaledToFill()
        }
    }

    // MARK: Body

    var body: some View {
        ScrollView {
            Group {
                switch settings.startLayout {
                case .cards: cardsLayout
                case .smoked: smokedLayout
                case .bento: bentoLayout
                case .centre: centreLayout
                case .editorial: editorialLayout
                case .sheet: sheetLayout
                case .tabs: tabsLayout
                case .clock: clockLayout
                }
            }
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
            .opacity(appeared ? 1 : 0)
            .offset(y: appeared ? 0 : 10)
        }
        .scrollDismissesKeyboard(.interactively)
        .scrollIndicators(.hidden)
        .foregroundStyle(.white)
        .environment(\.colorScheme, .dark)
        .onAppear { withAnimation(Maison.spring) { appeared = true } }
    }

    // MARK: Pieces

    private var brandRow: some View {
        HStack(spacing: 8) {
            Image(settings.appIcon.preview).resizable().frame(width: 30, height: 30)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            Text("Wisp").font(.system(size: 22, weight: .bold)).kerning(-0.4)
            Spacer()
            startMenu
        }
        .accessibilityElement(children: .contain)
    }

    private var startMenu: some View {
        Menu {
            Button { chrome.present(.settings) } label: { Label("Customize Start Page", systemImage: "rectangle.3.group") }
            Button { chrome.showLibrary(.bookmarks) } label: { Label("Bookmarks", systemImage: "book") }
            Button { chrome.showLibrary(.history) } label: { Label("History", systemImage: "clock") }
            Button { chrome.showLibrary(.downloads) } label: { Label("Downloads", systemImage: "arrow.down.circle") }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .lumenGlass(20)
        }
        .accessibilityLabel("Start page options")
    }

    private func greeting(size: CGFloat, centred: Bool = false) -> some View {
        TimelineView(.everyMinute) { ctx in
            VStack(alignment: centred ? .center : .leading, spacing: 2) {
                Text(ctx.date, format: .dateTime.weekday(.wide).day().month(.wide))
                    .textCase(.uppercase)
                    .font(.system(size: 12.5, weight: .semibold)).kerning(1.2)
                    .foregroundStyle(.white.opacity(0.72))
                Text(StartPageView.greeting(ctx.date))
                    .font(.system(size: size, weight: .bold)).kerning(-size * 0.034)
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .shadow(color: .black.opacity(0.25), radius: 10, y: 2)
            }
            .frame(maxWidth: .infinity, alignment: centred ? .center : .leading)
            .accessibilityElement(children: .combine)
        }
    }

    /// The search bar: type to search or go; the sparkle opens Wisp AI.
    private func askBar(height: CGFloat = 58, placeholder: String? = nil, mic: Bool = true) -> some View {
        HStack(spacing: 12) {
            Image(systemName: "magnifyingglass").font(.system(size: 17, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
            TextField("", text: $query, prompt: Text(placeholder ?? (settings.aiEnabled ? "Search or ask Wisp AI" : "Search or enter website"))
                .foregroundStyle(.white.opacity(0.7)))
                .font(.system(size: 16.5, weight: .medium))
                .foregroundStyle(.white)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.webSearch)
                .submitLabel(.go)
                .onSubmit { let q = query; query = ""; open(q) }
            if mic {
                Button {
                    voice.toggle { said in query = ""; open(said) }
                } label: {
                    Image(systemName: voice.listening ? "waveform" : "mic")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(.white.opacity(voice.listening ? 1 : 0.85))
                        .symbolEffect(.variableColor.iterative, isActive: voice.listening)
                        .frame(width: 34, height: height - 14)
                }
                .buttonStyle(SquishStyle())
                .accessibilityLabel(voice.listening ? "Stop voice search" : "Search by voice")
            }
            if settings.aiEnabled {
                Button { chrome.present(.ai); Haptics.tap() } label: {
                    Image(systemName: "sparkles")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(Maison.ink)
                        .frame(width: height - 14, height: height - 14)
                        .background(Color.white, in: Circle())
                }
                .buttonStyle(SquishStyle())
                .accessibilityLabel("Ask Wisp AI")
            }
        }
        .padding(.leading, 20)
        .padding(.trailing, 7)
        .frame(height: height)
        .lumenGlass(height / 2)
        .onChange(of: voice.text) { _, said in if voice.listening { query = said } }
    }

    private func favButton<L: View>(_ fav: Favourite, @ViewBuilder label: () -> L) -> some View {
        Button { open(fav.url) } label: { label() }
            .buttonStyle(SquishStyle())
            .accessibilityLabel(fav.name)
    }

    private func favGrid(icon: CGFloat, labels: Bool = true) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 16) {
            ForEach(favourites) { fav in
                favButton(fav) {
                    VStack(spacing: 7) {
                        SiteIcon(url: URL(string: fav.url), name: fav.name, size: icon)
                            .shadow(color: .black.opacity(0.35), radius: 10, y: 5)
                        if labels {
                            Text(fav.name).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.9)).lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private func sectionHeader(_ title: String, _ action: String? = nil, _ run: (() -> Void)? = nil) -> some View {
        HStack {
            Text(title).font(.system(size: 18, weight: .bold)).accessibilityAddTraits(.isHeader)
            Spacer()
            if let action, let run {
                Button(action, action: run).font(.system(size: 14, weight: .medium)).foregroundStyle(.white.opacity(0.55))
            }
        }
    }

    private func privacyCard(height: CGFloat = 130) -> some View {
        let b = blockingLine
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                Text("PRIVACY").font(.system(size: 11, weight: .semibold)).kerning(1).foregroundStyle(.white.opacity(0.6))
                Spacer()
                ZStack {
                    Circle().stroke(Color.white.opacity(0.16), lineWidth: 5)
                    Circle().trim(from: 0, to: settings.contentBlocking ? 1 : 0)
                        .stroke(palette.glow, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    Image(systemName: settings.contentBlocking ? "checkmark.shield.fill" : "shield.slash")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(palette.glow)
                }
                .frame(width: 44, height: 44)
            }
            Spacer(minLength: 6)
            Text(b.number).font(.system(size: 28, weight: .bold)).kerning(-0.8).lineLimit(1).minimumScaleFactor(0.6)
            Text(b.caption).font(.system(size: 11.5, weight: .medium)).foregroundStyle(.white.opacity(0.62)).lineLimit(1)
        }
        .padding(15)
        .frame(maxWidth: .infinity, minHeight: height, maxHeight: height, alignment: .leading)
        .contentShape(Rectangle())
        .onTapGesture { chrome.present(.settings) }
        .accessibilityElement(children: .combine)
    }

    /// A photo card for the page to pick up again (its screenshot, else the wallpaper).
    @ViewBuilder
    private func resumeCard(height: CGFloat, titleSize: CGFloat = 17) -> some View {
        if let r = resume {
            Button {
                if let t = r.tab { browser.select(t) } else if let u = r.url { open(u.absoluteString) }
            } label: {
                Color.clear
                    .frame(maxWidth: .infinity)
                    .frame(height: height)
                    .overlay {
                        Group {
                            if let img = r.image {
                                Image(uiImage: img).resizable().scaledToFill()
                            } else {
                                heroFill
                            }
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                        .clipped()
                        .allowsHitTesting(false)
                    }
                    .overlay(LinearGradient(colors: [.clear, .black.opacity(0.88)], startPoint: .center, endPoint: .bottom))
                    .overlay(alignment: .bottomLeading) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(r.tab == nil ? "RECENTLY VISITED" : "CONTINUE READING")
                                .font(.system(size: 9.5, weight: .bold)).kerning(0.8)
                                .padding(.horizontal, 8).padding(.vertical, 4)
                                .background(Color.white.opacity(0.16), in: Capsule())
                            Spacer(minLength: 0)
                            Text(r.title).font(.system(size: titleSize, weight: .bold)).lineLimit(3).multilineTextAlignment(.leading)
                                .minimumScaleFactor(0.85)
                            Text(r.site).font(.system(size: 11.5, weight: .medium)).foregroundStyle(.white.opacity(0.72)).lineLimit(1)
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                    }
                    .clipped()
                .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(Color.white.opacity(0.22), lineWidth: 1))
            }
            .buttonStyle(SquishStyle())
            .accessibilityLabel("Open \(r.title)")
        }
    }

    @ViewBuilder
    private var defaultRow: some View {
        if showDefaultPrompt {
            HStack(spacing: 12) {
                Image(settings.appIcon.preview).resizable().frame(width: 36, height: 36)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 1) {
                    Text("Make Wisp your default").font(.system(size: 14.5, weight: .semibold))
                    Text("Open links from any app here").font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.65))
                }
                Spacer(minLength: 4)
                Button {
                    settings.defaultPromptDone = true
                    DefaultBrowser.openSettings()
                } label: {
                    Text("Set").font(.system(size: 14, weight: .semibold)).foregroundStyle(Maison.ink)
                        .padding(.horizontal, 16).padding(.vertical, 8)
                        .background(Color.white, in: Capsule())
                }
                .buttonStyle(SquishStyle())
            }
            .padding(.leading, 12).padding(.trailing, 10).padding(.vertical, 10)
            .lumenGlass(22)
            .contextMenu {
                Button("Hide") { settings.defaultPromptDone = true }
            }
        }
    }

    private func recentCard(_ e: HistoryEntry) -> some View {
        Button { open(e.url.absoluteString) } label: {
            VStack(alignment: .leading, spacing: 0) {
                ZStack {
                    LinearGradient(colors: [.white.opacity(0.1), .white.opacity(0.03)], startPoint: .top, endPoint: .bottom)
                    SiteIcon(url: e.url, name: e.title, size: 40)
                }
                .frame(height: 64)
                VStack(alignment: .leading, spacing: 2) {
                    Text(e.title).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                    Text(URLInput.display(e.url)).font(.system(size: 11, weight: .medium)).foregroundStyle(.white.opacity(0.5)).lineLimit(1)
                }
                .padding(.horizontal, 12).padding(.vertical, 9)
            }
            .frame(width: 170)
            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
            .startTile(20)
        }
        .buttonStyle(SquishStyle())
        .accessibilityLabel(e.title)
    }

    private func smallTile(_ title: String, _ detail: String, _ icon: String, run: @escaping () -> Void) -> some View {
        Button(action: run) {
            HStack(spacing: 10) {
                Image(systemName: icon).font(.system(size: 16, weight: .semibold)).frame(width: 22)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(.system(size: 14, weight: .semibold))
                    Text(detail).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.55))
                }
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: 64)
            .startTile(22)
        }
        .buttonStyle(SquishStyle())
    }

    private var bookmarksDetail: String {
        library.bookmarks.isEmpty ? "None yet" : "\(library.bookmarks.count) saved"
    }

    private var downloadsDetail: String {
        downloads.items.isEmpty ? "None yet" : (downloads.items.count == 1 ? "1 file" : "\(downloads.items.count) files")
    }

    private var tabsCount: Int { browser.tabs(private: false).count }

    // MARK: Layouts

    /// 1. Cards (the default): a photo card with the greeting and search, then favourites and recent pages to swipe.
    private var cardsLayout: some View {
        VStack(alignment: .leading, spacing: 22) {
            ZStack(alignment: .bottomLeading) {
                heroFill
                .frame(height: 430)
                .frame(maxWidth: .infinity)
                .clipped()
                LinearGradient(stops: [.init(color: .black.opacity(0.4), location: 0), .init(color: .clear, location: 0.35),
                                       .init(color: .black.opacity(0.78), location: 1)], startPoint: .top, endPoint: .bottom)
                VStack(alignment: .leading, spacing: 14) {
                    brandRow
                    Spacer()
                    greeting(size: 40)
                    askBar(height: 60)
                }
                .padding(.horizontal, 14)
                .padding(.top, 14)
                .padding(.bottom, 14)
            }
            .frame(height: 430)
            .clipShape(RoundedRectangle(cornerRadius: 38, style: .continuous))
            .padding(.horizontal, 10)

            VStack(alignment: .leading, spacing: 12) {
                sectionHeader("Favourites", "Edit") { chrome.showLibrary(.bookmarks) }.padding(.horizontal, 24)
                ScrollView(.horizontal) {
                    HStack(spacing: 10) {
                        ForEach(favourites) { fav in
                            favButton(fav) {
                                VStack(spacing: 10) {
                                    SiteIcon(url: URL(string: fav.url), name: fav.name, size: 46)
                                    Text(fav.name).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.85)).lineLimit(1)
                                }
                                .frame(width: 82, height: 98)
                                .startTile(24)
                            }
                        }
                    }
                    .padding(.horizontal, 24)
                }
                .scrollIndicators(.hidden)
            }
            if !recents.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    sectionHeader("Recently Visited", "History") { chrome.showLibrary(.history) }.padding(.horizontal, 24)
                    ScrollView(.horizontal) {
                        HStack(spacing: 10) { ForEach(recents) { recentCard($0) } }.padding(.horizontal, 24)
                    }
                    .scrollIndicators(.hidden)
                }
            }
            defaultRow.padding(.horizontal, 24)
        }
        .padding(.bottom, 24)
    }

    /// 2. Smoked Glass: the wallpaper behind dark glass panels.
    private var smokedLayout: some View {
        VStack(alignment: .leading, spacing: 14) {
            brandRow
            greeting(size: 44).padding(.top, 2)
            askBar(placeholder: settings.aiEnabled ? "Ask Wisp AI anything" : "Search or enter website", mic: true)
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("Favourites").font(.system(size: 15, weight: .semibold))
                    Spacer()
                    Button("Edit") { chrome.showLibrary(.bookmarks) }.font(.system(size: 14, weight: .medium)).foregroundStyle(.white.opacity(0.6))
                }
                .padding(.horizontal, 6)
                favGrid(icon: 56)
            }
            .padding(.horizontal, 12).padding(.top, 16).padding(.bottom, 18)
            .lumenGlass(32)
            HStack(spacing: 12) {
                privacyCard(height: 132).lumenGlass(28)
                if resume != nil { resumeCard(height: 132, titleSize: 17) } else { privacyPlaceholder }
            }
            defaultRow
        }
        .padding(.horizontal, 24)
        .padding(.top, 8)
        .padding(.bottom, 24)
    }

    private var privacyPlaceholder: some View {
        smallTile("Bookmarks", bookmarksDetail, "book") { chrome.showLibrary(.bookmarks) }
            .frame(height: 132)
    }

    /// 3. Bento: everything in tidy boxes.
    private var bentoLayout: some View {
        VStack(alignment: .leading, spacing: 10) {
            brandRow
            greeting(size: 34).padding(.top, 6).padding(.bottom, 6)
            HStack(alignment: .top, spacing: 10) {
                Group {
                    if resume != nil { resumeCard(height: 232, titleSize: 19) }
                    else { askTile.frame(height: 232) }
                }
                .frame(maxWidth: .infinity)
                VStack(spacing: 10) {
                    privacyCard(height: 111).startTile(26)
                    tabsTile
                }
                .frame(maxWidth: .infinity)
            }
            if resume != nil && settings.aiEnabled { askTile }
            favGrid(icon: 50)
                .padding(.horizontal, 10).padding(.vertical, 16)
                .startTile(26)
            HStack(spacing: 10) {
                smallTile("Bookmarks", bookmarksDetail, "book") { chrome.showLibrary(.bookmarks) }
                smallTile("Downloads", downloadsDetail, "arrow.down.circle") { chrome.showLibrary(.downloads) }
            }
            defaultRow
        }
        .padding(.horizontal, 24)
        .padding(.top, 12)
        .padding(.bottom, 24)
    }

    private var tabsTile: some View {
        Button { chrome.present(.tabs) } label: {
            VStack(alignment: .leading, spacing: 0) {
                Text("OPEN TABS").font(.system(size: 10, weight: .bold)).kerning(1).foregroundStyle(.white.opacity(0.5))
                Spacer(minLength: 4)
                HStack(alignment: .bottom) {
                    Text("\(tabsCount)").font(.system(size: 30, weight: .bold))
                    Spacer()
                    HStack(spacing: -8) {
                        ForEach(Array(openTabs.suffix(3).enumerated()), id: \.offset) { _, t in
                            SiteIcon(url: t.url, name: t.displayTitle, size: 26)
                                .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).stroke(Color(white: 0.1), lineWidth: 2))
                        }
                    }
                }
                Text(tabsCount == 1 ? "tab open" : "tabs open").font(.system(size: 11.5, weight: .medium)).foregroundStyle(.white.opacity(0.55))
            }
            .padding(15)
            .frame(maxWidth: .infinity, minHeight: 111, maxHeight: 111, alignment: .leading)
            .startTile(26)
        }
        .buttonStyle(SquishStyle())
        .accessibilityLabel("\(tabsCount) tabs open")
    }

    @ViewBuilder
    private var askTile: some View {
        if settings.aiEnabled {
            Button { chrome.present(.ai); Haptics.tap() } label: {
                HStack(spacing: 12) {
                    Image(systemName: "sparkles").font(.system(size: 18, weight: .semibold)).foregroundStyle(Maison.ink)
                        .frame(width: 42, height: 42).background(Color.white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Ask Wisp AI").font(.system(size: 15, weight: .semibold))
                        Text("Ask anything").font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.55))
                    }
                    Spacer()
                }
                .padding(10)
                .frame(maxWidth: .infinity)
                .startTile(24)
            }
            .buttonStyle(SquishStyle())
        } else {
            smallTile("Bookmarks", bookmarksDetail, "book") { chrome.showLibrary(.bookmarks) }
        }
    }

    /// 4. Centre: the search bar and a dock of favourites, over the wallpaper.
    private var centreLayout: some View {
        VStack(spacing: 22) {
            ZStack {
                HStack(spacing: 8) {
                    Image(settings.appIcon.preview).resizable().frame(width: 30, height: 30)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    Text("Wisp").font(.system(size: 22, weight: .bold))
                        }
                HStack { Spacer(); startMenu }
            }
            .padding(.top, 12)
            Spacer(minLength: 70)
            greeting(size: 50, centred: true)
            askBar(height: 60)
            HStack(spacing: 14) {
                ForEach(favourites.prefix(5)) { fav in
                    favButton(fav) { SiteIcon(url: URL(string: fav.url), name: fav.name, size: 52).shadow(color: .black.opacity(0.35), radius: 8, y: 4) }
                }
            }
            .padding(12)
            .lumenGlass(30)
            HStack(spacing: 8) {
                chip(blockingLine.number == "Off" ? "Blocking off" : "Blocking on", dot: settings.contentBlocking)
                chip(library.bookmarks.isEmpty ? "Bookmarks" : "\(library.bookmarks.count) bookmarks") { chrome.showLibrary(.bookmarks) }
                chip(tabsCount == 1 ? "1 tab" : "\(tabsCount) tabs") { chrome.present(.tabs) }
            }
            Spacer(minLength: 120)
            defaultRow
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 24)
        .frame(minHeight: 680)
    }

    private func chip(_ text: String, dot: Bool = false, run: (() -> Void)? = nil) -> some View {
        Button { run?() } label: {
            HStack(spacing: 6) {
                if dot { Circle().fill(palette.glow).frame(width: 7, height: 7) }
                Text(text).font(.system(size: 12.5, weight: .medium)).foregroundStyle(.white.opacity(0.88))
            }
            .padding(.horizontal, 12).padding(.vertical, 7)
            .lumenGlass(15)
        }
        .buttonStyle(SquishStyle())
        .disabled(run == nil)
    }

    /// 5. Editorial: a masthead, a strip of favourites and your pages numbered.
    private var editorialLayout: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .center, spacing: 10) {
                Text("Wisp").font(.system(size: 34, weight: .bold)).kerning(-1.2)
                    Spacer()
                startMenu
            }
            TimelineView(.everyMinute) { ctx in
                Text("\(ctx.date.formatted(.dateTime.weekday(.wide).day().month(.wide)))  ·  \(StartPageView.greeting(ctx.date))")
                    .textCase(.uppercase)
                    .font(.system(size: 11.5, weight: .semibold)).kerning(1.2).foregroundStyle(.white.opacity(0.55))
            }
            rule
            HStack {
                ForEach(favourites.prefix(8)) { fav in
                    favButton(fav) { SiteIcon(url: URL(string: fav.url), name: fav.name, size: 36) }
                    if fav.id != favourites.prefix(8).last?.id { Spacer(minLength: 2) }
                }
            }
            rule
            askBar(height: 52, placeholder: "Search or enter website")
            if resume != nil {
                Text("PICK UP WHERE YOU LEFT OFF").font(.system(size: 11.5, weight: .semibold)).kerning(1.2).foregroundStyle(.white.opacity(0.55))
                    .padding(.top, 4)
                resumeCard(height: 214, titleSize: 26)
            }
            ForEach(Array(recents.dropFirst(resume?.tab == nil ? 1 : 0).prefix(4).enumerated()), id: \.element.id) { i, e in
                Button { open(e.url.absoluteString) } label: {
                    HStack(alignment: .top, spacing: 14) {
                        Text(String(format: "%02d", i + 2)).font(.system(size: 26, weight: .bold)).foregroundStyle(.white.opacity(0.28))
                            .frame(width: 36, alignment: .leading)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(e.title).font(.system(size: 15.5, weight: .semibold)).lineLimit(2).multilineTextAlignment(.leading)
                            Text(URLInput.display(e.url)).font(.system(size: 12.5, weight: .medium)).foregroundStyle(.white.opacity(0.5))
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.vertical, 8)
                    .contentShape(Rectangle())
                }
                .buttonStyle(SquishStyle())
                rule
            }
            HStack(spacing: 8) {
                Circle().fill(settings.contentBlocking ? palette.glow : .gray).frame(width: 8, height: 8)
                Text(settings.contentBlocking ? "Ads and trackers are blocked on every site" : "Ad and tracker blocking is off")
                    .font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.65))
            }
            defaultRow
        }
        .padding(.horizontal, 24)
        .padding(.top, 12)
        .padding(.bottom, 24)
    }

    private var rule: some View { Rectangle().fill(Color.white.opacity(0.14)).frame(height: 0.75) }

    /// 6. Sheet: the wallpaper with a glass sheet holding search, favourites and recents.
    private var sheetLayout: some View {
        VStack(alignment: .leading, spacing: 0) {
            brandRow.padding(.horizontal, 24).padding(.top, 12)
            Spacer(minLength: 150)
            greeting(size: 44).padding(.horizontal, 24)
            HStack(spacing: 7) {
                Circle().fill(palette.glow).frame(width: 8, height: 8)
                Text(settings.contentBlocking ? "Ads and trackers blocked on every site" : "Ad and tracker blocking is off")
                    .font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.85))
            }
            .padding(.horizontal, 24).padding(.top, 6).padding(.bottom, 22)
            VStack(alignment: .leading, spacing: 16) {
                Capsule().fill(Color.white.opacity(0.35)).frame(width: 38, height: 5).frame(maxWidth: .infinity)
                askBar(height: 50)
                Text("Favourites").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.5))
                favGrid(icon: 56)
                if !recents.isEmpty {
                    Text("Recents").font(.system(size: 13, weight: .semibold)).foregroundStyle(.white.opacity(0.5)).padding(.top, 4)
                    VStack(spacing: 0) {
                        ForEach(Array(recents.prefix(3).enumerated()), id: \.element.id) { i, e in
                            if i > 0 { Rectangle().fill(Color.white.opacity(0.12)).frame(height: 0.75).padding(.leading, 46) }
                            Button { open(e.url.absoluteString) } label: {
                                HStack(spacing: 12) {
                                    SiteIcon(url: e.url, name: e.title, size: 34)
                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(e.title).font(.system(size: 14.5, weight: .semibold)).lineLimit(1)
                                        Text(URLInput.display(e.url)).font(.system(size: 12, weight: .medium)).foregroundStyle(.white.opacity(0.5))
                                    }
                                    Spacer(minLength: 0)
                                }
                                .padding(.vertical, 8)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(SquishStyle())
                        }
                    }
                }
                defaultRow
            }
            .padding(.horizontal, 18).padding(.top, 8).padding(.bottom, 28)
            .lumenGlass(38)
        }
        .frame(minHeight: 700, alignment: .bottom)
    }

    /// 7. Tabs First: your open tabs, big, with the search bar on top.
    private var tabsLayout: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                TimelineView(.everyMinute) { ctx in
                    VStack(alignment: .leading, spacing: 4) {
                        Text(StartPageView.greeting(ctx.date)).font(.system(size: 30, weight: .bold)).kerning(-0.8)
                        Text("\(tabsCount == 1 ? "1 tab" : "\(tabsCount) tabs") open  ·  \(settings.contentBlocking ? "blocking on" : "blocking off")")
                            .font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.55))
                    }
                }
                Spacer()
                startMenu
            }
            askBar(height: 52, placeholder: "Search or enter website")
            if openTabs.isEmpty {
                Text("No other tabs open. Your favourites:").font(.system(size: 13, weight: .medium)).foregroundStyle(.white.opacity(0.55))
                favGrid(icon: 56).padding(.vertical, 12).startTile(26)
            } else {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 12) {
                    ForEach(openTabs.reversed()) { t in tabCard(t) }
                }
            }
            defaultRow
        }
        .padding(.horizontal, 24)
        .padding(.top, 12)
        .padding(.bottom, 24)
    }

    private func tabCard(_ t: BrowserTab) -> some View {
        Button { browser.select(t); Haptics.tap() } label: {
            VStack(spacing: 0) {
                HStack(spacing: 8) {
                    SiteIcon(url: t.url, name: t.displayTitle, size: 20)
                    Text(t.displayTitle).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                    Spacer(minLength: 0)
                    Button { withAnimation(Maison.spring) { browser.close(t) }; Haptics.tap() } label: {
                        Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).foregroundStyle(.white.opacity(0.6))
                            .frame(width: 26, height: 26)
                    }
                    .accessibilityLabel("Close \(t.displayTitle)")
                }
                .padding(.leading, 12).padding(.trailing, 6).frame(height: 40)
                ZStack {
                    Color.white.opacity(0.05)
                    if let img = t.snapshot {
                        Image(uiImage: img).resizable().scaledToFill()
                    } else {
                        SiteIcon(url: t.url, name: t.displayTitle, size: 52)
                    }
                }
                .frame(height: 200)
                .frame(maxWidth: .infinity)
                .clipped()
            }
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .startTile(24)
        }
        .buttonStyle(SquishStyle())
        .accessibilityLabel(t.displayTitle)
    }

    /// 8. Clock: a big clock, round gauges and your next page.
    private var clockLayout: some View {
        VStack(spacing: 20) {
            HStack { Spacer(); startMenu }
            TimelineView(.everyMinute) { ctx in
                VStack(spacing: 0) {
                    Text(ctx.date, format: .dateTime.weekday(.wide).day().month(.wide))
                        .font(.system(size: 18, weight: .semibold)).foregroundStyle(.white.opacity(0.85))
                    Text(ctx.date, format: .dateTime.hour(.defaultDigits(amPM: .omitted)).minute())
                        .font(.system(size: 108, weight: .semibold)).kerning(-3)
                        .lineLimit(1).minimumScaleFactor(0.6)
                        .contentTransition(.numericText())
                        .foregroundStyle(.white.opacity(0.95))
                }
                .accessibilityElement(children: .combine)
            }
            HStack(spacing: 18) {
                gauge("Blocking", value: settings.contentBlocking ? 1 : 0, inner: Image(systemName: settings.contentBlocking ? "checkmark.shield" : "shield.slash")) { chrome.present(.settings) }
                gauge("Tabs", value: min(Double(tabsCount) / 10, 1), inner: Text("\(tabsCount)").font(.system(size: 16, weight: .bold))) { chrome.present(.tabs) }
                gauge("Bookmarks", value: min(Double(library.bookmarks.count) / 20, 1), inner: Image(systemName: "book")) { chrome.showLibrary(.bookmarks) }
                if settings.aiEnabled {
                    gauge("Ask AI", value: 0, inner: Image(systemName: "sparkles")) { chrome.present(.ai) }
                }
            }
            askBar(height: 54, placeholder: "Search or enter website")
            Spacer(minLength: 120)
            if let r = resume {
                Button {
                    if let t = r.tab { browser.select(t) } else if let u = r.url { open(u.absoluteString) }
                } label: {
                    HStack(spacing: 12) {
                        SiteIcon(url: r.url, name: r.title, size: 38)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Pick up: \(r.title)").font(.system(size: 15, weight: .semibold)).lineLimit(1)
                            Text(r.site).font(.system(size: 13)).foregroundStyle(.white.opacity(0.72)).lineLimit(1)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "arrow.right").font(.system(size: 14, weight: .semibold)).foregroundStyle(.white.opacity(0.6))
                    }
                    .padding(14)
                    .lumenGlass(24)
                }
                .buttonStyle(SquishStyle())
            }
            defaultRow
        }
        .padding(.horizontal, 24)
        .padding(.top, 8)
        .padding(.bottom, 24)
        .frame(minHeight: 680)
    }

    private func gauge<V: View>(_ label: String, value: Double, inner: V, run: @escaping () -> Void) -> some View {
        Button(action: run) {
            VStack(spacing: 12) {
                ZStack {
                    Circle().trim(from: 0, to: value).stroke(Color.white, style: StrokeStyle(lineWidth: 3.5, lineCap: .round))
                        .rotationEffect(.degrees(-90)).padding(5)
                    inner.font(.system(size: 20, weight: .semibold))
                }
                .frame(width: 64, height: 64)
                .lumenGlass(32)
                Text(label).font(.system(size: 11.5, weight: .medium)).foregroundStyle(.white.opacity(0.78))
            }
        }
        .buttonStyle(SquishStyle())
        .accessibilityLabel(label)
    }

    // MARK: Helpers

    static func shortName(_ title: String, _ url: URL) -> String {
        let first = title.components(separatedBy: CharacterSet(charactersIn: "-|:")).first?
            .trimmingCharacters(in: .whitespaces) ?? ""
        return first.isEmpty ? URLInput.display(url) : first
    }

    static func greeting(_ date: Date) -> String {
        let h = Calendar.current.component(.hour, from: date)
        if h < 5 { return "Good night" }
        if h < 12 { return "Good morning" }
        if h < 18 { return "Good afternoon" }
        return "Good evening"
    }
}

// MARK: - Settings: Start Page picker

struct StartPagePicker: View {
    @EnvironmentObject var settings: SettingsStore

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                group("Featured", StartLayout.featured)
                group("More layouts", StartLayout.more)
                VStack(alignment: .leading, spacing: 10) {
                    SectionCaption(text: "Wallpaper")
                    HStack(spacing: 12) {
                        ForEach(Wallpaper.allCases) { w in
                            Button { withAnimation(Maison.snappy) { settings.wallpaper = w }; Haptics.select() } label: {
                                VStack(spacing: 6) {
                                    Group {
                                        if let name = w.image { Image(name).resizable().scaledToFill() }
                                        else if w == .colour { WispGradient(palette: settings.appIcon.palette, dark: WispPalette.prefersDark(settings.appearance)) }
                                        else { LinearGradient(colors: [Color(white: 0.16), Color(white: 0.04)], startPoint: .top, endPoint: .bottom) }
                                    }
                                    .frame(height: 120).frame(maxWidth: .infinity).clipped()
                                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous)
                                        .strokeBorder(settings.wallpaper == w ? Maison.accent : Maison.hairline, lineWidth: settings.wallpaper == w ? 3 : 1))
                                    Text(w.name).font(Maison.ui(12, .medium, relativeTo: .caption)).foregroundStyle(Maison.text)
                                }
                            }
                            .buttonStyle(SquishStyle())
                            .accessibilityAddTraits(settings.wallpaper == w ? .isSelected : [])
                        }
                    }
                    Text("The wallpaper shows on the photo layouts: Cards, Smoked Glass, Centre, Sheet and Clock. Icon Colours follows the app icon you choose in Settings, App Icon.")
                        .font(Maison.ui(12, relativeTo: .caption)).foregroundStyle(Maison.muted)
                }
            }
            .padding(18)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .background(Maison.background)
        .navigationTitle("Start Page")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func group(_ title: String, _ layouts: [StartLayout]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionCaption(text: title)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 12)], spacing: 16) {
                ForEach(layouts) { l in
                    Button { withAnimation(Maison.snappy) { settings.startLayout = l }; Haptics.select() } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            Image(l.preview).resizable().scaledToFit()
                                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous)
                                    .strokeBorder(settings.startLayout == l ? Maison.accent : Maison.hairline, lineWidth: settings.startLayout == l ? 3 : 1))
                                .overlay(alignment: .topTrailing) {
                                    if settings.startLayout == l {
                                        Image(systemName: "checkmark.circle.fill").font(.system(size: 22)).foregroundStyle(.white, Maison.accent)
                                            .padding(8)
                                    }
                                }
                            Text(l.name).font(Maison.ui(14, .semibold)).foregroundStyle(Maison.text)
                            Text(l.detail).font(Maison.ui(12, relativeTo: .caption)).foregroundStyle(Maison.muted)
                                .lineLimit(3).fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .buttonStyle(SquishStyle())
                    .accessibilityAddTraits(settings.startLayout == l ? .isSelected : [])
                }
            }
        }
    }
}
