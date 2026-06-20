import AppIntents
import Foundation
import SwiftUI
import WidgetKit

@available(iOS 18.0, *)
struct CashCatQuickAddControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "com.lemonaise.cashcat.quickadd") {
            ControlWidgetButton(action: QuickAddControlIntent()) {
                Label("Quick Add", systemImage: "plus.circle.fill")
            }
        }
        .displayName("Quick Add")
        .description("Open CashCat to log a transaction.")
    }
}

@available(iOS 18.0, *)
struct QuickAddControlIntent: ControlConfigurationIntent {
    static let title: LocalizedStringResource = "Open Quick Add"
    static let description = IntentDescription("Opens CashCat to the transaction entry screen.")
    static let isDiscoverable = false
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        let defaults = UserDefaults(suiteName: SharedConstants.appGroupID)
        defaults?.set("/budget/transactions?showModal=true", forKey: SharedConstants.Keys.pendingRoute)
        return .result()
    }
}
