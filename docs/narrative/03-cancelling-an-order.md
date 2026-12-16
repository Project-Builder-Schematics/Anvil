# Cancelling an order

A customer can withdraw an order while it is still a draft, and the order becomes cancelled for good (OR-8). The shop announces the cancellation (OR-15).

Every other state refuses. A placed order may hold reserved stock and a payment whose outcome is unknown, and cancelling it would leave those behind (OR-19). The same goes for a request that arrives while the order is being placed: it finds the order placed and is refused. The customer finishes the order by [placing it again](02-placing-an-order.md). Paid and cancelled orders are refused too (OR-8). Cancelling a placed order together with a refund is outside what the shop does today (OR-19).

As with every command that names an order, one the shop does not have is refused, and that check comes before the others (OR-9, OR-11). A refused cancellation announces nothing (OR-15).
