import SwiftUI

struct Favourite: Identifiable {
    let name: String
    let url: String
    var id: String { url }
}

/// New Tab in the Maison look: a noir banner with the clock and greeting, favourites (your bookmarks first)
/// and what you visited lately. Private tabs get their own quiet page.
struct NewTabView: View {
    let isPrivate: Bool
    let open: (String) -> Void
    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var chrome: ChromeState
    @State private var query = ""
    @State private var appeared = false

    static let defaults = [
        Favourite(name: "Wikipedia", url: "https://en.wikipedia.org"),
        Favourite(name: "YouTube", url: "https://www.youtube.com"),
        Favourite(name: "GitHub", url: "https://github.com"),
        Favourite(name: "Maps", url: "https://maps.apple.com"),
        Favourite(name: "News", url: "https://news.ycombinator.com"),
        Favourite(name: "Lumen", url: "https://getlumen.info"),
    ]

    private var favourites: [Favourite] {
        let marks = library.bookmarks.prefix(8).map { Favourite(name: shortName($0.title, $0.url), url: $0.url.absoluteString) }
        return marks.isEmpty ? NewTabView.defaults : Array(marks)
    }

    private let columns = [GridItem(.adaptive(minimum: 84), spacing: 12)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                if isPrivate { privateBanner } else { banner }
                search
                if !isPrivate {
                    SectionCaption(text: library.bookmarks.isEmpty ? "Favourites" : "Bookmarks")
                    LazyVGrid(columns: columns, spacing: 16) {
                        ForEach(Array(favourites.enumerated()), id: \.element.id) { i, fav in
                            Button { open(fav.url) } label: { tile(fav) }
                                .buttonStyle(SquishStyle())
                                .opacity(appeared ? 1 : 0)
                                .offset(y: appeared ? 0 : 12)
                                .animation(Maison.spring.delay(Double(i) * 0.03), value: appeared)
                        }
                    }
                    if !library.history.isEmpty { recent }
                }
            }
            .padding(18)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(isPrivate ? Maison.privateBar : Maison.background)
        .onAppear { appeared = true }
    }

    private var banner: some View {
        TimelineView(.everyMinute) { context in
            VStack(alignment: .leading, spacing: 6) {
                Text(context.date, format: .dateTime.hour().minute())
                    .font(Maison.serif(64, relativeTo: .largeTitle))
                    .foregroundStyle(Maison.paper)
                    .contentTransition(.numericText())
                Text(greeting(context.date))
                    .font(Maison.serif(28))
                    .foregroundStyle(Maison.paper.opacity(0.85))
                HStack(spacing: 8) {
                    Text(context.date, format: .dateTime.weekday(.wide).day().month(.wide))
                    Circle().fill(Maison.accent).frame(width: 4, height: 4)
                    Text("Lumen")
                }
                .font(Maison.ui(13, .medium, relativeTo: .footnote))
                .foregroundStyle(Maison.paper.opacity(0.6))
                .padding(.top, 4)
            }
            .padding(24)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Maison.ink, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(Color.white.opacity(0.08), lineWidth: 1))
            .accessibilityElement(children: .combine)
        }
    }

    private var privateBanner: some View {
        VStack(alignment: .leading, spacing: 12) {
            Chip(text: "Private", icon: "eye.slash", foreground: Maison.ink, background: Maison.paper)
            Text("Private browsing")
                .font(Maison.serif(44, relativeTo: .largeTitle))
                .foregroundStyle(Maison.paper)
            Text("Lumen does not remember the pages you visit, your searches or what sites store while you browse privately. Close your private tabs and it is all gone.")
                .font(Maison.ui(15))
                .foregroundStyle(Maison.paper.opacity(0.7))
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Maison.privateField, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(Color.white.opacity(0.1), lineWidth: 1))
    }

    private var search: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(isPrivate ? Maison.paper.opacity(0.6) : Maison.muted)
            TextField("", text: $query, prompt: Text("Search the web").foregroundStyle(isPrivate ? Maison.paper.opacity(0.5) : Maison.muted))
                .font(Maison.ui(16))
                .foregroundStyle(isPrivate ? Maison.paper : Maison.text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .onSubmit { open(query) }
        }
        .padding(.horizontal, 16)
        .frame(minHeight: 50)
        .background(isPrivate ? Maison.privateField : Maison.surface, in: Capsule())
        .overlay(Capsule().stroke(isPrivate ? Color.white.opacity(0.12) : Maison.hairline, lineWidth: 1))
    }

    private var recent: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                SectionCaption(text: "Recently visited")
                Spacer()
                Button("History") { chrome.showLibrary(.history) }
                    .font(Maison.ui(13, .semibold, relativeTo: .footnote))
            }
            VStack(spacing: 0) {
                ForEach(Array(library.history.prefix(4).enumerated()), id: \.element.id) { i, e in
                    if i > 0 { Maison.hairline.frame(height: 1).padding(.leading, 58) }
                    Button { open(e.url.absoluteString) } label: {
                        HStack(spacing: 12) {
                            Monogram(name: URLInput.display(e.url), size: 32)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(e.title).font(Maison.ui(15, .medium)).foregroundStyle(Maison.text).lineLimit(1)
                                Text(URLInput.display(e.url)).font(Maison.ui(12, relativeTo: .caption)).foregroundStyle(Maison.muted)
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                    }
                    .buttonStyle(RowPressStyle())
                }
            }
            .background(Maison.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Maison.hairline, lineWidth: 1))
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
    }

    private func tile(_ fav: Favourite) -> some View {
        VStack(spacing: 8) {
            Monogram(name: fav.name, size: 58)
            Text(fav.name)
                .font(Maison.ui(12, .medium, relativeTo: .caption))
                .foregroundStyle(Maison.text)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(fav.name)
    }

    private func shortName(_ title: String, _ url: URL) -> String {
        let first = title.components(separatedBy: CharacterSet(charactersIn: "-|:")).first?
            .trimmingCharacters(in: .whitespaces) ?? ""
        return first.isEmpty ? URLInput.display(url) : first
    }

    private func greeting(_ date: Date) -> String {
        let h = Calendar.current.component(.hour, from: date)
        if h < 5 { return "Good night" }
        if h < 12 { return "Good morning" }
        if h < 18 { return "Good afternoon" }
        return "Good evening"
    }
}
