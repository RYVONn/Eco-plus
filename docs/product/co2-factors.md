# CO2 factors: what is still missing

`GET /me/impact` and the business PDF statement estimate CO2 as **weight x factor**. A factor is only used when it has a cited source (`material_types.co2_kg_per_kg` plus `co2Source`). Without a source the number is left out and the material shows weight only. Every CO2 figure is labelled an estimate.

No factor below has a source yet, so today the app reports weight only. Each needs a number, and a citation I can print (publication, year, table or page). Set them with `PATCH /materials/:id` (admin) using `co2KgPerKg` and `co2Source`; the API refuses a factor without a source.

| Material (seeded) | Factor kg CO2 per kg | Source | Status |
| --- | --- | --- | --- |
| PET plastic | | | needs a cited source |
| HDPE plastic | | | needs a cited source |
| Cardboard | | | needs a cited source |
| Paper | | | needs a cited source |
| Glass | | | needs a cited source |
| Aluminium | | | needs a cited source |
| Steel | | | needs a cited source |

Questions to settle with the source:
- Is the factor "avoided emissions by recycling instead of producing virgin material" or something else? The statement says "CO2 estimate", so the wording must match.
- Which region or year does it cover? Egypt-specific data is better than a global average, if it exists.
- Any material added later (admin can add materials) starts with no factor.

Known inconsistency: `GET /admin/stats/recycled` still uses a fixed placeholder of 1.5 kg CO2 per kg for every material, with no source. It was left as is to keep this change small. It should switch to the per-material factors above or drop the CO2 number.
