# Ordering — rules

This file is generated from the `.feature` files in this folder and must not be edited by hand. Run `docs-rules-index` to write it again.

| ID | Rule | Source | Features |
| --- | --- | --- | --- |
| OR-1 | An order starts as Draft with no lines | decided | [create-order.feature](create-order.feature), [get-order.feature](get-order.feature) |
| OR-2 | Quantity is an integer from 1 to 99 inclusive | decided | [add-order-line.feature](add-order-line.feature) |
| OR-3 | Adding a product already in the order adds to that line | decided | [add-order-line.feature](add-order-line.feature) |
| OR-4 | Only a Draft order may change its lines | decided | [add-order-line.feature](add-order-line.feature) |
| OR-5 | The unit price is frozen when the line is added | decided | [add-order-line.feature](add-order-line.feature), [get-order.feature](get-order.feature) |
| OR-6 | Placing requires at least one line | decided | [place-order.feature](place-order.feature) |
| OR-7 | Every line of an order uses the same currency | decided | [add-order-line.feature](add-order-line.feature) |
| OR-8 | An order may be cancelled from Draft | decided | [cancel-order.feature](cancel-order.feature) |
| OR-9 | A command that names an order that does not exist is refused | decided | [add-order-line.feature](add-order-line.feature), [cancel-order.feature](cancel-order.feature), [get-order.feature](get-order.feature), [place-order.feature](place-order.feature) |
| OR-10 | Only a Draft order may be placed | decided | [place-order.feature](place-order.feature) |
| OR-11 | When several refusals hold, the first of the list wins | decided | [add-order-line.feature](add-order-line.feature), [place-order.feature](place-order.feature) |
| OR-12 | Placing reserves the stock, charges the total, commits the stock and pays the order | decided | [place-order.feature](place-order.feature) |
| OR-13 | When the stock cannot cover the order, the order goes back to Draft | decided | [place-order.feature](place-order.feature) |
| OR-14 | When the payment is declined, the stock is released and the order goes back to Draft | decided | [place-order.feature](place-order.feature) |
| OR-15 | Ordering publishes OrderPaid and OrderCancelled | decided | [cancel-order.feature](cancel-order.feature), [place-order.feature](place-order.feature) |
| OR-16 | PlaceOrder takes an opaque payment method token | decided | [place-order.feature](place-order.feature) |
| OR-17 | An unknown charge outcome is not compensated and placing a Placed order retries it | decided | [place-order.feature](place-order.feature) |
| OR-18 | A product the stock does not hold is treated as a stock that cannot cover it | decided | [place-order.feature](place-order.feature) |
| OR-19 | A Placed order is not cancellable | decided | [cancel-order.feature](cancel-order.feature) |
| OR-20 | Nothing is compensated once the charge is captured | decided | [place-order.feature](place-order.feature) |
| OR-21 | A refusal that leaves nothing charged is treated as a decline | decided | [place-order.feature](place-order.feature) |
