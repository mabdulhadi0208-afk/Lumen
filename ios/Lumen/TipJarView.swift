import SwiftUI

/// Support Lumen: three tips through the App Store. They unlock nothing.
struct TipJarView: View {
    @ObservedObject var jar: TipJar = .shared
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    if jar.state == .thanked {
                        thanks
                            .transition(.asymmetric(insertion: .scale(scale: 0.96).combined(with: .opacity), removal: .opacity))
                    } else {
                        intro
                        tips.transition(.opacity)
                    }
                }
                .padding(.horizontal, 24)
                .padding(.top, 12)
                .padding(.bottom, 32)
                .frame(maxWidth: 560, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            .background(Maison.background.ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.font(Maison.ui(16, .semibold))
                }
            }
        }
        .animation(Maison.spring, value: jar.state)
        .animation(Maison.spring, value: jar.products)
        .task { await jar.load() }
        .onDisappear { jar.reset() }
    }

    private var intro: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Support Wisp")
                .font(Maison.serif(44, relativeTo: .largeTitle))
                .foregroundStyle(Maison.paper)
                .accessibilityAddTraits(.isHeader)
            Text("Wisp is free and collects nothing. If it makes your day better, you can leave a tip. It unlocks nothing, it just keeps Wisp going.")
                .font(Maison.ui(17, relativeTo: .body))
                .foregroundStyle(Maison.paper.opacity(0.78))
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(22)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(WispHero(cornerRadius: 22))
    }

    @ViewBuilder
    private var tips: some View {
        switch jar.state {
        case .idle, .loading:
            HStack(spacing: 10) {
                ProgressView().tint(Maison.accent)
                Text("Loading tips").font(Maison.ui(15)).foregroundStyle(Maison.muted)
            }
            .frame(maxWidth: .infinity, minHeight: 120)
        case .unavailable:
            unavailable
        default:
            VStack(alignment: .leading, spacing: 12) {
                ForEach(jar.products) { row($0) }
                if let n = note { noteView(n) }
                Text("Each tip is a one-time purchase through the App Store. Wisp stays the same for everyone.")
                    .font(Maison.ui(13, relativeTo: .footnote))
                    .foregroundStyle(Maison.muted)
                    .padding(.top, 6)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var note: (String, String)? {
        switch jar.state {
        case .pending:
            return ("hourglass", "Your tip is waiting for approval. It goes through on its own once it is approved.")
        case .failed:
            return ("exclamationmark.circle", "The App Store could not complete the tip. Please try again in a moment.")
        default:
            return nil
        }
    }

    private func noteView(_ n: (String, String)) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Image(systemName: n.0).font(.system(size: 14, weight: .medium)).foregroundStyle(Maison.accent)
            Text(n.1).font(Maison.ui(14)).foregroundStyle(Maison.text).fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Maison.accentSoft, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .transition(.move(edge: .top).combined(with: .opacity))
    }

    private func row(_ p: TipProduct) -> some View {
        let buying = jar.state == .purchasing(p.id)
        return Button {
            Haptics.tap()
            Task { await jar.buy(p.id) }
        } label: {
            HStack(spacing: 14) {
                Image(systemName: TipID.icon(p.id))
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(Maison.accent)
                    .frame(width: 44, height: 44)
                    .background(Maison.accentSoft, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                VStack(alignment: .leading, spacing: 3) {
                    Text(p.displayName).font(Maison.ui(17, .semibold)).foregroundStyle(Maison.text)
                    Text(TipID.blurb(p.id)).font(Maison.ui(13, relativeTo: .footnote)).foregroundStyle(Maison.muted)
                }
                Spacer(minLength: 8)
                ZStack {
                    Text(p.displayPrice)
                        .font(Maison.ui(15, .semibold))
                        .monospacedDigit()
                        .foregroundStyle(Maison.onAccent)
                        .opacity(buying ? 0 : 1)
                    if buying { ProgressView().tint(Maison.onAccent) }
                }
                .padding(.horizontal, 16)
                .frame(minWidth: 84, minHeight: 36)
                .background(Maison.accentFill, in: Capsule())
            }
            .padding(14)
            .background(Maison.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Maison.hairline))
        }
        .buttonStyle(SquishStyle())
        .disabled(jar.isBusy)
        .opacity(jar.isBusy && !buying ? 0.55 : 1)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(p.displayName), \(p.displayPrice)")
        .accessibilityHint(TipID.blurb(p.id))
        .accessibilityAddTraits(.isButton)
    }

    private var unavailable: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Tips are not available right now.").font(Maison.ui(17, .semibold)).foregroundStyle(Maison.text)
            Text("The App Store could not be reached. Wisp works just the same either way.")
                .font(Maison.ui(14)).foregroundStyle(Maison.muted)
                .fixedSize(horizontal: false, vertical: true)
            Button {
                Task { await jar.load() }
            } label: {
                Text("Try Again").font(Maison.ui(15, .semibold)).foregroundStyle(Maison.onAccent)
                    .padding(.horizontal, 18).padding(.vertical, 10)
                    .background(Maison.accentFill, in: Capsule())
            }
            .buttonStyle(SquishStyle())
            .padding(.top, 4)
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Maison.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Maison.hairline))
    }

    private var thanks: some View {
        VStack(alignment: .leading, spacing: 16) {
            Image(systemName: "heart.fill")
                .font(.system(size: 24, weight: .medium))
                .foregroundStyle(Maison.accent)
                .frame(width: 64, height: 64)
                .background(Maison.accentSoft, in: Circle())
                .padding(.top, 8)
            Text("Thank you.")
                .font(Maison.serif(48, relativeTo: .largeTitle))
                .foregroundStyle(Maison.text)
                .accessibilityAddTraits(.isHeader)
            Text("Your tip keeps Wisp going: calm, private and free for everyone.")
                .font(Maison.ui(17))
                .foregroundStyle(Maison.muted)
                .fixedSize(horizontal: false, vertical: true)
            if jar.tipCount > 1 {
                Text("You have left \(jar.tipCount) tips. Thank you for every one.")
                    .font(Maison.ui(14)).foregroundStyle(Maison.muted)
            }
            HStack(spacing: 18) {
                Button { dismiss() } label: {
                    Text("Done").font(Maison.ui(16, .semibold)).foregroundStyle(Maison.onAccent)
                        .padding(.horizontal, 26).padding(.vertical, 12)
                        .background(Maison.accentFill, in: Capsule())
                }
                .buttonStyle(SquishStyle())
                Button("Leave another tip") { jar.reset() }
                    .font(Maison.ui(15, .medium))
                    .foregroundStyle(Maison.accent)
            }
            .padding(.top, 6)
        }
        .onAppear { Haptics.success() }
    }
}
