import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

type Product = { id: string; name: string; baseUnit: string; packageQuantity: string; minStock: string; isActive: boolean };
type Supplier = { id: string; name: string; phone?: string; email?: string };
type Customer = { id: string; name: string };
type Crop = { id: string; name: string; isActive: boolean };
type Lot = { id: string; name: string; crops: Crop[] };
type Farm = { id: string; name: string; lots: Lot[] };
@Component({
  selector: 'ac-catalog-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `<section class="workspace">
    <h2>Administración de catálogos</h2>
    <p>Editar o desactivar conserva el historial; no elimina datos.</p>
    <h3>Productos</h3>
    <table>
      <tbody>
        @for (p of products; track p.id) {
          <tr>
            <td>{{ p.name }} · {{ p.packageQuantity }} {{ unitLabel(p.baseUnit) }} por unidad · mínimo {{ p.minStock }}</td>
            <td>
              <div class="catalog-actions">
                <button class="catalog-button" (click)="editProduct(p)">Editar</button>
                <button class="catalog-button catalog-button-danger" (click)="deactivate('products', p.id)">Desactivar</button>
              </div>
            </td>
          </tr>
        }
      </tbody>
    </table>
    <h3>Proveedores</h3>
    <table>
      <tbody>
        @for (s of suppliers; track s.id) {
          <tr>
            <td>{{ s.name }}</td>
            <td>
              <div class="catalog-actions">
                <button class="catalog-button" (click)="editSupplier(s)">Editar</button>
                <button class="catalog-button catalog-button-danger" (click)="deactivate('suppliers', s.id)">Desactivar</button>
              </div>
            </td>
          </tr>
        }
      </tbody>
    </table>
    <h3>Clientes</h3>
    <table>
      <tbody>
        @for (c of customers; track c.id) {
          <tr>
            <td>{{ c.name }}</td>
            <td>
              <div class="catalog-actions">
                <button class="catalog-button" (click)="editCustomer(c)">Editar</button>
                <button class="catalog-button catalog-button-danger" (click)="deactivate('finance/customers', c.id)">Desactivar</button>
              </div>
            </td>
          </tr>
        }
      </tbody>
    </table>
    <h3>Fincas, lotes y cultivos</h3>
    @for (f of farms; track f.id) {
      <article>
        <div class="catalog-record">
          <strong>{{ f.name }}</strong>
          <div class="catalog-actions">
            <button class="catalog-button" (click)="editName('agriculture/farms', f)">Editar</button>
            <button class="catalog-button catalog-button-danger" (click)="deactivate('agriculture/farms', f.id)">Desactivar</button>
          </div>
        </div>
        @for (l of f.lots; track l.id) {
          <div class="catalog-record catalog-record-indent">
            <span>{{ l.name }}</span>
            <div class="catalog-actions">
              <button class="catalog-button" (click)="editName('agriculture/lots', l)">Editar</button>
              <button class="catalog-button catalog-button-danger" (click)="deactivate('agriculture/lots', l.id)">Desactivar</button>
            </div>
          </div>
          @for (c of l.crops; track c.id) {
            <div class="catalog-record catalog-record-indent crop-record">
              <span>{{ c.name }}</span>
              <div class="catalog-actions">
                <button class="catalog-button" (click)="editName('agriculture/crops', c)">Editar</button>
                @if (c.isActive) {
                  <button class="catalog-button catalog-button-danger" (click)="closeCrop(c.id)">Finalizar</button>
                }
              </div>
            </div>
          }
        }
      </article>
    }
    @if (editingProduct) {
      <div class="modal-backdrop" role="presentation" (click)="closeProductEditor()">
        <section class="modal-card product-editor" role="dialog" aria-modal="true" aria-label="Editar producto" (click)="$event.stopPropagation()">
          <header class="modal-header">
            <div><p class="eyebrow">PRODUCTO</p><h3>Editar producto</h3></div>
            <button type="button" class="modal-close" (click)="closeProductEditor()" aria-label="Cerrar">×</button>
          </header>
          <form (ngSubmit)="saveProduct()">
            <label>
              Nombre
              <input name="productName" [(ngModel)]="productForm.name" required minlength="2" />
            </label>
            <label>
              Unidad base
              <select name="productBaseUnit" [(ngModel)]="productForm.baseUnit">
                <option value="ML">mL</option>
                <option value="G">g</option>
                <option value="UND">Unidad</option>
              </select>
            </label>
            <label>
              Contenido por unidad ({{ unitLabel(productForm.baseUnit) }})
              <input name="productPackageQuantity" [(ngModel)]="productForm.packageQuantity" type="number" min="0.0001" step="0.0001" required />
            </label>
            <label>
              Existencia mínima ({{ unitLabel(productForm.baseUnit) }})
              <input name="productMinStock" [(ngModel)]="productForm.minStock" type="number" min="0" step="0.0001" />
            </label>
            <div class="modal-footer">
              <button type="button" class="secondary-button" (click)="closeProductEditor()">Cancelar</button>
              <button [disabled]="savingProduct">{{ savingProduct ? 'Guardando...' : 'Guardar cambios' }}</button>
            </div>
          </form>
        </section>
      </div>
    }
  </section>`,
  styles: `
    .workspace {
      margin-top: 28px;
      padding: 24px;
      background: #fff;
      border-radius: 18px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    td {
      padding: 8px;
      border-bottom: 1px solid #e3ece4;
    }
    .catalog-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }
    .catalog-button {
      min-height: auto;
      margin: 0 !important;
      padding: 7px 12px !important;
      font-size: 0.84rem;
      line-height: 1.15;
    }
    .catalog-button-danger {
      background: #b84035 !important;
    }
    .catalog-record {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 6px 0;
    }
    .catalog-record-indent {
      padding-left: 10px;
    }
    .crop-record {
      padding-left: 22px;
    }
    article {
      margin: 12px 0;
      padding: 10px;
      border: 1px solid #e3ece4;
      border-radius: 8px;
    }
    .product-editor form {
      display: grid;
      gap: 14px;
    }
    .product-editor label {
      display: grid;
      gap: 6px;
      color: #31533b;
      font-weight: 600;
    }
    .product-editor input,
    .product-editor select {
      padding: 10px;
      border: 1px solid #bed1c1;
      border-radius: 8px;
      font: inherit;
    }
    @media (max-width: 700px) {
      .catalog-record {
        align-items: flex-start;
        flex-direction: column;
      }
      .catalog-actions {
        justify-content: flex-start;
      }
    }
  `,
})
export class CatalogPanelComponent {
  products: Product[] = [];
  suppliers: Supplier[] = [];
  customers: Customer[] = [];
  farms: Farm[] = [];
  editingProduct?: Product;
  productForm = { name: '', baseUnit: 'ML', packageQuantity: 1, minStock: 0 };
  savingProduct = false;
  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
  ) {
    this.load();
  }
  load() {
    this.http.get<Product[]>('http://localhost:3000/api/v1/products').subscribe((x) => (this.products = x));
    this.http.get<Supplier[]>('http://localhost:3000/api/v1/suppliers').subscribe((x) => (this.suppliers = x));
    this.http.get<Customer[]>('http://localhost:3000/api/v1/finance/customers').subscribe((x) => (this.customers = x));
    this.http.get<Farm[]>('http://localhost:3000/api/v1/agriculture/farms').subscribe((x) => {
      this.farms = x;
      this.cdr.detectChanges();
    });
  }
  deactivate(path: string, id: string) {
    if (!window.confirm('¿Desactivar este registro?')) return;
    this.http.patch(`http://localhost:3000/api/v1/${path}/${id}/deactivate`, {}).subscribe(() => this.load());
  }
  editName(path: string, item: { id: string; name: string }) {
    const name = window.prompt('Nuevo nombre:', item.name);
    if (!name || name.trim().length < 2) return;
    this.http.patch(`http://localhost:3000/api/v1/${path}/${item.id}`, { name }).subscribe(() => this.load());
  }
  editProduct(p: Product) {
    this.editingProduct = p;
    this.productForm = {
      name: p.name,
      baseUnit: p.baseUnit,
      packageQuantity: Number(p.packageQuantity),
      minStock: Number(p.minStock),
    };
  }
  closeProductEditor() {
    this.editingProduct = undefined;
    this.savingProduct = false;
  }
  saveProduct() {
    if (!this.editingProduct || !this.productForm.name.trim() || this.productForm.packageQuantity <= 0 || this.productForm.minStock < 0) return;
    this.savingProduct = true;
    this.http
      .patch(`http://localhost:3000/api/v1/products/${this.editingProduct.id}`, {
        name: this.productForm.name,
        baseUnit: this.productForm.baseUnit,
        packageQuantity: this.productForm.packageQuantity,
        minStock: this.productForm.minStock,
      })
      .subscribe({
        next: () => {
          this.closeProductEditor();
          this.load();
        },
        error: (error) => {
          this.savingProduct = false;
          window.alert(error.error?.message ?? 'No fue posible guardar los cambios del producto.');
        },
      });
  }
  unitLabel(baseUnit: string) {
    return baseUnit === 'ML' ? 'mL' : baseUnit === 'G' ? 'g' : 'unidades';
  }
  editSupplier(s: Supplier) {
    const name = window.prompt('Nombre:', s.name);
    if (!name) return;
    this.http
      .patch(`http://localhost:3000/api/v1/suppliers/${s.id}`, { name, phone: s.phone || '', email: s.email || undefined })
      .subscribe(() => this.load());
  }
  editCustomer(c: Customer) {
    this.editName('finance/customers', c);
  }
  closeCrop(id: string) {
    if (!window.confirm('¿Finalizar este ciclo hoy?')) return;
    this.http
      .patch(`http://localhost:3000/api/v1/agriculture/crops/${id}/remove`, { removedAt: new Date().toISOString() })
      .subscribe(() => this.load());
  }
}
