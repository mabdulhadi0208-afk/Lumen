import Foundation
import Security

/// The person's own Anthropic API key, kept in the Keychain on this device only.
enum Keychain {
    private static let service = "com.getlumen.info.lumen.ai"
    private static let account = "anthropic-api-key"

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }

    static func read() -> String? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @discardableResult
    static func save(_ key: String) -> Bool {
        delete()
        var q = query
        q[kSecValueData as String] = Data(key.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    static func delete() {
        SecItemDelete(query as CFDictionary)
    }
}

/// Lumen AI: asks Claude about the page you are on, with your own key. Page text is sent to Anthropic only
/// when you ask.
enum LumenAI {
    static let model = "claude-opus-5-5"
    static let endpoint = URL(string: "https://api.anthropic.com/v1/messages")!
    /// About 300,000 characters of page text is far more than any article; longer pages are cut there.
    static let pageLimit = 300_000

    struct Turn: Equatable { let question: String; let answer: String }

    enum AIError: LocalizedError {
        case noKey, badKey, http(Int, String), refused
        var errorDescription: String? {
            switch self {
            case .noKey: return "Add your Anthropic API key in Settings to use Lumen AI."
            case .badKey: return "Anthropic did not accept the API key. Check it in Settings."
            case .http(let code, let msg): return msg.isEmpty ? "Anthropic answered with error \(code)." : msg
            case .refused: return "Claude declined to answer this one."
            }
        }
    }

    static let system = """
    You are Lumen AI, built into the Lumen web browser on iPhone and iPad. You answer questions about the web page \
    the person is reading. Use the page text you are given; if the answer is not in the page, say so briefly and \
    then answer from general knowledge, marked as such. Be concise and plain. Use short paragraphs or a short list. \
    Do not use emojis. Do not use Markdown headings or tables.
    """

    static func prompt(title: String, url: String, pageText: String, history: [Turn], question: String) -> String {
        var text = pageText
        var note = ""
        if text.count > pageLimit {
            text = String(text.prefix(pageLimit))
            note = "\n(The page is long; only its first part is included.)"
        }
        var s = url.isEmpty && text.isEmpty
            ? "(No web page is open: this question comes from the start page. Answer from general knowledge.)\n\n"
            : "<page title=\"\(title)\" url=\"\(url)\">\n\(text)\n</page>\(note)\n\n"
        for t in history {
            s += "Earlier question: \(t.question)\nYour earlier answer: \(t.answer)\n\n"
        }
        s += question
        return s
    }

    static func requestBody(prompt: String) -> [String: Any] {
        [
            "model": model,
            "max_tokens": 16000,
            "stream": true,
            "system": system,
            "output_config": ["effort": "low"],
            "fallbacks": "default",
            "messages": [["role": "user", "content": prompt]],
        ]
    }

    /// One server-sent event line ("data: {...}") to the text it adds, if any. Throws on an error event or a refusal.
    static func parseEvent(_ line: String) throws -> String? {
        guard line.hasPrefix("data:") else { return nil }
        let json = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
        guard let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let type = obj["type"] as? String else { return nil }
        switch type {
        case "content_block_delta":
            if let d = obj["delta"] as? [String: Any], d["type"] as? String == "text_delta" { return d["text"] as? String }
        case "message_delta":
            if let d = obj["delta"] as? [String: Any], d["stop_reason"] as? String == "refusal" { throw AIError.refused }
        case "error":
            let msg = (obj["error"] as? [String: Any])?["message"] as? String ?? ""
            throw AIError.http(0, msg)
        default: break
        }
        return nil
    }

    /// Streams Claude's answer, calling `onText` with each new piece on the main actor.
    static func stream(prompt: String, key: String, onText: @MainActor @escaping (String) -> Void) async throws {
        var req = URLRequest(url: endpoint, timeoutInterval: 120)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.setValue(key, forHTTPHeaderField: "x-api-key")
        req.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        req.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
        req.httpBody = try JSONSerialization.data(withJSONObject: requestBody(prompt: prompt))

        let (bytes, response) = try await URLSession.shared.bytes(for: req)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status != 200 {
            var body = ""
            for try await line in bytes.lines { body += line; if body.count > 4000 { break } }
            if status == 401 || status == 403 { throw AIError.badKey }
            let msg = ((try? JSONSerialization.jsonObject(with: Data(body.utf8))) as? [String: Any])
                .flatMap { $0["error"] as? [String: Any] }?["message"] as? String ?? ""
            throw AIError.http(status, msg)
        }
        for try await line in bytes.lines {
            try Task.checkCancellation()
            if let piece = try parseEvent(line), !piece.isEmpty {
                await onText(piece)
            }
        }
    }
}
