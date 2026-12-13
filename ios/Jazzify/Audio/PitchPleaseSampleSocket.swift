import Foundation
import Network

#if DEBUG
/// Debug-only inference-queue metadata. "assembled" is NOT proof of WebSocket
/// delivery, capture/render synchronization, or host-clock validity.
struct DebugCapturePairTracker {
    enum Evidence: Equatable {
        case none
        case waiting
        case sampleContinuousHostUnverified
        case invalid
    }
    private(set) var evidence: Evidence = .none
    private var first: PitchInputEngine.DebugForwardChunk?
    private var firstEpoch: UInt64 = 0
    var canTimeAlign: Bool { false }

    mutating func invalidate() {
        first = nil
        firstEpoch = 0
        evidence = .invalid
    }

    mutating func observe(_ chunk: PitchInputEngine.DebugForwardChunk,
                          captureEpoch: UInt64, batchOffset: Int) {
        let length = chunk.sourceEndSample.subtractingReportingOverflow(chunk.sourceStartSample)
        guard captureEpoch != 0, chunk.sequence >= 0, chunk.generationId >= 0,
              chunk.sourceStartSample >= 0, !length.overflow, length.partialValue == 240,
              chunk.adjustedEndHostTime > 0 else {
            invalidate()
            return
        }
        if batchOffset == 0 {
            first = chunk
            firstEpoch = captureEpoch
            evidence = .waiting
            return
        }
        guard batchOffset == 240, let previous = first else {
            invalidate()
            return
        }
        let next = previous.sequence.addingReportingOverflow(1)
        guard !next.overflow, next.partialValue == chunk.sequence,
              firstEpoch == captureEpoch, previous.generationId == chunk.generationId,
              previous.sourceEndSample == chunk.sourceStartSample,
              chunk.adjustedEndHostTime > previous.adjustedEndHostTime else {
            invalidate()
            return
        }
        first = nil
        firstEpoch = 0
        // The code path does not currently propagate timestamp validity flags.
        // Even consecutive, nonzero ticks must never authorize timing alignment.
        evidence = .sampleContinuousHostUnverified
    }
}
#endif

/// ループバック WebSocket で 48kHz Float32 PCM チャンクを PitchPlease ページへ送る。
///
/// 5ms (240 samples) 入力を 2 チャンク分 (480 samples = 10ms / 100Hz) にまとめて送信し、
/// WKWebView からの処理完了 ACK によるエンドツーエンド背圧でキュー滞留スパイラルを防ぐ。
final class PitchPleaseSampleSocket: @unchecked Sendable {
    enum StartError: Error {
        case listenerFailed(String)
    }

    private static let inputChunkSampleCount = 240
    private static let batchChunkCount = 2
    private static let batchSampleCount = inputChunkSampleCount * batchChunkCount
    private static let batchByteCount = batchSampleCount * MemoryLayout<Float>.size
    /// WebView 未処理の最大滞留数（6 × 10ms = 60ms）。超過時は最新優先でドロップする。
    private static let maxInFlightClientChunks = 6

    private let queue = DispatchQueue(label: "jazzify.pitchplease.sample-socket", qos: .userInitiated)
    private let lock = NSLock()
    private var listener: NWListener?
    private var connection: NWConnection?
    private var sessionToken = ""
    private var clientAuthenticated = false
    private var inFlightClientChunks = 0
    /// `send()` 呼び出し元（inferenceQueue）専有の 10ms 結合バッファ。
    private var batchBuffer = [Float](repeating: 0, count: batchSampleCount)
    private var batchOffset = 0
    #if DEBUG
    // Owned only by the same inferenceQueue as batchOffset; no new lock.
    private(set) var debugCapturePair = DebugCapturePairTracker()

    func debugObserveCapture(_ chunk: PitchInputEngine.DebugForwardChunk, captureEpoch: UInt64) {
        debugCapturePair.observe(chunk, captureEpoch: captureEpoch, batchOffset: batchOffset)
    }
    #endif


    func start() async throws -> (port: UInt16, token: String) {
        await stop()
        let token = UUID().uuidString

        let wsOptions = NWProtocolWebSocket.Options()
        wsOptions.autoReplyPing = true
        let parameters = NWParameters(tls: nil, tcp: NWProtocolTCP.Options())
        parameters.defaultProtocolStack.applicationProtocols.insert(wsOptions, at: 0)
        parameters.requiredLocalEndpoint = NWEndpoint.hostPort(host: .ipv4(.loopback), port: .any)
        parameters.allowLocalEndpointReuse = true

        let socketQueue = self.queue
        let listener: NWListener = try await withCheckedThrowingContinuation { [weak self] continuation in
            socketQueue.async { [weak self] in
                do {
                    let created = try NWListener(using: parameters)
                    let resumeGuard = ListenerResumeGuard()
                    created.stateUpdateHandler = { state in
                        switch state {
                        case .ready:
                            if resumeGuard.tryResumeSuccess() {
                                created.stateUpdateHandler = nil
                                continuation.resume(returning: created)
                            }
                        case .failed(let error):
                            if resumeGuard.tryResumeFailure() {
                                created.stateUpdateHandler = nil
                                continuation.resume(throwing: StartError.listenerFailed(error.localizedDescription))
                            }
                        case .cancelled:
                            if resumeGuard.tryResumeFailure() {
                                created.stateUpdateHandler = nil
                                continuation.resume(throwing: StartError.listenerFailed("cancelled"))
                            }
                        default:
                            break
                        }
                    }
                    created.newConnectionHandler = { [weak self] connection in
                        self?.accept(connection: connection, expectedToken: token)
                    }
                    created.start(queue: socketQueue)
                } catch {
                    continuation.resume(throwing: StartError.listenerFailed(error.localizedDescription))
                }
            }
        }

        guard let port = listener.port?.rawValue, port > 0 else {
            listener.cancel()
            throw StartError.listenerFailed("ポートを取得できません")
        }

        lock.lock()
        self.listener = listener
        sessionToken = token
        clientAuthenticated = false
        inFlightClientChunks = 0
        lock.unlock()
        batchOffset = 0

        return (port, token)
    }

    func stop() async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            queue.async { [self] in
                lock.lock()
                let activeConnection = connection
                connection = nil
                clientAuthenticated = false
                inFlightClientChunks = 0
                sessionToken = ""
                let activeListener = listener
                listener = nil
                lock.unlock()

                activeConnection?.cancel()
                activeListener?.cancel()
                continuation.resume()
            }
        }
    }

    var isClientConnected: Bool {
        lock.lock()
        defer { lock.unlock() }
        return clientAuthenticated && connection != nil
    }

    /// 推論キューから呼ぶ。240 サンプル単位の Float32 バッファを 480 サンプル (10ms) へまとめて送る。
    func send(samples: UnsafePointer<Float>, count: Int) {
        guard count == Self.inputChunkSampleCount else { return }

        lock.lock()
        let shouldSend = clientAuthenticated && connection != nil
        let isBackpressured = inFlightClientChunks >= Self.maxInFlightClientChunks
        lock.unlock()
        guard shouldSend else {
            #if DEBUG
            debugCapturePair.invalidate()
            #endif
            batchOffset = 0
            return
        }

        let destOffset = batchOffset
        batchBuffer.withUnsafeMutableBufferPointer { dst in
            guard let base = dst.baseAddress else { return }
            base.advanced(by: destOffset).update(from: samples, count: count)
        }
        batchOffset += count
        guard batchOffset >= Self.batchSampleCount else { return }
        batchOffset = 0

        // WebView 側が詰まっているときは最新優先で破棄し、TCP/WS 受信キュー滞留を防ぐ。
        if isBackpressured {
            #if DEBUG
            debugCapturePair.invalidate()
            #endif
            return
        }

        let payload = batchBuffer.withUnsafeBytes { raw in
            Data(bytes: raw.baseAddress!, count: Self.batchByteCount)
        }
        queue.async { [weak self] in
            self?.sendOnSocketQueue(payload: payload)
        }
    }

    private func sendOnSocketQueue(payload: Data) {
        lock.lock()
        guard clientAuthenticated, let activeConnection = connection else {
            lock.unlock()
            return
        }
        if inFlightClientChunks >= Self.maxInFlightClientChunks {
            lock.unlock()
            return
        }
        inFlightClientChunks += 1
        lock.unlock()

        let metadata = NWProtocolWebSocket.Metadata(opcode: .binary)
        let context = NWConnection.ContentContext(
            identifier: "pcm",
            metadata: [metadata]
        )
        activeConnection.send(
            content: payload,
            contentContext: context,
            isComplete: true,
            completion: .contentProcessed { [weak self] error in
                guard let self else { return }
                if error != nil {
                    activeConnection.cancel()
                    self.closeActiveConnection(activeConnection)
                }
            }
        )
    }

    private func accept(connection: NWConnection, expectedToken: String) {
        queue.async { [weak self] in
            self?.acceptOnSocketQueue(connection: connection, expectedToken: expectedToken)
        }
    }

    private func acceptOnSocketQueue(connection: NWConnection, expectedToken: String) {
        lock.lock()
        if self.connection != nil {
            lock.unlock()
            connection.cancel()
            return
        }
        self.connection = connection
        clientAuthenticated = false
        inFlightClientChunks = 0
        lock.unlock()

        connection.stateUpdateHandler = { [weak self, weak connection] state in
            guard let self, let connection else { return }
            if case .failed = state {
                self.closeActiveConnection(connection)
            }
        }
        connection.start(queue: queue)
        receiveHandshake(connection: connection, expectedToken: expectedToken)
    }

    private func receiveHandshake(connection: NWConnection, expectedToken: String) {
        connection.receiveMessage { [weak self] content, context, _, error in
            guard let self else { return }
            if error != nil {
                connection.cancel()
                self.closeActiveConnection(connection)
                return
            }
            guard let content,
                  let metadata = context?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata,
                  metadata.opcode == .text,
                  let text = String(data: content, encoding: .utf8),
                  text == expectedToken
            else {
                connection.cancel()
                self.closeActiveConnection(connection)
                return
            }

            self.lock.lock()
            self.clientAuthenticated = true
            self.inFlightClientChunks = 0
            self.lock.unlock()

            let ok = Data("ok".utf8)
            let replyMeta = NWProtocolWebSocket.Metadata(opcode: .text)
            let replyContext = NWConnection.ContentContext(identifier: "auth", metadata: [replyMeta])
            connection.send(
                content: ok,
                contentContext: replyContext,
                isComplete: true,
                completion: .contentProcessed { _ in }
            )
            self.drainClientMessages(connection: connection)
        }
    }

    private func drainClientMessages(connection: NWConnection) {
        connection.receiveMessage { [weak self] content, context, _, error in
            guard let self else { return }
            if error != nil {
                self.closeActiveConnection(connection)
                return
            }
            if let content,
               let metadata = context?.protocolMetadata(definition: NWProtocolWebSocket.definition) as? NWProtocolWebSocket.Metadata,
               metadata.opcode == .text,
               content.count == 1,
               content[0] == UInt8(ascii: "a") {
                self.lock.lock()
                if self.connection === connection {
                    self.inFlightClientChunks = max(0, self.inFlightClientChunks - 1)
                }
                self.lock.unlock()
            }
            self.drainClientMessages(connection: connection)
        }
    }

    private func closeActiveConnection(_ connection: NWConnection) {
        lock.lock()
        if self.connection === connection {
            self.connection = nil
            self.clientAuthenticated = false
            self.inFlightClientChunks = 0
        }
        lock.unlock()
    }
}
