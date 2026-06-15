import UIKit
import Capacitor
import WebKit

class CashCatTabBarController: UIViewController, UITabBarDelegate, WKScriptMessageHandler {

    private var bridgeVC: CAPBridgeViewController!
    private var urlObservation: NSKeyValueObservation?
    private var ignoreNextRouteSync = false
    private let nativeTabBar = UITabBar()
    private var tabBarBottomConstraint: NSLayoutConstraint!
    private var isTabBarCollapsed = false
    private var messageHandlerRegistered = false
    private var tabBeforeAdd: UITabBarItem?

    private enum Tab: Int {
        case budget = 0
        case stats = 1
        case transactions = 2
        case account = 3

        var route: String {
            switch self {
            case .budget: return "/budget"
            case .stats: return "/stats"
            case .transactions: return "/budget/transactions"
            case .account: return "/account"
            }
        }

        var title: String {
            switch self {
            case .budget: return "Budget"
            case .stats: return "Stats"
            case .transactions: return "Activity"
            case .account: return "Account"
            }
        }

        var image: UIImage? {
            switch self {
            case .budget: return UIImage(systemName: "creditcard")
            case .stats: return UIImage(systemName: "chart.bar")
            case .transactions: return UIImage(systemName: "list.bullet.rectangle")
            case .account: return UIImage(systemName: "person")
            }
        }

        var selectedImage: UIImage? {
            switch self {
            case .budget: return UIImage(systemName: "creditcard.fill")
            case .stats: return UIImage(systemName: "chart.bar.fill")
            case .transactions: return UIImage(systemName: "list.bullet.rectangle.fill")
            case .account: return UIImage(systemName: "person.fill")
            }
        }

        static func from(route: String) -> Tab? {
            if route.hasPrefix("/budget/transactions") { return .transactions }
            if route.hasPrefix("/budget") { return .budget }
            if route.hasPrefix("/stats") { return .stats }
            if route.hasPrefix("/account") { return .account }
            return nil
        }
    }

    // MARK: - Lifecycle

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        setupBridgeVC()
        setupTabBar()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        setupWebViewBridge()
    }

    // MARK: - Setup

    private func setupBridgeVC() {
        bridgeVC = CAPBridgeViewController()
        addChild(bridgeVC)
        view.addSubview(bridgeVC.view)
        bridgeVC.view.translatesAutoresizingMaskIntoConstraints = false
        bridgeVC.didMove(toParent: self)
    }

    private func setupTabBar() {
        var items: [UITabBarItem] = []
        for tab in [Tab.budget, .stats, .transactions, .account] {
            let item = UITabBarItem(
                title: tab.title,
                image: tab.image,
                selectedImage: tab.selectedImage
            )
            item.tag = tab.rawValue
            items.append(item)
        }

        let addItem = UITabBarItem(
            title: "Add",
            image: UIImage(systemName: "plus"),
            selectedImage: UIImage(systemName: "plus")
        )
        addItem.tag = 999
        items.append(addItem)

        nativeTabBar.items = items
        nativeTabBar.selectedItem = items.first
        nativeTabBar.delegate = self

        let appearance = UITabBarAppearance()
        appearance.configureWithDefaultBackground()
        nativeTabBar.standardAppearance = appearance
        if #available(iOS 15.0, *) {
            nativeTabBar.scrollEdgeAppearance = appearance
        }

        nativeTabBar.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(nativeTabBar)

        tabBarBottomConstraint = nativeTabBar.bottomAnchor.constraint(equalTo: view.bottomAnchor)

        NSLayoutConstraint.activate([
            nativeTabBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            nativeTabBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            tabBarBottomConstraint,

            bridgeVC.view.topAnchor.constraint(equalTo: view.topAnchor),
            bridgeVC.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bridgeVC.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bridgeVC.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    // MARK: - Web View Bridge Setup

    private func setupWebViewBridge() {
        guard let webView = bridgeVC.bridge?.webView else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                self?.setupWebViewBridge()
            }
            return
        }

        if !messageHandlerRegistered {
            messageHandlerRegistered = true

            // Register native message handler
            webView.configuration.userContentController.add(self, name: "tabBarCollapse")

            // Inject a WKUserScript that runs at document end on EVERY page load.
            // This guarantees the event bridge exists regardless of timing.
            let script = WKUserScript(
                source: """
                (function() {
                    // Hide web navbar and fix layout for native tab bar
                    var s = document.createElement('style');
                    s.textContent = '.iphone-padding-container { display: none !important; } .iphone-padding { padding-bottom: 0 !important; }';
                    document.head.appendChild(s);

                    // Bridge modal events to native
                    window.addEventListener('cashcat:modal-open', function() {
                        window.webkit.messageHandlers.tabBarCollapse.postMessage('collapse');
                    });
                    window.addEventListener('cashcat:modal-close', function() {
                        window.webkit.messageHandlers.tabBarCollapse.postMessage('expand');
                    });
                })();
                """,
                injectionTime: .atDocumentEnd,
                forMainFrameOnly: true
            )
            webView.configuration.userContentController.addUserScript(script)
        }

        observeWebViewURL()
    }

    // MARK: - UITabBarDelegate

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        if item.tag == 999 {
            // "Add" is an action — remember current tab and keep it selected
            tabBeforeAdd = nativeTabBar.selectedItem
            ignoreNextRouteSync = true
            navigateWebView(to: "/budget/transactions?showModal=true")
            // Restore the visual selection immediately
            nativeTabBar.selectedItem = tabBeforeAdd
            return
        }

        tabBeforeAdd = nil
        guard let tab = Tab(rawValue: item.tag) else { return }
        ignoreNextRouteSync = true
        navigateWebView(to: tab.route)
    }

    private func currentRoute() -> String {
        bridgeVC.bridge?.webView?.url?.path ?? "/budget"
    }

    // MARK: - Tab Bar Collapse/Expand

    private func collapseTabBar() {
        guard !isTabBarCollapsed else { return }
        isTabBarCollapsed = true

        let tabBarHeight = nativeTabBar.bounds.height + view.safeAreaInsets.bottom
        tabBarBottomConstraint.constant = tabBarHeight

        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: .curveEaseInOut) {
            self.view.layoutIfNeeded()
        }
    }

    private func expandTabBar() {
        guard isTabBarCollapsed else { return }
        isTabBarCollapsed = false

        tabBarBottomConstraint.constant = 0

        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: .curveEaseInOut) {
            self.view.layoutIfNeeded()
        }

        // If "Add" was used, navigate back to the original page
        if let savedTab = tabBeforeAdd, let tab = Tab(rawValue: savedTab.tag) {
            tabBeforeAdd = nil
            ignoreNextRouteSync = true
            navigateWebView(to: tab.route)
            nativeTabBar.selectedItem = savedTab
        }
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "tabBarCollapse" else { return }
        guard let body = message.body as? String else { return }

        DispatchQueue.main.async { [weak self] in
            if body == "collapse" {
                self?.collapseTabBar()
            } else if body == "expand" {
                self?.expandTabBar()
            }
        }
    }

    // MARK: - Web View Navigation

    func navigateWebView(to route: String) {
        let escapedRoute = route
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
        let script = """
        (function() {
            var path = '\(escapedRoute)';
            var current = window.location.pathname + window.location.search;
            if (current === path) return;
            window.dispatchEvent(new CustomEvent('cashcat:navigate', { detail: { path: path } }));
        })();
        """
        bridgeVC.bridge?.webView?.evaluateJavaScript(script, completionHandler: nil)
    }

    // MARK: - Route Observation

    private func observeWebViewURL() {
        guard let webView = bridgeVC.bridge?.webView else { return }
        guard urlObservation == nil else { return }

        urlObservation = webView.observe(\.url, options: [.new]) { [weak self] _, change in
            guard let self = self,
                  let url = change.newValue as? URL else { return }
            DispatchQueue.main.async {
                self.syncTabSelection(for: url.path)
            }
        }
    }

    private func syncTabSelection(for route: String) {
        if ignoreNextRouteSync {
            ignoreNextRouteSync = false
            return
        }

        guard let tab = Tab.from(route: route) else { return }
        if let item = nativeTabBar.items?.first(where: { $0.tag == tab.rawValue }) {
            if nativeTabBar.selectedItem !== item {
                nativeTabBar.selectedItem = item
            }
        }
    }

    // MARK: - Public API

    var capacitorBridgeVC: CAPBridgeViewController {
        bridgeVC
    }
}
