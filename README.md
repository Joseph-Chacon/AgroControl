# AgroControl

ERP agrícola para administrar una finca con inventario valorizado, aplicaciones, cosechas, ventas, gastos y rentabilidad. La primera versión está enfocada en tomate, pero su modelo soporta cualquier cultivo.

## Propósito

Registrar la operación agrícola con información confiable para tomar decisiones. Toda transacción que afecte existencias deja trazabilidad y todo costo se puede asignar a una aplicación, lote y cultivo.

## Primera versión local para computadora

La primera versión será una aplicación web para computadora, ejecutada localmente. El usuario abrirá Angular en su navegador y trabajará contra la API NestJS y PostgreSQL instalados en el mismo equipo.

La interfaz se mantendrá adaptable para facilitar una futura PWA móvil, pero el registro desde celular, HTTPS público, sincronización y uso sin conexión no forman parte de este primer lanzamiento.

## Arquitectura objetivo

```text
Angular (computadora local)
            |
       localhost HTTP
            |
NestJS REST API + Swagger
            |
 Prisma ORM / PostgreSQL
```

- Backend: NestJS 11 con API REST versionada, DTOs validados y documentación Swagger.
- Datos: PostgreSQL y Prisma; UUID como claves técnicas y códigos consecutivos como claves de negocio.
- Frontend: Angular responsivo con autenticación, control de permisos y PWA.
- Seguridad: JWT de corta duración con renovación, contraseñas protegidas y autorización por rol.

## Cloudflare Tunnel

AgroControl puede publicarse desde este equipo mediante un túnel nombrado. La web y la API se exponen bajo el mismo dominio: las solicitudes a `/api/*` llegan a NestJS y las demás llegan a Angular. Esto evita publicar el puerto de PostgreSQL o abrir puertos en el router.

El modo local conserva su funcionamiento habitual. Inicie los servicios en terminales separadas:

```powershell
docker compose up -d
pnpm dev:api
pnpm dev:web
```

Angular usa internamente `/api/v1`; durante el desarrollo, `apps/web/proxy.conf.json` lo reenvía a `http://localhost:3000`. Las direcciones antiguas codificadas como `http://localhost:3000/api/v1` se adaptan automáticamente, para no alterar los flujos existentes.

El servidor de desarrollo acepta los hostnames temporales de Cloudflare y reenvía `/api/*` a NestJS. Por tanto, un Quick Tunnel permite una demostración temporal completa mientras este equipo y sus servicios permanezcan encendidos. Use un túnel nombrado para un dominio estable o uso continuado.

### Configurar un túnel persistente

1. Añada su dominio a Cloudflare e instale `cloudflared` en el equipo que ejecutará AgroControl.
2. Autentíquese y cree el túnel:

   ```powershell
   cloudflared tunnel login
   cloudflared tunnel create agrocontrol
   ```

3. Copie la plantilla y sustituya el UUID, la ruta de credenciales, y `agrocontrol.example.com` por su subdominio real:

   ```powershell
   Copy-Item cloudflared/config.example.yml cloudflared/config.yml
   ```

4. Cree el registro DNS para el subdominio que eligió:

   ```powershell
   cloudflared tunnel route dns agrocontrol agrocontrol.sudominio.com
   ```

5. En `apps/api/.env`, agregue el origen público a la lista permitida por CORS. Conserve `localhost` si seguirá utilizando la aplicación localmente:

   ```env
   FRONTEND_URL=http://localhost:4200,https://agrocontrol.sudominio.com
   ```

6. Con API, web y PostgreSQL en ejecución, inicie el túnel:

   ```powershell
   pnpm tunnel:run
   ```

No comparta `cloudflared/config.yml`, las credenciales del túnel ni `apps/api/.env`. El archivo de configuración real está excluido de Git. Un Quick Tunnel (`cloudflared tunnel --url ...`) sirve solo para pruebas y genera una URL temporal; se invalida al detener el proceso.

Después de cambiar `proxy.conf.json`, `apps/api/.env` o la configuración del túnel, reinicie el proceso correspondiente para que cargue los nuevos valores.

## Invariantes de negocio

1. El inventario se guarda únicamente en la unidad base: `mL`, `g` o `UND`.
2. Las presentaciones solo convierten al ingreso o visualización; no crean existencias independientes.
3. Cada compra recalcula el costo promedio ponderado del producto.
4. Una aplicación descuenta inventario con el costo promedio vigente y conserva el costo unitario histórico en su detalle.
5. Cada variación genera un `MovimientoInventario` con saldo antes, saldo después, referencia y observaciones.
6. `InventoryService` es el único componente autorizado para variar existencias y costos.
7. `SequenceService` es el único componente autorizado para crear códigos como `PRD-000001`.

## Fórmulas de costos

```text
costoPromedioUnitario = valorExistencia / cantidadExistencia
costoDetalleAplicacion = cantidadAplicadaEnUnidadBase * costoPromedioUnitario
costoAplicacion = suma(costoDetalleAplicacion)
costoCultivo = aplicaciones + gastosAsignados + cosechas + otrosCostosAsignados
utilidadNeta = ventasNetas - costoCultivo
rentabilidadPorcentual = (utilidadNeta / ventasNetas) * 100
```

Ejemplo: un litro comprado por ₡10 000 equivale a 1 000 mL y cuesta ₡10/mL. Aplicar 50 mL consume ₡500 y ese monto se registra permanentemente en el detalle de la aplicación.

## Plan de trabajo

El backlog completo y los criterios de terminación están en [docs/ROADMAP.md](docs/ROADMAP.md). Las decisiones de datos y flujos críticos están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).
