import Foundation
import WebKit

/// One download. Finished ones are remembered (downloads.json) so the list survives a relaunch.
final class DownloadItem: ObservableObject, Identifiable, Codable {
    enum State: String, Codable { case running, finished, failed }

    let id: UUID
    @Published var filename: String
    @Published var source: URL?
    @Published var state: State
    @Published var progress: Double
    @Published var bytes: Int64
    let started: Date

    init(filename: String, source: URL?) {
        id = UUID()
        self.filename = filename
        self.source = source
        state = .running
        progress = 0
        bytes = 0
        started = Date()
    }

    var fileURL: URL { DownloadManager.directory.appendingPathComponent(filename) }

    enum CodingKeys: String, CodingKey { case id, filename, source, state, bytes, started }

    required init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        filename = try c.decode(String.self, forKey: .filename)
        source = try c.decodeIfPresent(URL.self, forKey: .source)
        let st = try c.decode(State.self, forKey: .state)
        state = st
        bytes = try c.decodeIfPresent(Int64.self, forKey: .bytes) ?? 0
        started = try c.decode(Date.self, forKey: .started)
        progress = st == .finished ? 1 : 0
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(filename, forKey: .filename)
        try c.encodeIfPresent(source, forKey: .source)
        try c.encode(state, forKey: .state)
        try c.encode(bytes, forKey: .bytes)
        try c.encode(started, forKey: .started)
    }
}

/// Saves WKDownloads into Documents/Downloads, which the Files app shows under On My iPhone, Lumen.
final class DownloadManager: NSObject, ObservableObject, WKDownloadDelegate {
    static let shared = DownloadManager()

    @Published private(set) var items: [DownloadItem] = []
    /// Set when a download starts, so the chrome can show a small note.
    @Published var lastStarted: DownloadItem?

    private var active: [ObjectIdentifier: DownloadItem] = [:]
    private var observers: [ObjectIdentifier: NSKeyValueObservation] = [:]

    static var directory: URL {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        return docs.appendingPathComponent("Downloads", isDirectory: true)
    }

    private var listFile: URL { LibraryStore.defaultDirectory.appendingPathComponent("downloads.json") }

    override init() {
        super.init()
        if let data = try? Data(contentsOf: listFile) {
            let dec = JSONDecoder()
            dec.dateDecodingStrategy = .iso8601
            items = ((try? dec.decode([DownloadItem].self, from: data)) ?? [])
                .filter { $0.state != .running && FileManager.default.fileExists(atPath: $0.fileURL.path) }
        }
    }

    var runningCount: Int { items.filter { $0.state == .running }.count }

    func track(_ download: WKDownload) {
        download.delegate = self
    }

    /// A file name that does not clash with what is already there: "report.pdf", then "report 2.pdf", "report 3.pdf".
    static func uniqueName(_ suggested: String, exists: (String) -> Bool) -> String {
        var name = suggested.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        while name.hasPrefix(".") { name.removeFirst() }
        if name.isEmpty { name = "Download" }
        guard exists(name) else { return name }
        let ext = (name as NSString).pathExtension
        let stem = (name as NSString).deletingPathExtension
        var n = 2
        while true {
            let candidate = ext.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(ext)"
            if !exists(candidate) { return candidate }
            n += 1
        }
    }

    // MARK: WKDownloadDelegate

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = DownloadManager.directory
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let reserved = Set(items.filter { $0.state == .running }.map(\.filename))
        let name = DownloadManager.uniqueName(suggestedFilename) { n in
            reserved.contains(n) || FileManager.default.fileExists(atPath: dir.appendingPathComponent(n).path)
        }
        let item = DownloadItem(filename: name, source: download.originalRequest?.url ?? response.url)
        let key = ObjectIdentifier(download)
        DispatchQueue.main.async {
            self.items.insert(item, at: 0)
            self.active[key] = item
            self.lastStarted = item
            self.observers[key] = download.progress.observe(\.fractionCompleted) { p, _ in
                DispatchQueue.main.async {
                    item.progress = p.fractionCompleted
                    item.bytes = p.completedUnitCount
                }
            }
        }
        completionHandler(dir.appendingPathComponent(name))
    }

    func downloadDidFinish(_ download: WKDownload) {
        finish(download, state: .finished)
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        finish(download, state: .failed)
    }

    private func finish(_ download: WKDownload, state: DownloadItem.State) {
        let key = ObjectIdentifier(download)
        DispatchQueue.main.async {
            guard let item = self.active.removeValue(forKey: key) else { return }
            self.observers.removeValue(forKey: key)?.invalidate()
            item.state = state
            if state == .finished {
                item.progress = 1
                if let size = try? item.fileURL.resourceValues(forKeys: [.fileSizeKey]).fileSize { item.bytes = Int64(size) }
                Haptics.success()
            }
            self.objectWillChange.send()
            self.save()
        }
    }

    func remove(_ item: DownloadItem, deleteFile: Bool) {
        if deleteFile { try? FileManager.default.removeItem(at: item.fileURL) }
        items.removeAll { $0.id == item.id }
        save()
    }

    func clearFinished() {
        items.removeAll { $0.state != .running }
        save()
    }

    private func save() {
        let list = items.filter { $0.state != .running }
        let enc = JSONEncoder()
        enc.dateEncodingStrategy = .iso8601
        guard let data = try? enc.encode(list) else { return }
        try? FileManager.default.createDirectory(at: listFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: listFile, options: .atomic)
    }
}
