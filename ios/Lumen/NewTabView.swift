import SwiftUI

struct Favourite: Identifiable {
    let name: String
    let url: String
    var id: String { url }
}

/// New Tab in the Maison look: a noir banner with the clock and greeting, a search field, favourites.
struct NewTabView: View {
    let open: (String) -> Void
    @State private var query = ""

    private let favourites = [
        Favourite(name: "Wikipedia", url: "https://en.wikipedia.org"),
        Favourite(name: "YouTube", url: "https://www.youtube.com"),
        Favourite(name: "GitHub", url: "https://github.com"),
        Favourite(name: "Maps", url: "https://maps.apple.com"),
        Favourite(name: "News", url: "https://news.ycombinator.com"),
        Favourite(name: "Lumen", url: "https://getlumen.info"),
    ]

    private let columns = [GridItem(.adaptive(minimum: 92), spacing: 14)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                banner
                search
                Text("Favourites")
                    .font(Maison.ui(13, .semibold))
                    .foregroundStyle(Maison.muted)
                LazyVGrid(columns: columns, spacing: 14) {
                    ForEach(favourites) { fav in
                        Button { open(fav.url) } label: { tile(fav) }
                            .buttonStyle(SquishStyle())
                    }
                }
            }
            .padding(18)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Maison.background)
    }

    private var banner: some View {
        TimelineView(.everyMinute) { context in
            VStack(alignment: .leading, spacing: 6) {
                Text(context.date, format: .dateTime.hour().minute())
                    .font(Maison.serif(64))
                    .foregroundStyle(Maison.paper)
                Text(greeting(context.date))
                    .font(Maison.serif(28))
                    .foregroundStyle(Maison.paper.opacity(0.85))
                Text(context.date, format: .dateTime.weekday(.wide).day().month(.wide))
                    .font(Maison.ui(13, .medium))
                    .foregroundStyle(Maison.paper.opacity(0.55))
                    .padding(.top, 4)
            }
            .padding(24)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Maison.ink, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .stroke(Color.white.opacity(0.08), lineWidth: 1)
            )
        }
    }

    private var search: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(Maison.muted)
            TextField("Search the web", text: $query)
                .font(Maison.ui(16))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .onSubmit { open(query) }
        }
        .padding(.horizontal, 16)
        .frame(height: 50)
        .background(Maison.surface, in: Capsule())
        .overlay(Capsule().stroke(Maison.hairline, lineWidth: 1))
    }

    private func tile(_ fav: Favourite) -> some View {
        VStack(spacing: 8) {
            Text(String(fav.name.prefix(1)))
                .font(Maison.serif(30))
                .foregroundStyle(Maison.background)
                .frame(width: 58, height: 58)
                .background(Maison.text, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            Text(fav.name)
                .font(Maison.ui(12, .medium))
                .foregroundStyle(Maison.text)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    private func greeting(_ date: Date) -> String {
        let h = Calendar.current.component(.hour, from: date)
        if h < 5 { return "Good night" }
        if h < 12 { return "Good morning" }
        if h < 18 { return "Good afternoon" }
        return "Good evening"
    }
}
