Pod::Spec.new do |s|
  s.name           = 'WidgetSession'
  s.version        = '1.0.0'
  s.summary        = 'Shares persistent proxy logins with the evcc widgets'
  s.author         = 'evcc'
  s.homepage       = 'https://github.com/evcc-io/app'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'WebKit', 'WidgetKit'
  s.source_files   = '**/*.swift'
end
