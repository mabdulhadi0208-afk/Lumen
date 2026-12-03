import SwiftUI

struct TabGridView: View {
    @EnvironmentObject var browser: BrowserStore
    @Binding var isPresented: Bool

    private let columns = [GridItem(.adaptive(minimum: 150), spacing: 14)]

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVGrid(columns: columns, spacing: 14) {
                    ForEach(browser.tabs) { tab in
                        TabCard(tab: tab, selected: tab.id == browser.current?.id) {
                            browser.select(tab)
                            isPresented = false
                        } onClose: {
                            withAnimation(Maison.spring) { browser.close(tab) }
                        }
                        .transition(.scale(scale: 0.85).combined(with: .opacity))
                    }
                }
                .padding(16)
            }
            .background(Maison.background)
            .navigationTitle("Tabs")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        withAnimation(Maison.spring) { _ = browser.newTab() }
                        isPresented = false
                    } label: { Image(systemName: "plus") }
                    .accessibilityLabel("New tab")
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { isPresented = false }
                        .font(Maison.ui(16, .semibold))
                }
            }
        }
    }
}

struct TabCard: View {
    @ObservedObject var tab: BrowserTab
    let selected: Bool
    let onSelect: () -> Void
    let onClose: () -> Void

    var body: some View {
        Button(action: onSelect) {
            VStack(alignment: .leading, spacing: 0) {
                ZStack {
                    Maison.surface
                    if let img = tab.snapshot {
                        Image(uiImage: img)
                            .resizable()
                            .scaledToFill()
                    } else {
                        Text(tab.isNewTab ? "Lumen" : URLInput.display(tab.url))
                            .font(Maison.serif(26))
                            .foregroundStyle(Maison.muted)
                            .lineLimit(1)
                            .padding(10)
                    }
                }
                .frame(height: 180)
                .clipped()
                Maison.hairline.frame(height: 1)
                Text(tab.displayTitle)
                    .font(Maison.ui(13, .medium))
                    .foregroundStyle(Maison.text)
                    .lineLimit(1)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 9)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Maison.background)
            }
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(selected ? Maison.accent : Maison.hairline, lineWidth: selected ? 2 : 1)
            )
            .overlay(alignment: .topTrailing) {
                Button(action: onClose) {
                    Image(systemName: "xmark")
                        .font(.system(size: 11, weight: .bold))
                        .foregroundStyle(Maison.paper)
                        .frame(width: 24, height: 24)
                        .background(Maison.ink.opacity(0.75), in: Circle())
                }
                .padding(8)
                .accessibilityLabel("Close tab")
            }
        }
        .buttonStyle(SquishStyle())
    }
}
