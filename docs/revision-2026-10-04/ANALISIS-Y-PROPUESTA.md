# Tacos Nativitas: análisis y propuesta de actualización

> Actualización del 6 de octubre: el propietario confirmó que las cartas ilustradas son el menú principal y que la navegación en forma de trompo debe conservarse. Los [criterios vigentes](../CRITERIOS-DISENO.md) sustituyen las recomendaciones visuales de este diagnóstico inicial.

Revisión del 4 de octubre de 2026. Proyecto local: `tacos-nativitas`.

La actualización debe combinar una web pública más clara y rápida con una operación de facturación verificable. La identidad de Nativitas —mascota, naranja, crema y fotografía de comida— puede conservarse. Los principales problemas actuales son funciones incompletas, imágenes excesivamente pesadas y una presentación que dificulta encontrar información en móvil.

**Decisiones confirmadas:** la contadora revisará todas las solicitudes inicialmente. El sistema de caja y el proveedor de facturación actuales se desconocen. La emisión automática queda prevista como evolución posterior, sujeta a esas integraciones y a las reglas que autorice el negocio.

## Alcance y evidencia

Se revisaron las seis páginas HTML, el CSS y JavaScript compartidos, los enlaces y recursos locales, y la presentación en navegador de inicio, menú y servicios. Se usó una pantalla móvil de 390 × 844 px y el tamaño de escritorio disponible. Se reprodujo el error de contacto ejecutando su script con un DOM simulado, sin enviar mensajes. La ruta de facturación devolvió HTTP 404 en el servidor local.

Los pesos indicados son tamaños en disco; **no son tiempos de carga ni descargas iniciales medidas**. No se evaluaron un dominio publicado, hosting, configuración de caché, tráfico real, sistema de caja ni cuenta fiscal. No se han ejecutado Lighthouse ni mediciones de campo. Esta entrega documenta el diagnóstico y el alcance propuesto; las funciones nuevas aún no están implementadas.

## Hallazgos y prioridades

| Prioridad | Hallazgo comprobado | Efecto | Cambio propuesto |
|---|---|---|---|
| Alta | `contacto.html:145` lee el campo inexistente `pais` | El formulario se detiene antes de abrir WhatsApp | Reparar el manejador y aclarar la acción; guardar las cotizaciones si se necesita seguimiento |
| Alta | Siete enlaces apuntan a `facturacion.html`, que no existe | El cliente no puede solicitar su factura | Portal de solicitudes conectado a la operación contable |
| Alta | Cuatro PNG del menú suman 89.11 MiB | Gran consumo de datos y procesamiento de imágenes | Menú en texto como presentación principal; imágenes optimizadas como complemento |
| Alta | El collage del pie referencia 15.01 MiB de imágenes en cada página | Un bloque secundario incrementa mucho el peso de las páginas | Simplificarlo o generar miniaturas, con carga diferida |
| Alta | `sucursales.html:54` muestra 729 320 9571, pero marca 7222702389 | Una llamada puede ir al número equivocado | Confirmar números con el negocio y centralizar datos |
| Media | Servicios coloca texto sobre una imagen que ya contiene texto | La información se superpone visualmente, especialmente en móvil | Usar fotografía sin rótulos y texto HTML en un área legible |
| Media | Menú visual con desplazamiento horizontal; versión en texto plegada | Consultar precios requiere más esfuerzo | Categorías, búsqueda y precios visibles; conservar descarga opcional |
| Media | Verde claro sobre crema: contraste calculado de 1.71:1 | Títulos y etiquetas son difíciles de leer | Oscurecer colores de texto y reservar el verde claro para decoración |
| Media | Crema sobre naranja: 3.20:1 en botones de 14 px | Contraste insuficiente para texto pequeño | Ajustar fondo o texto de los botones |
| Media | Portada sin H1 activo; faltan metadatos sociales y datos estructurados | Menor claridad semántica y al compartir | H1 descriptivo, Open Graph y datos de restaurante/sucursales verificados |
| Media | Aviso de privacidad, TikTok y “Reportar error” usan `#`; Instagram es inconsistente | Acciones que no llevan a su destino y pérdida de confianza | Completar destinos reales y aviso aplicable a los formularios |
| Baja | Cabecera y pie repetidos en seis archivos; CSS con recursos y variables ausentes | Cambios costosos e inconsistencias entre páginas | Componentes compartidos y una fuente de datos |

Referencias adicionales: los `srcset` de `menu.html:53`, `125`, `209` y `281` tienen marcado roto y no proporcionan archivos de tamaños distintos. `assets/style.css:908` apunta a `../media/f.png`, inexistente; en la regla anterior aparece `--navy`, sin definición. El teléfono de Carranza también difiere entre contenido y pie de página; no debe elegirse uno sin confirmación.

Se conservan buenas decisiones existentes: enlaces para saltar al contenido, foco visible, `aria-expanded` en navegación, cierre con Escape, alternativa textual del menú y soporte para reducir movimiento.

## Dirección visual recomendada

Una taquería contemporánea y cálida: crema más limpio como fondo, naranja de marca en acentos, texto oscuro y fotografías reales de platillos. Mantener la mascota y usar el patrón de cuadros con moderación. Reservar la tipografía de exhibición para títulos cortos; usar una tipografía sencilla en precios, formularios y navegación.

La portada debe responder rápidamente qué ofrece Nativitas, dónde está y qué puede hacer el visitante. El trompo gráfico puede seguir como elemento de identidad, pero la navegación necesita enlaces convencionales visibles y accesibles.

| Pantalla | Propuesta concreta |
|---|---|
| Inicio | Cabecera con Menú, Sucursales, Banquetes y Facturación; foto principal de comida; título breve; “Ver menú” y “Encuentra tu sucursal”; especialidades y horarios después |
| Menú | Platillos y precios en HTML, categorías y búsqueda; datos administrables; disponibilidad y precios por sucursal sólo si el negocio los diferencia |
| Sucursales | Dirección, horario, teléfono y acciones “Cómo llegar” y “Llamar”; confirmar canales de pedidos de cada local |
| Banquetes | Fotos sin carteles superpuestos; formulario con fecha, invitados y lugar; confirmación y seguimiento de la cotización |
| Contacto | Canales por sucursal y propósito; si abre WhatsApp, botón “Continuar en WhatsApp” |
| Facturación | Proceso breve con ticket, datos fiscales, revisión del resumen y consulta de estado; atención asistida disponible |
| Panel | Fondo neutro, tablas legibles y estados claros; controles para trabajar, con decoración mínima |

En móvil, priorizar controles cómodos, texto de lectura de aproximadamente 16 px, campos con etiquetas persistentes y errores junto al dato afectado. Evitar obligar a ampliar imágenes para conocer precios. Las fotografías no deben llevar texto esencial incrustado.

## Facturación: primera versión con revisión total

El autoservicio será opcional y permitirá que el cliente capture su solicitud. El personal también podrá hacerlo desde el panel. El SAT señala que el correo es opcional y que no debe condicionarse la factura a usar un portal ni a presentar una Constancia de Situación Fiscal. Los datos fiscales del receptor son RFC, nombre o razón social, código postal fiscal, régimen y uso del CFDI. [Orientación del SAT](https://www.sat.gob.mx/minisitio/Factura/solicita_consideraciones.htm).

```mermaid
flowchart TD
  A[Cliente o personal captura la solicitud] --> B[Validar datos y conciliar ticket]
  B --> C[Contadora revisa todas las solicitudes]
  C -->|Pedir corrección| D[Cliente o personal corrige]
  D --> B
  C -->|Aprobar| E[Enviar al proveedor de facturación]
  E -->|Timbrado confirmado| F[Factura emitida: XML y PDF]
  E -->|Respuesta incierta| G[Consultar y conciliar el resultado]
  G -->|Confirmado| F
  G -->|Error definitivo| C
```

El servidor tomará conceptos, importes, impuestos y pagos de la venta conciliada. Esos datos no deben depender de lo que escriba el cliente. La aprobación debe corresponder a una versión concreta: si cambian datos fiscales, conceptos o importes, se requiere nueva revisión.

El cliente recibirá un folio de solicitud y podrá consultar su estado mediante un acceso privado. El correo será una opción de entrega; también podrá descargar los archivos cuando el timbrado esté confirmado. Recibir o aprobar una solicitud no equivale a emitir la factura.

Estados mínimos: recibida, por conciliar, en revisión, corrección solicitada, aprobada, en timbrado, resultado por confirmar, emitida y error definitivo. Las cancelaciones y sustituciones tendrán su propio seguimiento; pulsar “cancelar” no debe marcar una factura como cancelada antes de obtener confirmación.

### Mientras no se conozca el sistema de caja

Primero hay que revisar si el sistema existente ya dispone de un portal o una API adecuados. Si es así, conviene aprovecharlos y evitar dos sistemas emitiendo sobre las mismas ventas.

Si no ofrece conexión inicial, se pueden importar ventas por archivo con folio estable, sucursal, fecha, partidas, importes y pagos. Cada importación debe registrar lote, errores y totales de control. Si tampoco hay exportación, el personal verificará la solicitud contra el registro original y dejará evidencia. Una foto aportada por el cliente es una referencia para revisión, no una validación automática de la venta.

También deben identificarse consumos ya facturados o incluidos en la factura global. La contadora definirá cómo tratar esos casos, anticipos, propinas, cancelaciones y sustituciones. No se introducirán plazos de rechazo o reglas fiscales supuestas. La emisión real requiere identificar y configurar el proveedor y el mecanismo de sellado del emisor.

## Panel administrativo

| Módulo | Funciones de la primera versión |
|---|---|
| Solicitudes | Bandeja por estado, sucursal y antigüedad; búsqueda por folio; detalle del ticket junto a datos fiscales |
| Revisión contable | Aprobar, pedir corrección y registrar motivo; historial de versiones y responsable |
| Facturas | Estado real del proveedor, UUID, XML/PDF, entrega y consulta de incidencias |
| Conciliación | Ventas importadas, registros faltantes, duplicados y consumos ya facturados |
| Contenido | Platillos, categorías, precios, fotos, horarios, sucursales y datos de contacto |
| Usuarios | Permisos por función y, cuando corresponda, por sucursal |
| Operación | Alertas por fallos de timbrado/entrega y solicitudes pendientes; bitácora de acciones |

Separar permisos: atención/caja captura y verifica; contadora aprueba y atiende casos fiscales; editor modifica contenido sin acceso fiscal innecesario; administrador gestiona usuarios e integraciones. El permiso de aprobar debe otorgarse explícitamente. El panel no necesita gráficas de ventas hasta contar con una fuente de ventas completa y confiable.

## Arquitectura y controles necesarios

Conservar una web pública ligera, con componentes y contenido compartidos, y añadir un servicio de servidor con API, base de datos relacional, documentos privados y tareas de emisión/seguimiento. El panel es una interfaz autenticada sobre ese servicio. No es necesario decidir ahora una reescritura completa ni contratar un proveedor nuevo.

Entidades principales: sucursales, productos y precios, ventas y partidas/pagos, solicitudes y versiones, aprobaciones, facturas y relaciones con ventas, usuarios/roles, eventos de auditoría y tareas pendientes.

- Autenticación, permisos verificados en servidor y segundo factor para cuentas con facultades contables o administrativas.
- Credenciales del proveedor y material de sellado fuera del navegador, repositorio y registros de errores.
- Documentos fiscales privados, con descargas autorizadas o enlaces temporales. Un folio de ticket fácil de adivinar no debe dar acceso a datos fiscales.
- Una única intención activa de emisión por venta o alcance conciliado; transacciones y claves idempotentes para evitar duplicados por doble clic, concurrencia o reintentos.
- Si se pierde la respuesta del proveedor, consultar el resultado antes de emitir otra vez. Como ejemplo de este riesgo, la documentación de Facturapi contempla estados pendientes y advierte contra recrearlos mientras se resuelven. Esto ilustra un requisito de diseño, no una selección de proveedor. [Documentación de intermitencias](https://docs.facturapi.io/docs/guides/invoices/intermitencias/).
- Registro de quién cambió o aprobó cada solicitud, qué versión aprobó y cuándo; conservar el XML original y la relación con ticket/global/sustitución.
- Copias de respaldo con restauración probada, entornos de prueba separados y monitoreo de errores con datos sensibles ocultos.
- Validación del lado del servidor y límites de solicitudes en los formularios públicos; el control de importes utilizará decimales y reglas del proveedor.

## Optimización y metas verificables

| Medida local | Resultado |
|---|---:|
| Cuatro PNG de menú | 89.11 MiB |
| Resolución de cada PNG en disco | 5527 × 3656 px |
| Siete imágenes del collage compartido | 15.01 MiB |
| Imágenes referenciadas por portada, sin fondo | 29.42 MiB |
| Fondo principal de portada | 2.61 MiB |
| Imágenes referenciadas por menú, incluido pie | 104.46 MiB |

Los PNG del menú ya usan carga diferida; sumar archivos no representa la descarga inicial. Las miniaturas del pie reutilizan originales grandes. Éste es el primer lugar donde reducir tamaño sin perder información.

Generar variantes WebP/AVIF con dimensiones reales, mantener los originales fuera del paquete publicado, corregir `srcset`, reservar dimensiones para evitar saltos y cargar de forma diferida imágenes secundarias. La imagen principal visible necesita prioridad de carga. Revisar caché y compresión del servidor cuando se conozca el hosting. Excluir de la publicación materiales ajenos al sitio, como el PDF de instrucciones de proyecto que aparece en `assets/media`.

Como presupuesto propuesto, buscar una portada inicial de hasta 1.5 MiB en la variante móvil y reducir al menos 80% el peso total de las imágenes hoy referenciadas, comprobando calidad visual. Son objetivos de implementación, no resultados obtenidos.

Medir después de los cambios: LCP ≤ 2.5 s, INP ≤ 200 ms y CLS ≤ 0.1 en el percentil 75, separando móvil y escritorio. Las pruebas locales no sustituyen mediciones reales, y un Lighthouse sin interacción no mide INP. [Guía de Web Vitals](https://web.dev/articles/vitals).

Validar contraste de texto normal de al menos 4.5:1 y de texto grande de 3:1; probar teclado, foco, etiquetas, errores y zoom. Los contrastes del diagnóstico se calcularon desde valores CSS, no con una auditoría completa de conformidad. [WCAG: contraste mínimo](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

Centralizar datos del negocio; añadir metadatos sociales, canonical, mapa del sitio y datos estructurados pertinentes cuando se confirme el dominio. Medir consultas de menú, acciones para llamar/llegar, cotizaciones y finalización de solicitudes sin enviar datos fiscales a analítica.

## Orden de implementación

| Etapa | Entrega | Criterio para avanzar |
|---|---|---|
| 1. Reparaciones | Contacto operativo, destinos de enlaces, teléfonos confirmados y primeras imágenes optimizadas | Navegación y contacto sin errores; contenido comercial verificado |
| 2. Renovación pública | Diseño coherente, menú textual, sucursales claras y cotizaciones | Revisión móvil/escritorio, accesibilidad y presupuesto de peso |
| 3. Administración y solicitudes | Acceso seguro, contenido editable, bandeja y revisión total por contadora | Roles probados, datos persistentes, historial y conciliación del ticket |
| 4. Emisión integrada | Conexión al proveedor, timbrado, descarga y seguimiento de errores | Pruebas en entorno de prueba, conciliación y validación de la contadora |
| 5. Automatización posterior | Emisión automática en los casos expresamente autorizados | POS/proveedor identificados, reglas validadas y operación estable |

Pruebas esenciales de facturación: dos solicitudes simultáneas para un ticket; doble aprobación; respuesta del proveedor perdida; notificación repetida; corrección posterior a aprobación; ticket ya incluido en global; cancelación pendiente; intento de descarga sin permiso y restauración desde respaldo. Deben demostrar que no se duplica la emisión y que los estados reflejan hechos confirmados.

Para cerrar la integración faltan el nombre del sistema de caja, un ejemplo anonimizado de ticket, capacidad de exportación/API, proveedor actual, emisor o emisores por sucursal y reglas de operación que establezca la contadora. Estos datos no impiden preparar el rediseño, el modelo de información y la bandeja; sí condicionan la emisión real y una estimación firme de integración.

## Capturas de la revisión

- [Inicio en escritorio](C:/Users/lalor/Downloads/nativitas/docs/revision-2026-10-04/inicio-escritorio.png).
- [Inicio en móvil](C:/Users/lalor/Downloads/nativitas/docs/revision-2026-10-04/inicio-movil.png).
- [Menú en móvil](C:/Users/lalor/Downloads/nativitas/docs/revision-2026-10-04/menu-movil.png).
- [Servicios en móvil](C:/Users/lalor/Downloads/nativitas/docs/revision-2026-10-04/servicios-movil.png).
