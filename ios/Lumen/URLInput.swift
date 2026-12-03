import Foundation

enum SearchEngine: String, CaseIterable, Identifiable {
    case google, duckduckgo, bing, ecosia

    var id: String { rawValue }

    var name: String {
        switch self {
        case .google: return "Google"
        case .duckduckgo: return "DuckDuckGo"
        case .bing: return "Bing"
        case .ecosia: return "Ecosia"
        }
    }

    var base: String {
        switch self {
        case .google: return "https://www.google.com/search?q="
        case .duckduckgo: return "https://duckduckgo.com/?q="
        case .bing: return "https://www.bing.com/search?q="
        case .ecosia: return "https://www.ecosia.org/search?q="
        }
    }

    func searchURL(_ query: String) -> URL? {
        var allowed = CharacterSet.urlQueryAllowed
        allowed.remove(charactersIn: "&+=?#")
        let q = query.addingPercentEncoding(withAllowedCharacters: allowed) ?? query
        return URL(string: base + q)
    }
}

/// Turns what the person typed into a URL: a web address when it looks like one, else a search.
enum URLInput {
    static func resolve(_ raw: String, engine: SearchEngine) -> URL? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty { return nil }
        if let url = asAddress(text) { return url }
        return engine.searchURL(text)
    }

    static func asAddress(_ text: String) -> URL? {
        if text.contains(" ") { return nil }
        let lower = text.lowercased()
        if lower.hasPrefix("http://") || lower.hasPrefix("https://") {
            guard let url = URL(string: text), let host = url.host, !host.isEmpty else { return nil }
            return url
        }
        if lower.hasPrefix("about:") { return URL(string: text) }
        let hostPart = lower.split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? lower
        let hostOnly = hostPart.split(separator: ":").first.map(String.init) ?? hostPart
        if hostOnly == "localhost" { return URL(string: "http://" + text) }
        if isIPv4(hostOnly) { return URL(string: "http://" + text) }
        let labels = hostOnly.split(separator: ".", omittingEmptySubsequences: false)
        guard labels.count >= 2, labels.allSatisfy({ !$0.isEmpty }) else { return nil }
        guard let tld = labels.last, tld.count >= 2, tld.allSatisfy({ $0.isLetter }) else { return nil }
        let ok = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-."))
        guard hostOnly.unicodeScalars.allSatisfy({ ok.contains($0) }) else { return nil }
        return URL(string: "https://" + text)
    }

    static func isIPv4(_ s: String) -> Bool {
        let parts = s.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 4 else { return false }
        return parts.allSatisfy { p in
            guard let n = Int(p), String(n) == p else { return false }
            return n >= 0 && n <= 255
        }
    }

    /// The text shown in the address bar for a page: the host without "www.".
    static func display(_ url: URL?) -> String {
        guard let url = url else { return "" }
        guard let host = url.host else { return url.absoluteString }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
}
