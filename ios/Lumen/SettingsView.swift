import SwiftUI
import WebKit

struct SettingsView: View {
    @EnvironmentObject var settings: SettingsStore
    @Environment(\.dismiss) private var dismiss
    @State private var confirmClear = false
    @State private var cleared = false

    private var version: String {
        let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
        let b = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"
        return "\(v) (\(b))"
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Search") {
                    Picker("Search engine", selection: $settings.engine) {
                        ForEach(SearchEngine.allCases) { Text($0.name).tag($0) }
                    }
                }
                Section("Appearance") {
                    Picker("Theme", selection: $settings.appearance) {
                        ForEach(Appearance.allCases) { Text($0.name).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                Section {
                    Button("Clear cookies and website data", role: .destructive) { confirmClear = true }
                    if cleared {
                        Text("Website data cleared.").foregroundStyle(Maison.muted)
                    }
                } header: {
                    Text("Privacy")
                } footer: {
                    Text("Lumen collects nothing. Your tabs and settings stay on this device.")
                }
                Section("About") {
                    HStack {
                        Text("Lumen")
                        Spacer()
                        Text(version).foregroundStyle(Maison.muted)
                    }
                    Link("getlumen.info", destination: URL(string: "https://getlumen.info")!)
                }
            }
            .scrollContentBackground(.hidden)
            .background(Maison.background)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                }
            }
            .confirmationDialog("Clear all cookies and website data?", isPresented: $confirmClear, titleVisibility: .visible) {
                Button("Clear", role: .destructive) { clearData() }
            }
        }
    }

    private func clearData() {
        let store = WKWebsiteDataStore.default()
        store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {
            cleared = true
        }
    }
}
