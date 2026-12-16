# Inventory — rules

This file is generated from the `.feature` files in this folder and must not be edited by hand. Run `docs-rules-index` to write it again.

| ID | Rule | Source | Features |
| --- | --- | --- | --- |
| IN-1 | A reservation is all-or-nothing | decided | [reserve-stock.feature](reserve-stock.feature) |
| IN-2 | There is one reservation per order | decided | [reserve-stock.feature](reserve-stock.feature) |
| IN-3 | Releasing a reservation returns its quantities | decided | [release-stock.feature](release-stock.feature) |
| IN-4 | Committing a reservation decrements onHand and reserved | decided | [commit-stock.feature](commit-stock.feature), [get-stock-level.feature](get-stock-level.feature) |
| IN-5 | A product with no stock record is refused | decided | [get-stock-level.feature](get-stock-level.feature), [reserve-stock.feature](reserve-stock.feature) |
| IN-6 | The stock level is an integer of 0 or more | decided | [set-stock-level.feature](set-stock-level.feature) |
| IN-7 | Setting the level of an unstocked product creates its record | decided | [set-stock-level.feature](set-stock-level.feature) |
| IN-8 | A released reservation no longer counts as the order's reservation | decided | [reserve-stock.feature](reserve-stock.feature) |
| IN-9 | Only a held reservation can be released or committed | decided | [commit-stock.feature](commit-stock.feature), [release-stock.feature](release-stock.feature) |
| IN-10 | PRODUCT_NOT_STOCKED wins over INSUFFICIENT_STOCK | decided | [reserve-stock.feature](reserve-stock.feature) |
| IN-11 | A level below the reserved count is refused | decided | [set-stock-level.feature](set-stock-level.feature) |
