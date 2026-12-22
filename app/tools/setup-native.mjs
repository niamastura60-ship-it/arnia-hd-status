// Dijalankan sekali selepas `cap add`: teks izin iOS, versi minimum, orientasi potret.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const edit = (p, f) => { if (!existsSync(p)) return console.log('langkau', p); const a = readFileSync(p, 'utf8'), b = f(a); if (a !== b) writeFileSync(p, b); console.log('ok', p); };
const keys = { NSPhotoLibraryAddUsageDescription: 'ARNIA HD Status menyimpan hasil yang anda pilih ke galeri.', NSPhotoLibraryUsageDescription: 'ARNIA HD Status hanya membaca gambar atau video yang anda pilih.', NSCameraUsageDescription: 'Digunakan jika anda memilih untuk mengambil gambar atau video baharu.', NSMicrophoneUsageDescription: 'Digunakan untuk merakam bunyi jika anda merakam video baharu.' };
edit('ios/App/App/Info.plist', s => { const i = s.lastIndexOf('</dict>'); const add = Object.entries(keys).filter(([k]) => !s.includes(k)).map(([k, v]) => `\t<key>${k}</key>\n\t<string>${v}</string>\n`).join(''); return s.slice(0, i) + add + s.slice(i); });
edit('ios/App/Podfile', s => s.replace(/platform :ios, '[\d.]+'/, "platform :ios, '16.4'")); // WebCodecs video perlu iOS 16.4
edit('ios/App/App.xcodeproj/project.pbxproj', s => s.replace(/IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;/g, 'IPHONEOS_DEPLOYMENT_TARGET = 16.4;'));
edit('android/app/src/main/AndroidManifest.xml', s => s.includes('screenOrientation') ? s : s.replace('android:launchMode="singleTask"', 'android:launchMode="singleTask"\n            android:screenOrientation="portrait"'));
