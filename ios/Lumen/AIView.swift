import SwiftUI

/// Lumen AI: summarize or ask about the current page with Claude, using the person's own key.
struct AIView: View {
    @ObservedObject var tab: BrowserTab
    @EnvironmentObject var chrome: ChromeState
    @Environment(\.dismiss) private var dismiss

    @State private var turns: [LumenAI.Turn] = []
    @State private var question = ""
    @State private var asking: String?
    @State private var answer = ""
    @State private var error: String?
    @State private var task: Task<Void, Never>?
    @State private var pageText: String?
    @FocusState private var focused: Bool

    private var hasKey: Bool { Keychain.read() != nil }
    /// Opened from the start page: no page to read, so it is a plain question.
    private var general: Bool { tab.isNewTab }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 22) {
                            header
                            if !hasKey { keyNeeded }
                            ForEach(Array(turns.enumerated()), id: \.offset) { _, t in exchange(t.question, t.answer, live: false) }
                            if let asking { exchange(asking, answer, live: true).id("live") }
                            if let error {
                                Text(error).font(Maison.ui(14)).foregroundStyle(Maison.danger)
                            }
                            if turns.isEmpty && asking == nil && hasKey { starters }
                        }
                        .padding(20)
                        .frame(maxWidth: 720, alignment: .leading)
                        .frame(maxWidth: .infinity)
                    }
                    .onChange(of: answer) { _, _ in proxy.scrollTo("live", anchor: .bottom) }
                }
                Maison.hairline.frame(height: 1)
                composer
            }
            .background(Maison.background.ignoresSafeArea())
            .navigationTitle("Wisp AI")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { task?.cancel(); dismiss() }.font(Maison.ui(16, .semibold))
                }
            }
        }
        .onDisappear { task?.cancel() }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(general ? "Ask anything" : tab.displayTitle)
                .font(Maison.serif(30, relativeTo: .title))
                .foregroundStyle(Maison.text)
                .lineLimit(3)
            Text(general ? "Answers come from Claude, using your Anthropic API key. Your question is sent to Anthropic only when you ask."
                 : "Answers come from Claude, using your Anthropic API key. The text of this page is sent to Anthropic only when you ask.")
                .font(Maison.ui(13, relativeTo: .footnote))
                .foregroundStyle(Maison.muted)
        }
    }

    private var keyNeeded: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Add your API key").font(Maison.ui(16, .semibold)).foregroundStyle(Maison.text)
            Text("Wisp AI uses your own Anthropic API key, kept in this device's Keychain. Add it in Settings, Wisp AI.")
                .font(Maison.ui(14)).foregroundStyle(Maison.muted)
            Button { chrome.present(.settings) } label: {
                Text("Open Settings").font(Maison.ui(15, .semibold)).foregroundStyle(Maison.onAccent)
                    .padding(.horizontal, 18).padding(.vertical, 10)
                    .background(Maison.accentFill, in: Capsule())
            }
            .buttonStyle(SquishStyle())
        }
        .padding(18)
        .background(Maison.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Maison.hairline, lineWidth: 1))
    }

    private var starters: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionCaption(text: "Try")
            ForEach(general ? ["Plan a weekend away", "Explain something simply", "Help me write a short note"]
                            : ["Summarize this page", "What are the key points?", "Explain it simply"], id: \.self) { s in
                Button { ask(s) } label: {
                    HStack {
                        Text(s).font(Maison.ui(15, .medium)).foregroundStyle(Maison.text)
                        Spacer()
                        Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .semibold)).foregroundStyle(Maison.accent)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 13)
                    .background(Maison.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Maison.hairline, lineWidth: 1))
                }
                .buttonStyle(SquishStyle())
            }
        }
    }

    private func exchange(_ q: String, _ a: String, live: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(q)
                .font(Maison.ui(15, .semibold))
                .foregroundStyle(Maison.onAccent)
                .padding(.horizontal, 14).padding(.vertical, 9)
                .background(Maison.accentFill, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            if a.isEmpty && live {
                HStack(spacing: 8) {
                    ProgressView().tint(Maison.accent)
                    Text(general ? "Thinking" : "Reading the page").font(Maison.ui(14)).foregroundStyle(Maison.muted)
                }
            } else {
                Text(a)
                    .font(Maison.ui(16))
                    .lineSpacing(5)
                    .foregroundStyle(Maison.text)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var composer: some View {
        HStack(spacing: 10) {
            TextField("", text: $question, prompt: Text(general ? "Ask Wisp AI" : "Ask about this page").foregroundStyle(Maison.muted), axis: .vertical)
                .font(Maison.ui(16))
                .lineLimit(1...4)
                .focused($focused)
                .submitLabel(.send)
                .onSubmit { ask(question) }
                .disabled(!hasKey)
            if asking != nil {
                Button { task?.cancel() } label: {
                    Image(systemName: "stop.fill").font(.system(size: 14)).foregroundStyle(Maison.background)
                        .frame(width: 34, height: 34).background(Maison.text, in: Circle())
                }
                .accessibilityLabel("Stop")
            } else {
                Button { ask(question) } label: {
                    Image(systemName: "arrow.up").font(.system(size: 15, weight: .semibold)).foregroundStyle(Maison.onAccent)
                        .frame(width: 34, height: 34).background(Maison.accentFill, in: Circle())
                }
                .disabled(question.trimmingCharacters(in: .whitespaces).isEmpty || !hasKey)
                .accessibilityLabel("Ask")
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Maison.surface)
    }

    private func ask(_ raw: String) {
        let q = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty, asking == nil else { return }
        guard let key = Keychain.read() else { error = LumenAI.AIError.noKey.errorDescription; return }
        AIEntitlement.shared.grant()
        question = ""
        error = nil
        answer = ""
        withAnimation(Maison.spring) { asking = q }
        Haptics.tap()
        let history = turns
        task = Task { @MainActor in
            if pageText == nil { pageText = general ? "" : await readPage() }
            let prompt = LumenAI.prompt(title: tab.displayTitle, url: tab.url?.absoluteString ?? "",
                                        pageText: pageText ?? "", history: history, question: q)
            do {
                try await LumenAI.stream(prompt: prompt, key: key) { piece in answer += piece }
            } catch is CancellationError {
            } catch let e as URLError where e.code == .cancelled {
            } catch {
                self.error = error.localizedDescription
            }
            if !answer.isEmpty { turns.append(.init(question: q, answer: answer)) }
            withAnimation(Maison.spring) { asking = nil }
            answer = ""
        }
    }

    @MainActor
    private func readPage() async -> String {
        if let a = await ReaderScript.extract(from: tab.webView), a.isReadable { return a.plainText }
        let text = try? await tab.webView.evaluateJavaScript("document.body ? document.body.innerText : ''") as? String
        return text ?? ""
    }
}
