import ExpoModulesCore

/// Bridges the app group (or, when no app-group entitlement is present, the
/// standard defaults of the main app) so that App Intents can hand parameters
/// to JS and JS can publish the last result for widgets / Spotlight captions.
public class AiosSharedModule: Module {
  private var groupId: String {
    var id = Bundle.main.bundleIdentifier ?? ""
    if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
    return "group." + id
  }

  private var defaults: UserDefaults? {
    UserDefaults(suiteName: groupId) ?? UserDefaults.standard
  }

  private func write(_ key: String, _ value: String?) -> Bool {
    guard let d = defaults else { return false }
    if let v = value { d.set(v, forKey: key) } else { d.removeObject(forKey: key) }
    d.synchronize()
    return true
  }

  public func definition() -> ModuleDefinition {
    Name("AiosShared")

    Function("setResult") { (json: String) -> Bool in
      self.write("aios.result", json)
    }

    Function("setPending") { (json: String) -> Bool in
      self.write("aios.pending", json)
    }

    Function("takePending") { () -> String? in
      guard let d = self.defaults, let raw = d.string(forKey: "aios.pending") else { return nil }
      d.removeObject(forKey: "aios.pending")
      d.synchronize()
      return raw
    }

    Function("clearResult") { () -> Bool in
      self.write("aios.result", nil)
    }
  }
}
