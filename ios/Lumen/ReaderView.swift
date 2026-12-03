import SwiftUI

/// The page's article, set in Maison: Instrument Serif headings, a quiet reading column, adjustable size.
struct ReaderView: View {
    @ObservedObject var tab: BrowserTab
    @EnvironmentObject var settings: SettingsStore
    @EnvironmentObject var chrome: ChromeState
    @Environment(\.dismiss) private var dismiss
    @State private var article: ReaderArticle?
    @State private var failed = false
    @State private var serifBody = true

    var body: some View {
        NavigationStack {
            Group {
                if let article {
                    articleView(article)
                } else if failed {
                    VStack(spacing: 10) {
                        Text("No article here").font(Maison.serif(36)).foregroundStyle(Maison.text)
                        Text("Reader works on pages with a story or an article. This page does not have enough text for it.")
                            .font(Maison.ui(15)).foregroundStyle(Maison.muted).multilineTextAlignment(.center)
                    }
                    .padding(32)
                    .frame(maxWidth: 460)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    VStack(spacing: 14) {
                        ProgressView().tint(Maison.accent)
                        Text("Preparing Reader").font(Maison.ui(14, .medium)).foregroundStyle(Maison.muted)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .background(Maison.background.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Reader").font(Maison.ui(15, .semibold))
                }
                ToolbarItemGroup(placement: .topBarLeading) {
                    Button { change(-1) } label: { Image(systemName: "textformat.size.smaller") }
                        .accessibilityLabel("Smaller text")
                        .disabled(settings.readerSize <= 15)
                    Button { change(1) } label: { Image(systemName: "textformat.size.larger") }
                        .accessibilityLabel("Larger text")
                        .disabled(settings.readerSize >= 30)
                    Button { withAnimation(Maison.spring) { serifBody.toggle() } } label: {
                        Image(systemName: serifBody ? "textformat" : "character")
                    }
                    .accessibilityLabel(serifBody ? "Use sans serif text" : "Use serif text")
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if settings.aiEnabled, article != nil {
                        Button { chrome.present(.ai) } label: { Image(systemName: "sparkle") }
                            .accessibilityLabel("Ask Lumen AI")
                    }
                    Button("Done") { dismiss() }.font(Maison.ui(16, .semibold))
                }
            }
        }
        .task { await load() }
    }

    private func load() async {
        if let a = await ReaderScript.extract(from: tab.webView), a.isReadable {
            withAnimation(Maison.spring) { article = a }
        } else {
            withAnimation(Maison.spring) { failed = true }
        }
    }

    private func change(_ d: Double) {
        withAnimation(Maison.snappy) { settings.readerSize = min(max(settings.readerSize + d, 15), 30) }
        Haptics.select()
    }

    private func bodyFont(_ size: CGFloat) -> Font {
        serifBody ? Maison.serif(size * 1.12, relativeTo: .body) : Maison.ui(size, relativeTo: .body)
    }

    private func articleView(_ a: ReaderArticle) -> some View {
        let size = CGFloat(settings.readerSize)
        return ScrollView {
            VStack(alignment: .leading, spacing: size * 0.9) {
                VStack(alignment: .leading, spacing: 10) {
                    if let site = a.site {
                        Text(site.uppercased())
                            .font(Maison.ui(12, .semibold, relativeTo: .caption))
                            .kerning(1.2)
                            .foregroundStyle(Maison.accent)
                    }
                    Text(a.title)
                        .font(Maison.serif(size * 2.1, relativeTo: .largeTitle))
                        .foregroundStyle(Maison.text)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    HStack(spacing: 8) {
                        if let by = a.byline { Text(by) }
                        if a.byline != nil { Circle().fill(Maison.muted).frame(width: 3, height: 3) }
                        Text("\(a.readingMinutes) min read")
                    }
                    .font(Maison.ui(13, relativeTo: .footnote))
                    .foregroundStyle(Maison.muted)
                }
                Maison.hairline.frame(height: 1)
                ForEach(a.blocks) { b in block(b, size: size) }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 28)
            .frame(maxWidth: 680, alignment: .leading)
            .frame(maxWidth: .infinity)
            .textSelection(.enabled)
        }
    }

    @ViewBuilder
    private func block(_ b: ReaderBlock, size: CGFloat) -> some View {
        switch b.kind {
        case .heading:
            Text(b.text)
                .font(Maison.serif(size * ((b.level ?? 2) <= 2 ? 1.55 : 1.3), relativeTo: .title2))
                .foregroundStyle(Maison.text)
                .padding(.top, size * 0.4)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        case .paragraph:
            Text(b.text)
                .font(bodyFont(size))
                .lineSpacing(size * 0.42)
                .foregroundStyle(Maison.text)
                .fixedSize(horizontal: false, vertical: true)
        case .quote:
            HStack(alignment: .top, spacing: 14) {
                Rectangle().fill(Maison.accent).frame(width: 2)
                Text(b.text)
                    .font(Maison.serif(size * 1.15, relativeTo: .body).italic())
                    .lineSpacing(size * 0.3)
                    .foregroundStyle(Maison.text.opacity(0.85))
                    .fixedSize(horizontal: false, vertical: true)
            }
        case .item:
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Circle().fill(Maison.accent).frame(width: 5, height: 5).offset(y: -size * 0.2)
                Text(b.text)
                    .font(bodyFont(size))
                    .lineSpacing(size * 0.35)
                    .foregroundStyle(Maison.text)
                    .fixedSize(horizontal: false, vertical: true)
            }
        case .code:
            ScrollView(.horizontal, showsIndicators: false) {
                Text(b.text)
                    .font(.system(size: size * 0.75, design: .monospaced))
                    .foregroundStyle(Maison.text)
                    .padding(14)
            }
            .background(Maison.raised, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        case .image:
            if let src = b.src, let url = URL(string: src) {
                VStack(alignment: .leading, spacing: 6) {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let img):
                            img.resizable().scaledToFit()
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .frame(maxWidth: .infinity, maxHeight: size * 15)
                        case .failure:
                            EmptyView()
                        default:
                            Maison.raised.frame(height: 180)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                    }
                    if !b.text.isEmpty {
                        Text(b.text).font(Maison.ui(13, relativeTo: .caption)).foregroundStyle(Maison.muted)
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(b.text.isEmpty ? "Image" : b.text)
            }
        }
    }
}
