Pod::Spec.new do |s|
  s.name           = 'AiosShared'
  s.version        = '1.0.0'
  s.summary        = 'App Group bridge for widget and intents'
  s.description    = 'Shares latest result and pending intent parameters between the app, its widget and App Intents.'
  s.author         = 'AppGallery'
  s.homepage       = 'https://example.com/appgallery'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.0' }
  s.source         = { :path => '.' }
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.dependency 'ExpoModulesCore'
end
