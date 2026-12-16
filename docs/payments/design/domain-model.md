# Payments — domain model

The single subdomain of [Payments](../README.md). Terms are in the [glossary](../glossary.md); sequence diagrams are in [flows.md](flows.md). The rules are `Rule:` blocks in the features under `../rules/`, listed in [rules/README.md](../rules/README.md).

## Aggregates

| Aggregate | Root entity | Invariants it protects                                                                                                                                                    | Changed by                       |
| --------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `Payment` | `Payment`   | At most one payment is stored per order, under its order id (2, 7, 13). Its amount is an integer greater than 0 (1, 6). Only a `Captured` payment can be refunded (4, 8). | `ChargePayment`, `RefundPayment` |

## Entities

| Entity    | Identity                             | Attributes                                                            | Inside aggregate | Lifecycle                                                                                                                                                                                                                                                                                                                         |
| --------- | ------------------------------------ | --------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Payment` | `PaymentId`; one per order at a time | `id`, `orderId`, `amount`, `currency`, `paymentMethodToken`, `status` | `Payment`        | `Pending` → `Captured` or `Failed`; `Captured` → `Refunded`. A `Failed` payment is replaced by a new payment, with a new id, at the next charge of its order (7, 14). A `Pending` payment is kept and resolved by that charge (13). `Pending` is stored before the gateway is called and stays while its outcome is unknown (12). |

## Value objects

| Value object | Attributes                     | Validation                                                         | Used by   |
| ------------ | ------------------------------ | ------------------------------------------------------------------ | --------- |
| `Amount`     | `value` (integer, minor units) | Greater than 0 and an integer, else `INVALID_AMOUNT` (PA-1, PA-6). | `Payment` |

## Use cases

One row per use case; `Feature` links the `.feature` written under `../rules/` before the code is generated.

| Use case        | Command                                             | Result                                  | Driven ports                 | Feature                                                   |
| --------------- | --------------------------------------------------- | --------------------------------------- | ---------------------------- | --------------------------------------------------------- |
| `ChargePayment` | `{ orderId, amount, currency, paymentMethodToken }` | `{ orderId, status, amount, currency }` | `Payments`, `PaymentGateway` | [charge-payment.feature](../rules/charge-payment.feature) |
| `RefundPayment` | `{ orderId }`                                       | `{ orderId, status, amount, currency }` | `Payments`                   | [refund-payment.feature](../rules/refund-payment.feature) |

## Domain events

One row per event the subdomain publishes. `Published when` names the rule that publishes it, `Payload` lists the fields and `Consumers` the contexts that subscribe (`none yet` if nobody does). A subdomain that publishes nothing keeps the table empty and says "None." under it.

| Event | Published when | Payload | Consumers |
| ----- | -------------- | ------- | --------- |

None.

## Driven ports

`Adapter today` starts with `Memory` or `@<context>` (another context's barrel). `Contract` is the invariant every implementation keeps, in-memory or real.

| Port             | Answers                                                                                                           | Adapter today                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Contract                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Payments`       | `byOrderId(orderId) → Payment \| null`, `save(payment)` (only over the same id), `startCharge(pending) → Payment` | Memory: a process-local map, lost on restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `byOrderId` returns what `save` last stored under that order and `null` for an order never saved. `save` leaves the stored payment alone when it has another id, the check and the store being one atomic step: a compare-by-id check keeps the port to the one method. `startCharge` returns the order's payment unless it has none or it is `Failed`; then it stores the given `Pending` payment and returns it, as one step. |
| `PaymentGateway` | `charge({ amount, currency, paymentMethodToken, idempotencyKey }) → 'Captured' \| 'Declined'`                     | Memory: a fake gateway that declines `tok_decline` and captures any other token, remembers the outcome per idempotency key and refuses a key reused with other parameters with a `GatewayError`; it translates the gateway's own result at the adapter (ACL). The semantics copy [Stripe's idempotent requests](https://docs.stripe.com/api/idempotent_requests): the outcome of the first request for a key is saved, a failure included, and a later request with other parameters is an error. | The answer is one of the two domain outcomes, or the call throws when the gateway gives no answer. A repeated key replays the first outcome, `Captured` or `Declined`, and takes no more money; the same key with other parameters is refused; a call that gives no answer is not remembered. A gateway type never crosses the port, and the token is never kept.                                                               |
| `RefundLedger`   | `record(refund)`, `byPaymentId(paymentId) → Refund[]`                                                             | Memory: a process-local list, lost on restart.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `byPaymentId` returns every refund recorded for that payment, oldest first.                                                                                                                                                                                                                                                                                                                                                     |

## Driving adapters

`Route` is `METHOD /<resource>[/path]` under the API's global prefix. `Answers` lists the statuses; the first 2xx is the success status. `Caller` is who may call and where the identity comes from; request bodies never carry `userId`, `accountId` or `actorId`.

| Route | Use case | Answers | Caller |
| ----- | -------- | ------- | ------ |

`ChargePayment` and `RefundPayment` have no route: ordering calls them through this context's barrel.
