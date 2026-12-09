# Estado de implementación — 6 de octubre de 2026

## Entregado localmente

La portada vuelve a usar los seis SVG originales de navegación en forma de trompo. Las cuatro cartas ilustradas son el contenido principal del menú, con visor, ampliación, anterior/siguiente, flechas de teclado y cierre con Escape. La búsqueda y consulta de precios en texto están en una sección secundaria. La identidad pública usa naranja, verde, crema, mascota y fotografía propia; la versión editorial previa fue reemplazada.

Continúan implementados el panel de operación, roles, autenticación, MFA, ventas importadas por CSV, solicitudes fiscales del cliente o asistidas por el equipo, aprobación contable, bitácora, edición de contenido, contacto, cotizaciones y respaldo. El teléfono de Carranza es 722 696 0206.

## Comprobado

- 14 pruebas automatizadas de servidor pasan: roles, CSRF, rutas privadas, MFA, importación, conciliación, aprobación, duplicados, respuestas inciertas, persistencia y restauración. Los SVG se sirven intactos y sólo desde la lista autorizada.
- Revisión visual en navegador de escritorio y viewport móvil de 390 × 844. Portada y cartas sin desbordamiento horizontal del documento; el desplazamiento del visor ampliado es intencional.
- Clic sobre el trompo lleva a las cartas. Las cuatro están visibles sin desplegar la consulta en texto. El visor cambia de carta, amplía y devuelve el foco al cerrar.
- Flujo de prueba previo: importar venta, recibir solicitud sin correo, revisar y aprobar. La emisión permanece desactivada sin proveedor. Datos de revisión separados de la base de uso normal.
- Portal fiscal con la nueva identidad, sin errores de consola observados durante la revisión. Las pruebas de emisión usan un proveedor simulado; no se realizó timbrado real.
- Fotografías optimizadas. La imagen panorámica de portada pasó de 2,741,834 a aproximadamente 229,000 bytes. Las cartas optimizadas pesan entre 319 y 436 KiB cada una; los archivos originales se conservan.

## Para operación real

Falta identificar el sistema de caja y proveedor fiscal utilizados. Hay adaptador de Facturapi, desactivado por defecto, y entrada de ventas por CSV. Se requieren datos del emisor, cuenta/certificados del proveedor, CP de expedición confirmados y pruebas con su ambiente de prueba antes de activar emisión real. También queda pendiente el dominio y alojamiento definitivo.

La guía de instalación, alcance fiscal admitido, respaldo y publicación está en `README.md`. Las cartas son archivos gráficos: los cambios de precio en el panel actualizan el catálogo en texto; sus artes deben actualizarse de manera correspondiente.

## Evidencia visual vigente

- `trompo-escritorio.png`
- `trompo-movil.png`
- `cartas-escritorio.png`
- `cartas-movil.png`

Las capturas de la versión editorial anterior se conservan como historial, no como diseño vigente. Los criterios confirmados están en `docs/CRITERIOS-DISENO.md`.
