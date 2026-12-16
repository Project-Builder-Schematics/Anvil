@api
Feature: Cancel order

  Background:
    Given the catalog prices "keyboard" at 4500 "USD"
    And the stock of "keyboard" is 5
    And a draft order

  @decided
  Rule: OR-8 An order may be cancelled from Draft
    Source: decided; the `Placed` part is superseded by OR-19 (user, 2026-10-09)
    An order may be cancelled from `Draft`. A `Placed` order is not cancellable (OR-19). `Paid` and later states are not cancellable, and neither is a `Cancelled` order; all are refused with `ORDER_NOT_CANCELLABLE`.

    Scenario: a draft order is cancelled
      When the order is cancelled
      Then the order is "Cancelled"


    Scenario: a paid order cannot be cancelled
      Given 1 of "keyboard" is added to the order
      And the order has been paid with the payment method "tok_visa"
      When the order is cancelled
      Then it is refused with "ORDER_NOT_CANCELLABLE"
      And the order is "Paid"
      And the events published are
        | event     |
        | OrderPaid |

    Scenario: a cancelled order cannot be cancelled again
      Given the order has been cancelled
      When the order is cancelled
      Then it is refused with "ORDER_NOT_CANCELLABLE"
      And the order is "Cancelled"

  @decided
  Rule: OR-19 A Placed order is not cancellable
    Source: decided — user, 2026-10-09
    A `Placed` order is not cancellable: it may hold reserved stock and a `Pending` or captured charge that cancelling would leave behind, and its charge outcome may be unknown, which is never compensated (OR-17). Cancelling it is refused with `ORDER_NOT_CANCELLABLE`, and a `CancelOrder` that arrives while `PlaceOrder` is running finds the order `Placed` and is refused the same way. The customer completes the order by placing it again. Cancelling a `Placed` order with a refund is out of scope.

    Scenario: a placed order is refused and keeps its stock
      Given 1 of "keyboard" is added to the order
      And the order has been placed while payments gives no answer
      When the order is cancelled
      Then it is refused with "ORDER_NOT_CANCELLABLE"
      And the order is "Placed"
      And the stock of "keyboard" is 5 on hand and 1 reserved
      And no event is published

  @decided
  Rule: OR-9 A command that names an order that does not exist is refused
    Source: decided
    A command that names an order that does not exist is refused with `ORDER_NOT_FOUND`.

    Scenario: an order that does not exist is refused
      Given an order id that names no order
      When the order is cancelled
      Then it is refused with "ORDER_NOT_FOUND"

  @decided
  Rule: OR-15 Ordering publishes OrderPaid and OrderCancelled
    Source: decided — user, 2026-10-08
    Ordering publishes `OrderPaid` when an order becomes `Paid` and `OrderCancelled` when it becomes `Cancelled`, through the `DomainEvents` port. Nothing is published when a command is refused.

    Scenario: a cancelled order publishes OrderCancelled
      When the order is cancelled
      Then the events published are
        | event          |
        | OrderCancelled |

    Scenario: a refused cancel publishes nothing
      Given the order has been cancelled
      When the order is cancelled
      Then it is refused with "ORDER_NOT_CANCELLABLE"
      And the order is "Cancelled"
      And the events published are
        | event          |
        | OrderCancelled |
