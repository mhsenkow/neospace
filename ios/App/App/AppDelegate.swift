import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

    // Native macOS (Mac Catalyst) & iPadOS hardware keyboard menu bar commands
    override func buildMenu(with builder: UIMenuBuilder) {
        super.buildMenu(with: builder)
        guard builder.system == .main else { return }

        let newPost = UIKeyCommand(
            title: "New Post",
            action: #selector(handleMenuCompose),
            input: "n",
            modifierFlags: .command
        )
        let cmdPalette = UIKeyCommand(
            title: "Command Palette…",
            action: #selector(handleMenuCommandPalette),
            input: "k",
            modifierFlags: .command
        )
        let openSettings = UIKeyCommand(
            title: "Settings…",
            action: #selector(handleMenuSettings),
            input: ",",
            modifierFlags: .command
        )

        let loomMenu = UIMenu(
            title: "LoomSpace",
            identifier: UIMenu.Identifier("io.ibm.neospace.menu.actions"),
            options: .displayInline,
            children: [newPost, cmdPalette, openSettings]
        )
        builder.insertChild(loomMenu, atStartOfMenu: .file)
    }

    private func dispatchWebMenuAction(_ action: String) {
        for scene in UIApplication.shared.connectedScenes {
            guard let windowScene = scene as? UIWindowScene,
                  windowScene.activationState == .foregroundActive,
                  let bridgeVC = windowScene.windows.first(where: { $0.isKeyWindow })?.rootViewController as? CAPBridgeViewController,
                  let webView = bridgeVC.webView else { continue }
            webView.evaluateJavaScript("window.dispatchEvent(new CustomEvent('loomspace:menu-action', { detail: '\(action)' }))", completionHandler: nil)
            return
        }
    }

    @objc private func handleMenuCompose() {
        dispatchWebMenuAction("compose")
    }

    @objc private func handleMenuCommandPalette() {
        dispatchWebMenuAction("cmdk")
    }

    @objc private func handleMenuSettings() {
        dispatchWebMenuAction("settings")
    }
}
