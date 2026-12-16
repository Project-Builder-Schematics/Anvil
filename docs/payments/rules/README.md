# Payments — rules

This file is generated from the `.feature` files in this folder and must not be edited by hand. Run `docs-rules-index` to write it again.

| ID | Rule | Source | Features |
| --- | --- | --- | --- |
| PA-1 | The amount is greater than 0 | decided | [charge-payment.feature](charge-payment.feature) |
| PA-2 | There is one successful charge per order | decided | [charge-payment.feature](charge-payment.feature) |
| PA-3 | A gateway decline leaves the payment Failed | decided | [charge-payment.feature](charge-payment.feature) |
| PA-4 | Only a Captured payment can be refunded | decided | [refund-payment.feature](refund-payment.feature) |
| PA-5 | A charge takes an opaque token and never card data | decided | [charge-payment.feature](charge-payment.feature) |
| PA-6 | The amount is an integer | decided | [charge-payment.feature](charge-payment.feature) |
| PA-7 | A failed payment does not count as the order's charge | decided | [charge-payment.feature](charge-payment.feature) |
| PA-8 | An order with no payment cannot be refunded | decided | [refund-payment.feature](refund-payment.feature) |
| PA-9 | A refund changes the payment only | decided | [refund-payment.feature](refund-payment.feature) |
| PA-10 | INVALID_AMOUNT wins over an existing charge | decided | [charge-payment.feature](charge-payment.feature) |
| PA-11 | The currency is carried as given | decided | [charge-payment.feature](charge-payment.feature) |
| PA-12 | A charge is stored Pending before the gateway is called | decided | [charge-payment.feature](charge-payment.feature) |
| PA-13 | A Pending payment is resolved by charging the order again | decided | [charge-payment.feature](charge-payment.feature) |
| PA-14 | The idempotency key is the id of the payment | decided | [charge-payment.feature](charge-payment.feature) |
| PA-15 | A payment is saved only over the payment it came from | decided | [charge-payment.feature](charge-payment.feature) |
