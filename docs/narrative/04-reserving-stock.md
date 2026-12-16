# Reserving stock

The shop keeps a count of each product on the shelf and a count of how much of it is promised to orders. What remains for new orders is the shelf count minus the promised count (IN-1).

## Holding stock for an order

When an order is placed, the shop reserves the stock for all its lines at once. Either every line can be covered and everything is held, or one line falls short and nothing is held (IN-1). A product the shop keeps no record of is refused. When both problems occur in one request, the missing record is the one reported (IN-5, IN-10).

An order has one reservation. Reserving again for the same order returns the reservation already held and reserves nothing more, whatever lines the new request carries (IN-2). This is what lets a customer retry a placement that stopped halfway ([Placing an order](02-placing-an-order.md)).

## Giving it back or using it up

If the order does not go through, the shop releases the reservation and the units become available again (IN-3). When the order is paid, the shop commits the reservation: the units leave the shelf count and the promised count together (IN-4).

Only a held reservation can be released or committed (IN-9). Asking for either on a reservation that is unknown, already released or already committed changes nothing and is not an error. This lets the shop repeat a step safely. Once a reservation is released it no longer counts as the order's reservation, so reserving for that order again creates a new one (IN-8).
