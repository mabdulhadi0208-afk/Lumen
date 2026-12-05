import SwiftUI

/// Cmd K: one field for everything. Type to filter Lumen's actions, or press Return to open or search.
struct CommandBarView: View {
    @EnvironmentObject var browser: BrowserStore
    @EnvironmentObject var settings: SettingsStore
    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var chrome: ChromeState
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @FocusState private var focused: Bool

    struct Action: Identifiable {
        let title: String
        let icon: String
        let keys: String
        let run: () -> Void
        var id: String { title }
    }

    private var actions: [Action] {
        let tab = browser.current
        let page = tab.map { !$0.isNewTab } ?? false
        var list: [Action] = [
            Action(title: "New Tab", icon: "plus.square", keys: "Cmd T") { chrome.openNewTab(browser, isPrivate: false) },
            Action(title: "New Private Tab", icon: "eye.slash", keys: "Shift Cmd N") { chrome.openNewTab(browser, isPrivate: true) },
            Action(title: "Show Tabs", icon: "square.on.square", keys: "") { chrome.present(.tabs) },
            Action(title: "Bookmarks", icon: "book", keys: "") { chrome.showLibrary(.bookmarks) },
            Action(title: "History", icon: "clock", keys: "Cmd Y") { chrome.showLibrary(.history) },
            Action(title: "Downloads", icon: "arrow.down.circle", keys: "") { chrome.showLibrary(.downloads) },
        ]
        if page, let tab {
            list.insert(contentsOf: [
                Action(title: "Reader", icon: "doc.plaintext", keys: "Shift Cmd R") { chrome.present(.reader) },
                Action(title: "Find in Page", icon: "text.magnifyingglass", keys: "Cmd F") {
                    chrome.sheet = nil
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { tab.showFind() }
                },
            ], at: 0)
            if settings.aiEnabled {
                list.insert(Action(title: "Ask Lumen AI About This Page", icon: "sparkle", keys: "") { chrome.present(.ai) }, at: 2)
            }
            if !tab.isPrivate, let u = tab.url {
                let on = library.isBookmarked(u)
                list.append(Action(title: on ? "Remove Bookmark" : "Add Bookmark", icon: on ? "star.slash" : "star", keys: "Cmd D") {
                    library.toggleBookmark(url: u, title: tab.title)
                    Haptics.success()
                    chrome.sheet = nil
                })
            }
            list.append(Action(title: "Close Tab", icon: "xmark.square", keys: "Cmd W") {
                chrome.sheet = nil
                browser.close(tab)
            })
        }
        list.append(Action(title: "Support Lumen", icon: "heart", keys: "") { chrome.present(.tips) })
        list.append(Action(title: "Settings", icon: "gearshape", keys: "Cmd ,") { chrome.present(.settings) })
        return list
    }

    private var filtered: [Action] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        guard !q.isEmpty else { return actions }
        return actions.filter { a in
            let t = a.title.lowercased()
            return t.contains(q) || t.split(separator: " ").contains { $0.hasPrefix(q) }
        }
    }

    private var sites: [Suggestion] {
        SuggestionRanker.rank(query: query, bookmarks: library.bookmarks, history: library.history, engine: settings.engine)
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Image(systemName: "command").font(.system(size: 15, weight: .semibold)).foregroundStyle(Maison.accent)
                TextField("", text: $query, prompt: Text("Type a command, a site or a search").foregroundStyle(Maison.muted))
                    .font(Maison.ui(18))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.go)
                    .focused($focused)
                    .onSubmit(submit)
                Button("Close") { dismiss() }
                    .font(Maison.ui(15, .medium))
            }
            .padding(.horizontal, 18)
            .frame(minHeight: 60)
            Maison.hairline.frame(height: 1)
            ScrollView {
                VStack(alignment: .leading, spacing: 2) {
                    if !filtered.isEmpty {
                        SectionCaption(text: "Commands").padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 4)
                        ForEach(filtered) { a in
                            Button { a.run() } label: { row(a.icon, a.title, a.keys) }
                                .buttonStyle(RowPressStyle())
                        }
                    }
                    if !query.trimmingCharacters(in: .whitespaces).isEmpty {
                        SectionCaption(text: "Open").padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 4)
                        ForEach(sites.prefix(6)) { s in
                            Button { open(s.input) } label: { row(s.icon, s.title, s.detail) }
                                .buttonStyle(RowPressStyle())
                        }
                    }
                }
                .padding(.bottom, 16)
            }
        }
        .background(Maison.background)
        .presentationDetents(UIDevice.current.userInterfaceIdiom == .pad ? [.large] : [.medium, .large])
        .presentationDragIndicator(.visible)
        .onAppear {
            // The App Store screenshots show the list without the keyboard.
            guard !ProcessInfo.processInfo.arguments.contains("-LumenShot") else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { focused = true }
        }
    }

    private func row(_ icon: String, _ title: String, _ detail: String) -> some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(Maison.text)
                .frame(width: 30, height: 30)
                .background(Maison.raised, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            Text(title).font(Maison.ui(16)).foregroundStyle(Maison.text).lineLimit(1)
            Spacer(minLength: 8)
            if !detail.isEmpty {
                Text(detail).font(Maison.ui(12, .medium, relativeTo: .caption)).foregroundStyle(Maison.muted).lineLimit(1)
            }
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 8)
        .accessibilityElement(children: .combine)
    }

    private func submit() {
        if let first = filtered.first, !query.isEmpty, filtered.count == 1 { first.run(); return }
        open(query)
    }

    private func open(_ input: String) {
        guard let url = URLInput.resolve(input, engine: settings.engine) else { return }
        let tab = browser.current ?? browser.newTab()
        tab.load(url)
        browser.save()
        dismiss()
    }
}
