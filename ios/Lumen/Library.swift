import Foundation

struct Bookmark: Codable, Identifiable, Equatable {
    var id = UUID()
    var title: String
    var url: URL
    var added = Date()
}

struct HistoryEntry: Codable, Identifiable, Equatable {
    var id = UUID()
    var title: String
    var url: URL
    var lastVisit: Date
    var visitCount: Int
}

/// Bookmarks and history, kept as JSON in Application Support. Nothing leaves the device.
final class LibraryStore: ObservableObject {
    @Published private(set) var bookmarks: [Bookmark] = []
    @Published private(set) var history: [HistoryEntry] = []

    static var historyLimit = 2000

    private let directory: URL
    private let queue = DispatchQueue(label: "lumen.library", qos: .utility)

    private var bookmarksFile: URL { directory.appendingPathComponent("bookmarks.json") }
    private var historyFile: URL { directory.appendingPathComponent("history.json") }

    /// `directory` is for tests; the app uses Application Support/Lumen.
    init(directory: URL? = nil) {
        self.directory = directory ?? LibraryStore.defaultDirectory
        try? FileManager.default.createDirectory(at: self.directory, withIntermediateDirectories: true)
        let dec = JSONDecoder()
        dec.dateDecodingStrategy = .iso8601
        if let d = try? Data(contentsOf: bookmarksFile), let b = try? dec.decode([Bookmark].self, from: d) {
            bookmarks = b
        }
        if let d = try? Data(contentsOf: historyFile), let h = try? dec.decode([HistoryEntry].self, from: d) {
            history = h
        }
    }

    static var defaultDirectory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        return base.appendingPathComponent("Lumen", isDirectory: true)
    }

    /// The key two addresses share when they are the same page: no scheme, no "www.", no trailing slash or fragment.
    static func key(_ url: URL) -> String {
        var s = url.absoluteString
        if let hash = s.firstIndex(of: "#") { s = String(s[..<hash]) }
        for p in ["https://", "http://"] where s.lowercased().hasPrefix(p) { s = String(s.dropFirst(p.count)) }
        if s.lowercased().hasPrefix("www.") { s = String(s.dropFirst(4)) }
        while s.hasSuffix("/") { s.removeLast() }
        return s.lowercased()
    }

    static func isRecordable(_ url: URL) -> Bool {
        let scheme = url.scheme?.lowercased() ?? ""
        return (scheme == "http" || scheme == "https") && url.host != nil
    }

    // MARK: Bookmarks

    func isBookmarked(_ url: URL?) -> Bool {
        guard let url else { return false }
        let k = LibraryStore.key(url)
        return bookmarks.contains { LibraryStore.key($0.url) == k }
    }

    @discardableResult
    func toggleBookmark(url: URL, title: String) -> Bool {
        let k = LibraryStore.key(url)
        if let i = bookmarks.firstIndex(where: { LibraryStore.key($0.url) == k }) {
            bookmarks.remove(at: i)
            saveBookmarks()
            return false
        }
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        bookmarks.insert(Bookmark(title: name.isEmpty ? URLInput.display(url) : name, url: url), at: 0)
        saveBookmarks()
        return true
    }

    func addBookmark(url: URL, title: String) {
        if !isBookmarked(url) { toggleBookmark(url: url, title: title) }
    }

    func removeBookmarks(at offsets: IndexSet) {
        bookmarks.remove(atOffsets: offsets)
        saveBookmarks()
    }

    func removeBookmark(_ b: Bookmark) {
        bookmarks.removeAll { $0.id == b.id }
        saveBookmarks()
    }

    func renameBookmark(_ b: Bookmark, to title: String) {
        guard let i = bookmarks.firstIndex(where: { $0.id == b.id }) else { return }
        bookmarks[i].title = title
        saveBookmarks()
    }

    // MARK: History

    func recordVisit(url: URL, title: String, at date: Date = Date()) {
        guard LibraryStore.isRecordable(url) else { return }
        let k = LibraryStore.key(url)
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        if let i = history.firstIndex(where: { LibraryStore.key($0.url) == k }) {
            var e = history.remove(at: i)
            e.visitCount += 1
            e.lastVisit = date
            e.url = url
            if !name.isEmpty { e.title = name }
            history.insert(e, at: 0)
        } else {
            history.insert(HistoryEntry(title: name.isEmpty ? URLInput.display(url) : name, url: url,
                                        lastVisit: date, visitCount: 1), at: 0)
            if history.count > LibraryStore.historyLimit { history.removeLast(history.count - LibraryStore.historyLimit) }
        }
        saveHistory()
    }

    /// Updates the title of the latest visit once the page tells us its title.
    func updateTitle(url: URL, title: String) {
        let name = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        let k = LibraryStore.key(url)
        guard let i = history.firstIndex(where: { LibraryStore.key($0.url) == k }), history[i].title != name else { return }
        history[i].title = name
        saveHistory()
    }

    func removeHistory(_ e: HistoryEntry) {
        history.removeAll { $0.id == e.id }
        saveHistory()
    }

    func clearHistory() {
        history = []
        saveHistory()
    }

    // MARK: Saving

    private func saveBookmarks() { write(bookmarks, to: bookmarksFile) }
    private func saveHistory() { write(history, to: historyFile) }

    private func write<T: Encodable>(_ value: T, to file: URL) {
        queue.async {
            let enc = JSONEncoder()
            enc.dateEncodingStrategy = .iso8601
            guard let data = try? enc.encode(value) else { return }
            try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
    }

    /// Waits for pending writes (tests and the app going to the background).
    func flush() { queue.sync {} }
}
