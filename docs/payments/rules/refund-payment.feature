@api
Feature: Refund payment

  Background:
    Given order "o1" has been charged 4500 "USD" with token "tok_visa"

  @decided
  Rule: PA-4 Only a Captured payment can be refunded
    Source: decided
    Only a `Captured` payment can be refunded; refunding any other payment is refused with `PAYMENT_NOT_REFUNDABLE`.

    Scenario: a captured payment is refunded
      When order "o1" is refunded
      Then the payment of order "o1" is "Refunded" for 4500 "USD"

    Scenario: a refunded payment cannot be refunded again
      Given order "o1" has been refunded
      When order "o1" is refunded
      Then it is refused with "PAYMENT_NOT_REFUNDABLE"
      And the payment of order "o1" is "Refunded" for 4500 "USD"

    Scenario: a failed payment cannot be refunded
      Given order "o2" has been declined at 4500 "USD" with token "tok_decline"
      When order "o2" is refunded
      Then it is refused with "PAYMENT_NOT_REFUNDABLE"
      And the payment of order "o2" is "Failed" for 4500 "USD"

  @decided
  Rule: PA-8 An order with no payment cannot be refunded
    Source: decided
    Refunding an order that has no payment is refused with `PAYMENT_NOT_REFUNDABLE`, like a payment that is not `Captured` (PA-4).

    Scenario: an order that was never charged is refused
      When order "ghost" is refunded
      Then it is refused with "PAYMENT_NOT_REFUNDABLE"

  @decided
  Rule: PA-9 A refund changes the payment only
    Source: decided
    A refund changes the payment only; the gateway has no refund operation in this slice.

    Scenario: a refund leaves the gateway as it was
      When order "o1" is refunded
      Then the payment of order "o1" is "Refunded" for 4500 "USD"
      And the number of charges the gateway has captured is 1
