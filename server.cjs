'use strict';
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {openStore} = require('./server/store.cjs');
const {createProvider} = require('./server/provider.cjs');
const v = require('./server/validation.cjs');
const totp = require('./server/totp.cjs');
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const secret = () => crypto.randomBytes(32).toString('base64url');
const id = prefix => prefix + '-' + crypto.randomBytes(8).toString('hex');
const now = () => new Date().toISOString();
const roles = ['admin','accountant','staff','editor'];
const fiscalRoles = ['admin','accountant'];
const operations = ['admin','accountant','staff'];
function passwordHash(password) {
  v.text(password, 'Contraseña', 256);
  if (password.length < 12) v.fail('La contraseña debe tener al menos 12 caracteres.');
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(password,salt,64).toString('hex');
}
function passwordMatches(password, stored) {
  if (typeof password !== 'string' || password.length > 256) return false;
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(password,salt,64);
  return crypto.timingSafeEqual(actual,Buffer.from(expected,'hex'));
}
function createApp(options={}) {
  const root=__dirname, env=options.env || process.env;
  const publicDir=path.resolve(options.publicDir || path.join(root,'tacos-nativitas'));
  const dataDir=path.resolve(options.dataDir || env.NATIVITAS_DATA_DIR || path.join(root,'var'));
  const seed=options.seed || JSON.parse(fs.readFileSync(path.join(root,'data/content.json'),'utf8'));
  const db=openStore(options.database || path.join(dataDir,'nativitas.sqlite'),seed);
  const provider=options.provider || createProvider(env);
  const setupToken=options.setupToken || secret();
  const locks=new Set(), buckets=new Map();
  const siteUrl=env.SITE_URL ? new URL(env.SITE_URL) : null;
  const secure=siteUrl?.protocol==='https:';
  const cookieName='nativitas_session';
  const dummyHash=passwordHash(secret());
  const count=table => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  const content=() => {const row=db.prepare('SELECT * FROM content WHERE id=1').get();return {...JSON.parse(row.json),version:row.version};};
  const audit=(actor,action,target,note='') => db.prepare('INSERT INTO audit(actor,action,target,note,created_at) VALUES(?,?,?,?,?)').run(actor,action,target,note,now());
  const getRequest=key => {const row=db.prepare('SELECT json FROM requests WHERE id=?').get(key);if(!row)v.fail('Solicitud no encontrada.',404);return JSON.parse(row.json);};
  const getTicket=key => {const row=db.prepare('SELECT * FROM tickets WHERE id=?').get(key);return row?{...JSON.parse(row.json),reservedRequest:row.reserved_request,invoiceId:row.invoice_id}:null;};
  const saveRequest=request => {request.updatedAt=now();db.prepare('UPDATE requests SET status=?,json=? WHERE id=?').run(request.status,JSON.stringify(request),request.id);};
  function transaction(fn) {db.exec('BEGIN IMMEDIATE');try {const value=fn();db.exec('COMMIT');return value;}catch(e){db.exec('ROLLBACK');throw e;}}
  function limit(key,max,period=15*60000) {
    const timestamp=Date.now();
    if(buckets.size>10000)for(const [k,b] of buckets)if(b.end<timestamp)buckets.delete(k);
    const b=buckets.get(key)||{n:0,end:timestamp+period};
    if(b.end<timestamp){b.n=0;b.end=timestamp+period;}
    b.n++;buckets.set(key,b);if(b.n>max)v.fail('Demasiados intentos. Espera unos minutos antes de intentar otra vez.',429,'rate_limited');
  }
  function createUser(username,password,role='admin') {
    username=v.text(username,'Usuario',80).toLowerCase();
    if(!/^[a-z0-9._@-]{3,80}$/.test(username))v.fail('Usuario: usa al menos 3 letras, números, punto, guion o @.');
    if(!roles.includes(role))v.fail('Rol inválido.');
    const user={id:id('usr'),username,role,createdAt:now()};
    if(db.prepare('SELECT id FROM users WHERE username=?').get(username))v.fail('El usuario ya existe.',409);
    db.prepare('INSERT INTO users(id,username,password_hash,role,created_at) VALUES(?,?,?,?,?)').run(user.id,username,passwordHash(password),role,user.createdAt);
    return user;
  }
  function session(req) {
    const raw=(req.headers.cookie||'').split(';').map(p=>p.trim()).find(p=>p.startsWith(cookieName+'='))?.slice(cookieName.length+1);
    if(!raw || raw.length>100)return null;
    const s=db.prepare('SELECT s.*,u.username,u.role,u.mfa_secret FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.hash=? AND expires>? AND u.disabled=0').get(hash(raw),Date.now());
    return s?{user:{id:s.user_id,username:s.username,role:s.role,mfaEnabled:!!s.mfa_secret},csrfToken:s.csrf,sessionHash:s.hash}:null;
  }
  function startSession(res,user) {
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    const token=secret(),csrfToken=secret();
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token),user.id,csrfToken,Date.now()+8*3600000);
    res.setHeader('Set-Cookie',`${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${secure?'; Secure':''}`);
    return {user:{id:user.id,username:user.username,role:user.role,mfaEnabled:!!user.mfa_secret},csrfToken};
  }
  function authorize(req,allowed) {
    const s=session(req);if(!s)v.fail('Inicia sesión para continuar.',401,'unauthorized');
    if(allowed && !allowed.includes(s.user.role))v.fail('Tu cuenta no tiene permiso para esta operación.',403,'forbidden');
    if(!['GET','HEAD'].includes(req.method) && req.headers['x-csrf-token']!==s.csrfToken)v.fail('Sesión de formulario inválida; vuelve a entrar.',403,'csrf');
    if(env.REQUIRE_MFA==='true'&&fiscalRoles.includes(s.user.role)&&!s.user.mfaEnabled&&new URL(req.url,'http://localhost').pathname.startsWith('/api/admin/'))v.fail('Activa la verificación en dos pasos en Seguridad de la cuenta.',403,'mfa_required');
    return s;
  }
  function authorizePublic(input) {
    const key=v.text(input.id,'Folio',100), token=v.text(input.token,'Código privado',150);
    const row=db.prepare('SELECT token_hash FROM requests WHERE id=?').get(key);
    const tokenHash=hash(token);
    if(!row || !crypto.timingSafeEqual(Buffer.from(row.token_hash),Buffer.from(tokenHash)))v.fail('Folio o código privado incorrecto.',404);
    return getRequest(key);
  }
  function publicRequest(request) {
    const {id,branchId,ticketNumber,ticketDate,total,rfc,legalName,postalCode,taxRegime,cfdiUse,email,status,createdAt,updatedAt,publicNote,uuid,providerMode}=request;
    return {id,branchId,ticketNumber,ticketDate,total,rfc,legalName,postalCode,taxRegime,cfdiUse,email,status,createdAt,updatedAt,publicNote,uuid,providerMode,downloadAvailable:['issued','cancelled','cancellation_pending'].includes(status)&&!!request.invoiceId};
  }
  function matchTicket(request,ticket) {
    if(!ticket || ticket.branchId!==request.branchId || ticket.ticketNumber!==request.ticketNumber || ticket.ticketDate!==request.ticketDate || ticket.totalCents!==request.totalCents)v.fail('El ticket no coincide con sucursal, folio, fecha e importe.',409);
    if(ticket.alreadyInvoiced || ticket.invoiceId)v.fail('La venta ya está facturada o incluida en una global; requiere conciliación contable externa.',409);
    if(ticket.reservedRequest && ticket.reservedRequest!==request.id)v.fail('El ticket está reservado por otra solicitud.',409);
  }
  function createRequest(input,actor=null) {
    const sale=v.sale(input,content()), fiscal=v.fiscal(input),key=id('SOL'),token=secret();
    const request={id:key,...sale,...fiscal,status:'needs_reconciliation',createdAt:now(),updatedAt:now(),revision:1,publicNote:'Recibimos tu solicitud. Verificaremos tu ticket y tus datos.',idempotencyKey:crypto.randomUUID()};
    transaction(()=>{
      if(db.prepare('SELECT id FROM requests WHERE branch_id=? AND ticket_number=? AND ticket_date=?').get(sale.branchId,sale.ticketNumber,sale.ticketDate))v.fail('Ya existe una solicitud para este ticket. Consulta tu folio o pide ayuda en sucursal.',409,'duplicate_request');
      const row=db.prepare('SELECT id FROM tickets WHERE branch_id=? AND ticket_number=? AND ticket_date=?').get(sale.branchId,sale.ticketNumber,sale.ticketDate);
      if(row){const ticket=getTicket(row.id);try{matchTicket(request,ticket);request.ticketId=ticket.id;request.status='in_review';}catch(e){if(!(e instanceof v.HttpError))throw e;}}
      db.prepare('INSERT INTO requests VALUES(?,?,?,?,?,?,?)').run(key,sale.branchId,sale.ticketNumber,sale.ticketDate,hash(token),request.status,JSON.stringify(request));
      audit(actor,'request_created',key);
    });
    return {id:key,token,status:request.status};
  }
  async function captureProvider(request,result) {
    if(!result || typeof result.id!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(result.id))v.fail('El proveedor no confirmó un identificador válido.',502,'provider_uncertain');
    if(result.external_id && result.external_id!==request.id)v.fail('La respuesta no corresponde a esta solicitud.',502,'provider_uncertain');
    if(typeof result.total==='number' && Math.round(result.total*100)!==request.totalCents)v.fail('El importe del proveedor no coincide. Se requiere conciliación.',502,'provider_uncertain');
    if(result.customer?.tax_id && result.customer.tax_id!==request.rfc)v.fail('El RFC del proveedor no coincide.',502,'provider_uncertain');
    request.invoiceId=result.id;request.providerMode=provider.info.mode;
    if(result.status==='canceled')request.status='cancelled';
    else if(['pending','verifying'].includes(result.cancellation_status))request.status='cancellation_pending';
    else if(result.status==='valid' && /^[0-9a-f-]{36}$/i.test(result.uuid||'')){request.status='issued';request.uuid=result.uuid;}
    else if(result.status==='failed')request.status='failed';
    else request.status='pending_confirmation';
    request.publicNote={issued:provider.info.mode==='test'?'Comprobante de prueba, sin validez fiscal.':'Tu factura está emitida y lista para descargar.',cancelled:'La cancelación fue confirmada.',cancellation_pending:'La cancelación está pendiente de confirmación.',failed:'El proveedor informó un fallo. Nuestro equipo revisará el caso.',pending_confirmation:'La emisión está pendiente de confirmación.'}[request.status];
    transaction(()=>{
      saveRequest(request);
      if(request.ticketId)db.prepare('UPDATE tickets SET invoice_id=?,reserved_request=? WHERE id=?').run(request.invoiceId,request.id,request.ticketId);
      audit('provider','provider_status',request.id,request.status);
    });
    if(request.status==='issued') {
      // Archive immutable original files. A download failure never reverses issuance.
      try {for(const format of ['xml','pdf']){
        const bytes=await provider.download(request.invoiceId,format);
        await fsp.mkdir(path.join(dataDir,'invoices',request.id),{recursive:true,mode:0o700});
        await fsp.writeFile(path.join(dataDir,'invoices',request.id,format),bytes,{mode:0o600,flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
      }}catch {audit('system','document_archive_pending',request.id);}
    }
    return request;
  }
  async function action(key,input,user) {
    if(locks.has(key))v.fail('La solicitud está procesándose. Consulta su estado en un momento.',409);
    locks.add(key);
    try {
      let request=getRequest(key);const type=input.action;
      if(request.invoiceId&&request.providerMode&&request.providerMode!==provider.info.mode)v.fail('El ambiente configurado no coincide con el de este comprobante. No mezcles pruebas y producción.',409);
      if(['approve','emit','refresh','cancel','email'].includes(type)&&!fiscalRoles.includes(user.role))v.fail('Esta acción corresponde a la contadora o al administrador.',403);
      if(type==='reconcile') {
        if(!['needs_reconciliation','in_review'].includes(request.status))v.fail('Este estado no permite cambiar la conciliación.',409);
        const ticket=getTicket(v.text(input.ticketId,'Ticket',100));matchTicket(request,ticket);
        request.ticketId=ticket.id;request.status='in_review';request.approvedRevision=null;saveRequest(request);
      } else if(type==='approve') {
        if(!['in_review'].includes(request.status))v.fail('Sólo se aprueban solicitudes conciliadas en revisión.',409);
        if(input.verified!==true)v.fail('Confirma que revisaste venta, datos fiscales, impuestos y facturación previa.');
        matchTicket(request,getTicket(request.ticketId));
        request.status='approved';request.approvedRevision=request.revision;request.approvedBy=user.id;request.approvedAt=now();
        transaction(()=>{db.prepare('UPDATE tickets SET reserved_request=? WHERE id=?').run(request.id,request.ticketId);saveRequest(request);});
      } else if(type==='request_correction') {
        if(!['needs_reconciliation','in_review','approved','correction_requested','failed'].includes(request.status)||request.invoiceId)v.fail('No se puede corregir una factura en emisión o emitida.',409);
        request.publicNote=v.text(input.note,'Motivo de corrección',1000);request.status='correction_requested';request.approvedRevision=null;saveRequest(request);
      } else if(type==='reset_access') {
        const token=secret();db.prepare('UPDATE requests SET token_hash=? WHERE id=?').run(hash(token),key);audit(user.id,'reset_access',key);return {request,token};
      } else if(type==='emit') {
        if(!provider.info.configured)v.fail('El proveedor está pendiente de configuración. La aprobación queda guardada.',503,'provider_disabled');
        provider.assertReady?.(request);
        let ticket;
        transaction(()=>{
          request=getRequest(key);
          if(request.status!=='approved'||request.approvedRevision!==request.revision)v.fail('Se requiere aprobación vigente de la contadora.',409);
          ticket=getTicket(request.ticketId);matchTicket(request,ticket);
          request.status='issuing';request.publicNote='La emisión se está procesando.';saveRequest(request);audit(user.id,'issuance_started',key);
        });
        try {await captureProvider(request,await provider.create(request,ticket));}
        catch(e){request=getRequest(key);request.status=e.code==='provider_rejected'?'failed':'pending_confirmation';request.approvedRevision=null;request.publicNote=request.status==='failed'?'El proveedor rechazó la emisión. El equipo revisará los datos.':'La emisión está pendiente de confirmación. No se enviará de nuevo hasta conciliar el resultado.';saveRequest(request);audit(user.id,'issuance_error',key,e.code||'unknown');throw e;}
      } else if(type==='refresh') {
        if(!['pending_confirmation','issued','cancellation_pending','failed'].includes(request.status))v.fail('Este estado no requiere consulta al proveedor.',409);
        const result=request.invoiceId?await provider.get(request.invoiceId):await provider.find(request.id);
        if(!result)v.fail('El proveedor todavía no confirma el resultado. Mantén la solicitud en conciliación; no la emitas de nuevo.',409);
        await captureProvider(request,result);
      } else if(type==='email') {
        if(request.status!=='issued'||!request.email)v.fail('Se requiere factura emitida y correo del cliente.',409);
        if(request.emailStatus==='sending'||request.emailStatus==='uncertain')v.fail('El resultado del envío está pendiente. Comprueba la entrega antes de reintentar.',409);
        request.emailStatus='sending';saveRequest(request);
        try {await provider.email(request.invoiceId,request.email);request.emailStatus='sent';request.emailedAt=now();saveRequest(request);}
        catch(e){request.emailStatus=e.code==='provider_rejected'?'failed':'uncertain';saveRequest(request);throw e;}
      } else if(type==='cancel') {
        if(request.status!=='issued')v.fail('Sólo se pueden solicitar cancelaciones de facturas emitidas.',409);
        if(!['01','02','03','04'].includes(input.cancellationMotive))v.fail('Selecciona un motivo de cancelación válido.');
        if(input.cancellationMotive==='01'&&!/^[0-9a-f-]{36}$/i.test(input.substitutionUuid||''))v.fail('El motivo 01 requiere el UUID del comprobante sustituto.');
        request.status='cancellation_pending';saveRequest(request);
        try {await captureProvider(request,await provider.cancel(request.invoiceId,input.cancellationMotive,input.substitutionUuid));}
        catch(e){if(e.code==='provider_rejected'){request.status='issued';saveRequest(request);}throw e;}
      } else v.fail('Acción desconocida.');
      audit(user.id,type,key,input.note? v.text(input.note,'Nota',1000):'');
      return {request:getRequest(key)};
    } finally {locks.delete(key);}
  }
  async function body(req) {
    if(!String(req.headers['content-type']||'').startsWith('application/json'))v.fail('Se requiere Content-Type application/json.',415);
    let size=0;const parts=[];
    for await(const chunk of req){size+=chunk.length;if(size>2000000)v.fail('La solicitud excede 2 MB.',413);parts.push(chunk);}
    try {const data=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data;}catch {v.fail('JSON inválido.');}
  }
  const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));};
  async function handler(req,res) {
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Cache-Control','no-store');if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
    try {
      const host=req.headers.host||'';
      if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) && host!==siteUrl?.host)v.fail('Host no permitido.',400);
      const url=new URL(req.url,'http://'+host);const route=url.pathname;
      const ip=req.socket.remoteAddress||'unknown';
      if(!['GET','HEAD','POST','PUT'].includes(req.method))v.fail('Método no permitido.',405);
      if(!['GET','HEAD'].includes(req.method)) {
        const origin=req.headers.origin;
        if(origin && origin!==`http://${host}` && origin!==siteUrl?.origin && !(secure&&origin===`https://${host}`))v.fail('Origen no permitido.',403);
        limit('write:'+ip,180);
      }
      if(route==='/api/auth/session'&&req.method==='GET') {const s=session(req);return json(res,{user:s?.user||null,csrfToken:s?.csrfToken,setupRequired:count('users')===0});}
      if(route==='/api/auth/setup'&&req.method==='POST') {
        limit('setup:'+ip,6);const input=await body(req);
        if(count('users') || typeof input.setupToken!=='string' || hash(input.setupToken)!==hash(setupToken))v.fail('Configuración no disponible o código inválido.',403);
        const user=createUser(input.username,input.password);audit(user.id,'setup',user.id);return json(res,startSession(res,user),201);
      }
      if(route==='/api/auth/login'&&req.method==='POST') {
        limit('login:'+ip,15);const input=await body(req),username=v.text(input.username,'Usuario',80).toLowerCase();limit('login-user:'+username,20);
        const user=db.prepare('SELECT * FROM users WHERE username=?').get(username);
        const valid=passwordMatches(input.password,user?.password_hash||dummyHash);
        if(!user||!valid||user.disabled)v.fail('Usuario o contraseña incorrectos.',401);
        if(user.mfa_secret){
          const step=totp.verify(user.mfa_secret,input.totp,user.mfa_last_step);
          if(step!==null)db.prepare('UPDATE users SET mfa_last_step=? WHERE id=?').run(step,user.id);
          else {const recovery=JSON.parse(user.mfa_recovery||'[]'), index=recovery.indexOf(hash(String(input.totp||'')));
            if(index<0)v.fail('Introduce un código válido del autenticador o un código de recuperación sin usar.',401,'mfa_required');
            recovery.splice(index,1);db.prepare('UPDATE users SET mfa_recovery=? WHERE id=?').run(JSON.stringify(recovery),user.id);
          }
        }
        audit(user.id,'login',user.id);return json(res,startSession(res,user));
      }
      if(route==='/api/auth/security'&&req.method==='GET'){const s=authorize(req);return json(res,{mfaEnabled:s.user.mfaEnabled,required:env.REQUIRE_MFA==='true'&&fiscalRoles.includes(s.user.role)});}
      if(route==='/api/auth/mfa/begin'&&req.method==='POST'){
        const s=authorize(req),input=await body(req);limit('security:'+s.user.id,10);const user=db.prepare('SELECT * FROM users WHERE id=?').get(s.user.id);
        if(!passwordMatches(input.password,user.password_hash))v.fail('Contraseña actual incorrecta.',403);if(user.mfa_secret)v.fail('La verificación en dos pasos ya está activa.',409);
        const value=totp.newSecret();db.prepare('UPDATE users SET mfa_pending=? WHERE id=?').run(value,user.id);return json(res,{secret:value,uri:`otpauth://totp/Nativitas:${encodeURIComponent(user.username)}?secret=${value}&issuer=Nativitas&algorithm=SHA1&digits=6&period=30`});
      }
      if(route==='/api/auth/mfa/confirm'&&req.method==='POST'){
        const s=authorize(req),input=await body(req);limit('security:'+s.user.id,10);const user=db.prepare('SELECT * FROM users WHERE id=?').get(s.user.id),step=user.mfa_pending?totp.verify(user.mfa_pending,input.totp):null;
        if(step===null)v.fail('Código inválido. Verifica la hora del autenticador.');const recoveryCodes=Array.from({length:8},()=>crypto.randomBytes(9).toString('hex'));
        db.prepare('UPDATE users SET mfa_secret=mfa_pending,mfa_pending=NULL,mfa_recovery=?,mfa_last_step=? WHERE id=?').run(JSON.stringify(recoveryCodes.map(hash)),step,user.id);db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').run(user.id,s.sessionHash);audit(user.id,'mfa_enabled',user.id);return json(res,{recoveryCodes});
      }
      if(route==='/api/auth/password'&&req.method==='POST'){
        const s=authorize(req),input=await body(req);limit('security:'+s.user.id,10);const user=db.prepare('SELECT * FROM users WHERE id=?').get(s.user.id);
        if(!passwordMatches(input.currentPassword,user.password_hash))v.fail('Contraseña actual incorrecta.',403);db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(passwordHash(input.password),user.id);db.prepare('DELETE FROM sessions WHERE user_id=? AND hash<>?').run(user.id,s.sessionHash);audit(user.id,'password_changed',user.id);return json(res,{ok:true});
      }
      if(route==='/api/auth/logout'&&req.method==='POST') {const s=authorize(req);db.prepare('DELETE FROM sessions WHERE hash=?').run(s.sessionHash);res.setHeader('Set-Cookie',`${cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure?'; Secure':''}`);return json(res,{ok:true});}
      if(route==='/api/public/content'&&req.method==='GET')return json(res,{content:content()});
      if(route==='/api/public/contact'&&req.method==='POST') {
        limit('contact:'+ip,12);const input=await body(req);
        const contact={id:id('MSG'),name:v.text(input.name,'Nombre',150),type:input.type==='event'?'event':'contact',email:v.text(input.email,'Correo',254,true),phone:v.text(input.phone,'Teléfono',30,true),branchId:v.text(input.branchId,'Sucursal',60,true),message:v.text(input.message,'Mensaje',3000),status:'new',createdAt:now()};
        if(contact.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))v.fail('Correo inválido.');
        if(!contact.email&&!contact.phone)v.fail('Agrega un teléfono o correo para responderte.');
        if(contact.branchId&&!content().branches.some(b=>b.id===contact.branchId))v.fail('Sucursal desconocida.');
        if(contact.type==='event'){contact.eventDate=v.date(input.eventDate);contact.guests=Number(input.guests);if(!Number.isInteger(contact.guests)||contact.guests<1||contact.guests>10000)v.fail('Indica de 1 a 10000 invitados.');}
        db.prepare('INSERT INTO contacts VALUES(?,?)').run(contact.id,JSON.stringify(contact));return json(res,{id:contact.id},201);
      }
      if(route==='/api/public/invoice-requests'&&req.method==='POST'){limit('invoice-new:'+ip,10);return json(res,createRequest(await body(req)),201);}
      if(['/api/public/invoice-status','/api/public/invoice-correction','/api/public/invoice-file'].includes(route)&&req.method==='POST') {
        limit('invoice-lookup:'+ip,60);const input=await body(req);const request=authorizePublic(input);
        if(route.endsWith('invoice-correction')) {
          if(request.status!=='correction_requested')v.fail('La solicitud no está abierta a correcciones.',409);
          Object.assign(request,v.fiscal(input));request.revision++;request.idempotencyKey=crypto.randomUUID();request.approvedRevision=null;request.status=request.ticketId?'in_review':'needs_reconciliation';request.publicNote='Recibimos tus correcciones. La contadora revisará nuevamente.';saveRequest(request);audit('customer','corrected',request.id);
        }
        if(route.endsWith('invoice-file'))return await download(res,request,input.format);
        return json(res,{request:publicRequest(request)});
      }
      if(route.startsWith('/api/admin/')) {
        const s=authorize(req);const user=s.user;const can=allowed=>{if(!allowed.includes(user.role))v.fail('No tienes permiso para este módulo.',403);};
        if(route==='/api/admin/settings'&&req.method==='GET'){can(fiscalRoles);return json(res,{provider:provider.info,approvalMode:'all'});}
        if(route==='/api/admin/summary'&&req.method==='GET'){can(operations);return json(res,{counts:{requests:count('requests'),pending:db.prepare("SELECT COUNT(*) AS n FROM requests WHERE status NOT IN ('issued','cancelled')").get().n,issued:db.prepare("SELECT COUNT(*) AS n FROM requests WHERE status='issued'").get().n,contacts:count('contacts'),tickets:count('tickets')},provider:provider.info,approvalMode:'all'});}
        if(route==='/api/admin/content'&&req.method==='PUT') {
          can(['admin','editor']);const input=await body(req),current=content();
          if(input.content?.version!==current.version)v.fail('El contenido cambió. Recarga antes de guardar.',409,'version_conflict');
          const cleaned=v.contentValue(input.content);db.prepare('UPDATE content SET version=version+1,json=? WHERE id=1').run(JSON.stringify(cleaned));audit(user.id,'content_updated','content');return json(res,{content:content()});
        }
        if(route==='/api/admin/requests'&&req.method==='GET'){can(operations);return json(res,{requests:db.prepare('SELECT json FROM requests ORDER BY rowid DESC LIMIT 1000').all().map(r=>JSON.parse(r.json))});}
        if(route==='/api/admin/requests'&&req.method==='POST'){can(operations);return json(res,createRequest(await body(req),user.id),201);}
        let match=route.match(/^\/api\/admin\/requests\/([a-zA-Z0-9-]+)(?:\/(action|file))?$/);
        if(match){can(operations);const request=getRequest(match[1]);if(req.method==='GET'&&!match[2])return json(res,{request,ticket:request.ticketId?getTicket(request.ticketId):null,events:db.prepare('SELECT * FROM audit WHERE target=? ORDER BY id DESC').all(request.id)});if(req.method==='POST'&&match[2]==='action')return json(res,await action(match[1],await body(req),user));if(req.method==='POST'&&match[2]==='file')return await download(res,request,(await body(req)).format);}
        if(route==='/api/admin/tickets'&&req.method==='GET'){can(operations);return json(res,{tickets:db.prepare('SELECT id FROM tickets ORDER BY rowid DESC LIMIT 1000').all().map(r=>getTicket(r.id))});}
        if(route==='/api/admin/tickets/import'&&req.method==='POST') {
          can(operations);const rows=v.parseCsv((await body(req)).csv);const result={imported:0,skipped:0,errors:[]};
          transaction(()=>{for(const row of rows){try {
            if(!row.value)v.fail('Cantidad de columnas incorrecta.');const ticket=v.ticket(row.value,content());
            const existing=db.prepare('SELECT json FROM tickets WHERE branch_id=? AND ticket_number=? AND ticket_date=?').get(ticket.branchId,ticket.ticketNumber,ticket.ticketDate);
            if(existing){const old=JSON.parse(existing.json);if(Object.keys(ticket).some(k=>ticket[k]!==old[k]))v.fail('El ticket existente contiene otros datos. No se sobrescribió.');result.skipped++;continue;}
            ticket.id=id('TKT');ticket.importedAt=now();db.prepare('INSERT INTO tickets(id,branch_id,ticket_number,ticket_date,json) VALUES(?,?,?,?,?)').run(ticket.id,ticket.branchId,ticket.ticketNumber,ticket.ticketDate,JSON.stringify(ticket));result.imported++;
          }catch(e){if(e instanceof v.HttpError)result.errors.push({line:row.line,error:e.message});else throw e;}}
          audit(user.id,'tickets_imported',id('LOT'),JSON.stringify(result));});return json(res,result);
        }
        if(route==='/api/admin/contacts'&&req.method==='GET'){can(operations);return json(res,{contacts:db.prepare('SELECT json FROM contacts ORDER BY rowid DESC LIMIT 1000').all().map(r=>JSON.parse(r.json))});}
        match=route.match(/^\/api\/admin\/contacts\/([a-zA-Z0-9-]+)$/);
        if(match&&req.method==='POST'){can(operations);const input=await body(req);if(!['new','in_progress','closed'].includes(input.status))v.fail('Estado inválido.');const row=db.prepare('SELECT json FROM contacts WHERE id=?').get(match[1]);if(!row)v.fail('Mensaje no encontrado.',404);const contact={...JSON.parse(row.json),status:input.status,updatedAt:now()};db.prepare('UPDATE contacts SET json=? WHERE id=?').run(JSON.stringify(contact),contact.id);audit(user.id,'contact_status',contact.id,input.status);return json(res,{contact});}
        if(route==='/api/admin/users'&&req.method==='GET'){can(['admin']);return json(res,{users:db.prepare('SELECT id,username,role,created_at AS createdAt,disabled,mfa_secret IS NOT NULL AS mfaEnabled FROM users ORDER BY created_at').all()});}
        if(route==='/api/admin/users'&&req.method==='POST'){can(['admin']);const input=await body(req),created=createUser(input.username,input.password,input.role);audit(user.id,'user_created',created.id,created.role);return json(res,{user:created},201);}
        match=route.match(/^\/api\/admin\/users\/([a-zA-Z0-9-]+)$/);
        if(match&&req.method==='POST'){can(['admin']);const input=await body(req);if(match[1]===user.id)v.fail('No puedes desactivar tu propia cuenta.');if(typeof input.disabled!=='boolean')v.fail('Estado inválido.');if(!db.prepare('SELECT id FROM users WHERE id=?').get(match[1]))v.fail('Usuario no encontrado.',404);db.prepare('UPDATE users SET disabled=? WHERE id=?').run(Number(input.disabled),match[1]);db.prepare('DELETE FROM sessions WHERE user_id=?').run(match[1]);audit(user.id,'user_access_changed',match[1],input.disabled?'disabled':'enabled');return json(res,{ok:true});}
        if(route==='/api/admin/audit'&&req.method==='GET'){can(fiscalRoles);return json(res,{events:db.prepare('SELECT a.*,u.username FROM audit a LEFT JOIN users u ON a.actor=u.id ORDER BY a.id DESC LIMIT 500').all()});}
        v.fail('Ruta administrativa no encontrada.',404);
      }
      if(route.startsWith('/api/'))v.fail('Ruta no encontrada.',404);
      if(req.method!=='GET'&&req.method!=='HEAD')v.fail('Método no permitido.',405);
      if(route==='/robots.txt'){res.setHeader('Content-Type','text/plain');return res.end('User-agent: *\nDisallow: /admin.html\nDisallow: /api/\n'+(siteUrl?`Sitemap: ${siteUrl.origin}/sitemap.xml\n`:''));}
      const pages=['index','menu','sucursales','nosotros','servicios','contacto','facturacion','privacidad'];
      if(route==='/sitemap.xml'&&siteUrl){res.setHeader('Content-Type','application/xml');return res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+pages.map(p=>`<url><loc>${siteUrl.origin}/${p}.html</loc></url>`).join('')+'</urlset>');}
      const relative=route==='/'?'index.html':decodeURIComponent(route.slice(1));
      const originalSvgAssets=new Set(['assets/trompo/contacto.svg','assets/trompo/facturacion.svg','assets/trompo/menu.svg','assets/trompo/quienes somos.svg','assets/trompo/Servicos.svg','assets/trompo/sucursales.svg','assets/mascota.svg','assets/mascota-blanca.svg']);
      const allowed=originalSvgAssets.has(relative)||/^(?:[a-z0-9-]+\.html|favicon\.ico|assets\/[a-z0-9-]+\.(?:css|js|json)|assets\/optimized\/[a-z0-9-]+\.webp)$/.test(relative);
      if(!allowed)v.fail('Recurso no encontrado.',404);
      if(relative==='assets/content.json')return json(res,content());
      let file=path.join(publicDir,relative),bytes;
      try {bytes=await fsp.readFile(file);}catch {if(relative.endsWith('.html')){file=path.join(publicDir,'404.html');bytes=await fsp.readFile(file);res.statusCode=404;}else v.fail('Recurso no encontrado.',404);}
      const ext=path.extname(file),mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.json':'application/json'}[ext];
      if(ext==='.html'&&siteUrl&&pages.includes(path.basename(file,'.html'))){
        const escape=s=>String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
        const canonical=siteUrl.origin+'/'+path.basename(file);
        bytes=Buffer.from(bytes.toString('utf8').replace('</head>',`<link rel="canonical" href="${escape(canonical)}"><meta property="og:url" content="${escape(canonical)}"></head>`).replace('content="/assets/optimized/hero.webp"',`content="${escape(siteUrl.origin)}/assets/optimized/hero.webp"`));
      }
      if(ext==='.html')bytes=Buffer.from(bytes.toString('utf8').replace(/((?:src|href)="\/assets\/([a-z0-9-]+\.(?:js|css)))(")/g,(match,prefix,name,quote)=>`${prefix}?v=${fs.statSync(path.join(publicDir,'assets',name)).mtimeMs}${quote}`));
      if(['.js','.css','.json'].includes(ext))res.setHeader('Cache-Control','no-cache');
      else if(ext!=='.html')res.setHeader('Cache-Control','public, max-age=3600');
      if(relative==='admin.html')res.setHeader('X-Robots-Tag','noindex, nofollow');
      res.setHeader('Content-Type',mime);res.setHeader('Content-Length',bytes.length);res.end(req.method==='HEAD'?undefined:bytes);
    }catch(e){if(res.headersSent){res.end();return;}const status=e instanceof v.HttpError?e.status:500;if(status===500)console.error('Error interno en la solicitud:',e.code||e.name);json(res,{error:status===500?'No pudimos completar la operación. Intenta nuevamente o contacta al equipo.':e.message,code:e.code||'internal_error'},status);}
  }
  async function download(res,request,format) {
    if(!['xml','pdf'].includes(format))v.fail('Formato inválido.');
    if(!['issued','cancellation_pending','cancelled'].includes(request.status)||!request.invoiceId)v.fail('La factura aún no está disponible.',409);
    const file=path.join(dataDir,'invoices',request.id,format);let bytes;
    try {bytes=await fsp.readFile(file);}catch {if(request.providerMode&&request.providerMode!==provider.info.mode)v.fail('Configura el ambiente correspondiente al comprobante.',409);bytes=await provider.download(request.invoiceId,format);await fsp.mkdir(path.dirname(file),{recursive:true,mode:0o700});await fsp.writeFile(file,bytes,{mode:0o600});}
    res.setHeader('Content-Type',format==='pdf'?'application/pdf':'application/xml');res.setHeader('Content-Disposition',`attachment; filename="${request.id}.${format}"`);res.end(bytes);
  }
  const server=http.createServer(handler);server.requestTimeout=30000;server.headersTimeout=15000;
  let pollingTask=null,closing=false;
  const poller=provider.info.configured?setInterval(()=>{
    if(pollingTask||closing)return;
    pollingTask=(async()=>{for(const row of db.prepare("SELECT id FROM requests WHERE status IN ('pending_confirmation','cancellation_pending') LIMIT 20").all()){
      if(closing)break;if(locks.has(row.id))continue;
      try{await action(row.id,{action:'refresh'},{id:'system',role:'accountant'});}catch{}
    }})().catch(()=>{console.error('No se pudo completar la consulta periódica del proveedor.');}).finally(()=>{pollingTask=null;});
  },60000):null;
  poller?.unref();
  return {server,db,setupToken,createUser,content,provider,close:async()=>{closing=true;if(poller)clearInterval(poller);await new Promise(resolve=>server.close(resolve));if(pollingTask)await pollingTask;db.close();},listen:(port=4173,host='127.0.0.1')=>new Promise(resolve=>server.listen(port,host,()=>resolve(server.address())))};
}
async function main(){
  if(fs.existsSync(path.join(__dirname,'.env')))process.loadEnvFile(path.join(__dirname,'.env'));
  const app=createApp();const address=await app.listen(Number(process.env.PORT||4173),process.env.HOST||'127.0.0.1');
  console.log(`Nativitas disponible en http://${address.address}:${address.port}`);
  if(!app.db.prepare('SELECT id FROM users LIMIT 1').get())console.log(`Configuración inicial en /admin.html. Código privado de instalación: ${app.setupToken}`);
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>app.close().then(()=>process.exit()));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={createApp,passwordHash,passwordMatches};
