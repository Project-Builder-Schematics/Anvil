# Charging a payment

When an order is placed, the shop asks the payment side to charge it. The payment side takes the money once per order, and it stays safe when a request is repeated or the payment provider goes quiet.

## What a charge needs

A charge carries the order, an amount, a currency and a token for the customer's payment method. The amount is a whole number of minor units greater than zero. Zero, a negative amount or a fractional one is refused and nothing is stored (PA-1, PA-6). The token is opaque. The payment side never receives card data (PA-5). The currency is taken as given, because ordering already guarantees it is valid (PA-11).

The amount is checked before anything else, so an invalid amount is refused even for an order that has already been charged (PA-10).

## Once per order

An order has at most one successful charge. Charging an order that already has one returns that charge and takes nothing more, whatever amount or token the new request carries (PA-2). Only a captured or refunded payment counts as that charge. A failed one does not, so the customer can retry and the new charge replaces the failed payment (PA-7).

## A decline

When the payment provider declines, the payment is kept as failed and the charge is refused as declined (PA-3).

## When the provider says nothing

The shop records the payment as pending before it asks the provider, and updates it from the answer (PA-12). If the provider gives no answer, the payment stays pending and the error goes back to the caller. Nobody guesses whether the money was taken (PA-12).

A pending payment does not count as a successful charge. Charging the order again resolves that same payment using the request stored with it, and the amount and token of the retry are not used (PA-13). The charge carries a reference that is the payment's own identity, and the provider remembers the first outcome for that reference. If the first request did reach the provider, the retry gets the same outcome and the money is taken once (PA-14). A failed payment is replaced by a new payment with a new reference, which is why a retry after a decline does charge again (PA-14, PA-7).

Two charges for the same order that run at the same moment share the pending payment, so the money is also taken once (PA-14). A late save of a payment that has since been replaced is ignored, so it never overwrites the newer one (PA-15).

[Placing an order](02-placing-an-order.md) shows how these outcomes drive the order.
