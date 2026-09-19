import { HttpException, HttpStatus, Injectable, OnModuleDestroy } from '@nestjs/common';
import { resolve } from 'node:path';
import type { Browser } from 'playwright';

@Injectable()
export class PdfReportService implements OnModuleDestroy {
  private browser?: Browser;
  private browserLaunch?: Promise<Browser>;
  private activeReports = 0;
  private readonly requestsByUser = new Map<string, number[]>();
  private readonly maxConcurrentReports = 2;
  private readonly maxReportsPerUser = 5;
  private readonly rateWindowMs = 10 * 60 * 1000;
  private readonly timeoutMs = 20 * 1000;

  async createDetailedCostPdf(userId: string, html: string): Promise<Buffer> {
    this.reserveCapacity(userId);
    this.activeReports += 1;
    let page: Awaited<ReturnType<Browser['newPage']>> | undefined;
    try {
      const browser = await this.getBrowser();
      page = await browser.newPage();
      page.setDefaultTimeout(this.timeoutMs);
      await page.setContent(html, { waitUntil: 'load', timeout: this.timeoutMs });
      return await this.withTimeout(page.pdf({
        format: 'A4',
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<div></div>',
        footerTemplate:
          '<div style="width:100%;font-size:8px;color:#55705c;text-align:center">AgroControl · Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
        margin: { top: '14mm', right: '12mm', bottom: '16mm', left: '12mm' },
      }));
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new HttpException('La generación del PDF excedió el tiempo permitido.', HttpStatus.GATEWAY_TIMEOUT);
      }
      throw error;
    } finally {
      await page?.close().catch(() => undefined);
      this.activeReports -= 1;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.browser?.close();
  }

  private reserveCapacity(userId: string): void {
    const now = Date.now();
    const requests = (this.requestsByUser.get(userId) ?? []).filter((requestedAt) => now - requestedAt < this.rateWindowMs);
    if (requests.length >= this.maxReportsPerUser) {
      const retryAfterSeconds = Math.ceil((this.rateWindowMs - (now - requests[0])) / 1000);
      throw this.tooManyRequests('Ha alcanzado el límite de reportes PDF. Inténtelo más tarde.', retryAfterSeconds);
    }
    if (this.activeReports >= this.maxConcurrentReports) {
      throw this.tooManyRequests('El servicio de reportes está ocupado. Inténtelo de nuevo en unos segundos.', 10);
    }
    requests.push(now);
    this.requestsByUser.set(userId, requests);
  }

  private async getBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;
    if (!this.browserLaunch) {
      process.env.PLAYWRIGHT_BROWSERS_PATH = resolve(__dirname, '../../.playwright-browsers');
      this.browserLaunch = import('playwright')
        .then(({ chromium }) => chromium.launch({ headless: true, channel: 'chromium' }))
        .then((browser) => {
          this.browser = browser;
          browser.on('disconnected', () => {
            this.browser = undefined;
            this.browserLaunch = undefined;
          });
          return browser;
        })
        .catch((error) => {
          this.browserLaunch = undefined;
          throw error;
        });
    }
    return this.browserLaunch;
  }

  private async withTimeout<T>(operation: Promise<T>): Promise<T> {
    let timeout: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new HttpException('La generación del PDF excedió el tiempo permitido.', HttpStatus.GATEWAY_TIMEOUT)),
            this.timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private tooManyRequests(message: string, retryAfterSeconds: number): HttpException {
    return new HttpException({ message, retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
  }
}
