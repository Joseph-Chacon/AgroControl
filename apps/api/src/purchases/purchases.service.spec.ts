import { Prisma } from '@prisma/client';
import { PurchasesService } from './purchases.service';

describe('PurchasesService', () => {
  it('calcula la cantidad de inventario desde las unidades compradas y el contenido fijo del producto', async () => {
    const purchaseItemCreate = jest.fn(({ data }) => Promise.resolve(data));
    const purchaseFindUnique = jest.fn().mockResolvedValue({ id: 'purchase-id' });
    const tx = {
      supplier: { findUnique: jest.fn().mockResolvedValue({ id: 'supplier-id' }) },
      purchase: { create: jest.fn().mockResolvedValue({ id: 'purchase-id' }), findUniqueOrThrow: purchaseFindUnique },
      product: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'product-id',
          packageQuantity: new Prisma.Decimal(1000),
          inventory: { quantity: new Prisma.Decimal(0), averageCost: new Prisma.Decimal(0) },
        }),
      },
      purchaseItem: { create: purchaseItemCreate },
      inventoryItem: { update: jest.fn() },
      inventoryMovement: { create: jest.fn() },
    };
    const prisma = { $transaction: (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx) } as any;
    const sequence = { next: jest.fn().mockResolvedValue('CMP-000001') } as any;

    await new PurchasesService(prisma, sequence).create({
      supplierId: 'supplier-id',
      items: [{ productId: 'product-id', packageUnits: 3, unitPrice: 8500 }],
    });

    expect(purchaseItemCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          packageUnits: 3,
          packageQuantity: new Prisma.Decimal(1000),
          quantity: new Prisma.Decimal(3000),
          totalCost: new Prisma.Decimal(25500),
        }),
      }),
    );
  });
});
