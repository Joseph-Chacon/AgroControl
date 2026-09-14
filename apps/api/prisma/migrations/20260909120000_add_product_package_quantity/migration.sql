-- Contenido fijo de cada presentación de producto y su instantánea en cada compra.
ALTER TABLE "products"
    ADD COLUMN "packageQuantity" DECIMAL(18,4) NOT NULL DEFAULT 1;

ALTER TABLE "purchase_items"
    ADD COLUMN "packageUnits" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "packageQuantity" DECIMAL(18,4) NOT NULL DEFAULT 1;

ALTER TABLE "products"
    ADD CONSTRAINT "products_packageQuantity_positive" CHECK ("packageQuantity" > 0);

ALTER TABLE "purchase_items"
    ADD CONSTRAINT "purchase_items_packageUnits_positive" CHECK ("packageUnits" > 0),
    ADD CONSTRAINT "purchase_items_packageQuantity_positive" CHECK ("packageQuantity" > 0);
