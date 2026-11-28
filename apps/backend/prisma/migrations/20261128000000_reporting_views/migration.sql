-- CreateIndex
CREATE INDEX "weighing_records_weighedAt_idx" ON "weighing_records"("weighedAt");

-- Plain views (no refresh job): they read the live tables, and the index above keeps month ranges fast.
CREATE VIEW report_monthly_material_kg AS
SELECT date_trunc('month', w."weighedAt")::date AS month,
       w."materialTypeId" AS "materialTypeId",
       m.name AS material,
       count(*)::int AS weighings,
       sum(w."actualWeightKg") AS kg
FROM weighing_records w
JOIN material_types m ON m.id = w."materialTypeId"
WHERE w.accepted
GROUP BY 1, 2, 3;

CREATE VIEW report_monthly_weighing_outcomes AS
SELECT date_trunc('month', "weighedAt")::date AS month,
       count(*) FILTER (WHERE accepted)::int AS accepted,
       count(*) FILTER (WHERE NOT accepted)::int AS rejected
FROM weighing_records
GROUP BY 1;
