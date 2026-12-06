// Usage: object-capture --check
//        object-capture <images-dir> <output-dir> <preview|reduced|medium|full>
import Foundation
import RealityKit

setvbuf(stdout, nil, _IOLBF, 0)

let args = CommandLine.arguments

if args.count == 2 && args[1] == "--check" {
    print(PhotogrammetrySession.isSupported ? "supported" : "unsupported")
    exit(0)
}

guard args.count == 4 else {
    print("error: usage: object-capture <images-dir> <output-dir> <detail>")
    exit(2)
}

guard PhotogrammetrySession.isSupported else {
    print("error: Object Capture is not supported on this Mac")
    exit(3)
}

let details: [String: PhotogrammetrySession.Request.Detail] = [
    "preview": .preview, "reduced": .reduced, "medium": .medium, "full": .full,
]
let input = URL(fileURLWithPath: args[1], isDirectory: true)
let output = URL(fileURLWithPath: args[2], isDirectory: true)
let detail = details[args[3]] ?? .reduced
let objDir = output.appendingPathComponent("obj", isDirectory: true)

do {
    try FileManager.default.createDirectory(at: objDir, withIntermediateDirectories: true)

    var config = PhotogrammetrySession.Configuration()
    config.sampleOrdering = .unordered
    config.featureSensitivity = .high
    config.isObjectMaskingEnabled = true

    let session = try PhotogrammetrySession(input: input, configuration: config)
    // A directory URL makes the session write OBJ + MTL + texture files.
    try session.process(requests: [
        .modelFile(url: objDir, detail: detail),
        .modelFile(url: output.appendingPathComponent("model.usdz"), detail: detail),
    ])

    for try await message in session.outputs {
        switch message {
        case .requestProgress(_, let fraction):
            print("progress \(fraction)")
        case .requestError(_, let error):
            print("error: \(error.localizedDescription)")
            exit(1)
        case .invalidSample(let id, let reason):
            print("warning: photo \(id) unusable: \(reason)")
        case .skippedSample(let id):
            print("warning: photo \(id) skipped")
        case .processingCancelled:
            print("error: processing cancelled")
            exit(1)
        case .processingComplete:
            print("done")
            exit(0)
        default:
            break
        }
    }
} catch {
    print("error: \(error.localizedDescription)")
    exit(1)
}
