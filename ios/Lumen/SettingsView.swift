import SwiftUI
import WebKit

struct SettingsView: View {
    @EnvironmentObject var settings: SettingsStore
    @EnvironmentObject var library: LibraryStore
    @EnvironmentObject var blocker: ContentBlocker
    @Environment(\.dismiss) private var dismiss
    @State private var confirmClear = false
    @State private var confirmHistory = false
    @State private var note: String?
    @State private var apiKey = ""
    @State private var hasKey = Keychain.read() != nil
    @State private var showTips = false
    @ObservedObject private var tips: TipJar = .shared
    @ObservedObject private var aiAccess: AIEntitlement = .shared

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 16) {
                        Image(settings.appIcon.preview)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 58, height: 58)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(Color.white.opacity(0.18), lineWidth: 1))
                            .shadow(color: .black.opacity(0.25), radius: 10, y: 4)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Wisp").font(Maison.serif(40, relativeTo: .largeTitle)).foregroundStyle(Maison.paper)
                            Text("A calm, private browser.")
                                .font(Maison.ui(13, relativeTo: .footnote)).foregroundStyle(Maison.paper.opacity(0.72))
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(20)
                    .background(WispHero(cornerRadius: 22))
                    .accessibilityElement(children: .combine)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                }
                Section {
                    Picker("Search engine", selection: $settings.engine) {
                        ForEach(SearchEngine.allCases) { Text($0.name).tag($0) }
                    }
                    Toggle("Search suggestions", isOn: $settings.searchSuggestions)
                } header: {
                    Text("Search")
                } footer: {
                    Text("Suggestions from \(settings.engine.name) appear as you type in the address bar, so what you type is sent to \(settings.engine.name). Bookmarks and history are matched on this device.")
                }
                .listRowBackground(Maison.surface)
                if DefaultBrowser.ready {
                    Section {
                        Button { DefaultBrowser.openSettings() } label: {
                            HStack {
                                Text("Default Browser App").foregroundStyle(Maison.text)
                                Spacer()
                                Image(systemName: "arrow.up.forward.app").foregroundStyle(Maison.muted)
                            }
                        }
                    } footer: {
                        Text("Opens Wisp's page in the Settings app. Choose Default Browser App, then Wisp, so links from other apps open here.")
                    }
                    .listRowBackground(Maison.surface)
                }
                Section {
                    NavigationLink { StartPagePicker() } label: {
                        LabeledContent("Layout", value: settings.startLayout.name)
                    }
                    Picker("Wallpaper", selection: $settings.wallpaper) {
                        ForEach(Wallpaper.allCases) { Text($0.name).tag($0) }
                    }
                } header: {
                    Text("Start Page")
                } footer: {
                    Text("Cards, Smoked Glass and Bento lead the list, with five more layouts to try.")
                }
                .listRowBackground(Maison.surface)
                Section("Appearance") {
                    NavigationLink { AppIconPicker() } label: {
                        HStack(spacing: 12) {
                            Image(settings.appIcon.preview)
                                .resizable()
                                .frame(width: 30, height: 30)
                                .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
                                .accessibilityHidden(true)
                            Text("App Icon").foregroundStyle(Maison.text)
                            Spacer()
                            Text(settings.appIcon.name).foregroundStyle(Maison.muted)
                        }
                    }
                    Picker("Theme", selection: $settings.appearance) {
                        ForEach(Appearance.allCases) { Text($0.name).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    HStack {
                        Text("Reader text size")
                        Spacer()
                        Stepper(value: $settings.readerSize, in: 15...30, step: 1) {
                            Text("\(Int(settings.readerSize)) pt").foregroundStyle(Maison.muted)
                        }
                        .fixedSize()
                    }
                }
                .listRowBackground(Maison.surface)
                Section {
                    Toggle("Block ads and trackers", isOn: $settings.contentBlocking.animation(Maison.spring))
                    if settings.contentBlocking {
                        NavigationLink {
                            AllowedSitesView()
                        } label: {
                            HStack {
                                Text("Sites with blocking off")
                                Spacer()
                                Text("\(blocker.exceptions.count)").foregroundStyle(Maison.muted)
                            }
                        }
                    }
                } header: {
                    Text("Content blocking")
                } footer: {
                    Text(settings.contentBlocking
                         ? "Wisp blocks \(blocker.ruleCount > 0 ? "\(blocker.ruleCount) known" : "known") ad and tracker sources inside WebKit, on this device. Turn it off for one site from the More menu."
                         : "Ads and trackers load as the site intends.")
                }
                .listRowBackground(Maison.surface)
                Section {
                    if hasKey {
                        HStack {
                            Label("API key saved in the Keychain", systemImage: "key")
                            Spacer()
                            Button("Remove", role: .destructive) {
                                Keychain.delete()
                                hasKey = false
                            }
                        }
                    } else {
                        SecureField("Anthropic API key", text: $apiKey)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button("Save Key") {
                            let k = apiKey.trimmingCharacters(in: .whitespacesAndNewlines)
                            guard !k.isEmpty else { return }
                            hasKey = Keychain.save(k)
                            if hasKey { aiAccess.grant() }
                            apiKey = ""
                        }
                        .disabled(apiKey.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    Toggle("Show Wisp AI in the menu", isOn: $settings.aiEnabled)
                } header: {
                    Text("Wisp AI")
                } footer: {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Optional. Summarize or ask about the page you are reading, using Claude with your own Anthropic API key. The key stays in this device's Keychain. Page text is sent to Anthropic only when you ask.")
                        if aiAccess.legacyFree {
                            Text("Wisp AI stays free for you, for good.")
                                .foregroundStyle(Maison.accent)
                        }
                    }
                }
                .listRowBackground(Maison.surface)
                Section {
                    Button { showTips = true } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "heart")
                                .font(.system(size: 15, weight: .medium))
                                .foregroundStyle(Maison.accent)
                                .frame(width: 30, height: 30)
                                .background(Maison.accentSoft, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Leave a tip").foregroundStyle(Maison.text)
                                Text("It unlocks nothing, it just keeps Wisp going.")
                                    .font(Maison.ui(13, relativeTo: .footnote)).foregroundStyle(Maison.muted)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.system(size: 13, weight: .semibold)).foregroundStyle(Maison.muted)
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Leave a tip")
                } header: {
                    Text("Support Wisp")
                } footer: {
                    if tips.tipCount > 0 {
                        Text("Thank you for supporting Wisp.").foregroundStyle(Maison.accent)
                    }
                }
                .listRowBackground(Maison.surface)
                Section {
                    Button("Clear history", role: .destructive) { confirmHistory = true }
                    Button("Clear cookies and website data", role: .destructive) { confirmClear = true }
                    if let note {
                        Text(note).foregroundStyle(Maison.muted)
                    }
                } header: {
                    Text("Privacy")
                } footer: {
                    Text("Wisp collects nothing. Your tabs, bookmarks, history and settings stay on this device. Passwords fill from iCloud Keychain.")
                }
                .listRowBackground(Maison.surface)
                Section("About") {
                    Link("wisp.getlumen.info", destination: URL(string: "https://wisp.getlumen.info")!)
                    Link("Privacy", destination: URL(string: "https://wisp.getlumen.info/privacy/")!)
                    LabeledContent("Fonts", value: "Instrument Serif, Geist (OFL)")
                }
                .listRowBackground(Maison.surface)
            }
            .font(Maison.ui(16))
            .scrollContentBackground(.hidden)
            .background(Maison.background)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.font(Maison.ui(16, .semibold))
                }
            }
            .sheet(isPresented: $showTips) {
                TipJarView()
                    .preferredColorScheme(settings.appearance.colorScheme)
                    .tint(Maison.accent)
            }
            .confirmationDialog("Clear all cookies and website data?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear", role: .destructive) { clearData() }
            } message: {
                Text("You will be signed out of websites.")
            }
            .confirmationDialog("Clear all history?", isPresented: $confirmHistory, titleVisibility: .visible) {
                Button("Clear History", role: .destructive) {
                    library.clearHistory()
                    withAnimation(Maison.spring) { note = "History cleared." }
                }
            }
        }
    }

    private func clearData() {
        let store = WKWebsiteDataStore.default()
        store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {
            withAnimation(Maison.spring) { note = "Website data cleared." }
        }
    }
}

struct AllowedSitesView: View {
    @EnvironmentObject var blocker: ContentBlocker

    var body: some View {
        List {
            if blocker.exceptions.isEmpty {
                Text("Blocking is on everywhere. To turn it off for a site, open the site and choose Turn Off Blocking on This Site in the More menu.")
                    .font(Maison.ui(15))
                    .foregroundStyle(Maison.muted)
                    .listRowBackground(Color.clear)
            } else {
                Section {
                    ForEach(blocker.exceptions, id: \.self) { host in
                        Label(host, systemImage: "shield.slash").font(Maison.ui(16))
                    }
                    .onDelete { blocker.removeExceptions(at: $0) }
                } footer: {
                    Text("Swipe a site to turn blocking back on for it.")
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Maison.background)
        .navigationTitle("Blocking off")
        .navigationBarTitleDisplayMode(.inline)
    }
}
