import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

type Target = { cropId: string; label: string };
type Report = {
  crop: { name: string; lot: { name: string; farm: { name: string } } };
  productionBoxes: number;
  harvestValue: string;
  salesRevenue: string;
  realizedRevenue: string;
  incomeSource: string;
  applicationCost: string;
  expenseCost: string;
  transportCost: string;
  laborCost: string;
  totalCost: string;
  estimatedProfit: string;
  realizedProfit: string;
  estimatedProfitabilityPercent: string;
  realizedProfitabilityPercent: string;
};
type DetailedCostReport = {
  crop: { name: string; plantedAt: string; lot: { name: string; farm: { name: string } } };
  applications: {
    id: string;
    code: string;
    appliedAt: string;
    notes?: string;
    totalCost: string;
    items: { id: string; quantity: string; averageCost: string; totalCost: string; product: { name: string; baseUnit: string } }[];
  }[];
  expenses: { id: string; occurredAt: string; description: string; amount: string }[];
  labor: { id: string; workDate: string; startTime: string; endTime: string; hours: string; amount: string; activity?: string; worker: { firstName: string; lastName: string } }[];
  applicationTotal: string;
  expenseTotal: string;
  laborTotal: string;
  totalCost: string;
};

@Component({
  selector: 'ac-reports-panel',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: ` <section class="workspace">
    <h2>Reportes por ciclo de cultivo</h2>
    <form (ngSubmit)="loadReport()">
      <select name="crop" [(ngModel)]="cropId" required>
        <option value="" disabled>Seleccione finca · lote · cultivo</option>
        @for (target of targets; track target.cropId) {
          <option [value]="target.cropId">{{ target.label }}</option>
        }</select
      ><select name="reportType" [(ngModel)]="reportType" aria-label="Tipo de reporte">
        <option value="profitability">Reporte de rentabilidad</option>
        <option value="detailedCosts">Reporte detallado de costos</option>
      </select
      ><input name="startDate" [(ngModel)]="startDate" type="date" aria-label="Desde" /><input
        name="endDate"
        [(ngModel)]="endDate"
        type="date"
        aria-label="Hasta"
      /><button [disabled]="!cropId">Generar reporte</button>
    </form>
    @if (detailed) {
      <section class="detailed-report" id="detailed-cost-report">
        <header class="print-heading">
          <div><p class="eyebrow">REPORTE DETALLADO DE COSTOS</p><h3>{{ detailed.crop.lot.farm.name }} · {{ detailed.crop.lot.name }} · {{ detailed.crop.name }}</h3></div>
          <button type="button" class="no-print" [disabled]="isDownloading" (click)="downloadDetailedPdf()">
            {{ isDownloading ? 'Generando PDF…' : 'Descargar PDF' }}
          </button>
        </header>
        <p class="period">Período: {{ startDate || 'Inicio del ciclo' }} — {{ endDate || 'Actualidad' }}</p>
        <h4>Aplicaciones</h4>
        @if (detailed.applications.length) {
          @for (application of detailed.applications; track application.id) {
            <article class="application-block">
              <div class="application-title"><span><strong>{{ application.code }}</strong> · {{ application.appliedAt | slice: 0 : 10 }}</span><strong>₡{{ application.totalCost }}</strong></div>
              @if (application.notes) { <p class="notes">Detalle: {{ application.notes }}</p> }
              <table><colgroup><col class="product-column" /><col class="quantity-column" /><col class="unit-price-column" /><col class="line-total-column" /></colgroup><thead><tr><th>Producto aplicado</th><th>Cantidad</th><th>Precio unitario</th><th>Total línea</th></tr></thead><tbody>
                @for (item of application.items; track item.id) { <tr><td>{{ item.product.name }}</td><td>{{ item.quantity }} {{ unitLabel(item.product.baseUnit) }}</td><td>₡{{ item.averageCost }}</td><td>₡{{ item.totalCost }}</td></tr> }
              </tbody><tfoot><tr><th colspan="3">Total de aplicación</th><th>₡{{ application.totalCost }}</th></tr></tfoot></table>
            </article>
          }
        } @else { <p class="empty">No hay aplicaciones registradas en este período.</p> }
        <p class="section-total"><span>Total aplicaciones</span><strong>₡{{ detailed.applicationTotal }}</strong></p>
        <h4>Gastos directos</h4>
        @if (detailed.expenses.length) {
          <table><thead><tr><th>Fecha</th><th>Detalle</th><th>Monto</th></tr></thead><tbody>
            @for (expense of detailed.expenses; track expense.id) { <tr><td>{{ expense.occurredAt | slice: 0 : 10 }}</td><td>{{ expense.description }}</td><td>₡{{ expense.amount }}</td></tr> }
          </tbody><tfoot><tr><th colspan="2">Total gastos</th><th>₡{{ detailed.expenseTotal }}</th></tr></tfoot></table>
        } @else { <p class="empty">No hay gastos registrados en este período.</p> }
        <h4>Mano de obra</h4>
        @if (detailed.labor.length) {
          <table><thead><tr><th>Fecha</th><th>Trabajador</th><th>Actividad</th><th>Horas</th><th>Monto</th></tr></thead><tbody>
            @for (entry of detailed.labor; track entry.id) { <tr><td>{{ entry.workDate | slice: 0 : 10 }}</td><td>{{ entry.worker.firstName }} {{ entry.worker.lastName }}</td><td>{{ entry.activity || '—' }}</td><td>{{ entry.hours }}</td><td>₡{{ money(+entry.amount) }}</td></tr> }
          </tbody><tfoot><tr><th colspan="4">Total mano de obra</th><th>₡{{ detailed.laborTotal }}</th></tr></tfoot></table>
        } @else { <p class="empty">No hay jornadas registradas en este período.</p> }
        <p class="grand-total"><span>Total de costos del período</span><strong>₡{{ detailed.totalCost }}</strong></p>
      </section>
    }
    @if (report) {
      <div class="modal-backdrop" role="presentation">
        <section class="modal-card report-modal" role="dialog" aria-modal="true" aria-label="Reporte de ciclo">
          <header class="modal-header">
            <p class="eyebrow">REPORTE</p>
            <button type="button" class="modal-close" (click)="report = undefined" aria-label="Cerrar">×</button>
          </header>
          <div class="report-heading">
            <span>REPORTE DE CICLO</span>
            <h3>{{ report.crop.lot.farm.name }} · {{ report.crop.lot.name }} · {{ report.crop.name }}</h3>
          </div>
          <div class="report-section">
            <h4>Producción e ingresos</h4>
            <p>
              <span>Cajas producidas</span><strong>{{ report.productionBoxes }}</strong>
            </p>
            <p>
              <span>Valor de cosecha</span><strong>₡{{ report.harvestValue }}</strong>
            </p>
            <p>
              <span>Ventas registradas</span><strong>₡{{ report.salesRevenue }}</strong>
            </p>
            <p>
              <span>Ingreso realizado</span><strong>₡{{ report.realizedRevenue }}</strong>
            </p>
            <small>{{
              report.incomeSource === 'VENTAS_REGISTRADAS'
                ? 'Calculado con ventas registradas.'
                : 'Calculado con precios confirmados de cosecha.'
            }}</small>
          </div>
          <div class="report-section">
            <h4>Costos del ciclo</h4>
            <p>
              <span>Aplicaciones</span><strong>₡{{ report.applicationCost }}</strong>
            </p>
            <p>
              <span>Gastos</span><strong>₡{{ report.expenseCost }}</strong>
            </p>
            <p>
              <span>Transporte</span><strong>₡{{ report.transportCost }}</strong>
            </p>
            <p>
              <span>Mano de obra</span><strong>₡{{ report.laborCost }}</strong>
            </p>
            <p class="total">
              <span>Costo total</span><strong>₡{{ report.totalCost }}</strong>
            </p>
          </div>
          <div class="profit-grid">
            <div>
              <span>Ganancia estimada</span><strong>₡{{ report.estimatedProfit }}</strong
              ><small>{{ report.estimatedProfitabilityPercent }}% de rentabilidad</small>
            </div>
            <div>
              <span>Ganancia realizada</span><strong>₡{{ report.realizedProfit }}</strong
              ><small>{{ report.realizedProfitabilityPercent }}% de rentabilidad</small>
            </div>
          </div>
          <div class="modal-footer"><button type="button" (click)="report = undefined">Cerrar</button></div>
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
    .workspace form {
      display: grid;
      grid-template-columns: 2fr 1.4fr 1fr 1fr auto;
      gap: 10px;
    }
    .workspace input,
    .workspace select {
      padding: 10px;
      border: 1px solid #bed1c1;
      border-radius: 8px;
    }
    .report-heading span,
    .report-section h4 {
      color: #39704a;
      font-size: 0.8rem;
      font-weight: 800;
    }
    .report-section {
      margin-top: 20px;
    }
    .report-section p {
      display: flex;
      justify-content: space-between;
      gap: 20px;
    }
    .report-section p strong {
      white-space: nowrap;
    }
    .total {
      font-size: 1.05rem;
      font-weight: 700;
    }
    .profit-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 20px;
    }
    .profit-grid div {
      padding: 13px;
      border-radius: 12px;
      background: #eef7ef;
    }
    .profit-grid span,
    .profit-grid small {
      display: block;
      color: #39704a;
    }
    .profit-grid strong {
      display: block;
      margin: 5px 0;
      color: #153b24;
    }
    .detailed-report { margin-top: 26px; padding: 24px; border: 1px solid #dce8de; border-radius: 12px; }
    .print-heading, .application-title, .section-total, .grand-total { display: flex; justify-content: space-between; gap: 16px; align-items: start; }
    .print-heading h3 { margin: 3px 0 0; }
    .period, .notes, .empty { color: #52725c; }
    .detailed-report h4 { margin: 28px 0 8px; color: #39704a; }
    .application-block { margin: 14px 0; padding: 14px; border: 1px solid #e3ece4; border-radius: 9px; break-inside: avoid; }
    .application-block table, .detailed-report > table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    .application-block table { table-layout: fixed; }
    .product-column { width: 46%; } .quantity-column { width: 18%; } .unit-price-column { width: 18%; } .line-total-column { width: 18%; }
    .application-block th, .application-block td, .detailed-report > table th, .detailed-report > table td { padding: 8px; border-bottom: 1px solid #e3ece4; text-align: left; }
    .application-block th:last-child, .application-block td:last-child, .detailed-report > table th:last-child, .detailed-report > table td:last-child { text-align: right; }
    .section-total, .grand-total { margin: 12px 0; padding-top: 10px; border-top: 1px solid #dce8de; }
    .grand-total { padding: 16px; border: 0; border-radius: 9px; background: #eaf6ed; font-size: 1.12rem; }
    @media print { .no-print, .workspace > h2, .workspace > form, .modal-backdrop { display: none !important; } .workspace, .detailed-report { margin: 0; padding: 0; border: 0; box-shadow: none; } }
    @media (max-width: 700px) {
      .workspace form,
      .profit-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class ReportsPanelComponent {
  targets: Target[] = [];
  cropId = '';
  startDate = '';
  endDate = '';
  reportType: 'profitability' | 'detailedCosts' = 'profitability';
  report?: Report;
  detailed?: DetailedCostReport;
  isDownloading = false;
  private readonly apiBaseUrl = 'http://localhost:3000/api/v1';
  constructor(
    private http: HttpClient,
    private cdr: ChangeDetectorRef,
  ) {
    this.http
      .get<
        {
          name: string;
          lots: { name: string; crops: { id: string; name: string; plantedAt: string; plantedPlants: number; isActive: boolean }[] }[];
        }[]
      >(this.apiBaseUrl + '/agriculture/farms')
      .subscribe((farms) => {
        this.targets = farms.flatMap((f) =>
          f.lots.flatMap((l) =>
            l.crops.map((c) => ({
              cropId: c.id,
              label: `${f.name} · ${l.name} · ${c.name} · Siembra: ${c.plantedAt.slice(0, 10)} · ${c.plantedPlants} matas${c.isActive ? '' : ' · Finalizado'}`,
            })),
          ),
        );
        this.cdr.detectChanges();
      });
  }
  loadReport() {
    if (!this.cropId) return;
    this.report = undefined;
    this.detailed = undefined;
    const params = new URLSearchParams({ cropId: this.cropId });
    if (this.startDate) params.set('startDate', this.startDate);
    if (this.endDate) params.set('endDate', this.endDate);
    if (this.reportType === 'profitability') {
      this.http.get<Report>(`${this.apiBaseUrl}/finance/crop-profitability?${params}`).subscribe((report) => {
        this.report = report;
        this.cdr.detectChanges();
      });
    } else {
      this.http.get<DetailedCostReport>(`${this.apiBaseUrl}/finance/crop-detailed-costs?${params}`).subscribe((detailed) => {
        this.detailed = detailed;
        this.cdr.detectChanges();
      });
    }
  }
  downloadDetailedPdf() {
    if (!this.cropId || this.isDownloading) return;
    this.isDownloading = true;
    const params = new URLSearchParams({ cropId: this.cropId });
    if (this.startDate) params.set('startDate', this.startDate);
    if (this.endDate) params.set('endDate', this.endDate);
    this.http.get(`${this.apiBaseUrl}/finance/crop-detailed-costs.pdf?${params}`, { responseType: 'blob' }).subscribe({
      next: (file) => {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'reporte-detallado-costos.pdf';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
        this.isDownloading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.isDownloading = false;
        this.cdr.detectChanges();
      },
    });
  }
  unitLabel(unit: string) { return unit === 'ML' ? 'mL' : unit === 'G' ? 'g' : 'unidades'; }
  money(value: number) { const [integer, decimals] = Math.abs(value).toFixed(2).split('.'); return `${value < 0 ? '-' : ''}${integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${decimals}`; }
}
