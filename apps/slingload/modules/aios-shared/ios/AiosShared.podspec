Pod::Spec.new do |s|
  s.name           = 'AiosShared'
  s.version        = '1.0.0'
  s.summary        = 'App Intent parameter bridge for wellhead-family apps'
  s.description    = 'Stores App Intent parameters and the last computed result in the app group (or standard defaults) so JS and native layers can exchange them.'
  s.homepage       = 'https://lm203688.github.io/followdeck-site/'
  s.license        = { :type => 'MIT' }
  s.author         = { 'Xing Li' => '463102527@qq.com' }
  s.platforms      = { :ios => '15.0' }
  s.source         = { :path => '.' }
  s.source_files   = '*.swift'
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
end
