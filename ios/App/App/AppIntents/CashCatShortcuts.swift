import AppIntents

@available(iOS 16.0, *)
struct CashCatShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: CreateTransactionFromShortcutIntent(),
            phrases: [
                "Log a transaction in \(.applicationName)",
                "Record a payment in \(.applicationName)",
                "Add spending in \(.applicationName)",
                "Add income in \(.applicationName)",
                "I spent money in \(.applicationName)",
            ],
            shortTitle: "Log Transaction",
            systemImageName: "plus.circle"
        )

        AppShortcut(
            intent: ListCategoryBudgetLeftIntent(),
            phrases: [
                "How much budget is left in \(.applicationName)?",
                "Check my budget in \(.applicationName)",
                "Am I over budget in \(.applicationName)?",
                "What can I still spend in \(.applicationName)?",
            ],
            shortTitle: "Budget Left",
            systemImageName: "chart.bar.xaxis"
        )

        AppShortcut(
            intent: ListAccountsIntent(),
            phrases: [
                "What are my balances in \(.applicationName)?",
                "Show my accounts in \(.applicationName)",
                "How much money do I have in \(.applicationName)?",
            ],
            shortTitle: "Account Balances",
            systemImageName: "creditcard"
        )

        AppShortcut(
            intent: CreateTransferFromShortcutIntent(),
            phrases: [
                "Transfer money in \(.applicationName)",
                "Move money between accounts in \(.applicationName)",
            ],
            shortTitle: "Transfer",
            systemImageName: "arrow.right.circle"
        )

        AppShortcut(
            intent: ListTransactionsIntent(),
            phrases: [
                "Show recent transactions in \(.applicationName)",
                "What did I spend recently in \(.applicationName)?",
                "List my transactions in \(.applicationName)",
            ],
            shortTitle: "Transactions",
            systemImageName: "list.bullet.rectangle"
        )
    }
}
