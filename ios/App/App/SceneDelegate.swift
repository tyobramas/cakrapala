import UIKit
import Capacitor

class CakrapalaBridgeViewController: CAPBridgeViewController {
    override open var preferredStatusBarStyle: UIStatusBarStyle {
        return .lightContent
    }

    /// Runtime orientation mask. Landscape everywhere by default; the Sky Map can
    /// temporarily switch to portrait via `SkyOrientation.setScreenOrientation`.
    static var activeOrientationMask: UIInterfaceOrientationMask = .landscape

    override open var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        return CakrapalaBridgeViewController.activeOrientationMask
    }

    override open var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation {
        return CakrapalaBridgeViewController.activeOrientationMask == .portrait ? .portrait : .landscapeRight
    }

    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(SkyOrientationPlugin())
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CakrapalaBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
