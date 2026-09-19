# Vulnerabilidades para publicar AgroControl en Render

Revisión estática realizada el 19 de septiembre de 2026. Los hallazgos se basan en el estado actual del proyecto y deben resolverse o aceptarse explícitamente antes de publicar datos operativos o financieros.

## Alta

- **No hay autorización efectiva por roles o permisos.**
  - El JWT incluye roles y el esquema de datos define roles y permisos, pero los controladores no los verifican.
  - Cualquier usuario con una sesión válida puede consultar, crear, editar o anular información operativa, financiera, laboral, de inventario y auditoría.
  - **Corrección:** implementar guardas y decoradores de permisos por acción; aplicar el principio de menor privilegio a cada ruta.

- **Limitación de intentos para inicio de sesión y configuración inicial — corregido el 19 de septiembre de 2026.**
  - `POST /api/v1/auth/login` y `POST /api/v1/auth/bootstrap-admin` ahora limitan solicitudes por IP y por cuenta, dentro de una ventana de 15 minutos.
  - Tras cinco fallos se aplica un bloqueo progresivo, desde 30 segundos hasta 30 minutos; superar el máximo de solicitudes bloquea por el resto de la ventana.
  - Los bloqueos se registran como advertencias, usando una huella hash de la cuenta en lugar del correo.
  - **Pendiente opcional:** CAPTCHA y alertas externas por correo o mensajería requieren integrar un proveedor adicional.

- **Condición de carrera al crear el primer administrador — corregido el 19 de septiembre de 2026.**
  - La base de datos ahora conserva el estado de instalación con una clave única, `INITIAL_SETUP`.
  - La comprobación, la reserva de esa clave y la creación del administrador ocurren dentro de una única transacción. Una solicitud concurrente solo puede obtener un conflicto seguro.
  - La migración también marca como instaladas las bases existentes que ya tienen usuarios.

- **El PDF detallado puede agotar los recursos del servicio — corregido el 19 de septiembre de 2026.**
  - La API reutiliza un único navegador Chromium y cierra cada página al terminar el reporte.
  - Se permiten como máximo dos conversiones concurrentes, cinco reportes por usuario cada diez minutos y veinte segundos por conversión.
  - Al alcanzar un límite, la API responde con `429`; si una conversión excede el tiempo, responde con `504`.
  - **Pendiente si se escala horizontalmente:** centralizar los límites y una cola de trabajos en Redis.

- **Dependencias de producción con vulnerabilidades conocidas — corregido el 19 de septiembre de 2026.**
  - Se actualizaron las dependencias directas aplicables y se regeneró `pnpm-lock.yaml`.
  - Se fijaron las versiones seguras de las dependencias transitivas afectadas, incluidas `js-yaml`, `multer`, `deepmerge-ts` y `mysql2`.
  - La verificación final `pnpm audit --prod` no reporta vulnerabilidades: 0 altas, 0 moderadas y 0 bajas.
  - El comando `pnpm audit:prod` permite repetir esta comprobación antes de cada publicación.

- **Operaciones de inventario, pagos y anulaciones concurrentes — corregido el 19 de septiembre de 2026.**
  - Los flujos que consumen o recalculan existencias, crean pagos, registran jornadas y anulan documentos se ejecutan ahora con aislamiento PostgreSQL `SERIALIZABLE`.
  - Si PostgreSQL detecta una colisión, la API reintenta la transacción hasta tres veces sobre los datos ya confirmados; después devuelve un conflicto controlado (`409`) sin aplicar cambios parciales.
  - La anulación de jornadas usa una actualización condicional: solo una solicitud puede cambiar el estado de activo a anulado.
  - Con ello se evita que saldos, costos promedio, pagos o anulaciones se calculen sobre una versión obsoleta de los datos.

## Media

- **JWT sin revocación ni comprobación del estado actualizado — corregido el 19 de septiembre de 2026.**
  - Cada solicitud autenticada comprueba que el usuario siga activo y que la versión de sesión del JWT coincida con la registrada en la base de datos. Al desactivar una cuenta o incrementar su versión de sesión, sus access tokens quedan invalidados inmediatamente.
  - La guarda obtiene los roles actuales desde la base de datos, evitando usar roles obsoletos incluidos en un JWT ya emitido.
  - Los refresh tokens se almacenan únicamente como hash, identificados por sesión y con expiración de siete días. `POST /auth/refresh` revoca el token presentado y emite uno nuevo de forma atómica; reutilizarlo falla.
  - `POST /auth/logout` revoca el refresh token de la sesión actual. El cliente renueva una sola vez la sesión ante un `401` y repite la solicitud original.

- **JWT accesible desde `sessionStorage` — corregido el 19 de septiembre de 2026.**
  - Los access y refresh tokens ya no se exponen a JavaScript ni se guardan en `sessionStorage`.
  - La API los envía en cookies `HttpOnly`, con `SameSite=Lax`, ruta limitada a `/api/v1` y expiración acorde a cada token. En producción (`NODE_ENV=production`) también usan el atributo `Secure` y solo viajan por HTTPS.
  - El frontend usa solicitudes con credenciales y renueva la sesión mediante la cookie HttpOnly, por lo que una inyección XSS no puede extraer los JWT.
  - **Pendiente complementario:** configurar una CSP estricta para reducir la probabilidad de XSS y mantener las dependencias actualizadas.

- **Cabeceras HTTP de seguridad ausentes — corregido el 19 de septiembre de 2026.**
  - La API usa Helmet con una CSP que limita recursos al mismo origen, bloquea objetos y marcos (`frame-ancestors 'none'`), y permite únicamente las excepciones de estilos y scripts inline requeridas por la interfaz de Swagger.
  - También se envían `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` y una `Permissions-Policy` que deshabilita cámara, geolocalización, micrófono, pagos y USB.
  - HSTS y la mejora automática a HTTPS se activan en Render con `NODE_ENV=production`; permanecen desactivadas localmente para no bloquear `http://localhost`.

- **Swagger publicado sin autenticación — corregido el 19 de septiembre de 2026.**
  - La ruta `/api/docs` solo se registra fuera de producción, por lo que no existe en Render cuando `NODE_ENV=production`.
  - Swagger continúa disponible durante el desarrollo local para pruebas y documentación interna.

- **Rutas sin límite de resultados — corregido el 19 de septiembre de 2026.**
  - Inventario, kardex, transformaciones, aplicaciones, compras, jornadas, pagos, cosechas, viajes, gastos y ventas ahora devuelven 50 registros como máximo por defecto.
  - Todas aceptan `page` y `limit`; el límite se restringe a 100 aunque el cliente solicite un valor superior.
  - Se mantiene el formato de arreglo de las respuestas para no romper las pantallas existentes, mientras se evita devolver colecciones completas por omisión.

- **Base de datos accesible desde Internet en Render — corregido mediante Blueprint.**
  - [`render.yaml`](../render.yaml) enlaza `DATABASE_URL` con `fromDatabase.connectionString`; Render resuelve ese valor como URL interna privada cuando API y Postgres están en la misma región.
  - La definición de PostgreSQL usa `ipAllowList: []`, que deshabilita el acceso mediante la URL externa. No se almacenan credenciales de base de datos en el repositorio.
  - Si se necesita acceso administrativo externo, debe configurarse en Render una lista CIDR explícita y usar la URL externa con `sslmode=require`; no se debe restablecer `0.0.0.0/0`.

- **Credenciales de respaldo para desarrollo — corregido el 19 de septiembre de 2026.**
  - `docker-compose.yml` ya no proporciona usuario, base ni contraseña implícitos: exige las tres variables desde `.env` antes de iniciar PostgreSQL.
  - `prisma.config.ts` exige `DATABASE_URL` y no puede caer en una cadena de conexión local predeterminada.
  - En producción, la API aborta el inicio si falta cualquiera de `DATABASE_URL`, `FRONTEND_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` o `INITIAL_SETUP_TOKEN`.

- **No había una definición de despliegue productivo reproducible — corregido el 19 de septiembre de 2026.**
  - [`render.yaml`](../render.yaml) versiona el servicio API, Postgres, región, compilación, variables y health check.
  - El comando de inicio ejecuta `prisma migrate deploy` antes de levantar NestJS; un error de migración impide que la nueva versión reciba tráfico.
  - Render consulta `/api/v1/health`; la API no llega a escuchar si Prisma no puede conectarse a la base de datos.
  - Las variables sensibles se generan o solicitan en Render y la aplicación verifica las requeridas al iniciar producción.

## Baja

- **La política de contraseñas es limitada.**
  - Solo se valida una longitud mínima; no hay detección de contraseñas filtradas, MFA ni una política reforzada para administradores.
  - **Corrección:** exigir contraseñas robustas, comprobar listas de contraseñas comprometidas y habilitar MFA para cuentas administrativas.

- **Endpoint de configuración inicial expuesto después de instalar — corregido el 19 de septiembre de 2026.**
  - `POST /api/v1/auth/bootstrap-admin` exige `ENABLE_INITIAL_SETUP=true`; si no está habilitado responde como ruta inexistente antes de procesar el intento.
  - La configuración de Render y el archivo de ejemplo lo dejan en `false` por defecto. Para la primera instalación debe cambiarse temporalmente a `true`, crear el administrador y restablecerse a `false` inmediatamente.
  - La validación previa de estado de instalación y la transacción atómica se mantienen como defensa adicional.

- **Renderizar la API sin protección adicional de infraestructura deja más superficie pública de la necesaria.**
  - Solo la interfaz y la API deben ser públicas; la base de datos no debe exponerse.
  - **Corrección:** mantener API y Postgres en la misma región y red privada de Render; configurar acceso externo únicamente cuando sea imprescindible.

## Hallazgos positivos

- No se encontraron secretos reales rastreados por Git; los archivos `.env` están ignorados.
- No se encontraron consultas SQL crudas ni ejecución de comandos a partir de datos de usuario.
- Los valores textuales incluidos en el PDF se escapan antes de construir el HTML.
- La API valida DTOs globalmente y rechaza propiedades no permitidas.
- El frontend utiliza rutas relativas para la API, por lo que puede mantenerse local mediante proxy y publicarse bajo HTTPS con el mismo dominio.
