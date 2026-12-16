# Ordering — domain model

The single subdomain of [Ordering](../README.md). Terms are in the [glossary](../glossary.md); sequence diagrams are in [flows.md](flows.md). The rules are `Rule:` blocks in the features under `../rules/`, listed in [rules/README.md](../rules/README.md).

## Aggregates

| Aggregate | Root entity | Invariants it protects                                                                                                                                                                        | Changed by                                                 |
| --------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `Order`   | `Order`     | A new order is an empty draft (1). One line per product (3). Only a draft changes its lines (4) or is placed (10). Placing needs a line (6). One currency per order (7). Cancel rule (8, 19). | `CreateOrder`, `AddOrderLine`, `PlaceOrder`, `CancelOrder` |

## Entities

| Entity      | Identity                      | Attributes                                               | Inside aggregate | Lifecycle                                                                                                     |
| ----------- | ----------------------------- | -------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `Order`     | `OrderId`                     | `status`, `lines`                                        | `Order`          | `Draft` → `Placed` → `Paid`, with `Placed` → `Draft` when stock or payment is refused. `Draft` → `Cancelled`. |
| `OrderLine` | `ProductId`, unique per order | `productId`, `quantity`, `unitPrice` (frozen when added) | `Order`          | Created when a product is first added. Its quantity grows when the product is added again.                    |

## Value objects

| Value object | Attributes                                  | Validation                                                                                                    | Used by                      |
| ------------ | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `OrderId`    | `value` (text)                              | Not blank. Built by `OrderRepository.nextId`, never by the caller.                                            | `Order`, `OrderRepository`   |
| `ProductId`  | `value` (text)                              | Not blank.                                                                                                    | `OrderLine`, `ProductPrices` |
| `Quantity`   | `value` (integer)                           | From 1 to 99 inclusive, else `QUANTITY_OUT_OF_RANGE` (OR-2). The sum of two quantities is a `Quantity` too.   | `OrderLine`                  |
| `Money`      | `amount` (integer, minor units), `currency` | Amount is not negative; currency is three uppercase letters. A violation is a bug of the adapter, not a rule. | `OrderLine`, `ProductPrices` |

## Use cases

One row per use case; `Feature` links the `.feature` written under `../rules/` before the code is generated.

| Use case       | Command                            | Result                       | Driven ports                                                     | Feature                                                   |
| -------------- | ---------------------------------- | ---------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------- |
| `CreateOrder`  | `{}`                               | `{ orderId }`                | `OrderRepository`                                                | [create-order.feature](../rules/create-order.feature)     |
| `AddOrderLine` | `{ orderId, productId, quantity }` | `{ orderId, status, lines }` | `OrderRepository`, `ProductPrices`                               | [add-order-line.feature](../rules/add-order-line.feature) |
| `PlaceOrder`   | `{ orderId, paymentMethodToken }`  | `{ orderId, status }`        | `OrderRepository`, `StockReservation`, `Charges`, `DomainEvents` | [place-order.feature](../rules/place-order.feature)       |
| `CancelOrder`  | `{ orderId }`                      | `{ orderId, status }`        | `OrderRepository`, `DomainEvents`                                | [cancel-order.feature](../rules/cancel-order.feature)     |
| `GetOrder`     | `{ orderId }`                      | `{ orderId, status, lines }` | `OrderRepository`                                                | [get-order.feature](../rules/get-order.feature)           |

## Domain events

One row per event the subdomain publishes. `Published when` names the rule that publishes it, `Payload` lists the fields and `Consumers` the contexts that subscribe (`none yet` if nobody does). A subdomain that publishes nothing keeps the table empty and says "None." under it.

| Event            | Published when                        | Payload   | Consumers |
| ---------------- | ------------------------------------- | --------- | --------- |
| `OrderPaid`      | OR-15: the order becomes `Paid`.      | `orderId` | none yet  |
| `OrderCancelled` | OR-15: the order becomes `Cancelled`. | `orderId` | none yet  |

## Driven ports

`Adapter today` starts with `Memory` or `@<context>` (another context's barrel). `Contract` is the invariant every implementation keeps, in-memory or real.

| Port               | Answers                                                                                       | Adapter today                                                                                                                                   | Contract                                                                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OrderRepository`  | `nextId() → OrderId`, `byId(id) → Order \| null`, `save(order)`                               | Memory: a process-local map, lost on restart.                                                                                                   | `byId` returns what `save` last stored under that id and `null` for an id never saved. `nextId` never returns the same id twice.                                                                                                                                              |
| `ProductPrices`    | `priceOf(productId) → Money \| null`                                                          | Memory: three demo products and `set`; moves to `@catalog` once catalog has a domain.                                                           | `null` means the product is unknown. A known product answers its current price; the answer is a value, so changing it later never alters a line.                                                                                                                              |
| `StockReservation` | `reserve(orderId, lines) → 'Reserved' \| 'OutOfStock'`, `release(orderId)`, `commit(orderId)` | @inventory: `RESERVE_STOCK`, `RELEASE_STOCK` and `COMMIT_STOCK` of its barrel, customer-supplier.                                               | Reserving is all-or-nothing and idempotent per order. `OutOfStock` means nothing is reserved. Release and commit apply only to a held reservation and are no-ops otherwise. A failure other than `OutOfStock` is thrown.                                                      |
| `Charges`          | `charge(orderId, total, paymentMethodToken) → 'Captured' \| 'Declined'`                       | @payments: `CHARGE_PAYMENT` of its barrel behind an ACL; a `PAYMENT_DECLINED` refusal becomes `Declined`, and so does `INVALID_AMOUNT` (OR-21). | One captured charge per order: charging again returns `Captured` without taking the money twice. A declined charge, or a refusal that leaves nothing charged (OR-21), is not remembered: charging the order again charges again. A thrown error means the outcome is unknown. |
| `DomainEvents`     | `publish(event)`                                                                              | Memory: keeps the published events in order; consumers come with shipping and notifications.                                                    | The event is published after the order it describes is saved; a failed publish loses the event (OR-15).                                                                                                                                                                       |

## Driving adapters

`Route` is `METHOD /<resource>[/path]` under the API's global prefix. `Answers` lists the statuses; the first 2xx is the success status. `Caller` is who may call and where the identity comes from; request bodies never carry `userId`, `accountId` or `actorId`.

400 is the Zod body check (text where text is due, a number for the quantity). Everything else is a rule: 404 for OR-9, 409 for the state refusals (OR-4, OR-8, OR-10, OR-13), 422 for the value refusals (OR-2, OR-3, OR-5, OR-6, OR-7) and 402 for a declined payment (OR-14). An unknown charge outcome (OR-17) is not a rule refusal: it answers 500.

| Route                          | Use case       | Answers                                                        | Caller               |
| ------------------------------ | -------------- | -------------------------------------------------------------- | -------------------- |
| `POST /orders`                 | `CreateOrder`  | 201                                                            | public — no auth yet |
| `POST /orders/:orderId/lines`  | `AddOrderLine` | 200 · 400 · 404 OR-9 · 409 OR-4 · 422 OR-2, OR-3, OR-5, OR-7   | public — no auth yet |
| `POST /orders/:orderId/place`  | `PlaceOrder`   | 200 · 400 · 402 OR-14 · 404 OR-9 · 409 OR-10, OR-13 · 422 OR-6 | public — no auth yet |
| `POST /orders/:orderId/cancel` | `CancelOrder`  | 200 · 404 OR-9 · 409 OR-8                                      | public — no auth yet |
| `GET /orders/:orderId`         | `GetOrder`     | 200 · 404 OR-9                                                 | public — no auth yet |
