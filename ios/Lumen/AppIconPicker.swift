import SwiftUI
import UIKit

/// Settings, App Icon: the twelve Wisp colours. Choosing one changes the Home Screen icon and the start page colours.
struct AppIconPicker: View {
    @EnvironmentObject var settings: SettingsStore
    @State private var note: String?

    private let columns = [GridItem(.adaptive(minimum: 88), spacing: 14)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Your start page takes on the colours of the icon you choose.")
                    .font(Maison.ui(14, relativeTo: .subheadline))
                    .foregroundStyle(Maison.muted)
                    .fixedSize(horizontal: false, vertical: true)
                LazyVGrid(columns: columns, spacing: 18) {
                    ForEach(WispIcon.allCases) { icon in
                        Button { choose(icon) } label: { cell(icon) }
                            .buttonStyle(SquishStyle())
                            .accessibilityLabel(icon.name)
                            .accessibilityAddTraits(settings.appIcon == icon ? .isSelected : [])
                    }
                }
                if let note {
                    Text(note)
                        .font(Maison.ui(13, relativeTo: .footnote))
                        .foregroundStyle(Maison.danger)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(18)
            .frame(maxWidth: 720)
            .frame(maxWidth: .infinity)
        }
        .background(Maison.background)
        .navigationTitle("App Icon")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear(perform: reconcile)
    }

    private func cell(_ icon: WispIcon) -> some View {
        let selected = settings.appIcon == icon
        return VStack(spacing: 8) {
            Image(icon.preview)
                .resizable()
                .scaledToFit()
                .frame(width: 64, height: 64)
                .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 15, style: .continuous).strokeBorder(Maison.hairline, lineWidth: 1))
                .padding(4)
                .overlay(
                    RoundedRectangle(cornerRadius: 19, style: .continuous)
                        .strokeBorder(selected ? icon.palette.light[1] : Color.clear, lineWidth: 3)
                )
                .scaleEffect(selected ? 1.04 : 1)
                .animation(Maison.spring, value: selected)
            Text(icon.name)
                .font(Maison.ui(12, selected ? .semibold : .medium, relativeTo: .caption))
                .foregroundStyle(selected ? Maison.text : Maison.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    private func choose(_ icon: WispIcon) {
        let previous = settings.appIcon
        guard icon != previous else { return }
        Haptics.select()
        withAnimation(Maison.snappy) { settings.appIcon = icon; note = nil }
        let app = UIApplication.shared
        guard app.supportsAlternateIcons, app.alternateIconName != icon.alternateIconName else { return }
        app.setAlternateIconName(icon.alternateIconName) { error in
            guard error != nil else { return }
            DispatchQueue.main.async {
                withAnimation(Maison.snappy) {
                    settings.appIcon = previous
                    note = "The icon could not be changed right now. Try again in a moment."
                }
            }
        }
    }

    /// Keep the saved choice in step with the icon iOS shows (for example after a restore from a backup).
    private func reconcile() {
        let app = UIApplication.shared
        guard app.supportsAlternateIcons, let shown = WispIcon.matching(alternateIconName: app.alternateIconName),
              shown != settings.appIcon else { return }
        settings.appIcon = shown
    }
}
