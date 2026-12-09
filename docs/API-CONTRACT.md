# Contrato de implementación

Runtime Node.js 24, HTTP y SQLite nativos. Sin dependencias de producción. JSON en todas las rutas salvo descargas. Errores `{error, code?}`. Importes en API como cadenas decimales; persistencia en centavos. Todas las mutaciones autenticadas llevan `X-CSRF-Token`. Sesión en cookie HttpOnly y SameSite=Strict. Servidor local por defecto en 127.0.0.1:4173.

## Contenido público

`GET /api/public/content` → `{content}`. La semilla es `data/content.json`, estructura:

```
{site:{name,tagline,email,facebook,privacyText},branches:[{id,name,address,phone,phoneConfirmed,hours,mapsUrl}],categories:[{id,name,description}],products:[{id,categoryId,name,description,price,variants:[{name,price}],available,image}],announcements:[]}
```

`price` y precios variantes en pesos como cadenas decimales. Campo `image` ruta `/assets/optimized/nombre.webp`. El frontend público usa `/assets/content.json` como respaldo sólo para contenido; con el servidor activo devuelve el contenido vigente.

`POST /api/public/contact` `{type:'contact'|'event',name,email?,phone?,branchId?,message,eventDate?,guests?}` → `{id}`.

## Autoservicio fiscal

`POST /api/public/invoice-requests` `{branchId,ticketNumber,ticketDate,total,rfc,legalName,postalCode,taxRegime,cfdiUse,email?}` → `{id,token,status}`.

`POST /api/public/invoice-status` `{id,token}` → `{request}` (sólo datos aptos para cliente, sin notas internas). `POST /api/public/invoice-correction` `{id,token,rfc,legalName,postalCode,taxRegime,cfdiUse,email?}` → `{request}`. `POST /api/public/invoice-file` `{id,token,format:'xml'|'pdf'}` → descarga binaria autorizada. Token privado mostrado una vez; no localStorage fiscal.

## Autenticación

`GET /api/auth/session` → `{user:null|{id,username,role},csrfToken?,setupRequired}`. `POST /api/auth/setup` `{setupToken,username,password}` → `{user,csrfToken}`. Token sólo consola y habilitado mientras no existan usuarios. `POST /api/auth/login` `{username,password,totp?}` → `{user,csrfToken}`. `POST /api/auth/logout` → `{ok:true}`.

`GET /api/auth/security` devuelve estado MFA y requisito. `POST /api/auth/mfa/begin` `{password}` inicia alta; `POST /api/auth/mfa/confirm` `{totp}` confirma y entrega códigos de recuperación una vez. `POST /api/auth/password` `{currentPassword,password}` cambia contraseña y revoca otras sesiones. Login acepta TOTP o un código de recuperación en `totp`. `REQUIRE_MFA=true` bloquea módulos administrativos de roles fiscales hasta activar MFA.

## Administración

Roles `admin`, `accountant`, `staff`, `editor`. Admin y accountant pueden aprobar; staff concilia y captura; editor sólo contenido. Permisos siempre comprobados en servidor.

- `GET /api/admin/summary` → `{counts:{requests,pending,issued,contacts,tickets},provider:{configured,mode},approvalMode:'all'}`.
- `GET /api/admin/requests` → `{requests:[...]}`. Registro: `{id,branchId,ticketNumber,ticketDate,total,rfc,legalName,postalCode,taxRegime,cfdiUse,email,status,createdAt,updatedAt,publicNote?,internalNote?,ticketId?,invoiceId?,uuid?}`.
- `GET /api/admin/requests/:id` → `{request,ticket,events}`.
- `POST /api/admin/requests/:id/action` `{action:'reconcile'|'approve'|'request_correction'|'emit'|'refresh'|'cancel'|'email'|'reset_access',verified?,note?,ticketId?,cancellationMotive?,substitutionUuid?}` → `{request}`. Aprobar requiere ticket conciliado y `verified:true`. `reset_access` entrega además `token` y revoca el anterior. `email` requiere comprobante emitido y correo, y envía mediante el proveedor. Cancelación usa proveedor y estado real.
- `POST /api/admin/requests` mismo payload de autoservicio → `{id,token,status}` (solicitud asistida).
- `GET /api/admin/tickets` → `{tickets:[...]}`.
- `POST /api/admin/tickets/import` `{csv}` → `{imported,skipped,errors:[...]}`. CSV UTF-8 encabezados `branchId,ticketNumber,ticketDate,total,paymentForm,description,productKey,unitKey,taxRate,alreadyInvoiced`. Cada fila una venta consolidada; no emitir si campos fiscales no verificados o global/existing true. Validación completa y reporte; idempotente por sucursal/folio/fecha. La contadora verifica consolidación y clasificación antes de aprobar.
- `GET /api/admin/contacts` → `{contacts:[...]}`; `POST /api/admin/contacts/:id` `{status:'new'|'in_progress'|'closed'}` → `{contact}`.
- `PUT /api/admin/content` `{content}` → `{content}`; evitar sobrescritura obsoleta usando `version` si backend lo entrega. Editor permitido.
- `GET /api/admin/users` → `{users:[...]}`; `POST /api/admin/users` `{username,password,role}` → `{user}`. `POST /api/admin/users/:id` `{disabled:boolean}` desactiva/reactiva y revoca sesiones; no permite autodesactivación. Admin solamente. Nunca devuelve hash ni secreto MFA.
- `GET /api/admin/audit` → `{events:[...]}` (admin/accountant).
- `GET /api/admin/settings` → `{provider:{configured,mode},approvalMode:'all'}`. Claves nunca API; configuración env.

Estados: `received`, `needs_reconciliation`, `in_review`, `correction_requested`, `approved`, `issuing`, `pending_confirmation`, `issued`, `failed`, `cancellation_pending`, `cancelled`. Toda solicitud inicial sin venta pasa needs_reconciliation; encontrada y válida puede in_review. Aprobación obligatoria siempre. Emisión protegida contra concurrencia, reintentos inseguros y ventas previamente facturadas.

Proveedor opcional Facturapi, desactivado sin variables de entorno. Requiere clave y ambiente compatibles, CP de expedición por sucursal en `FACTURAPI_BRANCH_ZIPS` y habilitación adicional para modo live. El POST de emisión no se reintenta automáticamente. Las consultas de recuperación se ejecutan cada 60 segundos. No mezclar pruebas y producción: las pruebas automatizadas inyectan un proveedor simulado y la revisión de navegador usa una base aislada.
