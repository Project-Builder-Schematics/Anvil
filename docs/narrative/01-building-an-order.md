# Building an order

A customer starts by creating an order. A new order is a draft with no lines (OR-1). It stays a draft while the customer shapes it, and the draft is the only state in which its lines can change (OR-4). Any other order refuses the change.

## Adding a line

Each line holds one product and a quantity. The quantity is a whole number from 1 to 99 (OR-2). Adding a product the order already holds does not create a second line. The quantity joins the existing line, and the new total has to stay within the same limit (OR-3).

The shop asks the catalog for the product's price when the line is added and keeps it on the line. A price change in the catalog later does not touch lines that already exist. A product the catalog does not know is refused (OR-5).

All lines of an order share one currency, so a line priced in another currency is refused (OR-7).

## Looking at an order

The customer can read an order back at any time: its state and its lines, each with the price it froze (OR-5). A new order read back shows what it started with (OR-1).

## When something is wrong

Every command that names an order the shop does not have is refused (OR-9). When a request breaks more than one rule, the customer hears about the first problem in a fixed order. For adding a line, a missing order comes first, then a quantity out of range, then an unknown product, then an order that is no longer a draft, then a total out of range, and the currency last (OR-11). The order is checked before anything else, so a bad quantity on an order that does not exist reports the missing order.

An order that is ready moves on to [placing](02-placing-an-order.md). One that is no longer wanted can be [cancelled](03-cancelling-an-order.md).
