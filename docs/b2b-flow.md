# B2B flow: from supplier pickup to profit

One page. Backend details and the endpoint table are in `apps/backend/README.md`. All prices, tolerances and terms are placeholders until real quotes and contracts exist.

## The path of one shipment

```
contract -> plan pickup -> picked_up -> pickup slip -> delivered -> factory slip
                                                                       |
                                          within tolerance ------------+------------ over tolerance
                                          payable = pickup weight                      flagged, admins notified
                                          supplier payment created                     admin decides the weight
                                                                                       supplier payment created
                                                                       |
                              sell to a factory (order + invoice) -> profit report
```

1. **Contract.** An admin records what the supplier hands over: material, tolerance %, expected kg a month, pickup schedule, payment terms in days and optionally a fixed buy price.
   One active contract per supplier and material.
2. **Pickup.** Admin or employee plans the pickup. The shipment moves `scheduled -> picked_up`.
3. **Pickup slip.** The signed weigh slip from the supplier's scale is uploaded (photo or PDF) with the weight and who signed. The shipment becomes `weighed_at_pickup`; then `delivered` when it reaches the factory.
4. **Factory slip.** The factory's signed slip is uploaded. The shipment becomes `weighed_at_factory` and the tolerance check runs.
5. **Tolerance.** `difference = factory weight - pickup weight`. If it is within the contract's tolerance (exactly on the limit is within), the payable weight is the pickup weight.
   If not, the shipment is flagged, admins get a notification and nobody can pay until an admin chooses the payable weight (pickup, factory or a number between) and writes a reason.
   Example: pickup 5000 kg, factory 4950 kg, tolerance 2 %: difference -50 kg (-1 %), within.
6. **Supplier payment.** Created by itself once the payable weight is known. Amount = payable kg x price per kg, rounded half up to 2 decimals. The price is frozen at that moment
   (the contract's own price, else the buy price in force on the pickup date). Due date = pickup date + payment terms. An admin marks it paid once, with method and reference. Overdue is worked out from the date, not stored.
7. **Sale.** An admin sells the shipment to a factory: a delivered order with one line (factory slip weight x sell price in force on the delivery date; a factory's own price comes first) and its invoice.
   A shipment is sold once.
8. **Profit.** `profit = invoice total - supplier payment amount - transport cost`. Shipments that are not sold or have no supplier cost are listed as incomplete and not counted.
   Example: 5000 kg bought at 6.00 = 30000.00; 4950 kg sold at 7.50 = 37125.00; transport 600.00; profit 6525.00 (margin 17.58 %).

## What can never change

Price history, signed slips, the supplier payment amounts and a decided payable weight are protected by the database itself (triggers), not only by the API. A correction is a new price row or an admin decision, never an edit.

## Who can do what

| Role | Can |
| --- | --- |
| admin | everything above, including prices, contracts, payable decisions, payments, sales and the profit report |
| employee | plan pickups, move shipments, upload slips, for shipments they created |
| driver | move shipments and upload slips, for shipments assigned to them |
| anyone else | nothing in this flow |

## Known gaps

- A wrong slip cannot be replaced yet. The design is a second row with a reason (a version column); until then a mistake needs an admin decision on the payable weight.
- No mobile or dashboard screens yet; the flow is API only.
- The seeded contract, supplier and prices are examples ("Defacto (placeholder)").
