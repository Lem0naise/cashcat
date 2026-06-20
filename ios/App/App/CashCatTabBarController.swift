import UIKit
import Capacitor
import WebKit

class CashCatTabBarController: UIViewController, UITabBarDelegate, WKScriptMessageHandler {

    private var bridgeVC: CAPBridgeViewController!
    private var urlObservation: NSKeyValueObservation?
    private var ignoreNextRouteSync = false
    private let nativeTabBar = UITabBar()
    private var tabBarBottomConstraint: NSLayoutConstraint!
    private var webViewBottomConstraint: NSLayoutConstraint!
    private var isTabBarCollapsed = false
    private var messageHandlerRegistered = false
    private var tabBeforeAdd: UITabBarItem?

    // Pill indicator for collapsed state
    private let pillView = UIView()
    private var pillBottomConstraint: NSLayoutConstraint!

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
        setupPill()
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
        webViewBottomConstraint = bridgeVC.view.bottomAnchor.constraint(equalTo: nativeTabBar.topAnchor)

        NSLayoutConstraint.activate([
            nativeTabBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            nativeTabBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            tabBarBottomConstraint,

            bridgeVC.view.topAnchor.constraint(equalTo: view.topAnchor),
            bridgeVC.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bridgeVC.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webViewBottomConstraint,
        ])
    }

    private func setupPill() {
        pillView.backgroundColor = UIColor.white.withAlphaComponent(0.3)
        pillView.layer.cornerRadius = 2.5
        pillView.translatesAutoresizingMaskIntoConstraints = false
        pillView.alpha = 0
        pillView.isUserInteractionEnabled = true
        view.addSubview(pillView)

        let tap = UITapGestureRecognizer(target: self, action: #selector(pillTapped))
        pillView.addGestureRecognizer(tap)

        pillBottomConstraint = pillView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -6)

        NSLayoutConstraint.activate([
            pillView.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            pillView.widthAnchor.constraint(equalToConstant: 36),
            pillView.heightAnchor.constraint(equalToConstant: 5),
            pillBottomConstraint,
        ])
    }

    @objc private func pillTapped() {
        expandTabBar()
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

            webView.configuration.userContentController.add(self, name: "tabBarCollapse")

            let script = WKUserScript(
                source: """
                (function() {
                    // Hide web navbar and remove body safe-area padding (native layout handles it)
                    var s = document.createElement('style');
                    s.textContent = '.iphone-padding-container { display: none !important; } .iphone-padding { padding-bottom: 0 !important; } body { padding-bottom: 0 !important; }';
                    document.head.appendChild(s);

                    // Bridge modal events to native
                    window.addEventListener('cashcat:modal-open', function() {
                        window.webkit.messageHandlers.tabBarCollapse.postMessage('collapse');
                    });
                    window.addEventListener('cashcat:modal-close', function() {
                        window.webkit.messageHandlers.tabBarCollapse.postMessage('expand');
                    });

                    // Auto-detect modals via MutationObserver
                    var modalCount = 0;
                    function checkModals() {
                        var modals = document.querySelectorAll('[class*="fixed"][class*="inset-0"][class*="z-[1"]');
                        var count = modals.length;
                        if (count > 0 && modalCount === 0) {
                            window.webkit.messageHandlers.tabBarCollapse.postMessage('collapse');
                        } else if (count === 0 && modalCount > 0) {
                            window.webkit.messageHandlers.tabBarCollapse.postMessage('expand');
                        }
                        modalCount = count;
                    }
                    var observer = new MutationObserver(checkModals);
                    observer.observe(document.body, { childList: true, subtree: true });

                    // Bridge scroll events for auto-collapse
                    var lastY = 0;
                    var scrollDelta = 0;
                    var THRESHOLD = 60;
                    window.addEventListener('scroll', function() {
                        if (modalCount > 0) return;
                        var y = window.scrollY;
                        // Always expand when at top
                        if (y <= 10) {
                            window.webkit.messageHandlers.tabBarCollapse.postMessage('expand');
                            scrollDelta = 0;
                            lastY = y;
                            return;
                        }
                        var delta = y - lastY;
                        lastY = y;
                        if (delta > 0) {
                            scrollDelta += delta;
                            if (scrollDelta > THRESHOLD) {
                                window.webkit.messageHandlers.tabBarCollapse.postMessage('collapse');
                                scrollDelta = 0;
                            }
                        } else {
                            scrollDelta += delta;
                            if (scrollDelta < -THRESHOLD) {
                                window.webkit.messageHandlers.tabBarCollapse.postMessage('expand');
                                scrollDelta = 0;
                            }
                        }
                    }, { passive: true });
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
            tabBeforeAdd = nativeTabBar.selectedItem
            ignoreNextRouteSync = true
            navigateWebView(to: "/budget/transactions?showModal=true")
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

        let tabBarHeight = nativeTabBar.bounds.height
        tabBarBottomConstraint.constant = tabBarHeight + view.safeAreaInsets.bottom
        webViewBottomConstraint.isActive = false
        webViewBottomConstraint = bridgeVC.view.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor)
        webViewBottomConstraint.isActive = true

        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: .curveEaseInOut) {
            self.nativeTabBar.alpha = 0
            self.pillView.alpha = 1
            self.view.layoutIfNeeded()
        }
    }

    private func expandTabBar() {
        guard isTabBarCollapsed else { return }
        isTabBarCollapsed = false

        tabBarBottomConstraint.constant = 0
        webViewBottomConstraint.isActive = false
        webViewBottomConstraint = bridgeVC.view.bottomAnchor.constraint(equalTo: nativeTabBar.topAnchor)
        webViewBottomConstraint.isActive = true

        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: .curveEaseInOut) {
            self.nativeTabBar.alpha = 1
            self.pillView.alpha = 0
            self.view.layoutIfNeeded()
        }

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
                expandTabBar()
            }
        }
    }

    // MARK: - Public API

    var capacitorBridgeVC: CAPBridgeViewController {
        bridgeVC
    }
}
