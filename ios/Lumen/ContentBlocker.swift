import Foundation
import WebKit
import Combine

/// Builds Lumen's ad and tracker rules for WKContentRuleListStore. Pure, so it can be tested.
enum BlockerRules {
    /// WebKit refuses lists over 150,000 rules; Lumen stays far below.
    static let ruleLimit = 150_000

    /// Hides the few ad containers that are left empty once their ads are blocked.
    static let hiddenSelectors = [
        "ins.adsbygoogle",
        "[id^=\"div-gpt-ad\"]",
        "[id^=\"google_ads_iframe\"]",
        "#taboola-below-article-thumbnails",
        ".trc_related_container",
        ".OUTBRAIN",
        "[data-google-query-id]",
    ]

    /// Hosts (and host/path prefixes) from the bundled list: comments and blanks dropped, lowercased, no duplicates.
    static func entries(from text: String) -> [String] {
        var seen = Set<String>()
        var out: [String] = []
        for line in text.split(whereSeparator: \.isNewline) {
            let s = line.trimmingCharacters(in: .whitespaces).lowercased()
            guard !s.isEmpty, !s.hasPrefix("#"), !s.contains(" "), seen.insert(s).inserted else { continue }
            out.append(s)
        }
        return out
    }

    static func escape(_ s: String) -> String {
        var out = ""
        for ch in s {
            if ".*+?^$()[]{}|\\".contains(ch) { out.append("\\") }
            out.append(ch)
        }
        return out
    }

    /// A url-filter that matches the host, any subdomain of it, and (for "host/path") that path prefix.
    static func urlFilter(_ entry: String) -> String {
        let parts = entry.split(separator: "/", maxSplits: 1, omittingEmptySubsequences: false)
        let host = escape(String(parts[0]))
        if parts.count > 1 {
            return "^[^:]+://+([^:/]+\\.)?" + host + "/" + escape(String(parts[1]))
        }
        return "^[^:]+://+([^:/]+\\.)?" + host + "[:/]"
    }

    /// The if-top-url pattern for a site where the person turned blocking off.
    static func topURLPattern(_ host: String) -> String {
        "^[^:]+://+([^:/]+\\.)?" + escape(host) + "[:/]"
    }

    static func rules(entries: [String], exceptions: [String]) -> [[String: Any]] {
        var rules: [[String: Any]] = entries.map { e in
            ["trigger": ["url-filter": urlFilter(e), "load-type": ["third-party"]] as [String: Any],
             "action": ["type": "block"]] as [String: Any]
        }
        rules.append(["trigger": ["url-filter": ".*"] as [String: Any],
                      "action": ["type": "css-display-none", "selector": hiddenSelectors.joined(separator: ", ")] as [String: Any]])
        let sites = Array(Set(exceptions.map { $0.lowercased() })).sorted()
        if !sites.isEmpty {
            // Last, so it switches off everything above on those sites.
            rules.append(["trigger": ["url-filter": ".*", "if-top-url": sites.map(topURLPattern)] as [String: Any],
                          "action": ["type": "ignore-previous-rules"] as [String: Any]])
        }
        return rules
    }

    static func json(entries: [String], exceptions: [String]) -> String {
        let data = (try? JSONSerialization.data(withJSONObject: rules(entries: entries, exceptions: exceptions),
                                                options: [.sortedKeys, .withoutEscapingSlashes])) ?? Data("[]".utf8)
        return String(decoding: data, as: UTF8.self)
    }

    /// A stable 64-bit FNV-1a hash, so the compiled list is cached under a name that changes with its content.
    static func fingerprint(_ s: String) -> String {
        var h: UInt64 = 0xcbf29ce484222325
        for b in s.utf8 { h = (h ^ UInt64(b)) &* 0x100000001b3 }
        return String(h, radix: 16)
    }

    static func bundledEntries() -> [String] {
        guard let url = Bundle.main.url(forResource: "blocklist", withExtension: "txt"),
              let text = try? String(contentsOf: url, encoding: .utf8) else { return [] }
        return entries(from: text)
    }

    /// "www.example.com" and "example.com" are the same site for the per-site switch.
    static func siteKey(_ host: String?) -> String? {
        guard var h = host?.lowercased(), !h.isEmpty else { return nil }
        if h.hasPrefix("www.") { h = String(h.dropFirst(4)) }
        return h
    }
}

/// Compiles the rules once (cached by WebKit across launches) and recompiles when the per-site list changes.
final class ContentBlocker: ObservableObject {
    static let shared = ContentBlocker()

    @Published private(set) var ruleList: WKContentRuleList?
    @Published private(set) var exceptions: [String]
    @Published private(set) var ruleCount = 0

    private let defaultsKey = "blockerExceptions"
    private var entries: [String] = []
    private var compiling: String?

    init() {
        exceptions = UserDefaults.standard.stringArray(forKey: defaultsKey) ?? []
    }

    func prepare(completion: (() -> Void)? = nil) {
        if entries.isEmpty { entries = BlockerRules.bundledEntries() }
        let json = BlockerRules.json(entries: entries, exceptions: exceptions)
        let id = "lumen-" + BlockerRules.fingerprint(json)
        guard compiling != id else { completion?(); return }
        compiling = id
        let count = entries.count + 1 + (exceptions.isEmpty ? 0 : 1)
        guard let store = WKContentRuleListStore.default() else { return }
        store.lookUpContentRuleList(forIdentifier: id) { [weak self] found, _ in
            if let found {
                self?.finish(found, id: id, count: count, completion: completion)
                return
            }
            store.compileContentRuleList(forIdentifier: id, encodedContentRuleList: json) { list, error in
                if let list {
                    self?.finish(list, id: id, count: count, completion: completion)
                } else {
                    NSLog("Lumen content blocking did not compile: \(String(describing: error))")
                    DispatchQueue.main.async { self?.compiling = nil; completion?() }
                }
            }
        }
    }

    private func finish(_ list: WKContentRuleList, id: String, count: Int, completion: (() -> Void)?) {
        DispatchQueue.main.async {
            guard self.compiling == id else { return }
            self.ruleCount = count
            self.ruleList = list
            completion?()
            self.removeStale(keeping: id)
        }
    }

    private func removeStale(keeping id: String) {
        guard let store = WKContentRuleListStore.default() else { return }
        store.getAvailableContentRuleListIdentifiers { ids in
            for old in ids ?? [] where old.hasPrefix("lumen-") && old != id {
                store.removeContentRuleList(forIdentifier: old) { _ in }
            }
        }
    }

    func isBlocking(on host: String?) -> Bool {
        guard let key = BlockerRules.siteKey(host) else { return true }
        return !exceptions.contains(key)
    }

    /// Turns blocking off (or back on) for one site. `completion` runs once the new rules are in place.
    func setBlocking(_ on: Bool, for host: String?, completion: (() -> Void)? = nil) {
        guard let key = BlockerRules.siteKey(host) else { return }
        if on { exceptions.removeAll { $0 == key } } else if !exceptions.contains(key) { exceptions.append(key) }
        UserDefaults.standard.set(exceptions, forKey: defaultsKey)
        prepare(completion: completion)
    }

    func removeExceptions(at offsets: IndexSet) {
        exceptions.remove(atOffsets: offsets)
        UserDefaults.standard.set(exceptions, forKey: defaultsKey)
        prepare()
    }
}
