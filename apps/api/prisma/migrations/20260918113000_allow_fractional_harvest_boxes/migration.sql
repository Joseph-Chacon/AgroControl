-- Una caja equivale a 18 kg; se conservan seis decimales para registrar cosechas parciales.
ALTER TABLE "harvest_items"
  ALTER COLUMN "boxes" TYPE DECIMAL(18,6)
  USING "boxes"::DECIMAL(18,6);
