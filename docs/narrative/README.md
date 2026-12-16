# Anvil: how it behaves

Anvil is a small shop. A customer builds an order from products, places it, and the shop holds the stock and takes the payment. These chapters tell how that works, one flow at a time, for a reader who does not know the project.

The chapters explain. The rules decide: each chapter cites the rules it relies on by ID, and the rules are in `docs/<context>/rules/`. When a chapter and a rule disagree, the rule wins.

1. [Building an order](01-building-an-order.md): creating an order, adding lines, and what a line freezes.
2. [Placing an order](02-placing-an-order.md): reserving stock, charging, and what happens when either fails.
3. [Cancelling an order](03-cancelling-an-order.md): which orders can be withdrawn.
4. [Reserving stock](04-reserving-stock.md): how the shop holds, returns and uses up stock for an order.
5. [Keeping stock levels](05-keeping-stock-levels.md): how the shop's own count of a product is set and read.
6. [Charging a payment](06-charging-a-payment.md): taking the money once, including after a failure or a timeout.
7. [Refunding a payment](07-refunding-a-payment.md): when a payment can be given back.

`docs/narrative.lock.json` holds a hash of each paragraph that cites a rule and of the rules it cites. It is written by `docs-narrative-lock` after a chapter was reread; never edit it by hand.
