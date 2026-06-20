import UIKit
import Capacitor
import CoreSpotlight

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    private var pendingRoute: String?
    private var pendingRouteRetryCount: Int = 0
    private let maxPendingRouteRetries: Int = 20

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        window = UIWindow(frame: UIScreen.main.bounds)
        let tabBarController = CashCatTabBarController()
        window?.rootViewController = tabBarController
        window?.makeKeyAndVisible()
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        Task {
            await SpotlightIndexer.shared.indexCategories()
        }

        if let route = pendingRoute {
            tabBarController?.navigateWebView(to: route)
        }

        if let defaults = SharedConstants.sharedDefaults,
           let route = defaults.string(forKey: SharedConstants.Keys.pendingRoute) {
            defaults.removeObject(forKey: SharedConstants.Keys.pendingRoute)
            pendingRoute = route
            pendingRouteRetryCount = 0
            if let tbc = tabBarController {
                tbc.navigateWebView(to: route)
                pendingRoute = nil
            } else {
                schedulePendingRouteRetry()
            }
        }
    }

    func applicationWillTerminate(_ application: UIApplication) {
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        let handledByDeepLink = handleCashCatURL(url)
        let handledByCapacitor = ApplicationDelegateProxy.shared.application(app, open: url, options: options)
        return handledByDeepLink || handledByCapacitor
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        var handledBySpotlight = false

        if userActivity.activityType == CSSearchableItemActionType,
           let identifier = userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String {
            let parts = identifier.split(separator: ":")
            if parts.count == 2 {
                let type = String(parts[0])
                let id = String(parts[1])
                if let deepLinkUrl = URL(string: "cashcat://\(type)/\(id)") {
                    handledBySpotlight = handleCashCatURL(deepLinkUrl)
                }
            }
        }

        let handledByCapacitor = ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
        return handledBySpotlight || handledByCapacitor
    }

    // MARK: - Deep Linking

    @discardableResult
    private func handleCashCatURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "cashcat" else { return false }

        let route = routeForDeepLink(url)
        pendingRoute = route
        pendingRouteRetryCount = 0

        if let tbc = tabBarController {
            tbc.navigateWebView(to: route)
            pendingRoute = nil
        } else {
            schedulePendingRouteRetry()
        }

        return true
    }

    private func routeForDeepLink(_ url: URL) -> String {
        let host = (url.host ?? "").lowercased()
        let pathComponents = url.pathComponents.filter { $0 != "/" }

        if host == "add-transaction" {
            return "/budget/transactions?showModal=true"
        }

        if host == "budget", pathComponents.first?.lowercased() == "transactions" {
            return "/budget/transactions?showModal=true"
        }

        if host == "category" || host == "group" {
            return "/budget"
        }

        return "/budget"
    }

    private func schedulePendingRouteRetry() {
        guard pendingRoute != nil else { return }
        guard pendingRouteRetryCount < maxPendingRouteRetries else { return }

        pendingRouteRetryCount += 1
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            guard let self = self, let route = self.pendingRoute else { return }
            if let tbc = self.tabBarController {
                tbc.navigateWebView(to: route)
                self.pendingRoute = nil
                self.pendingRouteRetryCount = 0
            } else {
                self.schedulePendingRouteRetry()
            }
        }
    }

    // MARK: - Helpers

    private var tabBarController: CashCatTabBarController? {
        window?.rootViewController as? CashCatTabBarController
    }
}
