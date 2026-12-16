# Keeping stock levels

Someone who runs the shop sets how many units of a product are on the shelf, and can read the count back. This is how stock enters the shop before any order can reserve it ([Reserving stock](04-reserving-stock.md)).

A level is a whole number, zero or more (IN-6). Setting the level of a product the shop has never stocked creates its record, with nothing reserved (IN-7). Setting the level leaves the promised count as it is, and a level lower than what is already promised is refused (IN-6, IN-11). That way the units available to new orders never drop below zero.

Reading the level of a product with no record is refused (IN-5). The count reported is the shelf count and the promised count, and each moves with reservations as [Reserving stock](04-reserving-stock.md) describes (IN-4).
