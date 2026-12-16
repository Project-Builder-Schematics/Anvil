# Inventory — domain model

The single subdomain of [Inventory](../README.md). Terms are in the [glossary](../glossary.md); sequence diagrams are in [flows.md](flows.md). The rules are `Rule:` blocks in the features under `../rules/`, listed in [rules/README.md](../rules/README.md).

## Aggregates

| Aggregate     | Root entity   | Invariants it protects                                                                                                                                                                       | Changed by                                                     |
| ------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `StockItem`   | `StockItem`   | The level is an integer of 0 or more (6) and never below what is reserved (11). A reservation takes stock only when enough is available (1). Release returns it (3). Commit consumes it (4). | `ReserveStock`, `ReleaseStock`, `CommitStock`, `SetStockLevel` |
| `Reservation` | `Reservation` | One per order (2, 8). Held until it is released or committed, then final (3, 9). It records what the order reserved so that release and commit move exactly those quantities.                | `ReserveStock`, `ReleaseStock`, `CommitStock`                  |

## Entities

| Entity        | Identity                     | Attributes                                          | Inside aggregate | Lifecycle                                                                          |
| ------------- | ---------------------------- | --------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------- |
| `StockItem`   | `ProductId`, one per product | `productId`, `onHand`, `reserved`                   | `StockItem`      | Created by the first `SetStockLevel` of a product, or seeded. It is never removed. |
| `Reservation` | `OrderId`, one per order     | `orderId`, `lines` (product and quantity), `status` | `Reservation`    | `Held` → `Released` or `Committed`. Both are final.                                |

## Value objects

| Value object | Attributes        | Validation                                                  | Used by     |
| ------------ | ----------------- | ----------------------------------------------------------- | ----------- |
| `StockLevel` | `value` (integer) | An integer of 0 or more, else `STOCK_LEVEL_INVALID` (IN-6). | `StockItem` |

## Use cases

One row per use case; `Feature` links the `.feature` written under `../rules/` before the code is generated.

| Use case        | Command                                         | Result                                          | Driven ports                 | Feature                                                     |
| --------------- | ----------------------------------------------- | ----------------------------------------------- | ---------------------------- | ----------------------------------------------------------- |
| `ReserveStock`  | `{ orderId, lines: { productId, quantity }[] }` | `{ orderId, lines: { productId, quantity }[] }` | `StockItems`, `Reservations` | [reserve-stock.feature](../rules/reserve-stock.feature)     |
| `ReleaseStock`  | `{ orderId }`                                   | `{}`                                            | `StockItems`, `Reservations` | [release-stock.feature](../rules/release-stock.feature)     |
| `CommitStock`   | `{ orderId }`                                   | `{}`                                            | `StockItems`, `Reservations` | [commit-stock.feature](../rules/commit-stock.feature)       |
| `SetStockLevel` | `{ productId, onHand }`                         | `{ productId, onHand, reserved }`               | `StockItems`                 | [set-stock-level.feature](../rules/set-stock-level.feature) |
| `GetStockLevel` | `{ productId }`                                 | `{ productId, onHand, reserved }`               | `StockItems`                 | [get-stock-level.feature](../rules/get-stock-level.feature) |

`ReserveStock`, `ReleaseStock` and `CommitStock` have no route: ordering calls them through this context's barrel.

## Domain events

One row per event the subdomain publishes. `Published when` names the rule that publishes it, `Payload` lists the fields and `Consumers` the contexts that subscribe (`none yet` if nobody does). A subdomain that publishes nothing keeps the table empty and says "None." under it.

| Event | Published when | Payload | Consumers |
| ----- | -------------- | ------- | --------- |

None.

## Driven ports

`Adapter today` starts with `Memory` or `@<context>` (another context's barrel). `Contract` is the invariant every implementation keeps, in-memory or real.

| Port           | Answers                                                         | Adapter today                                                                | Contract                                                                                          |
| -------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `StockItems`   | `byId(productId) → StockItem \| null`, `save(item)`             | Memory: a process-local map, lost on restart, seeded with the demo products. | `byId` returns what `save` last stored under that product and `null` for a product never saved.   |
| `Reservations` | `byOrderId(orderId) → Reservation \| null`, `save(reservation)` | Memory: a process-local map, lost on restart.                                | `byOrderId` returns what `save` last stored under that order and `null` for an order never saved. |

## Driving adapters

`Route` is `METHOD /<resource>[/path]` under the API's global prefix. `Answers` lists the statuses; the first 2xx is the success status. `Caller` is who may call and where the identity comes from; request bodies never carry `userId`, `accountId` or `actorId`.

400 is the Zod body check (a number where a number is due). Everything else is a rule: 404 for IN-5, 422 for the value refusals of IN-6 and IN-11.

| Route                   | Use case        | Answers                     | Caller               |
| ----------------------- | --------------- | --------------------------- | -------------------- |
| `PUT /stock/:productId` | `SetStockLevel` | 200 · 400 · 422 IN-6, IN-11 | public — no auth yet |
| `GET /stock/:productId` | `GetStockLevel` | 200 · 404 IN-5              | public — no auth yet |
