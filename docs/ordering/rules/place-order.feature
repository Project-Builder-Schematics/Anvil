@api
Feature: Place order

  Background:
    Given the catalog prices "keyboard" at 4500 "USD"
    And the catalog prices "mouse" at 2500 "USD"
    And the stock of "keyboard" is 5
    And a draft order

  @decided
  Rule: OR-6 Placing requires at least one line
    Source: decided
    Placing requires at least one line; otherwise `ORDER_EMPTY`.

    Scenario: an order with a line is paid and keeps its lines
      Given 1 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then the order is "Paid"
      And the order lines are
        | product  | quantity | unit price |
        | keyboard | 1        | 4500 USD   |

    Scenario: an order without lines is refused
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "ORDER_EMPTY"
      And the order is "Draft"
      And the number of charges requested is 0

  @decided
  Rule: OR-9 A command that names an order that does not exist is refused
    Source: decided
    A command that names an order that does not exist is refused with `ORDER_NOT_FOUND`.

    Scenario: an order that does not exist is refused
      Given an order id that names no order
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "ORDER_NOT_FOUND"

  @decided
  Rule: OR-10 Only a Draft order may be placed
    Source: decided; amended 2026-10-09 (OR-17 exception)
    Only a `Draft` order may be placed; placing any other order is refused with `ORDER_NOT_EDITABLE`, the code of OR-4. OR-17 makes an exception for a `Placed` order.

    Scenario: a paid order cannot be placed again
      Given 1 of "keyboard" is added to the order
      And the order has been paid with the payment method "tok_visa"
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "ORDER_NOT_EDITABLE"
      And the order is "Paid"
      And the number of charges payments has captured is 1

    Scenario: a cancelled order cannot be placed
      Given 1 of "keyboard" is added to the order
      And the order has been cancelled
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "ORDER_NOT_EDITABLE"
      And the order is "Cancelled"

  @decided
  Rule: OR-11 When several refusals hold, the first of the list wins
    Source: decided; amended 2026-10-09 (the refusals of OR-13 and OR-14)
    When several refusals hold, the first of this list wins. `AddOrderLine`: `ORDER_NOT_FOUND`, `QUANTITY_OUT_OF_RANGE` of the given quantity, `PRODUCT_NOT_FOUND`, `ORDER_NOT_EDITABLE`, `QUANTITY_OUT_OF_RANGE` of the sum, `CURRENCY_MISMATCH`. `PlaceOrder`: `ORDER_NOT_FOUND`, `ORDER_NOT_EDITABLE`, `ORDER_EMPTY`, `INSUFFICIENT_STOCK`, `PAYMENT_DECLINED`. `CancelOrder`: `ORDER_NOT_FOUND`, `ORDER_NOT_CANCELLABLE`.

    Scenario: the order state is checked before the lines
      Given the order has been cancelled
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "ORDER_NOT_EDITABLE"

    Scenario: the lines are checked before the stock
      Given the stock of "keyboard" is 0
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "ORDER_EMPTY"

    Scenario: the stock is checked before the payment
      Given 1 of "keyboard" is added to the order
      And the stock of "keyboard" is 0
      When the order is placed with the payment method "tok_decline"
      Then it is refused with "INSUFFICIENT_STOCK"

  @decided
  Rule: OR-12 Placing reserves the stock, charges the total, commits the stock and pays the order
    Source: decided — user, 2026-10-08
    `PlaceOrder` is a synchronous process manager: it validates the order (OR-6 and OR-10), reserves the stock of every line, charges the order total, commits the reservation, marks the order `Paid` and publishes `OrderPaid`. `Placed` is the state while it runs. The total is the sum of `quantity × unit price` and is charged in the order's currency.

    Scenario: the stock is committed and the total is charged with the token
      Given 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then the order is "Paid"
      And payments was asked to charge 9000 "USD" with the payment method "tok_visa"
      And the stock of "keyboard" is 3 on hand and 0 reserved

    Scenario: the lines of several products add up to the total
      Given 2 of "keyboard" is added to the order
      And 1 of "mouse" is added to the order
      And the stock of "mouse" is 5
      When the order is placed with the payment method "tok_visa"
      Then payments was asked to charge 11500 "USD" with the payment method "tok_visa"

    Scenario: a product added twice is reserved as one line
      Given 1 of "keyboard" is added to the order
      And 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then inventory was asked to reserve
        | product  | quantity |
        | keyboard | 3        |

  @decided
  Rule: OR-13 When the stock cannot cover the order, the order goes back to Draft
    Source: decided — user, 2026-10-08
    When the stock cannot cover the order, nothing stays reserved, the order goes back to `Draft` and the command is refused with `INSUFFICIENT_STOCK`, so the customer can fix the order and place it again.

    Scenario: no stock leaves nothing reserved and nothing charged
      Given the stock of "keyboard" is 1
      And 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "INSUFFICIENT_STOCK"
      And the order is "Draft"
      And the stock of "keyboard" is 1 on hand and 0 reserved
      And the number of charges requested is 0
      And no event is published

    Scenario: the customer places the order again once the stock is back
      Given the stock of "keyboard" is 1
      And 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "INSUFFICIENT_STOCK"
      Given the stock of "keyboard" is 5
      When the order is placed with the payment method "tok_visa"
      Then the order is "Paid"

    Scenario: a line the stock cannot cover reserves none of the others
      Given the stock of "mouse" is 0
      And 1 of "keyboard" is added to the order
      And 1 of "mouse" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "INSUFFICIENT_STOCK"
      And the stock of "keyboard" is 5 on hand and 0 reserved

  @decided
  Rule: OR-14 When the payment is declined, the stock is released and the order goes back to Draft
    Source: decided — user, 2026-10-08
    When the payment is declined, the reservation is released, the order goes back to `Draft` and the command is refused with `PAYMENT_DECLINED`, so the customer can place it again with another payment method.

    Scenario: a declined payment releases the stock
      Given 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_decline"
      Then it is refused with "PAYMENT_DECLINED"
      And the order is "Draft"
      And the stock of "keyboard" is 5 on hand and 0 reserved
      And the number of charges payments has captured is 0
      And no event is published

    Scenario: the customer places the order again with another payment method
      Given 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_decline"
      Then it is refused with "PAYMENT_DECLINED"
      When the order is placed with the payment method "tok_visa"
      Then the order is "Paid"
      And the stock of "keyboard" is 3 on hand and 0 reserved
      And the number of charges payments has captured is 1

  @decided
  Rule: OR-15 Ordering publishes OrderPaid and OrderCancelled
    Source: decided — user, 2026-10-08
    Ordering publishes `OrderPaid` when an order becomes `Paid` and `OrderCancelled` when it becomes `Cancelled`, through the `DomainEvents` port. Nothing is published when a command is refused.

    Scenario: a paid order publishes OrderPaid once
      Given 1 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then the events published are
        | event     |
        | OrderPaid |

  @decided
  Rule: OR-16 PlaceOrder takes an opaque payment method token
    Source: decided — user, 2026-10-08
    `PlaceOrder` takes an opaque `paymentMethodToken` (text, not blank) and never card data; a blank or missing one is a 400 body error. The token goes to payments untouched.

    Scenario: the token reaches payments untouched
      Given 1 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_any-opaque_value"
      Then payments was asked to charge 4500 "USD" with the payment method "tok_any-opaque_value"

  @decided
  Rule: OR-17 An unknown charge outcome is not compensated and placing a Placed order retries it
    Source: decided — user, 2026-10-09
    When payments gives no answer (it throws something other than a decline), the charge outcome is unknown and the money may be taken, so nothing is compensated: the order stays `Placed` with its stock still reserved, nothing is published and the error propagates (500). Placing a `Placed` order runs the flow again: reserving again for the same order returns the reservation it holds, charging again resolves the `Pending` payment with its stored request, then the stock is committed and the order is `Paid`, with one charge in all. This is the only way a `Placed` order is placed again; it overrides OR-10 for that state.

    Scenario: no answer from payments leaves the order placed with its stock reserved
      Given payments gives no answer to the next charge
      And 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then payments gave no answer
      And the order is "Placed"
      And the stock of "keyboard" is 5 on hand and 2 reserved
      And no event is published

    Scenario: placing a placed order again pays it with one charge
      Given 2 of "keyboard" is added to the order
      And the order has been placed while payments gives no answer
      When the order is placed with the payment method "tok_visa"
      Then the order is "Paid"
      And the number of charges payments has captured is 1
      And the stock of "keyboard" is 3 on hand and 0 reserved
      And the events published are
        | event     |
        | OrderPaid |

  @decided
  Rule: OR-18 A product the stock does not hold is treated as a stock that cannot cover it
    Source: decided — user, 2026-10-09
    Inventory refuses a product it does not stock (its OR-5); ordering treats it like an order the stock cannot cover (OR-13), as nothing was reserved. Any other failure of inventory propagates and leaves the order `Placed`, as in OR-17.

    Scenario: an unstocked product sends the order back to Draft
      Given 1 of "mouse" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "INSUFFICIENT_STOCK"
      And the order is "Draft"

  @decided
  Rule: OR-20 Nothing is compensated once the charge is captured
    Source: decided — user, 2026-10-09
    Once the charge is captured nothing is compensated, as the money is taken: the stock is not released and the order does not go back to `Draft`. A failure of the stock commit (OR-18) or of the save of the `Paid` order propagates (500) and leaves the order `Placed` with its stock reserved, and placing the order again finishes the flow (OR-17). A failure of the publish propagates (500) after the order was saved as `Paid`, and the event is lost (OR-15).

    Scenario: a stock commit with no answer leaves the order placed with the money taken
      Given inventory gives no answer to the next commit
      And 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then inventory gave no answer
      And the order is "Placed"
      And the number of charges payments has captured is 1
      And the stock of "keyboard" is 5 on hand and 2 reserved
      And no event is published

    Scenario: placing the order again after the failed commit pays it with one charge
      Given inventory gives no answer to the next commit
      And 2 of "keyboard" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then inventory gave no answer
      When the order is placed with the payment method "tok_visa"
      Then the order is "Paid"
      And the number of charges payments has captured is 1
      And the stock of "keyboard" is 3 on hand and 0 reserved
      And the events published are
        | event     |
        | OrderPaid |

  @decided
  Rule: OR-21 A refusal that leaves nothing charged is treated as a decline
    Source: decided — user, 2026-10-09
    A refusal of payments that is not a decline but leaves nothing charged and nothing stored has a known outcome: `INVALID_AMOUNT`, which a total of 0 causes (PA-1 and PA-6). Ordering treats it as a decline (OR-14): the reservation is released, the order goes back to `Draft` and the command is refused with `PAYMENT_DECLINED`. Any other failure of payments has an unknown outcome (OR-17).

    Scenario: an order with a total of 0 is refused as declined and goes back to Draft
      Given the catalog prices "sticker" at 0 "USD"
      And the stock of "sticker" is 5
      And 1 of "sticker" is added to the order
      When the order is placed with the payment method "tok_visa"
      Then it is refused with "PAYMENT_DECLINED"
      And the order is "Draft"
      And the stock of "sticker" is 5 on hand and 0 reserved
      And no event is published
