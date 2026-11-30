import SwiftUI
import WebKit

/// One tab: a WKWebView and the bits of its state the chrome shows.
final class BrowserTab: NSObject, ObservableObject, Identifiable, WKUIDelegate, WKNavigationDelegate {
    let id = UUID()
    let webView: WKWebView
    @Published var title: String = ""
    @Published var url: URL?
    @Published var canGoBack = false
    @Published var canGoForward = false
    @Published var progress: Double = 0
    @Published var isLoading = false
    @Published var snapshot: UIImage?

    private var observers: [NSKeyValueObservation] = []
    private let refresher = UIRefreshControl()
    var onFinish: (() -> Void)?

    init(url: URL? = nil) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.allowsInlineMediaPlayback = true
        webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = true
        webView.isOpaque = false
        webView.backgroundColor = .clear
        super.init()
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.scrollView.refreshControl = refresher
        refresher.addTarget(self, action: #selector(pulled), for: .valueChanged)

        observers = [
            webView.observe(\.title, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async { self?.title = wv.title ?? "" }
            },
            webView.observe(\.url, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async { if let u = wv.url { self?.url = u } }
            },
            webView.observe(\.canGoBack, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async { self?.canGoBack = wv.canGoBack }
            },
            webView.observe(\.canGoForward, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async { self?.canGoForward = wv.canGoForward }
            },
            webView.observe(\.estimatedProgress, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async { self?.progress = wv.estimatedProgress }
            },
            webView.observe(\.isLoading, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async {
                    self?.isLoading = wv.isLoading
                    if !wv.isLoading { self?.refresher.endRefreshing() }
                }
            },
        ]
        if let url = url { load(url) }
    }

    var isNewTab: Bool { url == nil }

    var displayTitle: String {
        if isNewTab { return "New Tab" }
        return title.isEmpty ? URLInput.display(url) : title
    }

    func load(_ url: URL) {
        self.url = url
        webView.load(URLRequest(url: url))
    }

    @objc private func pulled() {
        if isNewTab { refresher.endRefreshing() } else { webView.reload() }
    }

    // Links that ask for a new window open in this tab.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if navigationAction.targetFrame == nil, let u = navigationAction.request.url {
            webView.load(URLRequest(url: u))
        }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refresher.endRefreshing()
        onFinish?()
    }

    func takeSnapshot() {
        guard !isNewTab, webView.bounds.width > 0 else { return }
        let cfg = WKSnapshotConfiguration()
        cfg.snapshotWidth = 360
        webView.takeSnapshot(with: cfg) { [weak self] image, _ in
            if let image = image { self?.snapshot = image }
        }
    }
}

final class BrowserStore: ObservableObject {
    @Published var tabs: [BrowserTab] = []
    @Published var selectedID: UUID?

    private let key = "openTabs"

    init() {
        let saved = UserDefaults.standard.stringArray(forKey: key) ?? []
        tabs = saved.compactMap { URL(string: $0) }.map { BrowserTab(url: $0) }
        if tabs.isEmpty { tabs = [BrowserTab()] }
        for tab in tabs { tab.onFinish = { [weak self] in self?.save() } }
        selectedID = tabs.last?.id
    }

    var current: BrowserTab? {
        tabs.first { $0.id == selectedID } ?? tabs.last
    }

    @discardableResult
    func newTab(url: URL? = nil) -> BrowserTab {
        let tab = BrowserTab(url: url)
        tab.onFinish = { [weak self] in self?.save() }
        tabs.append(tab)
        selectedID = tab.id
        save()
        return tab
    }

    func close(_ tab: BrowserTab) {
        guard let i = tabs.firstIndex(where: { $0.id == tab.id }) else { return }
        tabs.remove(at: i)
        if tabs.isEmpty {
            let fresh = BrowserTab()
            fresh.onFinish = { [weak self] in self?.save() }
            tabs = [fresh]
        }
        if selectedID == tab.id {
            selectedID = tabs[min(i, tabs.count - 1)].id
        }
        save()
    }

    func select(_ tab: BrowserTab) {
        selectedID = tab.id
    }

    /// Swipe on the address bar: -1 goes to the tab on the left, +1 to the right.
    func step(_ delta: Int) {
        guard let cur = current, let i = tabs.firstIndex(where: { $0.id == cur.id }) else { return }
        let j = i + delta
        guard j >= 0, j < tabs.count else { return }
        selectedID = tabs[j].id
    }

    func save() {
        let urls = tabs.compactMap { $0.url?.absoluteString }
        UserDefaults.standard.set(urls, forKey: key)
    }
}
