# RindeMás

App personal de **rendición de gastos de jefatura** (Grupo Vector). Se usa desde el celular, se instala como app (PWA), sube cada boleta a GitHub según su categoría y completa la planilla Excel de rendición. No tiene flujo de aprobación.

## Flujo

1. **Subir boleta**: eliges la categoría, sacas las fotos y la app lee los datos. Al guardar, la boleta se sube a GitHub y el Excel del mes se actualiza solo.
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
| Peaje | F |
| Pasaje | F |
| Alimentación | G |
| Librería | H |
| Otros | I |
| Alojamiento | J |

Peaje y Pasaje son categorías distintas en la app (y en las carpetas de GitHub), y ambas van a la columna F "PEAJE/PASAJES" de la planilla. En la hoja Matriz, "Otros" incluye Librería.

## Lectura de boletas y facturas

1. **Timbre electrónico del SII (PDF417)**, con [ZXing](https://github.com/zxing-js/library): trae exactos el RUT emisor, el tipo de documento, el folio, la fecha de emisión, el monto total y el primer ítem.
2. **Texto (OCR)**, con [Tesseract.js](https://github.com/naptha/tesseract.js): agrega razón social, giro, dirección, comuna, neto, IVA, exento, total, detalle de ítems y una categoría sugerida.

Todo se procesa en el teléfono y se puede corregir a mano.

## Datos

- `data/cartera.json`: cartera de clientes incluida en la app, con código, razón social, nombre, RUT, comuna, ciudad, dirección, vendedor y condición de venta. **No incluye correos ni teléfonos.**
- **Cobranza**: se carga en la app desde el export de Softland (`Cob…xlsx`) y queda solo en el teléfono. La cartera también se puede actualizar subiendo el export completo.
- `plantilla.xlsx`: el formato de rendición (Matriz Detalle, Detalle y Matriz) **sin datos personales**. El nombre, RUT, cuenta y banco se ingresan en *Mi perfil*.

## GitHub: dónde quedan las boletas

En **Configuración** se ingresa un **repositorio de datos privado** (por ejemplo `Ekthor22/rindemas-datos`) y un token fine-grained con permiso *Contents: Read and write* solo sobre ese repositorio.

Cada boleta guardada se sube a:

```
boletas/AAAA-MM/<Categoría>/<Categoría>_<fecha>_<comercio>_<id>.json   (datos leídos)
boletas/AAAA-MM/<Categoría>/<Categoría>_<fecha>_<comercio>_<id>_fotoN.jpg
planillas/Rendicion_<nombre>_AAAA-MM.xlsx                    (Excel del mes, se regenera con cada boleta)
```

Desde otro teléfono se recuperan con *Recuperar desde GitHub*.

## Instalar en el celular

Abre https://ekthor22.github.io/rindemas/. En Android toca **Instalar app** (arriba a la derecha) o, en el menú de Chrome, *Instalar aplicación*. En iPhone, en Safari: Compartir → *Agregar a pantalla de inicio*.

## Desarrollo

Son archivos estáticos, sin compilación. Para probar en local:

```bash
python3 -m http.server 8000
```
