import SwiftUI

struct BrowserView: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var settings: SettingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass

    @State private var showTabs = false
    @State private var showSettings = false

    var body: some View {
        ZStack {
            Maison.background.ignoresSafeArea()
            if let tab = browser.current {
                TabScreen(tab: tab,
                          topBar: sizeClass == .regular,
                          showTabs: $showTabs,
                          showSettings: $showSettings)
                    .id(tab.id)
                    .transition(.opacity)
            }
        }
        .animation(Maison.spring, value: browser.selectedID)
        .sheet(isPresented: $showTabs) {
            TabGridView(isPresented: $showTabs)
                .environmentObject(browser)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView()
                .environmentObject(settings)
                .environmentObject(browser)
        }
        .onAppear(perform: openScreenshotScene)
    }

    /// App Store screenshots (scripts in .github/workflows/ios-shots.yml) launch with
    /// `-LumenShot tabs` or `-LumenShot settings` to open that screen. Nothing else uses it.
    private func openScreenshotScene() {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-LumenShot"), i + 1 < args.count else { return }
        let scene = args[i + 1]
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
            if scene == "tabs" {
                browser.tabs.forEach { $0.takeSnapshot() }
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) { showTabs = true }
            } else if scene == "settings" {
                showSettings = true
            }
        }
    }
}

/// One tab's screen: the page (or New Tab) plus the address bar, at the bottom on iPhone and the top on iPad.
struct TabScreen: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var settings: SettingsStore
    @ObservedObject var tab: BrowserTab
    let topBar: Bool
    @Binding var showTabs: Bool
    @Binding var showSettings: Bool

    @State private var text = ""
    @State private var swipe: CGFloat = 0
    @FocusState private var editing: Bool

    var body: some View {
        VStack(spacing: 0) {
            if topBar { bar.padding(.top, 6) }
            ZStack {
                WebContainer(tab: tab)
                    .opacity(tab.isNewTab ? 0 : 1)
                if tab.isNewTab {
                    NewTabView { go($0) }
                }
            }
            if !topBar { bar }
        }
        .background(Maison.background)
    }

    private var bar: some View {
        VStack(spacing: 0) {
            if !topBar { Maison.hairline.frame(height: 1) }
            if tab.isLoading {
                ProgressView(value: tab.progress)
                    .progressViewStyle(.linear)
                    .tint(Maison.accent)
                    .frame(height: 2)
            }
            HStack(spacing: 14) {
                if topBar { navButtons }
                addressField
                    .offset(x: swipe)
                    .gesture(swipeGesture)
                if !topBar && editing {
                    Button("Cancel") { editing = false }
                        .font(Maison.ui(15, .medium))
                } else {
                    trailingButtons
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            if !topBar && !editing {
                HStack {
                    navButtons
                    Spacer()
                }
                .padding(.horizontal, 22)
                .padding(.bottom, 4)
            }
            if topBar { Maison.hairline.frame(height: 1) }
        }
        .background(Maison.background)
        .animation(Maison.spring, value: editing)
    }

    private var addressField: some View {
        HStack(spacing: 8) {
            Image(systemName: tab.isNewTab ? "magnifyingglass" : "lock.fill")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Maison.muted)
            TextField("Search or enter address", text: $text)
                .font(Maison.ui(15))
                .foregroundStyle(Maison.text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.webSearch)
                .submitLabel(.go)
                .focused($editing)
                .onSubmit { go(text) }
            if !editing && !tab.isNewTab {
                Button {
                    if tab.isLoading { tab.webView.stopLoading() } else { tab.webView.reload() }
                } label: {
                    Image(systemName: tab.isLoading ? "xmark" : "arrow.clockwise")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Maison.muted)
                }
                .accessibilityLabel(tab.isLoading ? "Stop" : "Reload")
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 44)
        .background(Maison.surface, in: Capsule())
        .overlay(Capsule().stroke(editing ? Maison.accent : Maison.hairline, lineWidth: 1))
        .onAppear { text = editing ? text : URLInput.display(tab.url) }
        .onChange(of: tab.url) { _, url in
            if !editing { text = URLInput.display(url) }
        }
        .onChange(of: editing) { _, on in
            text = on ? (tab.url?.absoluteString ?? "") : URLInput.display(tab.url)
        }
    }

    private var swipeGesture: some Gesture {
        DragGesture(minimumDistance: 24)
            .onChanged { v in
                if abs(v.translation.width) > abs(v.translation.height) { swipe = v.translation.width * 0.4 }
            }
            .onEnded { v in
                let w = v.translation.width
                withAnimation(Maison.spring) { swipe = 0 }
                if w < -80 { browser.step(1) } else if w > 80 { browser.step(-1) }
            }
    }

    private var navButtons: some View {
        HStack(spacing: 26) {
            barButton("chevron.left", "Back", enabled: tab.canGoBack) { tab.webView.goBack() }
            barButton("chevron.right", "Forward", enabled: tab.canGoForward) { tab.webView.goForward() }
        }
    }

    private var trailingButtons: some View {
        HStack(spacing: 18) {
            if let url = tab.url {
                ShareLink(item: url) {
                    Image(systemName: "square.and.arrow.up")
                        .font(.system(size: 18, weight: .regular))
                        .foregroundStyle(Maison.text)
                }
                .accessibilityLabel("Share")
            }
            barButton("plus", "New tab") { browser.newTab() }
            Button { tab.takeSnapshot(); showTabs = true } label: {
                Text("\(browser.tabs.count)")
                    .font(Maison.ui(12, .semibold))
                    .foregroundStyle(Maison.text)
                    .frame(width: 24, height: 24)
                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(Maison.text, lineWidth: 1.5))
            }
            .buttonStyle(SquishStyle())
            .accessibilityLabel("Tabs")
            barButton("gearshape", "Settings") { showSettings = true }
        }
    }

    private func barButton(_ icon: String, _ label: String, enabled: Bool = true, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 18, weight: .regular))
                .foregroundStyle(enabled ? Maison.text : Maison.muted.opacity(0.5))
                .frame(minWidth: 28, minHeight: 32)
        }
        .buttonStyle(SquishStyle())
        .disabled(!enabled)
        .accessibilityLabel(label)
    }

    private func go(_ input: String) {
        guard let url = URLInput.resolve(input, engine: settings.engine) else { return }
        editing = false
        tab.load(url)
        browser.save()
    }
}
