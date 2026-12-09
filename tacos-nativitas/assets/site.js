'use strict';
(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN',maximumFractionDigits:2}).format(Number(value));
  const safeUrl = value => {try {const u=new URL(value);return u.protocol==='https:'?u.href:'#';}catch{return '#';}};
  const phone=value=>String(value).replace(/\D/g,'');
  const formatPhone=value=>phone(value).replace(/(\d{3})(\d{3})(\d{4})/,'$1 $2 $3');
  let filter='all';
  function bindNavigation(){const toggle=document.querySelector('.menu-toggle'),nav=document.getElementById('site-nav');if(!toggle||!nav||toggle.dataset.bound)return;toggle.dataset.bound="true";const close=()=>{nav.classList.remove('open');toggle.setAttribute('aria-expanded','false');};toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});document.addEventListener('keydown',event=>{if(event.key==='Escape')close();});document.addEventListener('click',event=>{if(!nav.contains(event.target)&&!toggle.contains(event.target))close();});}
  function shell(c){
    // The generated header carries the trompo navigation and remains intact.
    const foot=document.querySelector('[data-site-footer]');
    if(foot){foot.className='site-footer';foot.innerHTML=`<div class="footer-main"><div><a class="footer-word" href="/index.html">nativitas<span>El sabor nos reúne.</span></a><p>${escape(c.site.tagline)}</p></div>${c.branches.map(b=>`<div><h3>${escape(b.name)}</h3><p>${escape(b.address)}</p><a href="tel:+52${phone(b.phone)}">${escape(formatPhone(b.phone))}</a></div>`).join('')}</div><div class="footer-bottom"><span>© ${new Date().getFullYear()} ${escape(c.site.name)}</span><div><a href="/contacto.html">Contacto</a><a href="/privacidad.html">Privacidad</a><a href="/admin.html">Administración</a></div></div>`;}
    bindNavigation();
  }
  function bindMenuViewer(){
    const dialog=document.getElementById('menu-viewer');
    if(!dialog||dialog.dataset.bound)return;
    const image=document.getElementById('viewer-image'),title=document.getElementById('viewer-title'),stage=document.getElementById('viewer-stage');
    const close=document.getElementById('viewer-close'),prev=document.getElementById('viewer-prev'),next=document.getElementById('viewer-next'),zoom=document.getElementById('viewer-zoom'),original=document.getElementById('viewer-original');
    if(!image||!title||!stage||!close||!prev||!next||!zoom||!original)return;
    dialog.dataset.bound='true';
    const titles=['Caldos, bebidas y cervezas','Especialidades, órdenes y alambres','Al pastor, quesos, suizos y quesadillas','Complementos y postres'];
    const status=document.getElementById('viewer-message');
    let selected=1,zoomed=false;
    function setZoom(value){
      zoomed=value;
      dialog.classList.toggle('is-zoomed',zoomed);
      dialog.dataset.zoom=zoomed?'2':'1';
      zoom.setAttribute('aria-pressed',String(zoomed));
      zoom.textContent=zoomed?'Ajustar a pantalla':'Ampliar';
      zoom.setAttribute('aria-label',zoomed?'Reducir la carta a tamaño ajustado':'Ampliar la carta');
      stage.scrollLeft=0;stage.scrollTop=0;
    }
    function selectCard(number){
      selected=((number-1+titles.length)%titles.length)+1;
      const source=`/assets/optimized/menu-${selected}.webp`;
      title.textContent=`Carta ${selected} de ${titles.length} · ${titles[selected-1]}`;
      image.alt=`Carta ${selected}: ${titles[selected-1]}. Los platillos y precios también están en el menú en texto.`;
      original.href=source;
      original.setAttribute('aria-label',`Abrir la carta ${selected} como imagen en otra pestaña`);
      setZoom(false);
      if(status)status.textContent='Cargando carta…';
      stage.setAttribute('aria-busy','true');
      image.src=source;
    }
    document.querySelectorAll('[data-menu-card]').forEach(button=>{
      const number=Number(button.dataset.menuCard);
      if(!Number.isInteger(number)||number<1||number>titles.length)return;
      button.setAttribute('aria-haspopup','dialog');
      button.setAttribute('aria-controls','menu-viewer');
      button.addEventListener('click',event=>{
        event.preventDefault();selectCard(number);
        if(!dialog.open)dialog.showModal();
      });
    });
    close.addEventListener('click',()=>dialog.close());
    prev.addEventListener('click',()=>selectCard(selected-1));
    next.addEventListener('click',()=>selectCard(selected+1));
    zoom.addEventListener('click',()=>setZoom(!zoomed));
    dialog.addEventListener('keydown',event=>{
      if(event.altKey||event.ctrlKey||event.metaKey)return;
      // In the enlarged scroll region, arrow keys pan the image natively.
      if(zoomed&&event.target===stage)return;
      if(event.key==='ArrowLeft'){event.preventDefault();selectCard(selected-1);}
      else if(event.key==='ArrowRight'){event.preventDefault();selectCard(selected+1);}
    });
    dialog.addEventListener('close',()=>setZoom(false));
    image.addEventListener('load',()=>{stage.setAttribute('aria-busy','false');if(status)status.textContent='';});
    image.addEventListener('error',()=>{stage.setAttribute('aria-busy','false');if(status)status.textContent='No pudimos cargar esta carta. Intenta abrir la imagen o consulta el menú en texto.';});
    setZoom(false);
  }
  function revealMenuCategory(){
    let category;
    try{category=decodeURIComponent(location.hash.slice(1));}catch{return;}
    if(!category.startsWith('categoria-'))return;
    const target=document.getElementById(category),details=document.getElementById('search-menu');
    if(!target||!details)return;
    details.open=true;
    filter='all';
    const search=document.getElementById('menu-search');if(search)search.value='';
    applyFilter();
    target.scrollIntoView({block:'start'});
  }
  function bindMenuSearch(){
    const nav=document.querySelector('.category-nav'),search=document.getElementById('menu-search');
    if(!nav||!search)return;
    if(!nav.dataset.bound){
      nav.dataset.bound='true';
      nav.addEventListener('click',event=>{const button=event.target.closest('[data-filter]');if(!button)return;filter=button.dataset.filter;applyFilter();});
      search.addEventListener('input',applyFilter);
      window.addEventListener('hashchange',revealMenuCategory);
    }
    applyFilter();
  }
  function renderMenu(c){
    const target=document.getElementById('menu-catalog');if(!target)return;
    target.innerHTML=[...c.categories].sort((a,b)=>a.id==='pastor'?-1:b.id==='pastor'?1:0).map(cat=>`<section class="menu-section" data-menu-section="${escape(cat.id)}" id="categoria-${escape(cat.id)}"><div class="menu-section-head"><h2>${escape(cat.name)}</h2><p>${escape(cat.description)}</p></div><div class="menu-products">${c.products.filter(p=>p.categoryId===cat.id).map(p=>`<article class="menu-product" data-category="${escape(cat.id)}" data-search="${escape((p.name+' '+(p.description||'')).toLowerCase())}"><div>${p.image?`<img class="menu-thumb" src="${escape(p.image)}" alt="" width="84" height="84" loading="lazy" decoding="async">`:''}<h3>${escape(p.name)}</h3>${p.description?`<p>${escape(p.description)}</p>`:''}${p.available===false?'<span class="unavailable">No disponible por el momento</span>':''}</div>${p.variants?.length?`<dl class="variants">${p.variants.map(v=>`<div><dt>${escape(v.name)}</dt><dd>${v.price==null?'No disponible':money(v.price)}</dd></div>`).join('')}</dl>`:`<strong class="price">${money(p.price)}</strong>`}</article>`).join('')}</div></section>`).join('');
    const nav=document.querySelector('.category-nav');nav.innerHTML=`<button type="button" class="active" data-filter="all" aria-pressed="true">Todo el menú</button>`+c.categories.map(cat=>`<button type="button" data-filter="${escape(cat.id)}" aria-pressed="false">${escape(cat.name)}</button>`).join('');
    bindMenuSearch();
  }
  const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function applyFilter(){const query=normalize(document.getElementById('menu-search').value.trim());let count=0;document.querySelectorAll('.menu-product').forEach(card=>{card.hidden=(filter!=='all'&&card.dataset.category!==filter)||!normalize(card.dataset.search).includes(query);if(!card.hidden)count++;});document.querySelectorAll('[data-menu-section]').forEach(section=>{section.hidden=!section.querySelector('.menu-product:not([hidden])');});document.querySelectorAll('[data-filter]').forEach(b=>{b.classList.toggle('active',b.dataset.filter===filter);b.setAttribute('aria-pressed',String(b.dataset.filter===filter));});document.getElementById('menu-count').textContent=`${count} platillos y presentaciones`;document.getElementById('menu-empty').hidden=count>0;}
  function branches(c){const target=document.getElementById('branches');if(target)target.innerHTML=c.branches.map((b,i)=>`<article class="branch-card"><div class="branch-number">0${i+1} / TOLUCA</div><h2>${escape(b.name)}</h2><p>${escape(b.address)}</p><dl><dt>Horario</dt><dd>${escape(b.hours)}</dd><dt>Teléfono</dt><dd><a href="tel:+52${phone(b.phone)}">${escape(formatPhone(b.phone))}</a></dd></dl><div class="actions"><a class="button" href="${escape(safeUrl(b.mapsUrl))}" target="_blank" rel="noopener">Cómo llegar ↗</a><a class="button secondary" href="tel:+52${phone(b.phone)}">Llamar</a></div></article>`).join('');const privacy=document.getElementById('privacy-text');if(privacy)privacy.textContent=c.site.privacyText;const contacts=document.getElementById('contact-branches');if(contacts)contacts.innerHTML=c.branches.map(b=>`<div class="contact-branch"><h3>${escape(b.name)}</h3><a href="tel:+52${phone(b.phone)}">${escape(formatPhone(b.phone))} ↗</a><p>${escape(b.hours)}</p></div>`).join('');document.querySelectorAll('[data-contact-email]').forEach(a=>{a.textContent=c.site.email;a.href='mailto:'+encodeURIComponent(c.site.email);});}
  document.querySelectorAll('[data-contact-form]').forEach(form=>form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('button[type=submit]'),message=form.querySelector('.form-message'),data=Object.fromEntries(new FormData(form));data.type=form.dataset.contactForm;message.dataset.error='false';if(!data.phone&&!data.email){message.textContent='Agrega un teléfono o correo para que podamos responderte.';message.dataset.error='true';return;}button.disabled=true;message.textContent='Enviando tu mensaje…';try{const response=await fetch('/api/public/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw Error(result.error);message.textContent=`Recibimos tu ${data.type==='event'?'solicitud de cotización':'mensaje'}. Folio: ${result.id}. Nuestro equipo revisará la información y se pondrá en contacto contigo.`;form.reset();}catch(error){message.dataset.error='true';message.textContent=error.message||'No pudimos enviar tu mensaje. Intenta de nuevo o llámanos.';}finally{button.disabled=false;}}));
  bindNavigation();
  bindMenuViewer();
  bindMenuSearch();
  revealMenuCategory();
  const ready=fetch('/api/public/content',{signal:AbortSignal.timeout(8000)}).then(async r=>{if(!r.ok)throw Error();return (await r.json()).content;}).catch(()=>fetch('/assets/content.json',{signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)throw Error();return r.json();}));
  window.Nativitas={contentReady:ready,escape,money};
  ready.then(c=>{shell(c);renderMenu(c);branches(c);document.querySelectorAll('[data-contact-form] select[name=branchId]').forEach(select=>{select.innerHTML='<option value="">Cualquiera</option>'+c.branches.map(b=>`<option value="${escape(b.id)}">${escape(b.name)}</option>`).join('');});}).catch(()=>{bindNavigation();});
})();
