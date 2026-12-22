Pod::Spec.new do |s|
  s.name = 'ArniaMedia'
  s.version = '0.1.0'
  s.summary = 'Simpan ke galeri dan kongsi media'
  s.license = 'Proprietary'
  s.homepage = 'https://arnia.my'
  s.author = 'ARNIA DIGITAL'
  s.source = { :git => 'https://arnia.my', :tag => s.version.to_s }
  s.source_files = 'ios/Plugin/**/*.swift'
  s.ios.deployment_target = '14.0'
  s.dependency 'Capacitor'
  s.swift_version = '5.1'
end
