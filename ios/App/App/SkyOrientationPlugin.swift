import Foundation
import UIKit
import CoreMotion
import Capacitor

/// Native True-North Sky Orientation & Keep-Awake Capacitor Plugin for iOS.
///
/// Uses CoreMotion `CMAttitudeReferenceFrame.xTrueNorthZVertical` (falling back
/// cleanly to `.xMagneticNorthZVertical` when true-north heading is unavailable)
/// and converts Apple's NWU (+X=North, +Y=West, +Z=Up) quaternion into Cakrapala's
/// canonical Earth ENU (+X=East, +Y=North, +Z=Up) frame via exact left-multiplication
/// by q_z(+90°) = (0, 0, √2/2, √2/2).
@objc(SkyOrientationPlugin)
public class SkyOrientationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SkyOrientationPlugin"
    public let jsName = "SkyOrientation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setKeepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setScreenOrientation", returnType: CAPPluginReturnPromise),
    ]

    private let motionManager = CMMotionManager()
    private let motionQueue: OperationQueue = {
        let queue = OperationQueue()
        queue.name = "com.cakrapala.observatory.motion"
        queue.maxConcurrentOperationCount = 1
        queue.qualityOfService = .userInteractive
        return queue
    }()

    private var isRunning = false
    private let sqrt1_2: Double = 0.7071067811865475

    @objc func isAvailable(_ call: CAPPluginCall) {
        let available = motionManager.isDeviceMotionAvailable
        let frames = CMMotionManager.availableAttitudeReferenceFrames()
        let trueNorth = frames.contains(.xTrueNorthZVertical)
        let magneticNorth = frames.contains(.xMagneticNorthZVertical)
        call.resolve([
            "available": available,
            "trueNorth": trueNorth,
            "magneticNorth": magneticNorth,
        ])
    }

    @objc func start(_ call: CAPPluginCall) {
        guard motionManager.isDeviceMotionAvailable else {
            call.reject("CoreMotion device motion sensor is not available on this device.")
            return
        }

        let hz = max(15.0, min(60.0, call.getDouble("hz") ?? 60.0))
        let availableFrames = CMMotionManager.availableAttitudeReferenceFrames()
        let selectedFrame: CMAttitudeReferenceFrame
        let headingSource: String

        if availableFrames.contains(.xTrueNorthZVertical) {
            selectedFrame = .xTrueNorthZVertical
            headingSource = "true-north"
        } else if availableFrames.contains(.xMagneticNorthZVertical) {
            selectedFrame = .xMagneticNorthZVertical
            headingSource = "magnetic-north"
        } else {
            selectedFrame = .xArbitraryCorrectedZVertical
            headingSource = "relative"
        }

        if isRunning {
            motionManager.stopDeviceMotionUpdates()
            isRunning = false
        }

        motionManager.deviceMotionUpdateInterval = 1.0 / hz
        motionManager.showsDeviceMovementDisplay = true
        isRunning = true

        motionManager.startDeviceMotionUpdates(using: selectedFrame, to: motionQueue) { [weak self] motion, error in
            guard let self = self, self.isRunning, error == nil, let motion = motion else {
                return
            }

            // CoreMotion attitude.quaternion transforms Device -> NWU (+X=N, +Y=W, +Z=U).
            // Multiply on the left by q_z(+90°) = (0, 0, s, s) to map NWU -> ENU (+X=E, +Y=N, +Z=U):
            //   x_enu = s * (x - y)
            //   y_enu = s * (y + x)
            //   z_enu = s * (z + w)
            //   w_enu = s * (w - z)
            let q = motion.attitude.quaternion
            let s = self.sqrt1_2
            let ex = s * (q.x - q.y)
            let ey = s * (q.y + q.x)
            let ez = s * (q.z + q.w)
            let ew = s * (q.w - q.z)

            let mf = motion.magneticField.field
            let magTotal = sqrt(mf.x * mf.x + mf.y * mf.y + mf.z * mf.z)
            // Normalize CoreMotion (-1..2) to unified 0..3 calibration scale matching Android
            let unifiedMagAcc = max(0, min(3, Int(motion.magneticField.accuracy.rawValue) + 1))

            let payload: [String: Any] = [
                "x": ex,
                "y": ey,
                "z": ez,
                "w": ew,
                "headingSource": headingSource,
                "magneticDeclinationDeg": 0.0,
                "magneticFieldUt": magTotal,
                "magX": mf.x,
                "magY": mf.y,
                "magZ": mf.z,
                "magneticAccuracy": unifiedMagAcc,
                "accuracy": unifiedMagAcc,
                "timestamp": motion.timestamp,
            ]

            self.notifyListeners("orientation", data: payload)
        }

        call.resolve([
            "started": true,
            "headingSource": headingSource,
        ])
    }

    @objc func stop(_ call: CAPPluginCall) {
        if isRunning {
            motionManager.stopDeviceMotionUpdates()
            isRunning = false
        }
        call.resolve(["stopped": true])
    }

    @objc func setKeepAwake(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = enabled
            call.resolve(["enabled": enabled])
        }
    }

    /// Switches the interface between portrait and landscape at runtime (Sky Map only).
    @objc func setScreenOrientation(_ call: CAPPluginCall) {
        let mode = (call.getString("mode") ?? "landscape").lowercased()
        let mask: UIInterfaceOrientationMask = mode == "portrait" ? .portrait : .landscape

        DispatchQueue.main.async {
            CakrapalaBridgeViewController.activeOrientationMask = mask
            let rootVC = self.bridge?.viewController

            if #available(iOS 16.0, *) {
                rootVC?.setNeedsUpdateOfSupportedInterfaceOrientations()
                if let scene = rootVC?.view.window?.windowScene {
                    scene.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { _ in
                        // Non-fatal: the system may defer rotation (e.g. split view)
                    }
                }
            } else {
                let target: UIInterfaceOrientation = mode == "portrait" ? .portrait : .landscapeRight
                UIDevice.current.setValue(target.rawValue, forKey: "orientation")
                UIViewController.attemptRotationToDeviceOrientation()
            }

            call.resolve(["mode": mode == "portrait" ? "portrait" : "landscape"])
        }
    }

    deinit {
        if isRunning {
            motionManager.stopDeviceMotionUpdates()
        }
    }
}
