# RindeMás

App web de **rendición de gastos** para Grupo Vector. Se usa desde el celular, se instala como app (PWA) y genera la planilla Excel de rendición completa.

## Flujo

1. **Rendir gasto**: eliges la categoría, sacas las fotos de la boleta o factura y la app lee los datos.
2. **Plan de visitas**: eliges la comuna que visitas y agregas a los clientes con deuda vencida (desde la cartera y la cobranza Softland).
3. **Planilla Excel**: eliges el período y la app emite el Excel completo:
   - **Matriz Detalle**: un gasto por fila, en la columna de su categoría.
   - **Detalle**: el plan de visitas (cliente, RUT, fecha, comuna, objetivo, acciones, vendedor y deuda vencida).
   - **Matriz**: el resumen por tipo de gasto, que se arma desde Matriz Detalle.
   - **CARTERA** y **COBRANZA**: las bases cargadas.

## Categorías

| Categoría | Columna en Matriz Detalle |
|---|---|
| Combustible | D |
| Estacionamiento | E |
| Peaje / Pasajes | F |
| Alimentación | G |
| Librería | H |
| Otros | I |
| Alojamiento | J |

En la hoja Matriz, "Otros" incluye Librería.

## Lectura de boletas y facturas

1. **Timbre electrónico del SII (PDF417)**, con [ZXing](https://github.com/zxing-js/library): trae exactos el RUT emisor, el tipo de documento, el folio, la fecha de emisión, el monto total y el primer ítem.
2. **Texto (OCR)**, con [Tesseract.js](https://github.com/naptha/tesseract.js): agrega razón social, giro, dirección, comuna, neto, IVA, exento, total, detalle de ítems y una categoría sugerida.

Todo se procesa en el teléfono y se puede corregir a mano.

## Datos

- `data/cartera.json`: cartera de clientes incluida en la app, con código, razón social, nombre, RUT, comuna, ciudad, dirección, vendedor y condición de venta. **No incluye correos ni teléfonos.**
- **Cobranza**: se carga en la app desde el export de Softland (`Cob…xlsx`) y queda solo en el teléfono. La cartera también se puede actualizar subiendo el export completo.
- `plantilla.xlsx`: el formato de rendición (Matriz Detalle, Detalle y Matriz) **sin datos personales**. El nombre, RUT, cuenta y banco se ingresan en *Mi perfil*.

## Guardar cada gasto en GitHub (opcional)

En *Mi perfil* se configura un **repositorio de datos privado** (por ejemplo `Ekthor22/rindemas-datos`) con un token fine-grained con permiso *Contents: read and write*.

Cada gasto se sube como `gastos/<usuario>/<AAAA-MM>/<fecha>_<id>.json`, con sus fotos `_fotoN.jpg`. Las planillas generadas van a `planillas/<usuario>/`. Desde otro teléfono se pueden recuperar los gastos con *Recuperar desde GitHub*.

## Desarrollo

Son archivos estáticos, sin compilación. Para probar en local:

```bash
python3 -m http.server 8000
```
