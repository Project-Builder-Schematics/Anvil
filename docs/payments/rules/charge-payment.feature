@api
Feature: Charge payment

  @decided
  Rule: PA-1 The amount is greater than 0
    Source: decided
    The amount is greater than 0 (`amount > 0`). Zero and negative amounts are refused with `INVALID_AMOUNT` and nothing is stored.

    Scenario: a positive amount is captured
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the answer is "Captured" for 4500 "USD" on order "o1"

    Scenario: the smallest amount is accepted
      When order "o1" is charged 1 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 1 "USD"
      And the answer is "Captured" for 1 "USD" on order "o1"

    Scenario: zero is refused and nothing is stored
      When order "o1" is charged 0 "USD" with token "tok_visa"
      Then it is refused with "INVALID_AMOUNT"
      And order "o1" has no payment

    Scenario: a negative amount is refused
      When order "o1" is charged -5 "USD" with token "tok_visa"
      Then it is refused with "INVALID_AMOUNT"
      And order "o1" has no payment

  @decided
  Rule: PA-2 There is one successful charge per order
    Source: decided; amended 2026-10-09 (F2b, user: the payment id is the key)
    There is one successful charge per order, looked up by its order id. Charging an order that already has one returns the existing charge and charges nothing more, whatever amount or token the new request carries.

    Scenario: charging again returns the existing charge
      Given order "o1" has been charged 4500 "USD" with token "tok_visa"
      When order "o1" is charged 9000 "USD" with token "tok_other"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the answer is "Captured" for 4500 "USD" on order "o1"
      And the number of charges the gateway has captured is 1

    Scenario: another order is charged on its own
      Given order "o1" has been charged 4500 "USD" with token "tok_visa"
      When order "o2" is charged 100 "USD" with token "tok_visa"
      Then the payment of order "o2" is "Captured" for 100 "USD"
      And the answer is "Captured" for 100 "USD" on order "o2"
      And the number of charges the gateway has captured is 2

  @decided
  Rule: PA-3 A gateway decline leaves the payment Failed
    Source: decided
    When the gateway declines the charge, the payment is stored as `Failed` and the charge is refused with `PAYMENT_DECLINED`.

    Scenario: a declined token fails the payment
      When order "o1" is charged 4500 "USD" with token "tok_decline"
      Then it is refused with "PAYMENT_DECLINED"
      And the payment of order "o1" is "Failed" for 4500 "USD"

  @decided
  Rule: PA-5 A charge takes an opaque token and never card data
    Source: decided — user, 2026-10-08; amended 2026-10-09 (F2b)
    A charge takes an opaque `paymentMethodToken` and never card data. The gateway receives the token, and the payment keeps the opaque token of its request so that a `Pending` retry can resolve it (PA-13). The fake gateway declines `tok_decline` and captures any other token.

    Scenario: the gateway is given the token
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the gateway was asked to charge 4500 "USD" with token "tok_visa"

    Scenario: any token but the declined one is captured
      When order "o1" is charged 4500 "USD" with token "tok_anything"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the answer is "Captured" for 4500 "USD" on order "o1"

  @decided
  Rule: PA-6 The amount is an integer
    Source: decided
    The amount is an integer in minor units; a fractional amount is refused with `INVALID_AMOUNT`.

    Scenario: a fractional amount is refused
      When order "o1" is charged 10.5 "USD" with token "tok_visa"
      Then it is refused with "INVALID_AMOUNT"
      And order "o1" has no payment

  @decided
  Rule: PA-7 A failed payment does not count as the order's charge
    Source: decided
    Only a `Captured` or `Refunded` payment counts as the order's successful charge (PA-2). Charging an order whose payment is `Failed` charges again and replaces the failed payment, so the customer can retry.

    Scenario: charging again after a decline charges again
      Given order "o1" has been declined at 4500 "USD" with token "tok_decline"
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the answer is "Captured" for 4500 "USD" on order "o1"

    Scenario: a refunded payment is still the order's charge
      Given order "o1" has been charged 4500 "USD" with token "tok_visa"
      And order "o1" has been refunded
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Refunded" for 4500 "USD"
      And the answer is "Refunded" for 4500 "USD" on order "o1"

  @decided
  Rule: PA-10 INVALID_AMOUNT wins over an existing charge
    Source: decided
    When several refusals hold, `INVALID_AMOUNT` wins: the amount is checked before an existing payment is looked up, so an invalid amount is refused even when the order is already charged.

    Scenario: an invalid amount is refused even when the order is already charged
      Given order "o1" has been charged 4500 "USD" with token "tok_visa"
      When order "o1" is charged 0 "USD" with token "tok_visa"
      Then it is refused with "INVALID_AMOUNT"
      And the payment of order "o1" is "Captured" for 4500 "USD"

  @decided
  Rule: PA-11 The currency is carried as given
    Source: decided
    The currency is carried as the caller gives it and not re-checked; ordering guarantees three uppercase letters.

    Scenario: the currency is carried as given
      When order "o1" is charged 4500 "eur" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "eur"
      And the gateway was asked to charge 4500 "eur" with token "tok_visa"

  @decided
  Rule: PA-12 A charge is stored Pending before the gateway is called
    Source: decided — user, 2026-10-09 (F2b); amended 2026-10-09 (F2b follow-ups, user)
    A charge creates the payment as `Pending`, with an id of its own, and stores it before it calls the gateway, then moves it to `Captured` or `Failed` from the outcome (PA-3). When the gateway gives no answer (it throws, for example on a timeout) the payment stays `Pending` and the error propagates: the outcome is unknown, so nothing is guessed.

    Scenario: a gateway that gives no answer leaves the payment Pending
      Given the gateway gives no answer
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the charge fails with "gateway timeout"
      And the payment of order "o1" is "Pending" for 4500 "USD"

  @decided
  Rule: PA-13 A Pending payment is resolved by charging the order again
    Source: decided — user, 2026-10-09 (F2b); amended 2026-10-09 (F2b follow-ups, user)
    A `Pending` payment does not count as the order's successful charge (PA-7). Charging an order whose payment is `Pending` resolves that same payment with its stored request (amount, currency and token), under its own idempotency key; the retry's own amount and token are not used. If the first request reached the gateway, it replays its outcome and the money is taken once (PA-14). The payment becomes `Captured` or `Failed`; a `Failed` payment is replaced by the next charge (PA-7).

    Scenario: charging again captures the pending payment
      Given the gateway gave no answer to the charge of order "o1" at 4500 "USD" with token "tok_visa"
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the number of charges the gateway has captured is 1

    Scenario: charging again when the answer was lost takes the money once
      Given the gateway took the money of order "o1" at 4500 "USD" with token "tok_visa" but its answer was lost
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the number of charges the gateway has captured is 1
      And the number of idempotency keys the gateway was given is 1

    Scenario: charging again with another token resolves with the first request
      Given the gateway took the money of order "o1" at 4500 "USD" with token "tok_visa" but its answer was lost
      When order "o1" is charged 9000 "USD" with token "tok_decline"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the answer is "Captured" for 4500 "USD" on order "o1"
      And the gateway was last asked to charge 4500 "USD" with token "tok_visa"
      And the number of charges the gateway has captured is 1
      And the number of idempotency keys the gateway was given is 1

    Scenario: a pending payment declined with its stored token fails and the next charge starts a new one
      Given the gateway gave no answer to the charge of order "o1" at 4500 "USD" with token "tok_decline"
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then it is refused with "PAYMENT_DECLINED"
      And the payment of order "o1" is "Failed" for 4500 "USD"
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the gateway was last asked to charge 4500 "USD" with token "tok_visa"
      And the number of idempotency keys the gateway was given is 2

  @decided
  Rule: PA-14 The idempotency key is the id of the payment
    Source: decided — user, 2026-10-09 (F2b); amended 2026-10-09 (F2b follow-ups, user)
    The idempotency key of a charge is the id of its payment, not the order id. The gateway saves the outcome of the first request made with a key, `Captured` or `Declined`, and replays it for every later request with that key; it refuses a request whose parameters differ from the first, which only guards against a programming error because a retry always resends the stored request; and it saves nothing when it gives no answer, so that request can be retried. A `Failed` payment is replaced by a new payment with a new id, so the retry in PA-7 is a new request that charges again. Two charges for one order that run at the same time share the `Pending` payment and its key, so the money is taken once. `Payments.startCharge` answers the order's payment unless it is absent or `Failed`, and otherwise stores the new `Pending` one, as one step, so a late concurrent charge never overwrites a payment.

    Scenario: the gateway is given the id of the payment as its key
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the gateway was given the id of the payment of order "o1" as its idempotency key

    Scenario: two charges started together take the money once
      When order "o1" is charged 4500 "USD" with token "tok_visa" twice at once
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the answer is "Captured" for 4500 "USD" on order "o1"
      And the number of charges the gateway has captured is 1
      And the number of idempotency keys the gateway was given is 1

    Scenario: charging again after a decline uses a new key and captures
      Given order "o1" has been declined at 4500 "USD" with token "tok_decline"
      When order "o1" is charged 4500 "USD" with token "tok_visa"
      Then the payment of order "o1" is "Captured" for 4500 "USD"
      And the number of idempotency keys the gateway was given is 2

  @decided
  Rule: PA-15 A payment is saved only over the payment it came from
    Source: decided — user, 2026-10-09 (F2c)
    A payment is saved only over the payment it came from: `Payments.save` stores it unless the order holds a payment with another id, in which case it changes nothing, so the late save of a payment that a new one replaced (PA-14) never overwrites the new one.

    Scenario: the late save of a replaced payment leaves the new one
      Given order "o1" has been declined at 4500 "USD" with token "tok_decline"
      And order "o1" has been charged 4500 "USD" with token "tok_visa"
      When the declined payment of order "o1" is saved late
      Then the payment of order "o1" is "Captured" for 4500 "USD"
