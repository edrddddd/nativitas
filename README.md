# Tacos Nativitas

Sitio renovado, catálogo consultable, solicitudes de facturación y panel de operación. Aplicación local con Node.js 24 y SQLite; las solicitudes y cambios se guardan en disco. No se ha publicado en Internet ni se han emitido comprobantes reales.

## Iniciar

Desde esta carpeta:

```powershell
npm start
```

Abre http://127.0.0.1:4173 y el panel http://127.0.0.1:4173/admin.html. No hace falta `npm install`. El lanzador utiliza Node 24 instalado o el runtime incluido en este equipo; en otro servidor instala Node 24 o define `NATIVITAS_NODE` con la ruta a su ejecutable.

El primer arranque muestra en la terminal un **código privado de instalación**. Úsalo en el panel para crear tu cuenta administradora y una contraseña de al menos 12 caracteres. No hay contraseña predeterminada. El alta inicial se cierra al crear la primera cuenta; el código cambia si reinicias antes de terminar el alta.

La configuración opcional se carga de `.env`, siguiendo `.env.example`. Las claves del proveedor se guardan allí, nunca en HTML ni en el navegador.

## Lo que está implementado

- Sitio adaptable a móvil con la navegación original en forma de trompo, naranja/verde/crema, mascota y fotografías WebP. Accesos por teclado y páginas de sucursales, historia, contacto y banquetes.
- Las cuatro cartas ilustradas originales son el menú principal, visibles desde el inicio de la página de menú. Visor con ampliación, siguiente/anterior, flechas y Escape. El catálogo de 77 productos, 12 categorías y 80 variantes es una consulta secundaria en texto, con búsqueda sin acentos y filtros.

Las cartas son imágenes: editar un precio en el panel actualiza el catálogo en texto, no modifica automáticamente el arte de la carta. Cuando cambien precios, actualiza también el archivo gráfico correspondiente y sus versiones optimizadas. Verifica precios vigentes antes de publicar.
- Contacto y cotizaciones con folio, persistencia y seguimiento en el panel. Su recepción no envía un correo automáticamente; el equipo responde por el medio indicado.
- Autoservicio fiscal con captura de ticket y datos fiscales, correo opcional, consulta privada, correcciones y descarga de XML/PDF cuando la emisión está confirmada.
- Panel con conciliación de ventas, aprobación contable, captura asistida, importación CSV, menú/precios/fotos, sucursales, mensajes, roles, bitácora y estado del proveedor.
- Cuentas individuales, desactivación y cierre de sesiones, cambio de contraseña y autenticador TOTP con códigos de recuperación de un solo uso.
- Adaptador de Facturapi con ambientes separados, control de duplicados, consultas de recuperación, archivos privados, envío por correo a petición del equipo y solicitud de cancelación.

Carranza utiliza **722 696 0206**, confirmado por el propietario. Torres Chicas conserva **729 320 9571**. El horario de Carranza se consulta por teléfono hasta confirmarlo.

## Operación del panel

1. Crea cuentas individuales en **Equipo y permisos**. Roles: administrador, contadora, atención/caja y editor. Atención puede capturar y conciliar; sólo administrador/contadora aprueban y emiten. El editor sólo cambia el contenido.
2. Importa ventas pagadas en **Tickets**. Descarga el encabezado CSV del panel y exporta/adapta los datos del sistema de caja. Se reportan filas aceptadas, repetidas y rechazadas. Los tickets existentes no se sobrescriben.
3. El cliente solicita su factura en el portal, o atención crea una solicitud asistida. El cliente guarda el folio y código privado; no se guardan sus datos fiscales en `localStorage`.
4. Concilia sucursal, ticket, fecha e importe. La contadora comprueba datos fiscales, clasificación, impuestos y que el consumo no esté facturado ni incluido en una global. Confirma y aprueba.
5. La persona autorizada pulsa **Emitir factura** con el proveedor configurado. La aplicación realiza la llamada, guarda el resultado y habilita la descarga sólo al confirmar el timbrado. La aprobación no emite por sí sola.
6. Ante una respuesta incierta, se bloquea otra emisión y se consulta periódicamente al proveedor; también hay consulta manual. Las correcciones requieren nueva aprobación. Nunca cambies directamente el estado para forzar un reintento.

CSV, UTF-8 y coma como separador:

```csv
branchId,ticketNumber,ticketDate,total,paymentForm,description,productKey,unitKey,taxRate,alreadyInvoiced
```

`branchId` es `torres` o `carranza`. Fecha `AAAA-MM-DD`; importe decimal sin símbolo ni separadores; campos que incluyan comas entre comillas. `alreadyInvoiced` debe ser `true` si la venta tiene factura individual **o global**. Los códigos y tasas deben provenir de la venta verificada, no inferirse del texto del ticket. Límite por importación: 5,000 filas y 1.5 MB.

## Conectar facturación real

Actualmente no se conoce el sistema de caja ni el proveedor fiscal del negocio. Se dejó un adaptador opcional de Facturapi y una entrada CSV; **no hay sincronización con un POS real**. Si se utiliza otro proveedor, implementa la misma interfaz de `server/provider.cjs` y valida su contrato antes de activarlo.

La conexión requiere una organización fiscal verificada, sus certificados y una clave de su ambiente de pruebas. No se necesitan certificados en el navegador. Configura `FACTURAPI_MODE=test`, la clave de prueba y `FACTURAPI_BRANCH_ZIPS` con los CP de expedición confirmados por la contadora. Cada sucursal debe estar mapeada. Prueba timbrado, XML/PDF, datos del emisor, impuestos, importes y cancelación con esa cuenta.

La emisión real requiere además `FACTURAPI_MODE=live`, una clave de producción y `FACTURAPI_ALLOW_LIVE=true`. Todos los comprobantes de prueba se identifican como sin validez fiscal. Utiliza bases de datos distintas para pruebas y operación real.

El adaptador admite **un emisor fiscal por instancia**, MXN, consumos pagados (PUE) y una línea consolidada con una sola tasa IVA (0, 8 o 16%). La contadora debe confirmar que esta consolidación corresponde a la venta. Operaciones mixtas/exentas, PPD, complementos, notas de crédito, sustituciones y conciliación de facturas globales requieren ampliar la integración o gestionarlas en el sistema fiscal. La cancelación no libera automáticamente un ticket para volver a facturarlo.

Referencia de integración: [API oficial de Facturapi](https://docs.facturapi.io/api-es/). El receptor no tiene que entregar constancia fiscal ni correo para enviar la solicitud; véanse las [consideraciones del SAT](https://www.sat.gob.mx/minisitio/Factura/solicita_consideraciones.htm).

## Publicación y datos

La aplicación necesita un proceso Node 24 con disco persistente; un alojamiento exclusivamente estático no ejecuta el panel ni los formularios. Usa una sola instancia por base SQLite. Configura HTTPS en el proxy, `SITE_URL` con el dominio final, `REQUIRE_MFA=true` y acceso al puerto de aplicación sólo desde el proxy. Conserva el encabezado Host. Las cookies seguras se activan con `SITE_URL` HTTPS; no uses ese valor durante acceso local por HTTP.

Al definir el dominio se generan sitemap, robots, enlaces canónicos y URLs para compartir. El aviso de privacidad editable es un texto inicial: antes de publicar, completa la identidad del responsable y el procedimiento de atención con los datos reales del negocio.

Datos privados: `var/nativitas.sqlite`, `var/invoices/` y `.env`. Usa permisos de sistema que limiten su lectura al operador/servicio y respaldos cifrados fuera del servidor. SQLite y los secretos MFA no están cifrados por esta aplicación; en Windows deben configurarse los permisos ACL del directorio. Las sesiones vencen a las ocho horas.

Las listas administrativas muestran los últimos 1,000 registros y la bitácora los últimos 500; la base conserva el historial. Para mayor volumen agrega paginación y filtros de servidor. Los límites de solicitudes son por IP de conexión: detrás de un proxy se comparte su IP; ajusta esta política según el despliegue sin confiar ciegamente en encabezados externos.

## Respaldo y restauración

```powershell
npm run backup
```

Se crea una instantánea consistente de SQLite, se copian los comprobantes archivados y se guarda un hash de la base en `backups/FECHA/manifest.json`. El respaldo contiene datos fiscales y secretos de autenticación. Automatiza su frecuencia con el administrador del servidor según el volumen real.

Para restaurar: detén el servicio, conserva el directorio de datos actual, verifica el hash del respaldo y restaura la base y `invoices/` en un directorio privado nuevo; apunta `NATIVITAS_DATA_DIR` a ese directorio. Con el servicio detenido, elimina las sesiones restauradas mediante `DELETE FROM sessions` en SQLite. Reinicia y verifica conteos, consulta de solicitudes y descarga de archivos. La prueba incluida comprueba la integridad y recuperación de una instantánea de ejemplo. Si una descarga estaba pendiente durante el respaldo, puede recuperarse del proveedor con el ambiente correspondiente.

## Desarrollo y verificación

```powershell
npm test
npm run build
npm run assets
```

`build` regenera páginas públicas desde el generador y la semilla; no modifica el contenido ya editado en SQLite. `assets` requiere Sharp instalado o disponible en el runtime del equipo; regenera las versiones optimizadas conservando originales. Las pruebas usan bases temporales y un proveedor simulado; no llaman al SAT ni a Facturapi.

Estructura: `tacos-nativitas/` contiene la web; `server.cjs` y `server/`, API y persistencia; `data/content.json`, semilla; `scripts/`, generación y respaldo; `tests/`, verificaciones; `docs/`, diagnóstico, contrato API y evidencia visual. El servidor sólo sirve los archivos públicos permitidos. La carpeta `var/qa/` es de revisión local y no debe migrarse a producción.
