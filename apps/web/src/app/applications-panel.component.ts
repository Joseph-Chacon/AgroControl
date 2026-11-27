import { CommonModule } from '@angular/common';
import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SUPPRESS_ERROR_ALERT } from './app.config';
type Crop = { lotId: string; cropId: string; label: string };
type Inv = { productId: string; quantity: string; averageCost: string; product: { name: string; baseUnit: string; isActive: boolean } };
type Line = { productId: string; name: string; quantity: number; cost: number };
type InventoryShortage = { productName: string; availableQuantity: string; requestedQuantity: string; baseUnit: string };
type App = {
  id: string;
  code: string;
  appliedAt: string;
  totalCost: string;
  notes?: string;
  lot: { name: string; farm: { name: string } };
  crop?: { name: string };
  items: { product: { name: string; baseUnit: string }; quantity: string; totalCost: string }[];
};
@Component({
  selector: 'ac-applications-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `<section class="workspace">
    <h2>Aplicaciones</h2>
    <form (ngSubmit)="add()">
      <select name="crop" [(ngModel)]="cropId">
        <option value="" disabled>Finca · lote · cultivo</option>
        @for (c of crops; track c.cropId) {
          <option [value]="c.cropId">{{ c.label }}</option>
        }</select
      ><input name="date" [(ngModel)]="appliedAt" type="date" /><select name="product" [(ngModel)]="productId">
        <option value="" disabled>Producto</option>
        @for (p of inventory; track p.productId) {
          <option [value]="p.productId">{{ p.product.name }}</option>
        }</select
      ><input name="qty" [(ngModel)]="quantity" type="number" placeholder="Cantidad" /><button>Agregar producto</button>
    </form>
    @if (addProductError) {
      <p class="status" role="alert">{{ addProductError }}</p>
    }
    <table>
      <tbody>
        @for (l of lines; track l.productId) {
          <tr>
            <td>{{ l.name }}</td>
            <td>{{ l.quantity }}</td>
            <td>₡{{ l.cost }}</td>
            <td><button type="button" (click)="remove(l.productId)">Quitar</button></td>
          </tr>
        }
      </tbody>
    </table>
    <input name="notes" [(ngModel)]="notes" placeholder="Observación" /><button [disabled]="!lines.length" (click)="save()">
      Guardar aplicación
    </button>
    <h3>Registradas</h3>
    <table>
      <thead>
        <tr>
          <th>Código</th>
          <th>Fecha</th>
          <th>Costo</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        @for (a of applications; track a.id) {
          <tr>
            <td>{{ a.code }}</td>
            <td>{{ a.appliedAt | slice: 0 : 10 }}</td>
            <td>₡{{ a.totalCost }}</td>
            <td>
              <button type="button" (click)="detail = a">Detalle</button><button type="button" (click)="voidApplication(a)">Anular</button>
            </td>
          </tr>
        }
      </tbody>
    </table>
    @if (detail) {
      <div class="modal-backdrop" role="presentation">
        <section class="modal-card" role="dialog" aria-modal="true" aria-label="Detalle de aplicación">
          <header class="modal-header">
            <div>
              <p class="eyebrow">APLICACIÓN</p>
              <h3>Detalle de aplicación</h3>
            </div>
            <button type="button" class="modal-close" (click)="detail = undefined" aria-label="Cerrar">×</button>
          </header>
          <h3>{{ detail.code }}</h3>
          <p>
            <strong>Finca:</strong> {{ detail.lot.farm.name }} · <strong>Lote:</strong> {{ detail.lot.name }} · <strong>Cultivo:</strong>
            {{ detail.crop?.name || 'No especificado' }}
          </p>
          @for (i of detail.items; track i.product.name) {
            <p>
              {{ i.product.name }} · {{ i.quantity }}
              {{ i.product.baseUnit === 'ML' ? 'mL' : i.product.baseUnit === 'G' ? 'g' : 'unidades' }} · ₡{{ i.totalCost }}
            </p>
          }
          @if (detail.notes) {
            <p><strong>Observación:</strong> {{ detail.notes }}</p>
          }
          <div class="modal-footer"><button type="button" (click)="detail = undefined">Cerrar</button></div>
        </section>
      </div>
    }
    @if (inventoryShortage) {
      <div class="modal-backdrop" role="presentation">
        <section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="inventory-shortage-title">
          <header class="modal-header">
            <div>
              <p class="eyebrow">INVENTARIO INSUFICIENTE</p>
              <h3 id="inventory-shortage-title">No se pudo guardar la aplicación</h3>
            </div>
            <button type="button" class="modal-close" (click)="inventoryShortage = undefined" aria-label="Cerrar">×</button>
          </header>
          <p class="modal-description">Ajuste la cantidad aplicada o registre existencias antes de volver a guardar.</p>
          <table>
            <thead><tr><th>Producto</th><th>Solicitado</th><th>Existencia actual</th></tr></thead>
            <tbody><tr>
              <td>{{ inventoryShortage.productName }}</td>
              <td>{{ inventoryShortage.requestedQuantity }} {{ unitLabel(inventoryShortage.baseUnit) }}</td>
              <td>{{ inventoryShortage.availableQuantity }} {{ unitLabel(inventoryShortage.baseUnit) }}</td>
            </tr></tbody>
          </table>
          <div class="modal-footer"><button type="button" (click)="inventoryShortage = undefined">Entendido</button></div>
        </section>
      </div>
    }
  </section>`,
})
export class ApplicationsPanelComponent {
  crops: Crop[] = [];
  inventory: Inv[] = [];
  applications: App[] = [];
  lines: Line[] = [];
  cropId = '';
  productId = '';
  quantity: number | null = null;
  appliedAt = new Date().toISOString().slice(0, 10);
  notes = '';
  detail?: App;
  inventoryShortage?: InventoryShortage;
  addProductError = '';
  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
  ) {
    this.http
      .get<
        { name: string; lots: { id: string; name: string; crops: { id: string; name: string; isActive: boolean }[] }[] }[]
      >('/api/v1/agriculture/farms')
      .subscribe((x) => {
        this.crops = x.flatMap((f) =>
          f.lots.flatMap((l) =>
            l.crops.filter((c) => c.isActive).map((c) => ({ lotId: l.id, cropId: c.id, label: `${f.name} · ${l.name} · ${c.name}` })),
          ),
        );
        this.cdr.detectChanges();
      });
    this.loadInventory();
    this.load();
  }
  add() {
    const product = this.inventory.find((x) => x.productId === this.productId);
    this.addProductError = '';
    if (!product || !this.quantity || this.quantity <= 0) return;
    if (this.lines.some((x) => x.productId === product.productId)) {
      this.addProductError = `${product.product.name} ya fue agregado a esta aplicación.`;
      return;
    }
    if (Number(product.quantity) < this.quantity) {
      this.addProductError = `No se puede agregar ${product.product.name}: solicitó ${this.quantity} ${this.unitLabel(product.product.baseUnit)} y solo hay ${product.quantity} ${this.unitLabel(product.product.baseUnit)} disponibles.`;
      return;
    }
    this.lines = [
      ...this.lines,
      {
        productId: product.productId,
        name: product.product.name,
        quantity: this.quantity,
        cost: this.quantity * Number(product.averageCost),
      },
    ];
    this.quantity = null;
    this.productId = '';
  }
  loadInventory(page = 1, items: Inv[] = []) {
    this.http.get<Inv[]>(`/api/v1/inventory?page=${page}&limit=100`).subscribe((response) => {
      const allItems = [...items, ...response];
      if (response.length === 100) {
        this.loadInventory(page + 1, allItems);
        return;
      }
      this.inventory = allItems.filter((item) => item.product.isActive);
      this.cdr.detectChanges();
    });
  }
  remove(id: string) {
    this.lines = this.lines.filter((x) => x.productId !== id);
  }
  load() {
    this.http.get<App[]>('/api/v1/applications').subscribe((x) => {
      this.applications = x;
      this.cdr.detectChanges();
    });
  }
  save() {
    const crop = this.crops.find((x) => x.cropId === this.cropId);
    if (!crop) return;
    this.http
      .post('/api/v1/applications', {
        lotId: crop.lotId,
        cropId: crop.cropId,
        appliedAt: this.appliedAt,
        notes: this.notes,
        items: this.lines.map((x) => ({ productId: x.productId, quantity: x.quantity })),
      }, { context: new HttpContext().set(SUPPRESS_ERROR_ALERT, true) })
      .subscribe({
        next: () => {
          this.lines = [];
          this.notes = '';
          this.loadInventory();
          this.load();
        },
        error: (error: HttpErrorResponse) => {
          const shortage = error.error?.insufficientInventory as InventoryShortage | undefined;
          if (shortage) this.inventoryShortage = shortage;
        },
      });
  }
  unitLabel(unit: string) {
    return unit === 'ML' ? 'mL' : unit === 'G' ? 'g' : 'unidades';
  }
  voidApplication(application: App) {
    const reason = window.prompt('Motivo de anulación:');
    if (!reason || reason.length < 3) return;
    this.http.patch(`/api/v1/applications/${application.id}/void`, { reason }).subscribe(() => this.load());
  }
}
