import ExpoModulesCore
import UIKit
import Vision

// Reads a handheld photometer / test-kit screen with the device camera and returns the
// recognised text lines. The image never leaves the device: it is OCR'd in memory and dropped.
public class VisionOCRModule: Module {
  private var delegates: [CameraOCRDelegate] = []

  public func definition() -> ModuleDefinition {
    Name("VisionOCR")

    Function("available") { () -> [String: Bool] in
      return [
        "camera": UIImagePickerController.isSourceTypeAvailable(.camera),
        "ocr": true,
      ]
    }

    AsyncFunction("recognize") { (uri: String, promise: Promise) in
      guard let image = VisionOCR.load(uri: uri) else {
        promise.resolve(["ok": false, "reason": "image-load-failed"])
        return
      }
      DispatchQueue.global(qos: .userInitiated).async {
        promise.resolve(VisionOCR.read(image: image))
      }
    }

    AsyncFunction("capture") { (promise: Promise) in
      DispatchQueue.main.async {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
          promise.resolve(["ok": false, "reason": "no-camera"])
          return
        }
        guard let host = VisionOCR.topViewController() else {
          promise.resolve(["ok": false, "reason": "no-host"])
          return
        }
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.cameraCaptureMode = .photo
        let delegate = CameraOCRDelegate(promise: promise, onFinish: { [weak self] in
          self?.delegates.removeAll { $0.finished }
        })
        self.delegates.append(delegate)
        picker.delegate = delegate
        host.present(picker, animated: true)
      }
    }
  }
}

final class CameraOCRDelegate: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
  let promise: Promise
  let onFinish: () -> Void
  var finished = false

  init(promise: Promise, onFinish: @escaping () -> Void) {
    self.promise = promise
    self.onFinish = onFinish
  }

  func finish(_ payload: [String: Any]) {
    if finished { return }
    finished = true
    promise.resolve(payload)
    onFinish()
  }

  func imagePickerController(
    _ picker: UIImagePickerController,
    didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
  ) {
    picker.dismiss(animated: true) {
      guard let image = info[.originalImage] as? UIImage else {
        self.finish(["ok": false, "reason": "no-image"])
        return
      }
      DispatchQueue.global(qos: .userInitiated).async {
        self.finish(VisionOCR.read(image: image))
      }
    }
  }

  func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
    picker.dismiss(animated: true)
    finish(["ok": false, "reason": "cancelled"])
  }
}

enum VisionOCR {
  static func load(uri: String) -> UIImage? {
    let path = uri.replacingOccurrences(of: "file://", with: "")
    return UIImage(contentsOfFile: path)
  }

  static func read(image: UIImage) -> [String: Any] {
    guard let cg = image.cgImage else { return ["ok": false, "reason": "no-cgimage"] }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.recognitionLanguages = ["en-US"]
    // Test kits print these tokens; biasing helps short numeric lines.
    request.customWords = ["pH", "FC", "CC", "CYA", "TA", "CH", "ppm", "Free", "Chlorine", "Bromine"]

    let handler = VNImageRequestHandler(cgImage: cg, orientation: orientation(image), options: [:])
    do {
      try handler.perform([request])
    } catch {
      return ["ok": false, "reason": "vision-failed"]
    }
    guard let results = request.results else {
      return ["ok": false, "reason": "no-results"]
    }
    var lines: [[String: Any]] = []
    for obs in results {
      guard let top = obs.topCandidates(1).first else { continue }
      lines.append(["text": top.string, "confidence": Double(top.confidence)])
    }
    return [
      "ok": true,
      "lines": lines,
      "width": Int(cg.width),
      "height": Int(cg.height),
    ]
  }

  static func orientation(_ image: UIImage) -> CGImagePropertyOrientation {
    switch image.imageOrientation {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }

  static func topViewController() -> UIViewController? {
    let scenes = UIApplication.shared.connectedScenes
    guard let windowScene = scenes.first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene,
          let root = windowScene.windows.first(where: { $0.isKeyWindow })?.rootViewController
    else { return nil }
    var top = root
    while let presented = top.presentedViewController { top = presented }
    return top
  }
}
