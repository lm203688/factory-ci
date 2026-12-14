Pod::Spec.new do |s|
  s.name           = 'VisionOCR'
  s.version        = '1.0.0'
  s.summary        = 'Camera capture plus on-device Vision text recognition for test-kit screens'
  s.description    = 'Opens the system camera, runs Vision text recognition in memory and returns the recognised lines. No image is stored or uploaded.'
  s.author         = 'AppGallery'
  s.homepage       = 'https://example.com/appgallery'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.0' }
  s.source         = { :path => '.' }
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.frameworks     = 'Vision', 'UIKit'
  s.dependency 'ExpoModulesCore'
end
