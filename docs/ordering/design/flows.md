# Ordering — flows

Sequence diagrams for [ordering](domain-model.md). Rule IDs refer to its rules under `../rules/`. One Mermaid `sequenceDiagram` per use case whose request crosses more than one component: controller, use case, driven ports, and whatever happens after the response.

## CreateOrder

```mermaid
sequenceDiagram
  participant C as OrdersController
  participant U as CreateOrder
  participant R as OrderRepository
  C->>U: {}
  U->>R: nextId()
  R-->>U: OrderId
  Note over U: OR-1: a new Draft order without lines
  U->>R: save(order)
  U-->>C: { orderId }
  Note over C: 201
```

## AddOrderLine

```mermaid
sequenceDiagram
  participant C as OrdersController
  participant U as AddOrderLine
  participant R as OrderRepository
  participant P as ProductPrices
  C->>U: { orderId, productId, quantity }
  U->>R: byId(orderId)
  alt no such order
    U-->>C: ORDER_NOT_FOUND (OR-9, 404)
  end
  Note over U: OR-2: quantity from 1 to 99
  U->>P: priceOf(productId)
  alt unknown product
    U-->>C: PRODUCT_NOT_FOUND (OR-5, 422)
  end
  Note over U: Order.addLine: OR-4 state, OR-3 sum, OR-7 currency
  alt refused by the order
    U-->>C: ORDER_NOT_EDITABLE (409) or QUANTITY_OUT_OF_RANGE or CURRENCY_MISMATCH (422)
  end
  U->>R: save(order)
  U-->>C: { orderId, status, lines }
  Note over C: 200
```

## PlaceOrder

The process manager of OR-12 to OR-18. `Charges` and `StockReservation` are the ports to payments and inventory.

```mermaid
sequenceDiagram
  participant C as OrdersController
  participant U as PlaceOrder
  participant R as OrderRepository
  participant S as StockReservation
  participant P as Charges
  participant E as DomainEvents
  C->>U: { orderId, paymentMethodToken }
  U->>R: byId(orderId)
  alt no such order
    U-->>C: ORDER_NOT_FOUND (OR-9, 404)
  end
  Note over U: Order.place: OR-10 Draft (or Placed to retry, OR-17), OR-6 at least one line
  alt refused by the order
    U-->>C: ORDER_NOT_EDITABLE (409) or ORDER_EMPTY (422)
  end
  U->>R: save(order Placed)
  U->>S: reserve(orderId, lines)
  alt out of stock (OR-13, OR-18)
    U->>R: save(order Draft)
    U-->>C: INSUFFICIENT_STOCK (409)
  end
  U->>P: charge(orderId, total, paymentMethodToken)
  alt declined, or INVALID_AMOUNT (OR-14, OR-21)
    U->>S: release(orderId)
    U->>R: save(order Draft)
    U-->>C: PAYMENT_DECLINED (402)
  else no answer (OR-17)
    Note over U: no compensation: the order stays Placed, the stock stays reserved
    U-->>C: the error propagates (500)
  end
  U->>S: commit(orderId)
  U->>R: save(order Paid)
  U->>E: publish(OrderPaid)
  Note over U: a failure from here on is not compensated (OR-20): the error propagates
  U-->>C: { orderId, status: Paid }
  Note over C: 200
```

## CancelOrder

```mermaid
sequenceDiagram
  participant C as OrdersController
  participant U as CancelOrder
  participant R as OrderRepository
  participant E as DomainEvents
  C->>U: { orderId }
  U->>R: byId(orderId)
  alt no such order
    U-->>C: ORDER_NOT_FOUND (OR-9, 404)
  end
  Note over U: Order.cancel: OR-8 Draft only, a Placed order is refused too (OR-19)
  alt refused by the order
    U-->>C: ORDER_NOT_CANCELLABLE (409)
  end
  U->>R: save(order)
  U->>E: publish(OrderCancelled)
  U-->>C: { orderId, status: Cancelled }
  Note over C: 200
```

## GetOrder

```mermaid
sequenceDiagram
  participant C as OrdersController
  participant U as GetOrder
  participant R as OrderRepository
  C->>U: { orderId }
  U->>R: byId(orderId)
  alt no such order
    U-->>C: ORDER_NOT_FOUND (OR-9, 404)
  end
  U-->>C: { orderId, status, lines }
  Note over C: 200
```
