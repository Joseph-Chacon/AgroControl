# Reglas financieras de ciclos de cultivo

## Unidad de cálculo

Cada **cultivo/ciclo** es la unidad financiera del sistema. Un lote puede reutilizarse para nuevos cultivos; por ello, aplicaciones, viajes, cosechas, gastos, ventas y reportes se consultan por `cultivo`, nunca mezclando ciclos anteriores del mismo lote.

## Producción y precios

1. La cosecha se registra el día de la corta, con cajas por calidad.
2. El precio por caja puede quedar pendiente.
3. Al registrar los precios, el sistema calcula el valor de cosecha como `cajas × precio por caja`.
4. Ese valor forma la **ganancia estimada** al restar el costo total del mismo ciclo.

## Pagos y ventas

1. Una venta registrada es un ingreso real adicional del cultivo. Se pueden registrar varias ventas.
2. El ingreso total realizado es la suma del valor de cosecha y todas las ventas registradas.
3. La **ganancia realizada** se calcula como `ingreso total realizado − costo total`.
4. La **ganancia estimada** se calcula como `valor de cosecha − costo total`.

## Rango de fechas

Los filtros por período usan la fecha propia de cada registro:

- Aplicación: fecha de aplicación.
- Viaje: fecha del viaje.
- Cosecha: fecha de corta.
- Venta: fecha de venta/pago.
- Gasto: fecha del gasto.
