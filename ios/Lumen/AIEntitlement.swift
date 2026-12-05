import Foundation
import Security

/// Lumen AI stays free, for good, for everyone who used it before a paid built-in AI exists.
///
/// The flag `aiLegacyFree` is set the first time someone saves an Anthropic key or uses Lumen AI, and at launch
/// for anyone who already has a key saved (people coming from 1.1). It is never cleared, also not when the key
/// is removed. It lives in two places: the Keychain on this device, and iCloud key-value storage, so it survives
/// a reinstall and reaches the person's other devices. Each place also keeps the date it was first granted; the
/// earliest date seen anywhere wins and is written back to the other place. See ios/README.md for how a future
/// paid AI must honour it.
struct LegacyGrant: Equatable {
    var since: Date?
}

/// One place the grant is kept.
protocol LegacyGrantStore: AnyObject {
    func read() -> LegacyGrant?
    func write(_ grant: LegacyGrant)
}

@MainActor
final class AIEntitlement: ObservableObject {
    nonisolated static let flagKey = "aiLegacyFree"
    nonisolated static let sinceKey = "aiLegacyFreeSince"

    static let shared = AIEntitlement(stores: [KeychainGrantStore(), KeyValueGrantStore(NSUbiquitousKeyValueStore.default)],
                                      observeCloud: true)

    @Published private(set) var legacyFree = false
    @Published private(set) var grantedAt: Date?

    private let stores: [LegacyGrantStore]
    private let now: () -> Date
    private var observer: NSObjectProtocol?

    init(stores: [LegacyGrantStore], now: @escaping () -> Date = Date.init, observeCloud: Bool = false) {
        self.stores = stores
        self.now = now
        if observeCloud {
            NSUbiquitousKeyValueStore.default.synchronize()
            observer = NotificationCenter.default.addObserver(
                forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: nil, queue: .main
            ) { [weak self] _ in
                MainActor.assumeIsolated { self?.refresh() }
            }
        }
        refresh()
    }

    deinit {
        if let observer { NotificationCenter.default.removeObserver(observer) }
    }

    /// Reads every store, takes the earliest grant and writes it to any store that is missing it.
    func refresh() {
        let found = stores.compactMap { $0.read() }
        guard !found.isEmpty else { return }
        let merged = LegacyGrant(since: found.compactMap(\.since).min())
        for s in stores where s.read() != merged { s.write(merged) }
        legacyFree = true
        grantedAt = merged.since
    }

    /// Grants the flag if it is not set yet. Calling it again keeps the first date.
    func grant() {
        refresh()
        if legacyFree { return }
        let g = LegacyGrant(since: now())
        for s in stores { s.write(g) }
        legacyFree = true
        grantedAt = g.since
    }

    /// At launch and when Lumen comes forward: someone who already has a key (from 1.1) gets the flag.
    func check(hasKey: () -> Bool) {
        refresh()
        if !legacyFree, hasKey() { grant() }
    }
}

/// The Keychain, this device only (kept across a reinstall on the same device).
final class KeychainGrantStore: LegacyGrantStore {
    private let service: String
    private let account = AIEntitlement.flagKey

    init(service: String = "com.getlumen.info.lumen.entitlement") { self.service = service }

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    func read() -> LegacyGrant? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return KeychainGrantStore.decode(data)
    }

    func write(_ grant: LegacyGrant) {
        let data = KeychainGrantStore.encode(grant)
        let status = SecItemUpdate(query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecItemNotFound {
            var q = query
            q[kSecValueData as String] = data
            q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(q as CFDictionary, nil)
        }
    }

    /// "granted" plus the first date as seconds since 1970, for example "granted 1796515200".
    static func encode(_ g: LegacyGrant) -> Data {
        Data((g.since.map { "granted \(Int64($0.timeIntervalSince1970))" } ?? "granted").utf8)
    }

    static func decode(_ data: Data) -> LegacyGrant? {
        guard let s = String(data: data, encoding: .utf8), s.hasPrefix("granted") else { return nil }
        let rest = s.dropFirst("granted".count).trimmingCharacters(in: .whitespaces)
        return LegacyGrant(since: Double(rest).map { Date(timeIntervalSince1970: $0) })
    }
}

/// A key-value store: NSUbiquitousKeyValueStore (iCloud) in the app, UserDefaults in the tests.
protocol GrantKeyValues: AnyObject {
    func bool(forKey key: String) -> Bool
    func double(forKey key: String) -> Double
    func set(_ value: Bool, forKey key: String)
    func set(_ value: Double, forKey key: String)
}

extension NSUbiquitousKeyValueStore: GrantKeyValues {}
extension UserDefaults: GrantKeyValues {}

final class KeyValueGrantStore: LegacyGrantStore {
    private let kv: GrantKeyValues

    init(_ kv: GrantKeyValues) { self.kv = kv }

    func read() -> LegacyGrant? {
        guard kv.bool(forKey: AIEntitlement.flagKey) else { return nil }
        let t = kv.double(forKey: AIEntitlement.sinceKey)
        return LegacyGrant(since: t > 0 ? Date(timeIntervalSince1970: t) : nil)
    }

    func write(_ grant: LegacyGrant) {
        kv.set(true, forKey: AIEntitlement.flagKey)
        if let since = grant.since { kv.set(since.timeIntervalSince1970.rounded(.down), forKey: AIEntitlement.sinceKey) }
        (kv as? NSUbiquitousKeyValueStore)?.synchronize()
    }
}
