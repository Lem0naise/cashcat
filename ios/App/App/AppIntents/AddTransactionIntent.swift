import AppIntents
import Foundation

struct IntentCreateTransactionBody: Encodable {
    let amount: Double
    let date: String
    let description: String
    let category_id: String
    let account_id: String?
    let type: String
    let user_id: String
    let vendor: String
}

struct IntentCreatedTransactionRow: Decodable {
    let id: String
    let amount: Double
    let date: String
    let description: String?
    let category_id: String?
    let account_id: String?
    let type: String
}

struct IntentCreateTransferBody: Encodable {
    let from_account_id: String
    let to_account_id: String
    let amount: Double
    let date: String
    let description: String?
    let user_id: String
}

@available(iOS 16.0, *)
enum TransactionMutationType: String, AppEnum {
    case payment
    case income

    static var typeDisplayRepresentation = TypeDisplayRepresentation(name: "Transaction Type")
    static var caseDisplayRepresentations: [TransactionMutationType: DisplayRepresentation] = [
        .payment: "Payment",
        .income: "Income",
    ]
}

@available(iOS 16.0, *)
struct CreateTransactionFromShortcutIntent: AppIntent {
    static var title: LocalizedStringResource = "Log Transaction"
    static var description = IntentDescription("Record a payment or income in CashCat.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Amount", requestValueDialog: "How much?")
    var amount: Double

    @Parameter(title: "Category", requestValueDialog: "Which category?")
    var category: CategoryEntity

    @Parameter(title: "Date", requestValueDialog: "When was this? (leave blank for today)")
    var date: Date?

    @Parameter(title: "Description", default: "")
    var transactionDescription: String

    @Parameter(title: "Account")
    var account: AccountEntity?

    @Parameter(title: "Type", default: .payment)
    var type: TransactionMutationType

    static var parameterSummary: some ParameterSummary {
        Summary("Log \(\.$type) of \(\.$amount) in \(\.$category)") {
            \.$transactionDescription
            \.$date
            \.$account
        }
    }

    func perform() async throws -> some IntentResult & ReturnsValue<TransactionEntity> & ProvidesDialog {
        let ctx = try await AppIntentSupport.requireContext()

        let finalDate = AppIntentSupport.formatDay(date ?? Date())
        let normalizedAmount = normalizedAmountForType(amount, type: type)
        let trimmedDescription = transactionDescription.trimmingCharacters(in: .whitespacesAndNewlines)
        let description = trimmedDescription.isEmpty ? category.name : trimmedDescription

        let body = IntentCreateTransactionBody(
            amount: normalizedAmount,
            date: finalDate,
            description: description,
            category_id: category.id,
            account_id: account?.id,
            type: type.rawValue,
            user_id: ctx.creds.userId,
            vendor: description
        )

        let created: [IntentCreatedTransactionRow] = try await ctx.client.postReturning("transactions", body: body)
        guard let row = created.first else {
            throw CashCatIntentError.notFound("Transaction was not created.")
        }

        let entity = TransactionEntity(
            id: row.id,
            amount: row.amount,
            date: AppIntentSupport.parseDay(row.date),
            dateText: row.date,
            transactionDescription: row.description ?? description,
            type: row.type,
            categoryId: row.category_id,
            categoryName: category.name,
            accountId: row.account_id,
            accountName: account?.name
        )

        let formattedAmount = AppIntentSupport.formatAmount(abs(amount))
        let dateDisplay = AppIntentSupport.friendlyDate(date ?? Date())
        let typeLabel = type == .payment ? "payment" : "income"
        let dialog = IntentDialog("Done! Logged \(formattedAmount) \(typeLabel) in \(category.name) for \(dateDisplay).")

        return .result(value: entity, dialog: dialog)
    }

    private func normalizedAmountForType(_ value: Double, type: TransactionMutationType) -> Double {
        switch type {
        case .payment: return -abs(value)
        case .income: return abs(value)
        }
    }
}

@available(iOS 16.0, *)
struct CreateTransferFromShortcutIntent: AppIntent {
    static var title: LocalizedStringResource = "Transfer Money"
    static var description = IntentDescription("Move money between your CashCat accounts.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "From Account", requestValueDialog: "Transfer from which account?")
    var fromAccount: AccountEntity

    @Parameter(title: "To Account", requestValueDialog: "Transfer to which account?")
    var toAccount: AccountEntity

    @Parameter(title: "Amount", requestValueDialog: "How much to transfer?")
    var amount: Double

    @Parameter(title: "Date")
    var date: Date?

    @Parameter(title: "Description")
    var transferDescription: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Transfer \(\.$amount) from \(\.$fromAccount) to \(\.$toAccount)") {
            \.$date
            \.$transferDescription
        }
    }

    func perform() async throws -> some IntentResult & ReturnsValue<TransferEntity> & ProvidesDialog {
        let ctx = try await AppIntentSupport.requireContext()
        guard fromAccount.id != toAccount.id else {
            throw CashCatIntentError.invalidInput("From and to accounts must be different.")
        }

        let finalDate = AppIntentSupport.formatDay(date ?? Date())
        let body = IntentCreateTransferBody(
            from_account_id: fromAccount.id,
            to_account_id: toAccount.id,
            amount: abs(amount),
            date: finalDate,
            description: transferDescription?.trimmingCharacters(in: .whitespacesAndNewlines),
            user_id: ctx.creds.userId
        )

        let created: [IntentTransferRow] = try await ctx.client.postReturning("transfers", body: body)
        guard let first = created.first else {
            throw CashCatIntentError.notFound("Transfer was not created.")
        }

        let entity = TransferEntity(
            id: first.id,
            amount: first.amount,
            date: AppIntentSupport.parseDay(first.date),
            dateText: first.date,
            transferDescription: first.description ?? "",
            fromAccountId: first.from_account_id,
            fromAccountName: fromAccount.name,
            toAccountId: first.to_account_id,
            toAccountName: toAccount.name
        )

        let formattedAmount = AppIntentSupport.formatAmount(abs(amount))
        let dialog = IntentDialog("Transferred \(formattedAmount) from \(fromAccount.name) to \(toAccount.name).")

        return .result(value: entity, dialog: dialog)
    }
}
