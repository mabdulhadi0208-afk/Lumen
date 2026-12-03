import Foundation

struct Suggestion: Identifiable, Equatable {
    enum Kind: Equatable { case address, search, bookmark, history, engine }

    let kind: Kind
    let title: String
    let detail: String
    /// What to open: an address, or the text to search for.
    let input: String

    var id: String { "\(kind)|\(input)" }

    var icon: String {
        switch kind {
        case .address: return "globe"
        case .search, .engine: return "magnifyingglass"
        case .bookmark: return "star"
        case .history: return "clock"
        }
    }
}

/// Ranks address-bar suggestions from bookmarks, history and the search engine. Pure: no state, no I/O.
enum SuggestionRanker {
    static let maxSites = 5
    static let maxEngine = 4

    static func rank(query raw: String, bookmarks: [Bookmark], history: [HistoryEntry],
                     engineSuggestions: [String] = [], engine: SearchEngine,
                     now: Date = Date()) -> [Suggestion] {
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return [] }
        let lq = q.lowercased()

        struct Scored { let s: Suggestion; let score: Double; let key: String }
        var best: [String: Scored] = [:]

        func consider(_ url: URL, _ title: String, _ kind: Suggestion.Kind, bonus: Double) {
            let base = matchScore(lq, url: url, title: title)
            guard base > 0 else { return }
            let key = LibraryStore.key(url)
            let item = Scored(s: Suggestion(kind: kind, title: title.isEmpty ? URLInput.display(url) : title,
                                            detail: displayURL(url), input: url.absoluteString),
                              score: base + bonus, key: key)
            if let old = best[key] {
                // Keep the higher score; a bookmark wins the icon when both exist.
                let kind: Suggestion.Kind = (old.s.kind == .bookmark || kind == .bookmark) ? .bookmark : kind
                let merged = Suggestion(kind: kind, title: old.s.title, detail: old.s.detail, input: old.s.input)
                best[key] = Scored(s: merged, score: max(old.score, item.score) + 5, key: key)
            } else {
                best[key] = item
            }
        }

        for b in bookmarks { consider(b.url, b.title, .bookmark, bonus: 25) }
        for h in history {
            let days = now.timeIntervalSince(h.lastVisit) / 86_400
            let recency: Double = days < 1 ? 20 : days < 7 ? 10 : days < 30 ? 4 : 0
            consider(h.url, h.title, .history, bonus: Double(min(h.visitCount, 20)) * 2 + recency)
        }

        let sites = best.values.sorted {
            $0.score != $1.score ? $0.score > $1.score : $0.key < $1.key
        }

        var out: [Suggestion] = []
        // A strong hit (the host starts with what was typed) goes first, like a top hit.
        var rest = sites
        var topKey: String?
        if let top = sites.first, top.score >= 100 {
            out.append(top.s)
            topKey = top.key
            rest.removeFirst()
        }
        if let url = URLInput.asAddress(q), LibraryStore.key(url) != topKey {
            out.append(Suggestion(kind: .address, title: displayURL(url), detail: "Open address", input: url.absoluteString))
        }
        out.append(Suggestion(kind: .search, title: q, detail: "Search \(engine.name)", input: q))
        out.append(contentsOf: rest.prefix(maxSites - (topKey == nil ? 0 : 1)).map(\.s))

        var seen = Set([lq])
        var added = 0
        for e in engineSuggestions {
            let t = e.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !t.isEmpty, !seen.contains(t.lowercased()), added < maxEngine else { continue }
            seen.insert(t.lowercased())
            out.append(Suggestion(kind: .engine, title: t, detail: "", input: t))
            added += 1
        }
        return out
    }

    /// 0 means no match. Higher is better.
    static func matchScore(_ q: String, url: URL, title: String) -> Double {
        let host = (url.host ?? "").lowercased()
        let bareHost = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        let t = title.lowercased()
        let full = LibraryStore.key(url)
        if bareHost.hasPrefix(q) || host.hasPrefix(q) { return 100 }
        if full.hasPrefix(q) { return 90 }
        let words = t.split(whereSeparator: { !$0.isLetter && !$0.isNumber })
        if words.contains(where: { $0.hasPrefix(q) }) { return 60 }
        if bareHost.contains(q) { return 45 }
        if full.contains(q) { return 35 }
        if t.contains(q) { return 30 }
        return 0
    }

    static func displayURL(_ url: URL) -> String {
        var s = url.absoluteString
        for p in ["https://", "http://"] where s.hasPrefix(p) { s = String(s.dropFirst(p.count)) }
        if s.hasPrefix("www.") { s = String(s.dropFirst(4)) }
        if s.hasSuffix("/") { s.removeLast() }
        return s
    }

    /// Parses an OpenSearch suggestions answer: ["query", ["one", "two", ...], ...].
    static func parseOpenSearch(_ data: Data) -> [String] {
        guard let arr = try? JSONSerialization.jsonObject(with: data) as? [Any], arr.count >= 2,
              let list = arr[1] as? [Any] else { return [] }
        return list.compactMap { $0 as? String }
    }
}

extension SearchEngine {
    /// The engine's own suggestions endpoint (OpenSearch JSON). Only asked while you type in the address bar,
    /// and only when Search suggestions is on.
    func suggestURL(_ query: String) -> URL? {
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "&+=?#")
        guard let q = query.addingPercentEncoding(withAllowedCharacters: allowed) else { return nil }
        switch self {
        case .google: return URL(string: "https://suggestqueries.google.com/complete/search?client=firefox&q=" + q)
        case .duckduckgo: return URL(string: "https://duckduckgo.com/ac/?type=list&q=" + q)
        case .bing: return URL(string: "https://api.bing.com/osjson.aspx?query=" + q)
        case .ecosia: return URL(string: "https://ac.ecosia.org/autocomplete?type=list&q=" + q)
        }
    }

    func fetchSuggestions(_ query: String) async -> [String] {
        guard let url = suggestURL(query) else { return [] }
        var req = URLRequest(url: url, timeoutInterval: 3)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              (resp as? HTTPURLResponse)?.statusCode == 200 else { return [] }
        return SuggestionRanker.parseOpenSearch(data)
    }
}
