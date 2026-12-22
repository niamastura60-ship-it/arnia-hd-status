import Capacitor
import Photos
import UIKit

@objc(ArniaMediaPlugin)
public class ArniaMediaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ArniaMediaPlugin"
    public let jsName = "ArniaMedia"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveToGallery", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise)
    ]

    private func fileURL(_ call: CAPPluginCall) -> URL? {
        guard let s = call.getString("uri"), let u = URL(string: s), u.isFileURL, FileManager.default.fileExists(atPath: u.path) else {
            call.reject("Fail tiada", "FAIL_HILANG"); return nil
        }
        return u
    }

    /// Hanya minta izin "tambah sahaja": aplikasi tidak boleh melihat galeri pengguna.
    @objc func saveToGallery(_ call: CAPPluginCall) {
        guard let url = fileURL(call) else { return }
        let isVideo = (call.getString("mime") ?? "").hasPrefix("video")
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else { call.reject("Izin ditolak", "TIADA_IZIN"); return }
            PHPhotoLibrary.shared().performChanges({
                PHAssetCreationRequest.forAsset().addResource(with: isVideo ? .video : .photo, fileURL: url, options: nil)
            }, completionHandler: { ok, error in
                if ok { call.resolve() } else { call.reject(error?.localizedDescription ?? "Gagal menyimpan") }
            })
        }
    }

    /// iOS tidak membenarkan aplikasi lain menghantar terus ke WhatsApp Status, jadi helaian kongsi rasmi dibuka.
    @objc func share(_ call: CAPPluginCall) {
        guard let url = fileURL(call) else { return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("Tiada paparan"); return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = vc.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.maxY - 80, width: 1, height: 1)
            sheet.completionWithItemsHandler = { _, _, _, _ in
                try? FileManager.default.removeItem(at: url)
                call.resolve()
            }
            vc.present(sheet, animated: true)
        }
    }
}
