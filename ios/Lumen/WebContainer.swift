import SwiftUI
import WebKit

/// Hosts the selected tab's WKWebView, swapping it when the tab changes.
struct WebContainer: UIViewRepresentable {
    @ObservedObject var tab: BrowserTab

    func makeUIView(context: Context) -> UIView {
        let host = UIView()
        host.backgroundColor = .clear
        attach(tab.webView, to: host)
        return host
    }

    func updateUIView(_ host: UIView, context: Context) {
        if tab.webView.superview !== host {
            host.subviews.forEach { $0.removeFromSuperview() }
            attach(tab.webView, to: host)
        }
    }

    private func attach(_ web: WKWebView, to host: UIView) {
        web.removeFromSuperview()
        web.translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(web)
        NSLayoutConstraint.activate([
            web.leadingAnchor.constraint(equalTo: host.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: host.trailingAnchor),
            web.topAnchor.constraint(equalTo: host.topAnchor),
            web.bottomAnchor.constraint(equalTo: host.bottomAnchor),
        ])
    }
}
