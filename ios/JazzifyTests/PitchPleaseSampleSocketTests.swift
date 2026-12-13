import XCTest
@testable import Jazzify

final class PitchPleaseSampleSocketTests: XCTestCase {
    enum ReceiveDeadline: Error { case exceeded }

    private func receiveBounded(_ task: URLSessionWebSocketTask) async throws -> URLSessionWebSocketTask.Message {
        try await withThrowingTaskGroup(of: URLSessionWebSocketTask.Message.self) { group in
            group.addTask { try await task.receive() }
            group.addTask {
                try await Task.sleep(nanoseconds: 10_000_000_000)
                throw ReceiveDeadline.exceeded
            }
            defer { group.cancelAll() }
            do {
                guard let value = try await group.next() else { throw ReceiveDeadline.exceeded }
                return value
            } catch {
                task.cancel(with: .goingAway, reason: nil)
                throw error
            }
        }
    }

    func testRejectsWrongTokenAndAcceptsBinaryPayload() async throws {
        let server = PitchPleaseSampleSocket()
        let (port, token) = try await server.start()
        defer { Task { await server.stop() } }

        let badTask = URLSession.shared.webSocketTask(with: URL(string: "ws://127.0.0.1:\(port)")!)
        badTask.resume()
        try await badTask.send(.string("wrong-token"))
        do {
            _ = try await receiveBounded(badTask)
            XCTFail("不正トークンでは応答しない想定")
        } catch is ReceiveDeadline {
            XCTFail("不正トークンの切断がタイムアウトしました")
        } catch {
            // 期待どおり切断
        }

        let task = URLSession.shared.webSocketTask(with: URL(string: "ws://127.0.0.1:\(port)")!)
        task.resume()
        try await task.send(.string(token))

        let authReply = try await receiveBounded(task)
        guard case let .string(text) = authReply, text == "ok" else {
            XCTFail("認証応答が ok ではない")
            return
        }

        let first = [Float](repeating: 0.375, count: 240)
        let second = [Float](repeating: -0.25, count: 240)
        #if DEBUG
        let meta1 = PitchInputEngine.DebugForwardChunk(
            sequence: 0, sourceStartSample: 0, sourceEndSample: 240,
            generationId: 7, discontinuityCount: 0, adjustedEndHostTime: 100, hostClockValidityKnown: false)
        let meta2 = PitchInputEngine.DebugForwardChunk(
            sequence: 1, sourceStartSample: 240, sourceEndSample: 480,
            generationId: 7, discontinuityCount: 0, adjustedEndHostTime: 200, hostClockValidityKnown: false)
        server.debugObserveCapture(meta1, captureEpoch: 11)
        #endif
        first.withUnsafeBufferPointer { buffer in
            server.send(samples: buffer.baseAddress!, count: buffer.count)
        }
        #if DEBUG
        XCTAssertEqual(server.debugCapturePair.evidence, .waiting)
        server.debugObserveCapture(meta2, captureEpoch: 11)
        #endif
        second.withUnsafeBufferPointer { buffer in
            server.send(samples: buffer.baseAddress!, count: buffer.count)
        }

        let frame = try await receiveBounded(task)
        guard case let .data(data) = frame else {
            XCTFail("バイナリ PCM を受信できなかった")
            return
        }
        XCTAssertEqual(data.count, 480 * MemoryLayout<Float>.size)
        let expected = (first + second).withUnsafeBytes { Data($0) }
        XCTAssertEqual(data, expected)
        #if DEBUG
        XCTAssertEqual(server.debugCapturePair.evidence, .sampleContinuousHostUnverified)
        XCTAssertFalse(server.debugCapturePair.canTimeAlign)
        #endif
    }

    #if DEBUG
    func testDebugCapturePairFailsClosed() {
        func chunk(_ sequence: Int, _ start: Int, _ end: Int, _ generation: Int, _ ticks: UInt64, _ discontinuities: Int = 0)
            -> PitchInputEngine.DebugForwardChunk {
            PitchInputEngine.DebugForwardChunk(
                sequence: sequence, sourceStartSample: start, sourceEndSample: end,
                generationId: generation, discontinuityCount: discontinuities, adjustedEndHostTime: ticks,
                hostClockValidityKnown: false)
        }
        let first = chunk(1, 240, 480, 9, 100)
        let next = chunk(2, 480, 720, 9, 200)
        func check(_ b: PitchInputEngine.DebugForwardChunk, epoch: UInt64 = 8,
                   offset: Int = 240, expected: DebugCapturePairTracker.Evidence) {
            var tracker = DebugCapturePairTracker()
            tracker.observe(first, captureEpoch: 8, batchOffset: 0)
            XCTAssertEqual(tracker.evidence, .waiting)
            tracker.observe(b, captureEpoch: epoch, batchOffset: offset)
            XCTAssertEqual(tracker.evidence, expected)
            XCTAssertFalse(tracker.canTimeAlign)
        }
        check(next, expected: .sampleContinuousHostUnverified)
        check(chunk(3, 480, 720, 9, 200), expected: .invalid)
        check(chunk(2, 481, 721, 9, 200), expected: .invalid)
        check(chunk(2, 480, 720, 10, 200), expected: .invalid)
        check(chunk(2, 480, 720, 9, 200, 1), expected: .invalid)
        check(next, epoch: 9, expected: .invalid)
        check(chunk(2, 480, 720, 9, 100), expected: .invalid)
        check(chunk(2, 480, 720, 9, 0), expected: .invalid)
        check(next, offset: 120, expected: .invalid)
        var tracker = DebugCapturePairTracker()
        tracker.observe(first, captureEpoch: 8, batchOffset: 0)
        tracker.invalidate()
        tracker.observe(next, captureEpoch: 8, batchOffset: 240)
        XCTAssertEqual(tracker.evidence, .invalid)
        XCTAssertFalse(tracker.canTimeAlign)
    }
    #endif
}
