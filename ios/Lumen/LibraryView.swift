import SwiftUI

/// Bookmarks, History and Downloads in one place.
struct LibraryView: View {
    enum Pane: String, CaseIterable, Identifiable {
        case bookmarks = "Bookmarks", history = "History", downloads = "Downloads"
        var id: String { rawValue }
    }

    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var downloads: DownloadManager
    @Environment(\.dismiss) private var dismiss
    @State var pane: Pane
    @State private var query = ""
    @State private var confirmClear = false
    @State private var renaming: Bookmark?
    @State private var newTitle = ""

    var body: some View {
        NavigationStack {
            List {
                switch pane {
                case .bookmarks: bookmarksList
                case .history: historyList
                case .downloads: downloadsList
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(Maison.background)
            .safeAreaInset(edge: .top) {
                Picker("Show", selection: $pane.animation(Maison.spring)) {
                    ForEach(Pane.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                .frame(maxWidth: 420)
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity)
                .background(Maison.background)
            }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic),
                        prompt: "Search \(pane.rawValue.lowercased())")
            .navigationTitle(pane.rawValue)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.font(Maison.ui(16, .semibold))
                }
                if pane == .history && !library.history.isEmpty {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("Clear") { confirmClear = true }
                    }
                }
                if pane == .downloads && downloads.items.contains(where: { $0.state != .running }) {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("Clear") { downloads.clearFinished() }
                    }
                }
            }
            .confirmationDialog("Clear all history?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear History", role: .destructive) { library.clearHistory() }
            }
            .alert("Rename Bookmark", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
                TextField("Title", text: $newTitle)
                Button("Save") { if let b = renaming { library.renameBookmark(b, to: newTitle) } }
                Button("Cancel", role: .cancel) {}
            }
        }
        .onChange(of: pane) { _, _ in Haptics.select() }
    }

    private func matches(_ title: String, _ url: URL) -> Bool {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty || title.lowercased().contains(q) || url.absoluteString.lowercased().contains(q)
    }

    private func open(_ url: URL) {
        if let cur = browser.current, cur.isNewTab || !cur.isPrivate {
            cur.load(url)
        } else {
            browser.newTab(url: url, isPrivate: false)
        }
        browser.save()
        Haptics.tap()
        dismiss()
    }

    // MARK: Bookmarks

    @ViewBuilder
    private var bookmarksList: some View {
        let items = library.bookmarks.filter { matches($0.title, $0.url) }
        if items.isEmpty {
            EmptyPane(title: query.isEmpty ? "No bookmarks yet" : "Nothing found",
                      detail: query.isEmpty ? "Tap the star or choose Add Bookmark in the More menu to keep a page here." : "")
        } else {
            Section {
                ForEach(items) { b in
                    Button { open(b.url) } label: { SiteRow(title: b.title, url: b.url, icon: "star.fill") }
                        .swipeActions {
                            Button(role: .destructive) { library.removeBookmark(b) } label: { Label("Delete", systemImage: "trash") }
                            Button { newTitle = b.title; renaming = b } label: { Label("Rename", systemImage: "pencil") }
                                .tint(Maison.accent)
                        }
                        .contextMenu {
                            Button { open(b.url) } label: { Label("Open", systemImage: "arrow.up.right") }
                            Button { browser.newTab(url: b.url, isPrivate: true); dismiss() } label: {
                                Label("Open in Private Tab", systemImage: "eye.slash")
                            }
                            Button { UIPasteboard.general.url = b.url } label: { Label("Copy Link", systemImage: "link") }
                            Button { newTitle = b.title; renaming = b } label: { Label("Rename", systemImage: "pencil") }
                            Button(role: .destructive) { library.removeBookmark(b) } label: { Label("Delete", systemImage: "trash") }
                        }
                }
            }
        }
    }

    // MARK: History

    @ViewBuilder
    private var historyList: some View {
        let items = library.history.filter { matches($0.title, $0.url) }
        if items.isEmpty {
            EmptyPane(title: query.isEmpty ? "No history" : "Nothing found",
                      detail: query.isEmpty ? "Pages you visit show up here. Private tabs are never remembered." : "")
        } else {
            ForEach(HistoryGroup.group(items), id: \.title) { group in
                Section(group.title) {
                    ForEach(group.entries) { e in
                        Button { open(e.url) } label: {
                            SiteRow(title: e.title, url: e.url, icon: nil,
                                    trailing: e.lastVisit.formatted(date: .omitted, time: .shortened))
                        }
                        .swipeActions {
                            Button(role: .destructive) { library.removeHistory(e) } label: { Label("Delete", systemImage: "trash") }
                        }
                    }
                }
            }
        }
    }

    // MARK: Downloads

    @ViewBuilder
    private var downloadsList: some View {
        let items = downloads.items.filter { matches($0.filename, $0.source ?? $0.fileURL) }
        if items.isEmpty {
            EmptyPane(title: query.isEmpty ? "No downloads" : "Nothing found",
                      detail: query.isEmpty ? "Files you download are saved to Files, On My iPhone, Lumen, Downloads." : "")
        } else {
            Section {
                ForEach(items) { item in DownloadRow(item: item) }
            } footer: {
                Text("Saved in Files, On My \(UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"), Lumen, Downloads.")
            }
        }
    }
}

enum HistoryGroup {
    struct Group { let title: String; let entries: [HistoryEntry] }

    static func group(_ entries: [HistoryEntry], now: Date = Date(), calendar: Calendar = .current) -> [Group] {
        var order: [String] = []
        var map: [String: [HistoryEntry]] = [:]
        for e in entries {
            let t: String
            if calendar.isDateInToday(e.lastVisit) { t = "Today" }
            else if calendar.isDateInYesterday(e.lastVisit) { t = "Yesterday" }
            else if let d = calendar.dateComponents([.day], from: e.lastVisit, to: now).day, d < 7 { t = "This week" }
            else { t = "Earlier" }
            if map[t] == nil { order.append(t) }
            map[t, default: []].append(e)
        }
        return order.map { Group(title: $0, entries: map[$0] ?? []) }
    }
}

struct SiteRow: View {
    let title: String
    let url: URL
    let icon: String?
    var trailing: String?

    var body: some View {
        HStack(spacing: 12) {
            Monogram(name: title.isEmpty ? URLInput.display(url) : title, size: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(Maison.ui(15, .medium)).foregroundStyle(Maison.text).lineLimit(1)
                Text(SuggestionRanker.displayURL(url)).font(Maison.ui(12, relativeTo: .caption))
                    .foregroundStyle(Maison.muted).lineLimit(1)
            }
            Spacer(minLength: 0)
            if let trailing {
                Text(trailing).font(Maison.ui(12, relativeTo: .caption)).foregroundStyle(Maison.muted)
            }
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

struct DownloadRow: View {
    @ObservedObject var item: DownloadItem
    @EnvironmentObject var downloads: DownloadManager

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .regular))
                .foregroundStyle(item.state == .failed ? Maison.danger : Maison.accent)
                .frame(width: 34, height: 34)
                .background(Maison.accentSoft, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 4) {
                Text(item.filename).font(Maison.ui(15, .medium)).foregroundStyle(Maison.text).lineLimit(1)
                switch item.state {
                case .running:
                    ProgressView(value: item.progress).tint(Maison.accent)
                case .finished:
                    Text(ByteCountFormatter.string(fromByteCount: item.bytes, countStyle: .file))
                        .font(Maison.ui(12, relativeTo: .caption)).foregroundStyle(Maison.muted)
                case .failed:
                    Text("Did not finish").font(Maison.ui(12, relativeTo: .caption)).foregroundStyle(Maison.danger)
                }
            }
            Spacer(minLength: 0)
            if item.state == .finished {
                ShareLink(item: item.fileURL) {
                    Image(systemName: "square.and.arrow.up").foregroundStyle(Maison.text)
                        .frame(minWidth: 36, minHeight: 36)
                }
                .buttonStyle(.borderless)
                .accessibilityLabel("Share \(item.filename)")
            }
        }
        .padding(.vertical, 2)
        .swipeActions {
            if item.state != .running {
                Button(role: .destructive) { downloads.remove(item, deleteFile: true) } label: { Label("Delete", systemImage: "trash") }
            }
        }
        .contextMenu {
            if item.state == .finished {
                Button { openInFiles() } label: { Label("Show in Files", systemImage: "folder") }
            }
            if let s = item.source {
                Button { UIPasteboard.general.url = s } label: { Label("Copy Download Link", systemImage: "link") }
            }
            if item.state != .running {
                Button(role: .destructive) { downloads.remove(item, deleteFile: false) } label: {
                    Label("Remove from List", systemImage: "minus.circle")
                }
            }
        }
    }

    private var icon: String {
        switch item.state {
        case .running: return "arrow.down"
        case .failed: return "exclamationmark"
        case .finished:
            let ext = (item.filename as NSString).pathExtension.lowercased()
            if ["pdf"].contains(ext) { return "doc.richtext" }
            if ["png", "jpg", "jpeg", "gif", "heic", "webp"].contains(ext) { return "photo" }
            if ["zip", "gz", "tar", "rar", "7z"].contains(ext) { return "doc.zipper" }
            if ["mp3", "m4a", "wav", "aac"].contains(ext) { return "waveform" }
            if ["mp4", "mov", "m4v", "webm"].contains(ext) { return "film" }
            return "doc"
        }
    }

    private func openInFiles() {
        let path = item.fileURL.deletingLastPathComponent().path
        if let url = URL(string: "shareddocuments://" + (path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? path)) {
            UIApplication.shared.open(url)
        }
    }
}

struct EmptyPane: View {
    let title: String
    let detail: String

    var body: some View {
        VStack(spacing: 8) {
            Text(title).font(Maison.serif(30)).foregroundStyle(Maison.text)
            if !detail.isEmpty {
                Text(detail).font(Maison.ui(15)).foregroundStyle(Maison.muted).multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 50)
        .listRowBackground(Color.clear)
    }
}
