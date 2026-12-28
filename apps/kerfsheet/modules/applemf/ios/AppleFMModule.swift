import ExpoModulesCore

#if canImport(FoundationModels)
import FoundationModels
#endif

// Bridge for Apple's Foundation Models framework.
public class AppleFMModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleFM")

    Function("availability") { () -> [String: Any] in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        let local = SystemLanguageModel.default
        if case .available = local.availability {
          return ["available": true, "reason": "ready", "backend": "on-device"]
        }
        return ["available": false, "reason": "model-unavailable", "backend": "none"]
      }
      #endif
      return ["available": false, "reason": "os-too-old", "backend": "none"]
    }

    AsyncFunction("respond") { (prompt: String, instructions: String?) async -> [String: Any] in
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        if case .available = SystemLanguageModel.default.availability {
          do {
            let guidance = (instructions ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let session = LanguageModelSession(
              model: SystemLanguageModel.default,
              instructions: guidance.isEmpty ? nil : guidance
            )
            let response = try await session.respond(to: prompt)
            return ["ok": true, "text": response.content, "backend": "on-device"]
          } catch {
            return ["ok": false, "error": error.localizedDescription, "backend": "on-device"]
          }
        }
        return ["ok": false, "error": "model-unavailable", "backend": "none"]
      }
      #endif
      return ["ok": false, "error": "os-too-old", "backend": "none"]
    }
  }
}
