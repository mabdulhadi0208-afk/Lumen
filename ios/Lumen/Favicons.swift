import SwiftUI
import UIKit

/// Real site icons for favourites, recents and tabs. Each site's own touch icon (the one it gives iPhones for the Home
/// Screen), else its favicon, fetched from that site only, without cookies, and kept in Caches. Nothing goes to a third
/// party icon service.
final class FaviconStore: ObservableObject {
    static let shared = FaviconStore()

    @Published private(set) var images: [String: UIImage] = [:]
    private var loading: Set<String> = []
    private var failed: [String: Date] = [:]
    private let dir: URL
    private let session: URLSession

    init() {
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        dir = caches.appendingPathComponent("Favicons", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 8
        config.httpAdditionalHeaders = ["User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"]
        session = URLSession(configuration: config)
    }

    static func key(_ url: URL) -> String? {
        guard let host = url.host?.lowercased(), !host.isEmpty else { return nil }
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }

    func image(for url: URL) -> UIImage? {
        guard let k = FaviconStore.key(url) else { return nil }
        return images[k]
    }

    func load(_ url: URL) {
        guard let k = FaviconStore.key(url), images[k] == nil, !loading.contains(k) else { return }
        if let at = failed[k], Date().timeIntervalSince(at) < 600 { return }
        let file = dir.appendingPathComponent(k + ".png")
        if let img = UIImage(contentsOfFile: file.path) {
            images[k] = img
            return
        }
        loading.insert(k)
        let host = url.host ?? k
        Task.detached(priority: .utility) { [session] in
            let img = await FaviconStore.fetch(host: host, session: session)
            if let img, let data = img.pngData() { try? data.write(to: file, options: .atomic) }
            await MainActor.run {
                self.loading.remove(k)
                if let img { self.images[k] = img } else { self.failed[k] = Date() }
            }
        }
    }

    /// Candidates in order: the page's apple-touch-icon links (largest first), /apple-touch-icon.png, the page's
    /// icon links (largest first, no SVG), /favicon.ico.
    static func fetch(host: String, session: URLSession) async -> UIImage? {
        guard let home = URL(string: "https://\(host)/") else { return nil }
        var touch: [(URL, Int)] = []
        var icons: [(URL, Int)] = []
        var base = home
        if let (data, response) = try? await session.data(from: home) {
            base = response.url ?? home
            let html = String(decoding: data.prefix(400_000), as: UTF8.self)
            for link in links(in: html) {
                guard let href = link["href"], let u = URL(string: href, relativeTo: base)?.absoluteURL else { continue }
                if u.pathExtension.lowercased() == "svg" { continue }
                let rel = (link["rel"] ?? "").lowercased()
                let size = Int((link["sizes"] ?? "").lowercased().split(separator: "x").first ?? "") ?? 0
                if rel.contains("apple-touch-icon") { touch.append((u, size == 0 ? 180 : size)) }
                else if rel.split(separator: " ").contains("icon") { icons.append((u, size)) }
            }
        }
        let root = URL(string: "/", relativeTo: base)?.absoluteURL ?? home
        var tries = touch.sorted { $0.1 > $1.1 }.map(\.0)
        if let u = URL(string: "apple-touch-icon.png", relativeTo: root) { tries.append(u.absoluteURL) }
        tries += icons.sorted { $0.1 > $1.1 }.map(\.0)
        if let u = URL(string: "favicon.ico", relativeTo: root) { tries.append(u.absoluteURL) }
        var seen = Set<String>()
        for u in tries where seen.insert(u.absoluteString).inserted {
            guard let (data, response) = try? await session.data(from: u),
                  (response as? HTTPURLResponse)?.statusCode ?? 200 < 400,
                  let img = UIImage(data: data), img.size.width >= 16 else { continue }
            return img
        }
        return nil
    }

    /// The attributes of every <link> tag in a page.
    static func links(in html: String) -> [[String: String]] {
        guard let tag = try? NSRegularExpression(pattern: "<link\\b[^>]*>", options: [.caseInsensitive]),
              let attr = try? NSRegularExpression(pattern: "([a-zA-Z-]+)\\s*=\\s*(\"[^\"]*\"|'[^']*'|[^\\s>]+)") else { return [] }
        let ns = html as NSString
        return tag.matches(in: html, range: NSRange(location: 0, length: ns.length)).map { m in
            let t = ns.substring(with: m.range) as NSString
            var out: [String: String] = [:]
            for a in attr.matches(in: t as String, range: NSRange(location: 0, length: t.length)) {
                let name = t.substring(with: a.range(at: 1)).lowercased()
                var value = t.substring(with: a.range(at: 2))
                if value.hasPrefix("\"") || value.hasPrefix("'") { value = String(value.dropFirst().dropLast()) }
                out[name] = value.replacingOccurrences(of: "&amp;", with: "&")
            }
            return out
        }
    }
}

/// A site's icon in a rounded square. Big touch icons fill it; small favicons sit on white; a monogram until loaded.
struct SiteIcon: View {
    let url: URL?
    let name: String
    var size: CGFloat = 56
    @ObservedObject private var store = FaviconStore.shared

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: size * 0.27, style: .continuous)
        Group {
            if let url, let img = store.image(for: url) {
                if img.size.width >= 96 {
                    Image(uiImage: img).resizable().interpolation(.high).scaledToFill()
                } else {
                    Image(uiImage: img).resizable().interpolation(.high).scaledToFit()
                        .padding(size * 0.2)
                        .background(Color.white)
                }
            } else {
                Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
                    .font(.system(size: size * 0.42, weight: .semibold, design: .rounded))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color.white.opacity(0.14))
            }
        }
        .frame(width: size, height: size)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color.white.opacity(0.14), lineWidth: 0.5))
        .onAppear { if let url { store.load(url) } }
        .accessibilityHidden(true)
    }
}
