import SwiftUI
import WebKit
import Combine

/// One tab: a WKWebView and the bits of its state the chrome shows.
final class BrowserTab: NSObject, ObservableObject, Identifiable, WKUIDelegate, WKNavigationDelegate {
    let id = UUID()
    let isPrivate: Bool
    let webView: WKWebView
    @Published var title: String = ""
    @Published var url: URL?
    @Published var canGoBack = false
    @Published var canGoForward = false
    @Published var progress: Double = 0
    @Published var isLoading = false
    @Published var snapshot: UIImage?
    @Published var loadError: String?
    @Published var hasOnlySecureContent = true

    /// A restored tab waits to load until it is first shown.
    private var pendingURL: URL?
    private var observers: [NSKeyValueObservation] = []
    private let refresher = UIRefreshControl()
    weak var store: BrowserStore?

    init(url: URL? = nil, isPrivate: Bool, configuration: WKWebViewConfiguration, lazy: Bool = false) {
        self.isPrivate = isPrivate
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = true
        webView.isFindInteractionEnabled = true
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.keyboardDismissMode = .interactive
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif
        super.init()
        webView.uiDelegate = self
        webView.navigationDelegate = self
        refresher.tintColor = Maison.accentUI
        webView.scrollView.refreshControl = refresher
        refresher.addTarget(self, action: #selector(pulled), for: .valueChanged)

        observers = [
            webView.observe(\.title, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async {
                    guard let self else { return }
                    self.title = wv.title ?? ""
                    if !self.isPrivate, let u = wv.url, !self.title.isEmpty {
                        self.store?.library.updateTitle(url: u, title: self.title)
                    }
                }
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
            webView.observe(\.hasOnlySecureContent, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async { self?.hasOnlySecureContent = wv.hasOnlySecureContent }
            },
            webView.observe(\.isLoading, options: [.new]) { [weak self] wv, _ in
                DispatchQueue.main.async {
                    self?.isLoading = wv.isLoading
                    if !wv.isLoading { self?.refresher.endRefreshing() }
                }
            },
        ]
        if let url {
            if lazy { pendingURL = url; self.url = url } else { load(url) }
        }
    }

    var isNewTab: Bool { url == nil }
    var isSecure: Bool { url?.scheme?.lowercased() == "https" && hasOnlySecureContent }

    var displayTitle: String {
        if isNewTab { return isPrivate ? "Private Tab" : "New Tab" }
        return title.isEmpty ? URLInput.display(url) : title
    }

    func load(_ url: URL) {
        pendingURL = nil
        loadError = nil
        self.url = url
        webView.load(URLRequest(url: url))
    }

    /// Loads a restored tab the first time it is shown.
    func activate() {
        if let u = pendingURL { load(u) }
    }

    func reload() {
        loadError = nil
        if let u = pendingURL { load(u) } else if webView.url == nil, let u = url { load(u) } else { webView.reload() }
    }

    func setRuleList(_ list: WKContentRuleList?) {
        let ucc = webView.configuration.userContentController
        ucc.removeAllContentRuleLists()
        if let list { ucc.add(list) }
    }

    @objc private func pulled() {
        Haptics.soft()
        if isNewTab { refresher.endRefreshing() } else { reload() }
    }

    func takeSnapshot() {
        guard !isNewTab, webView.bounds.width > 0 else { return }
        let cfg = WKSnapshotConfiguration()
        cfg.snapshotWidth = 420
        webView.takeSnapshot(with: cfg) { [weak self] image, _ in
            if let image { self?.snapshot = image }
        }
    }

    func showFind() {
        guard !isNewTab else { return }
        webView.findInteraction?.presentFindNavigator(showingReplace: false)
    }

    // MARK: WKUIDelegate

    /// Links that ask for a new window (target=_blank, window.open) open in a new tab next to this one.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard navigationAction.targetFrame == nil else { return nil }
        if let tab = store?.openPopup(configuration: configuration, from: self) { return tab.webView }
        if let u = navigationAction.request.url { webView.load(URLRequest(url: u)) }
        return nil
    }

    func webViewDidClose(_ webView: WKWebView) {
        store?.close(self)
    }

    func webView(_ webView: WKWebView, contextMenuConfigurationForElement elementInfo: WKContextMenuElementInfo,
                 completionHandler: @escaping (UIContextMenuConfiguration?) -> Void) {
        guard let link = elementInfo.linkURL else { completionHandler(nil); return }
        let config = UIContextMenuConfiguration(identifier: nil, previewProvider: nil) { [weak self] suggested in
            var ours: [UIMenuElement] = []
            if let self, let store = self.store {
                let isPrivate = self.isPrivate
                ours.append(UIAction(title: "Open in New Tab", image: UIImage(systemName: "plus.square.on.square")) { _ in
                    store.newTab(url: link, isPrivate: isPrivate, select: false)
                    Haptics.tap()
                })
                if !isPrivate {
                    ours.append(UIAction(title: "Open in Private Tab", image: UIImage(systemName: "eye.slash")) { _ in
                        store.newTab(url: link, isPrivate: true, select: false)
                        Haptics.tap()
                    })
                }
                ours.append(UIAction(title: "Copy Link", image: UIImage(systemName: "link")) { _ in
                    UIPasteboard.general.url = link
                })
                if !isPrivate {
                    ours.append(UIAction(title: "Add Bookmark", image: UIImage(systemName: "star")) { _ in
                        store.library.addBookmark(url: link, title: URLInput.display(link))
                        Haptics.success()
                    })
                }
            }
            let filtered = suggested.filter { el in
                guard let a = el as? UIAction else { return true }
                return !["Open in New Tab", "Copy Link", "Copy"].contains(a.title)
            }
            return UIMenu(children: [UIMenu(options: .displayInline, children: ours)] + filtered)
        }
        completionHandler(config)
    }

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
        if let url = navigationAction.request.url, let scheme = url.scheme?.lowercased(),
           !["http", "https", "about", "data", "blob", "file", "javascript"].contains(scheme) {
            // tel:, mailto:, maps and App Store links go to the app that handles them.
            if navigationAction.targetFrame?.isMainFrame != false {
                UIApplication.shared.open(url)
            }
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.isForMainFrame {
            if !navigationResponse.canShowMIMEType { decisionHandler(.download); return }
            if let http = navigationResponse.response as? HTTPURLResponse,
               let cd = http.value(forHTTPHeaderField: "Content-Disposition"),
               cd.lowercased().hasPrefix("attachment") {
                decisionHandler(.download)
                return
            }
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        DownloadManager.shared.track(download)
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        DownloadManager.shared.track(download)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        loadError = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refresher.endRefreshing()
        loadError = nil
        if !isPrivate, let u = webView.url {
            store?.library.recordVisit(url: u, title: webView.title ?? "")
        }
        store?.save()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showError(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showError(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func showError(_ error: Error) {
        refresher.endRefreshing()
        let ns = error as NSError
        // Cancelled loads and loads that became downloads are not errors.
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        if ns.domain == "WebKitErrorDomain" && (ns.code == 102 || ns.code == 204) { return }
        loadError = ns.localizedDescription
    }
}

final class BrowserStore: ObservableObject {
    @Published var tabs: [BrowserTab] = []
    @Published var selectedID: UUID?

    let library: LibraryStore
    let settings: SettingsStore
    let blocker: ContentBlocker

    private var privateDataStore: WKWebsiteDataStore?
    private var ruleList: WKContentRuleList?
    private var cancellables: Set<AnyCancellable> = []
    private let key = "openTabs"

    init(library: LibraryStore, settings: SettingsStore, blocker: ContentBlocker = .shared) {
        self.library = library
        self.settings = settings
        self.blocker = blocker
        let saved = UserDefaults.standard.stringArray(forKey: key) ?? []
        let screenshots = ProcessInfo.processInfo.arguments.contains("-LumenShot")
        let urls = saved.compactMap { URL(string: $0) }
        let selected = min(max(UserDefaults.standard.integer(forKey: "selectedTab"), 0), max(urls.count - 1, 0))
        tabs = urls.enumerated().map { i, u in
            makeTab(url: u, isPrivate: false, lazy: !screenshots && i != selected)
        }
        if tabs.isEmpty { tabs = [makeTab(url: nil, isPrivate: false)] }
        selectedID = tabs[min(selected, tabs.count - 1)].id

        blocker.$ruleList.combineLatest(settings.$contentBlocking)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] list, on in self?.applyBlocking(on ? list : nil) }
            .store(in: &cancellables)
        blocker.prepare()
    }

    var current: BrowserTab? {
        tabs.first { $0.id == selectedID } ?? tabs.last
    }

    var isPrivateMode: Bool { current?.isPrivate ?? false }

    func tabs(private isPrivate: Bool) -> [BrowserTab] { tabs.filter { $0.isPrivate == isPrivate } }

    private func configuration(isPrivate: Bool) -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        if isPrivate {
            if privateDataStore == nil { privateDataStore = .nonPersistent() }
            config.websiteDataStore = privateDataStore!
        } else {
            config.websiteDataStore = .default()
        }
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = .audio
        config.defaultWebpagePreferences.preferredContentMode = .recommended
        if let ruleList { config.userContentController.add(ruleList) }
        return config
    }

    private func makeTab(url: URL?, isPrivate: Bool, lazy: Bool = false) -> BrowserTab {
        let tab = BrowserTab(url: url, isPrivate: isPrivate, configuration: configuration(isPrivate: isPrivate), lazy: lazy)
        tab.store = self
        return tab
    }

    @discardableResult
    func newTab(url: URL? = nil, isPrivate: Bool? = nil, select: Bool = true) -> BrowserTab {
        let priv = isPrivate ?? isPrivateMode
        let tab = makeTab(url: url, isPrivate: priv)
        if !select, let cur = current, let i = tabs.firstIndex(where: { $0.id == cur.id }) {
            tabs.insert(tab, at: i + 1)
        } else {
            tabs.append(tab)
        }
        if select { selectedID = tab.id }
        save()
        return tab
    }

    /// window.open and target=_blank: WebKit hands us the configuration the new view must use.
    func openPopup(configuration: WKWebViewConfiguration, from opener: BrowserTab) -> BrowserTab {
        let tab = BrowserTab(url: nil, isPrivate: opener.isPrivate, configuration: configuration)
        tab.store = self
        if let i = tabs.firstIndex(where: { $0.id == opener.id }) { tabs.insert(tab, at: i + 1) } else { tabs.append(tab) }
        selectedID = tab.id
        Haptics.tap()
        return tab
    }

    func close(_ tab: BrowserTab) {
        guard let i = tabs.firstIndex(where: { $0.id == tab.id }) else { return }
        tab.webView.stopLoading()
        tabs.remove(at: i)
        if tabs.filter(\.isPrivate).isEmpty { privateDataStore = nil }
        if tabs.isEmpty { tabs = [makeTab(url: nil, isPrivate: false)] }
        if selectedID == tab.id {
            // Stay in the same mode when there is another tab of it.
            let same = tabs.enumerated().filter { $0.element.isPrivate == tab.isPrivate }
            let pick = same.min(by: { abs($0.offset - i) < abs($1.offset - i) })?.element
                ?? tabs.last(where: { !$0.isPrivate }) ?? tabs[min(i, tabs.count - 1)]
            selectedID = pick.id
            pick.activate()
        }
        save()
    }

    func closeAll(private isPrivate: Bool) {
        for t in tabs where t.isPrivate == isPrivate { t.webView.stopLoading() }
        tabs.removeAll { $0.isPrivate == isPrivate }
        if isPrivate { privateDataStore = nil }
        if tabs.filter({ !$0.isPrivate }).isEmpty { tabs.insert(makeTab(url: nil, isPrivate: false), at: 0) }
        if current?.isPrivate == isPrivate || !tabs.contains(where: { $0.id == selectedID }) {
            selectedID = tabs.last(where: { !$0.isPrivate })?.id
        }
        save()
    }

    func select(_ tab: BrowserTab) {
        // Keep a fresh picture of the tab we leave, for the tab grid.
        if let cur = current, cur.id != tab.id { cur.takeSnapshot() }
        selectedID = tab.id
        tab.activate()
        save()
    }

    /// Swipe on the address bar: -1 goes to the tab on the left, +1 to the right (within the same mode).
    func step(_ delta: Int) {
        guard let cur = current else { return }
        let list = tabs(private: cur.isPrivate)
        guard let i = list.firstIndex(where: { $0.id == cur.id }) else { return }
        let j = i + delta
        guard j >= 0, j < list.count else { return }
        select(list[j])
        Haptics.select()
    }

    func applyBlocking(_ list: WKContentRuleList?) {
        ruleList = list
        for t in tabs { t.setRuleList(list) }
    }

    func save() {
        let normal = tabs.filter { !$0.isPrivate }
        UserDefaults.standard.set(normal.compactMap { $0.url?.absoluteString }, forKey: key)
        if let cur = current, !cur.isPrivate, let i = normal.filter({ $0.url != nil }).firstIndex(where: { $0.id == cur.id }) {
            UserDefaults.standard.set(i, forKey: "selectedTab")
        }
    }
}
