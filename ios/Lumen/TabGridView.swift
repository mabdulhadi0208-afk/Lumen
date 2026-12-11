import SwiftUI

struct TabGridView: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var chrome: ChromeState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.wideLayout) private var wideLayout
    private var wide: Bool { sizeClass == .regular || wideLayout }
    @State private var privateMode = false
    @State private var confirmCloseAll = false

    private var columns: [GridItem] {
        [GridItem(.adaptive(minimum: wide ? 230 : 160), spacing: wide ? 20 : 14)]
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                let list = browser.tabs(private: privateMode)
                if list.isEmpty {
                    VStack(spacing: 10) {
                        Text(privateMode ? "No private tabs" : "No tabs")
                            .font(Maison.serif(34))
                            .foregroundStyle(privateMode ? Maison.paper : Maison.text)
                        Text(privateMode ? "Private tabs keep no history and forget their cookies when you close them."
                                         : "Open a tab to start.")
                            .font(Maison.ui(15))
                            .foregroundStyle(privateMode ? Maison.paper.opacity(0.65) : Maison.muted)
                            .multilineTextAlignment(.center)
                        Button { newTab() } label: {
                            Label(privateMode ? "New Private Tab" : "New Tab", systemImage: "plus")
                                .font(Maison.ui(15, .semibold))
                                .foregroundStyle(privateMode ? Maison.ink : Maison.onAccent)
                                .padding(.horizontal, 20).padding(.vertical, 12)
                                .background(privateMode ? Maison.paper : Maison.accentFill, in: Capsule())
                        }
                        .buttonStyle(SquishStyle())
                        .padding(.top, 8)
                    }
                    .padding(40)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 80)
                } else {
                    LazyVGrid(columns: columns, spacing: 14) {
                        ForEach(list) { tab in
                            TabCard(tab: tab, selected: tab.id == browser.current?.id, height: wide ? 260 : 190) {
                                browser.select(tab)
                                Haptics.select()
                                dismiss()
                            } onClose: {
                                withAnimation(Maison.spring) { browser.close(tab) }
                                Haptics.tap()
                            }
                            .transition(.scale(scale: 0.85).combined(with: .opacity))
                        }
                    }
                    .padding(16)
                }
            }
            .animation(Maison.spring, value: browser.tabs.map(\.id))
            .background((privateMode ? Maison.privateBar : Maison.background).ignoresSafeArea())
            .safeAreaInset(edge: .top) { modePicker }
            .navigationTitle(privateMode ? "Private" : "Tabs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(privateMode ? Maison.privateBar : Maison.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(privateMode ? .dark : nil, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { newTab() } label: { Image(systemName: "plus") }
                        .accessibilityLabel(privateMode ? "New private tab" : "New tab")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button(role: .destructive) { confirmCloseAll = true } label: {
                            Label(privateMode ? "Close All Private Tabs" : "Close All Tabs", systemImage: "xmark.square")
                        }
                    } label: { Image(systemName: "ellipsis.circle") }
                    .accessibilityLabel("More")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .font(Maison.ui(16, .semibold))
                }
            }
            .confirmationDialog(privateMode ? "Close all private tabs?" : "Close all tabs?",
                                isPresented: $confirmCloseAll, titleVisibility: .visible) {
                Button("Close All", role: .destructive) {
                    withAnimation(Maison.spring) { browser.closeAll(private: privateMode) }
                    Haptics.tap()
                    if !privateMode { dismiss() }
                }
            }
        }
        .tint(privateMode ? Maison.paper : Maison.accent)
        .onAppear { privateMode = browser.isPrivateMode }
    }

    private var modePicker: some View {
        Picker("Mode", selection: $privateMode.animation(Maison.spring)) {
            Text("Tabs \(browser.tabs(private: false).count)").tag(false)
            Text("Private \(browser.tabs(private: true).count)").tag(true)
        }
        .pickerStyle(.segmented)
        .frame(maxWidth: 360)
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .frame(maxWidth: .infinity)
        .background(privateMode ? Maison.privateBar : Maison.background)
        .onChange(of: privateMode) { _, _ in Haptics.select() }
    }

    private func newTab() {
        chrome.openNewTab(browser, isPrivate: privateMode)
    }
}

struct TabCard: View {
    @ObservedObject var tab: BrowserTab
    let selected: Bool
    var height: CGFloat = 190
    let onSelect: () -> Void
    let onClose: () -> Void
    @State private var drag: CGFloat = 0

    var body: some View {
        let dark = tab.isPrivate
        Button(action: onSelect) {
            VStack(alignment: .leading, spacing: 0) {
                ZStack {
                    (dark ? Maison.privateField : Maison.surface)
                    if let img = tab.snapshot {
                        Image(uiImage: img)
                            .resizable()
                            .scaledToFill()
                            .frame(maxHeight: .infinity, alignment: .top)
                    } else {
                        VStack(spacing: 8) {
                            Monogram(name: tab.isNewTab ? "W" : (tab.title.isEmpty ? URLInput.display(tab.url) : tab.title), size: 44)
                            Text(tab.isNewTab ? (dark ? "Private" : "New Tab") : URLInput.display(tab.url))
                                .font(Maison.serif(22))
                                .foregroundStyle(dark ? Maison.paper.opacity(0.7) : Maison.muted)
                                .lineLimit(1)
                        }
                        .padding(10)
                    }
                }
                .frame(height: height)
                .clipped()
                (dark ? Color.white.opacity(0.1) : Maison.hairline).frame(height: 1)
                HStack(spacing: 6) {
                    if dark { Image(systemName: "eye.slash").font(.system(size: 10, weight: .semibold)) }
                    Text(tab.displayTitle)
                        .font(Maison.ui(13, .medium, relativeTo: .footnote))
                        .lineLimit(1)
                }
                .foregroundStyle(dark ? Maison.paper : Maison.text)
                .padding(.horizontal, 10)
                .padding(.vertical, 9)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(dark ? Maison.privateBar : Maison.background)
            }
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .stroke(selected ? Maison.accent : (dark ? Color.white.opacity(0.12) : Maison.hairline),
                            lineWidth: selected ? 2.5 : 1)
            )
            .overlay(alignment: .topTrailing) {
                Button(action: onClose) {
                    Image(systemName: "xmark")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(Maison.paper)
                        .frame(width: 26, height: 26)
                        .background(Maison.ink.opacity(0.8), in: Circle())
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("Close \(tab.displayTitle)")
            }
        }
        .buttonStyle(SquishStyle())
        .offset(x: drag)
        .opacity(1 - Double(min(abs(drag) / 240, 0.6)))
        .simultaneousGesture(
            DragGesture(minimumDistance: 20)
                .onChanged { v in if abs(v.translation.width) > abs(v.translation.height) { drag = v.translation.width } }
                .onEnded { v in
                    if abs(v.translation.width) > 110 { onClose() } else { withAnimation(Maison.spring) { drag = 0 } }
                }
        )
        .accessibilityElement(children: .contain)
        .accessibilityLabel(tab.displayTitle)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityAction(named: "Close tab", onClose)
    }
}
