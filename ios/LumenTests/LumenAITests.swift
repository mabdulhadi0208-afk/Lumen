import XCTest
@testable import Lumen

final class LumenAITests: XCTestCase {
    func testTextDeltaEvent() throws {
        let line = #"data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}"#
        XCTAssertEqual(try LumenAI.parseEvent(line), "Hello")
    }

    func testOtherLinesAreIgnored() throws {
        XCTAssertNil(try LumenAI.parseEvent("event: content_block_delta"))
        XCTAssertNil(try LumenAI.parseEvent(""))
        XCTAssertNil(try LumenAI.parseEvent(#"data: {"type":"message_start","message":{}}"#))
        XCTAssertNil(try LumenAI.parseEvent(#"data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"x"}}"#))
    }

    func testErrorAndRefusalThrow() {
        XCTAssertThrowsError(try LumenAI.parseEvent(#"data: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}"#)) {
            XCTAssertEqual($0.localizedDescription, "Overloaded")
        }
        XCTAssertThrowsError(try LumenAI.parseEvent(#"data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}"#))
    }

    func testRequestBody() throws {
        let body = LumenAI.requestBody(prompt: "Hi")
        XCTAssertEqual(body["model"] as? String, "claude-opus-5-5")
        XCTAssertEqual(body["stream"] as? Bool, true)
        let messages = try XCTUnwrap(body["messages"] as? [[String: Any]])
        XCTAssertEqual(messages.first?["role"] as? String, "user")
        XCTAssertNoThrow(try JSONSerialization.data(withJSONObject: body))
    }

    func testPromptIncludesPageHistoryAndQuestion() {
        let p = LumenAI.prompt(title: "T", url: "https://x.com", pageText: "Body", history: [.init(question: "Q1", answer: "A1")],
                               question: "Q2")
        XCTAssertTrue(p.contains("<page title=\"T\" url=\"https://x.com\">\nBody\n</page>"))
        XCTAssertTrue(p.contains("Earlier question: Q1"))
        XCTAssertTrue(p.hasSuffix("Q2"))
    }

    func testLongPagesAreCutWithANote() {
        let p = LumenAI.prompt(title: "T", url: "", pageText: String(repeating: "a", count: LumenAI.pageLimit + 10),
                               history: [], question: "Q")
        XCTAssertTrue(p.contains("only its first part is included"))
    }
}

final class DownloadNameTests: XCTestCase {
    func testUniqueNames() {
        let taken: Set<String> = ["report.pdf", "report 2.pdf", "notes"]
        XCTAssertEqual(DownloadManager.uniqueName("report.pdf") { taken.contains($0) }, "report 3.pdf")
        XCTAssertEqual(DownloadManager.uniqueName("notes") { taken.contains($0) }, "notes 2")
        XCTAssertEqual(DownloadManager.uniqueName("fresh.zip") { taken.contains($0) }, "fresh.zip")
        XCTAssertEqual(DownloadManager.uniqueName("../a/b.txt") { _ in false }, "-a-b.txt")
        XCTAssertEqual(DownloadManager.uniqueName("  ") { _ in false }, "Download")
    }
}
