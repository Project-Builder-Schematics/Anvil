# Refunding a payment

A payment can be given back only when it was captured (PA-4). Pending, failed and already refunded payments are refused, and so is an order that has no payment at all (PA-4, PA-8).

A refund marks the payment as refunded and nothing else. The payment provider has no refund operation in the shop yet, so the money does not move (PA-9). A refunded payment still counts as the order's charge, so charging the order again returns it ([Charging a payment](06-charging-a-payment.md), PA-2, PA-7).
