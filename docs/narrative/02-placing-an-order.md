# Placing an order

Placing is the step where an order turns into a sale. It runs as one request that reserves the stock, takes the payment, and then marks the order paid. If something fails halfway, the shop either puts everything back or, when it cannot know what happened, leaves things as they are so the customer can try again.

## The happy path

Only a draft can be placed, and it needs at least one line (OR-6, OR-10). The customer sends the order together with a token that stands for their payment method. The shop never sees card details and hands the token on untouched (OR-16).

While the request runs the order is in the placed state. The shop then does four things in order (OR-12):

1. It reserves the stock for every line ([Reserving stock](04-reserving-stock.md)).
2. It charges the order total, the sum of quantity times frozen price, in the order's currency ([Charging a payment](06-charging-a-payment.md)).
3. It commits the reservation, which removes the units from the shelf for good (IN-4).
4. It marks the order paid and announces that it was paid (OR-12, OR-15).

A refused request announces nothing (OR-15). As in the other flows, a missing order is refused first, and when several refusals hold the first of a fixed list wins (OR-9, OR-11).

## When the stock falls short

If the stock cannot cover the order, nothing stays reserved and the order goes back to draft (OR-13). The customer can fix the order and place it again. A product the shop holds no stock record for gets the same treatment, because nothing could be reserved (OR-18, IN-5).

## When the payment is declined

If the payment provider declines, the shop gives the reserved stock back and returns the order to draft (OR-14). The customer can place it again with another payment method.

One refusal behaves the same way even though it is not a decline. An order whose total is zero cannot be charged, and since that leaves nothing charged and nothing stored, the shop treats it as a decline (OR-21, PA-1, PA-6).

## When the outcome is unknown

Sometimes the payment provider gives no answer. The money may or may not have been taken, so the shop does not compensate: the order stays placed, its stock stays reserved, and the customer gets an error (OR-17). Placing the same order again picks the flow up where it stopped. The stock is already held for that order, the pending payment is resolved instead of started over, and the money is taken once (OR-17, IN-2, PA-13).

This is the only case in which a placed order can be placed again. Everywhere else a non-draft order refuses to be placed (OR-10, OR-17).

The same logic applies once the money is captured. The shop does not undo a captured charge. If committing the stock fails, or saving the paid order fails, or announcing the sale fails, the error reaches the customer and the order stays as it was. Placing it again finishes the work (OR-20, OR-17). A lost announcement is not replayed (OR-20, OR-15).

A placed order cannot be [cancelled](03-cancelling-an-order.md) (OR-19).
