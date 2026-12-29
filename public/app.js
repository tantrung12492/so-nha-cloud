const $ = s => document.querySelector(s);
const form = $('#listing-form');
const field = n => form.elements.namedItem(n);
const projects = {
  'The Metropole':['Galleria','Opera','Crest','OpusK'],
  'Empire City':['Tillia','Linden','Narra','Cove'],
  'River Thủ Thiêm':['Seine','Thames','Hudson'],
  'Zeit Thủ Thiêm (Suro)':['T1','T2'],
  'Eco Mart':[]
};
let items = [], editing = null, selected = null, deleting = null, photos = [], dealFilter = '', toastTimer;
let settings={contact:'',groups:[]}, zaloItem=null, ownerPhones=[], galleryImages=[], galleryIndex=0;
const directions=['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'];
const projectColors={'The Metropole':'metropole','Empire City':'empire','River Thủ Thiêm':'river','Zeit Thủ Thiêm (Suro)':'zeit','Eco Mart':'eco'};
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
const num = v => Number(String(v ?? '').trim().replace(',','.'));
const fmt = v => Number(v || 0).toLocaleString('vi-VN',{maximumFractionDigits:4});
const eye = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
function toast(s) { const t=$('#toast'); t.textContent=s; t.style.display='block'; clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.style.display='none',2500); }
async function api(method,id,body) {
  const r=await fetch('/api/listings'+(id?'/'+id:''),{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json(); if(!r.ok) throw Error(data.error || 'Có lỗi xảy ra.'); return data;
}
const signedUrlCache=new Map();
function reuseSignedUrls(rows) {
  return rows.map(row=>{
    if(!Array.isArray(row.imageRefs)||!Array.isArray(row.images)) return row;
    const images=row.images.map((url,i)=>{
      const ref=row.imageRefs[i];
      if(!ref) return url;
      if(signedUrlCache.has(ref)) return signedUrlCache.get(ref);
      if(url) signedUrlCache.set(ref,url);
      return url;
    });
    return {...row,images};
  });
}
async function refresh() { items=reuseSignedUrls(await api('GET')); render(); }
async function saveSettings() {
  const r=await fetch('/api/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(settings)});
  if(!r.ok)throw Error('Không lưu được cài đặt.');
}
function splitCode(code) {
  const m=String(code||'').trim().match(/^([a-z]+\d*)[.-](\d+)[.-](\d+)$/i);
  return m ? {block:m[1].toUpperCase(),floor:Number(m[2]),unit:m[3]} : {};
}
function title(x) { return x.type==='Chung cư' ? [x.tower||x.project||'Chung cư',x.code].filter(Boolean).join(' ') : (x.address||x.type); }
function priceLabel(x) {
  const unit=x.priceUnit || (x.deal==='Thuê'?'million':'billion');
  return fmt(x.price)+' '+({billion:'Tỷ',million:'Triệu',usd:'$'}[unit] || '')+(x.deal==='Thuê'?'/tháng':'');
}
function leaseLabel(x) { return fmt(x.leasePrice)+(x.leaseUnit==='usd'?' $':'tr')+'/tháng'; }
function commissionLabel(x) { return x.deal==='Thuê' ? 'Phí '+fmt(x.rentCommission)+' tháng' : 'Phí '+fmt(x.commission)+'%'; }
function floorBand(x) {
  const floor=Number(x.floor || splitCode(x.code).floor);
  return !floor?'':floor<10?'Tầng thấp':floor<20?'Tầng trung':'Tầng cao';
}
function art(x) {
  const apt=x.type==='Chung cư';
  return '<svg viewBox="0 0 360 165" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="#bfd9f5"/><stop offset="1" stop-color="#d9d7f5"/></linearGradient></defs><rect width="360" height="165" fill="url(#sky)"/><circle cx="294" cy="35" r="20" fill="#fff" opacity=".55"/>'+(apt?'<path d="M69 150V70l40-18 23 12v86zM120 150V32l50-20 31 16v122zM192 150V58l43-18 28 15v95z" fill="#edf3ff"/><path d="m109 52 23 12v86h-23zM170 12l31 16v122h-31zM235 40l28 15v95h-28z" fill="#93a9d7"/><g stroke="#92aada" stroke-width="5" stroke-dasharray="6 6"><path d="M131 42v102M143 37v107M155 32v112M204 69v75M216 64v80M82 78v66M95 72v72"/></g>':'<path d="M77 150V72l65-29 48 22v85zM183 150V91l51-22 40 20v61z" fill="#eff2ef"/><path d="m142 43 48 22v85h-48zM234 69l40 20v61h-40z" fill="#9baed0"/><path d="m67 72 75-38 58 29-10 8-48-25-66 32z" fill="#687fa5"/><g fill="#9eb5d7"><rect x="87" y="82" width="15" height="19" rx="2"/><rect x="111" y="72" width="17" height="20" rx="2"/><rect x="88" y="112" width="15" height="30" rx="2"/><rect x="111" y="104" width="17" height="22" rx="2"/></g>')+'<path d="M0 150h360v15H0z" fill="#849fa2"/><g fill="#78a39b"><circle cx="40" cy="139" r="15"/><circle cx="56" cy="144" r="11"/><circle cx="300" cy="139" r="14"/></g></svg>';
}
function tags(x) {
  return [x.deal==='Bán' && x.legal, x.deal==='Bán' && x.hasLease==='yes' && 'HĐT '+leaseLabel(x),x.furnishing,x.direction,x.view && 'View '+x.view].filter(Boolean);
}
function tagClass(value) {
  const v=String(value);
  if(/m²|^DT /i.test(v))return 'tag-area';
  if(/ PN$/i.test(v))return 'tag-bed';
  if(/ WC$/i.test(v))return 'tag-bath';
  if(/Sổ hồng|HĐMB/i.test(v))return 'tag-legal';
  if(/HĐT/i.test(v))return 'tag-lease';
  if(/nội thất|Nhà trống/i.test(v))return 'tag-furnish';
  if(/^View /i.test(v))return 'tag-view';
  if(directions.includes(v))return 'tag-direction';
  return 'tag-structure';
}
const pill = v=>'<span class="feature '+tagClass(v)+'">'+esc(v)+'</span>';
function features(x) {
  const rooms=[x.bedrooms!=='' && x.bedrooms!=null && x.bedrooms+' PN',x.bathrooms!=='' && x.bathrooms!=null && x.bathrooms+' WC'].filter(Boolean);
  return x.type==='Chung cư' ? [fmt(x.aptArea||x.area)+'m²',...rooms,floorBand(x)].filter(Boolean) :
  ['DT '+fmt(x.area)+'m²'+(x.width&&x.length?' ('+fmt(x.width)+' × '+fmt(x.length)+')':''),...rooms,x.structure].filter(Boolean);
}
function rangeValue(x,unit) {
  const u=x.priceUnit || (x.deal==='Thuê'?'million':'billion');
  if(unit==='usd') return u==='usd'?Number(x.price):null;
  if(u==='usd') return null;
  return Number(x.price)*(u==='billion'?1000:1)/(unit==='billion'?1000:1);
}
// Số tiêu chí đang lọc, hiện trên nút lọc để khỏi quên
function filterBadge() {
  const n=[...document.querySelectorAll('.filter-toolbar input, .filter-toolbar select, #type')].filter(e=>e.id!=='range-unit'&&e.value).length;
  $('#filter-count').textContent=n;$('#filter-count').hidden=!n;
}
$('#filter-toggle').onclick=()=>{
  const open=$('.filter-toolbar').classList.toggle('open');
  $('#filter-toggle').closest('.filters').classList.toggle('open',open);
  $('#filter-toggle').setAttribute('aria-expanded',open);
};
function render() {
  for(const [id,key,label] of [['filter-bedrooms','bedrooms','Phòng ngủ'],['filter-bathrooms','bathrooms','WC']]) {
    const el=$('#'+id), previous=el.value;
    const values=[...new Set([1,2,3,4,5,...items.map(x=>x[key]).filter(v=>v!==''&&v!=null).map(Number)])].filter(n=>n>0).sort((a,b)=>a-b);
    const short=key==='bedrooms'?'PN':'WC';
    el.innerHTML='<option value="">'+short+'</option>'+values.map(n=>'<option value="'+n+'">'+n+' '+short+'</option>').join('');el.value=previous;
  }
  const q=norm($('#search').value), type=$('#type').value, min=$('#min-price').value, max=$('#max-price').value, unit=$('#range-unit').value, direction=$('#filter-direction').value, view=norm($('#filter-view').value);
  const beds=$('#filter-bedrooms').value, baths=$('#filter-bathrooms').value, legal=$('#filter-legal').value, furnishing=$('#filter-furnishing').value, lease=$('#filter-lease').value;
  const filtered=items.filter(x=>{
    if(type&&x.type!==type || dealFilter&&x.deal!==dealFilter || direction&&x.direction!==direction || view&&!norm(x.view).includes(view) || !norm([title(x),x.address,x.project,x.tower,x.code,x.direction,x.view].join(' ')).includes(q)) return false;
    if(beds!=='' && (x.bedrooms==null || Number(x.bedrooms)!==Number(beds)) || baths!=='' && (x.bathrooms==null || Number(x.bathrooms)!==Number(baths)) || legal&&x.legal!==legal || furnishing&&x.furnishing!==furnishing || lease&&(x.deal!=='Bán'||x.hasLease!==lease)) return false;
    // Lọc khoảng diện tích, ngang, dài: căn không có số đó thì ẩn khi đang lọc
    for(const k of RANGES) { const lo=$('#min-'+k).value, hi=$('#max-'+k).value; if(!lo&&!hi) continue;
      const v=num(k==='area'&&x.type==='Chung cư' ? x.aptArea||x.area : x[k]); if(!v || lo&&v<num(lo) || hi&&v>num(hi)) return false; }
    if(min||max) { const v=rangeValue(x,unit); if(v===null || min&&v<num(min) || max&&v>num(max)) return false; } return true;
  });
  $('#count').textContent=filtered.length+' sản phẩm';
  document.querySelectorAll('[data-deal]').forEach(b=>b.classList.toggle('selected',b.dataset.deal===dealFilter));
  $('#cards').innerHTML=filtered.length ? filtered.map(x=>'<article class="card" data-id="'+esc(x.id)+'" tabindex="0" role="button" aria-label="Mở '+esc(title(x))+'"><div class="cover">'+(x.images?.length?'<img alt="Ảnh sản phẩm" src="'+esc(x.images[0])+'">':art(x))+'<div class="badges"><span class="badge deal '+(x.deal==='Thuê'?'rent':'')+'">'+esc(x.deal)+'</span><span class="badge">'+esc(x.type)+'</span></div><span class="cover-price">'+esc(priceLabel(x))+'</span></div><div class="card-body"><div class="card-heading"><h3>'+esc(title(x))+'</h3>'+(x.type==='Chung cư'&&x.code?'<span class="cd">'+esc(x.code)+'</span>':'')+'</div>'+(x.type==='Chung cư'&&x.project?'<div class="project-line"><span class="project-tag '+(projectColors[x.project]||'')+'">'+esc(x.project)+'</span></div>':'')+'<div class="features">'+features(x).map(pill).join('')+'</div><div class="tags">'+tags(x).map(v=>'<span class="tag '+tagClass(v)+'">'+esc(v)+'</span>').join('')+'</div><div class="card-actions"><button data-action="zalo">Share</button><button class="fb-btn" data-action="fb">FB</button><button class="delete" data-action="delete">Xóa</button></div></div></article>').join('') : '<div class="empty">Chưa có sản phẩm phù hợp. Thêm sản phẩm hoặc thay đổi bộ lọc.</div>';
  decorate();
  filterBadge();
}
function options(select,values,placeholder) {
  select.innerHTML=(placeholder?'<option value="">'+esc(placeholder)+'</option>':'')+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
}
function towerOptions(value) {
  const project=field('project').value, list=projects[project] || [];
  options(field('tower'),list.length?list:project==='Eco Mart'?['Eco Mart']:[],'Chọn khu / tháp');
  if(project==='Eco Mart') field('tower').value='Eco Mart';
  if(value) field('tower').value=value;
}
const RANGES=['area','width','length'], rangeIds=RANGES.flatMap(k=>['min-'+k,'max-'+k]);
function syncForm() {
  field('furnishing').required=field('type').value!=='Nhà phố';
  const apt=field('type').value==='Chung cư', sale=field('deal').value==='Bán', lease=sale&&field('hasLease').value==='yes';
  $('#apt-fields').hidden=!apt; $('#land-fields').hidden=apt; $('#sale-fields').hidden=!sale; $('#lease-fields').hidden=!lease;
  $('#sale-commission').hidden=!sale; $('#rent-commission').hidden=sale;
  for(const [id,enabled] of [['apt-fields',apt],['land-fields',!apt],['sale-fields',sale],['lease-fields',lease],['sale-commission',sale],['rent-commission',!sale]]) {
    const el=$('#'+id); const controls=el.matches('input,select')?[el.querySelector('input,select')]:[...el.querySelectorAll('input,select')];
    controls.filter(Boolean).forEach(c=>c.disabled=!enabled);
  }
  field('legal').disabled=!sale; field('hasLease').disabled=!sale;
  field('leasePrice').disabled=!lease; field('leaseUnit').disabled=!lease;
  for(const n of ['project','tower','code','aptArea','bedrooms','bathrooms']) field(n).required=apt;
  for(const n of ['area','width','length','address']) field(n).required=!apt;
  field('actualArea').required=false;
  field('structure').required=['Nhà phố','Biệt thự','Shophouse'].includes(field('type').value);
  field('legal').required=sale; field('leasePrice').required=lease; field('commission').required=sale; field('rentCommission').required=!sale;
}
function priceUnits(preferred) {
  const sale=field('deal').value==='Bán';
  field('priceUnit').innerHTML=(sale?'<option value="billion">Tỷ</option>':'<option value="million">Triệu/tháng</option>')+'<option value="usd">USD'+(sale?'':'/tháng')+'</option>';
  if(preferred) field('priceUnit').value=preferred;
}
function showPhotos() {
  $('#image-list').innerHTML=photos.map((p,i)=>'<div class="image-item"><img src="'+esc(p)+'" alt="Ảnh"><button type="button" data-index="'+i+'">×</button></div>').join('');
}
function maskPhone(phone) {
  const s=String(phone||'').trim();
  return s.length>5 ? s.slice(0,2)+'x'.repeat(s.length-5)+s.slice(-3) : s?'x'.repeat(s.length):'Chưa nhập';
}
const phoneIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
function renderOwnerPhones() {
  $('#owner-phones').innerHTML=ownerPhones.map((p,i)=>{
    const clean=digits(p.number);
    return '<div class="owner-phone-row">'+
      (p.visible?'<input type="tel" data-phone="'+i+'" aria-label="SĐT chủ nhà '+(i+1)+'" value="'+esc(p.number)+'" placeholder="Nhập số điện thoại">':'<strong>SĐT: '+esc(maskPhone(p.number))+'</strong>')+
      '<button type="button" class="icon-btn '+(p.visible?'revealed':'')+'" data-eye="'+i+'" aria-label="Hiện hoặc ẩn số '+(i+1)+'" aria-pressed="'+p.visible+'">'+eye+'</button>'+
      (clean?'<a class="call-btn icon-call" href="tel:'+esc(p.number.replace(/[^+\d]/g,''))+'" aria-label="Gọi" title="Gọi">'+phoneIcon+'</a>':'')+
      (clean.length>=9&&!clean.startsWith('02')?'<a class="zalo-btn" href="https://zalo.me/'+clean+'" target="_blank" rel="noopener" title="Tìm Zalo">Zalo</a>':'')+
      (i?'<button type="button" class="mini-btn" data-remove-phone="'+i+'" aria-label="Bỏ số này">×</button>':'')+'</div>';
  }).join('');
}
$('#owner-phones').oninput=e=>{if(e.target.dataset.phone!==undefined)ownerPhones[Number(e.target.dataset.phone)].number=e.target.value;};
$('#owner-phones').onclick=e=>{
  const eyeBtn=e.target.closest('[data-eye]'), remove=e.target.closest('[data-remove-phone]');
  if(eyeBtn){const p=ownerPhones[Number(eyeBtn.dataset.eye)];p.visible=!p.visible;renderOwnerPhones();}
  if(remove){ownerPhones.splice(Number(remove.dataset.removePhone),1);renderOwnerPhones();}
};
$('#add-phone').onclick=()=>{ownerPhones.push({number:'',visible:true});renderOwnerPhones();$('#owner-phones input:last-of-type')?.focus();};
function renderEditorGallery() {
  const el=$('#editor-gallery');
  if(!photos.length){el.hidden=true;el.innerHTML='';return;}
  el.hidden=false;
  const visible=photos.length>4?3:photos.length;
  el.innerHTML='<div class="thumb-strip">'+photos.slice(0,visible).map((p,i)=>'<button type="button" class="thumb" data-gallery="'+i+'"><img src="'+esc(p)+'" alt="Ảnh '+(i+1)+'"></button>').join('')+
    (photos.length>4?'<button type="button" class="thumb more-photos" data-gallery="'+visible+'">+'+(photos.length-visible)+'</button>':'')+'</div><button type="button" class="mini-btn download-photos">↓ Tải toàn bộ ảnh</button>';
}
$('#editor-gallery').onclick=async e=>{
  const thumb=e.target.closest('[data-gallery]');
  if(thumb)openGallery(photos,Number(thumb.dataset.gallery));
  if(e.target.closest('.download-photos'))try{await downloadPhotos(photos);}catch{toast('Không tải được ảnh.');}
};
function openGallery(images,index) {
  galleryImages=images;galleryIndex=index;paintGallery();$('#gallery-dialog').showModal();
}
function paintGallery() {
  $('#gallery-image').src=galleryImages[galleryIndex];$('#gallery-count').textContent=(galleryIndex+1)+' / '+galleryImages.length;
  $('#gallery-prev').disabled=galleryIndex===0;$('#gallery-next').disabled=galleryIndex===galleryImages.length-1;
  $('#gallery-thumbs').innerHTML=galleryImages.map((p,i)=>'<button class="thumb '+(i===galleryIndex?'current':'')+'" data-index="'+i+'"><img src="'+esc(p)+'" alt="Ảnh '+(i+1)+'"></button>').join('');
}
$('#gallery-close').onclick=()=>$('#gallery-dialog').close();
$('#gallery-prev').onclick=()=>{if(galleryIndex>0){galleryIndex--;paintGallery();}};
$('#gallery-next').onclick=()=>{if(galleryIndex<galleryImages.length-1){galleryIndex++;paintGallery();}};
$('#gallery-thumbs').onclick=e=>{const b=e.target.closest('[data-index]');if(b){galleryIndex=Number(b.dataset.index);paintGallery();}};
$('#download-all').onclick=()=>downloadPhotos(galleryImages).catch(()=>toast('Không tải được ảnh.'));
function openEditor(x) {
  editing=x?.id || null; form.reset(); options(field('project'),Object.keys(projects),'Chọn dự án'); towerOptions();
  $('.paste-box').open=false;$('.paste-box').hidden=!!x;$('#paste-text').value='';
  photos=[...(x?.images||[])];
  if(x) {
    for(const k of Object.keys(x)) if(field(k)&&k!=='images') field(k).value=x[k] ?? '';
    towerOptions(x.tower); if(!x.aptArea && x.type==='Chung cư') field('aptArea').value=x.area||'';
    if(x.direction && !directions.includes(x.direction)) {field('direction').value='';if(!x.view)field('view').value=x.direction;}
  }
  priceUnits(x?.priceUnit); syncForm(); showPhotos();
  ownerPhones=(x?.ownerPhones?.length?x.ownerPhones:[x?.ownerPhone||'']).map(n=>({number:n,visible:!n}));
  renderOwnerPhones();renderEditorGallery();
  $('#editor-title').textContent=x?'Cập nhật sản phẩm':'Thêm sản phẩm';
  form.querySelector('[type=submit]').textContent=x?'Cập nhật':'Lưu sản phẩm';
  $('#editor').scrollTop=0; $('#editor').showModal();
}
$('#add').onclick=()=>openEditor();
$('#close-editor').onclick=$('#cancel').onclick=()=>$('#editor').close();
field('type').onchange=syncForm;
field('deal').onchange=()=>{priceUnits();syncForm();};
field('project').onchange=()=>towerOptions();
field('hasLease').onchange=syncForm;
field('code').onblur=()=>{field('code').value=field('code').value.trim().toUpperCase();};
options(field('direction'),directions,'Chọn hướng');
options($('#filter-direction'),directions,'Hướng');
// Đọc tin copy từ Zalo, trả về các ô cần điền
function parseListing(raw,projects,directions){
  const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
  const text=raw.normalize('NFC').replace(/\r/g,''),t=fold(text),lines=text.split('\n'),flat=lines.map(fold);
  const N='(\\d+(?:[.,]\\d+)?)',num=v=>v.replace(',','.'),find=(re,s=t)=>{const m=s.match(re);return m?num(m[1]):'';};
  const out={};
  const dims=t.match(new RegExp(N+'\\s*m?\\s*[x×*]\\s*'+N+'(?!\\d|\\s*(?:pn|wc))'));
  const houseSign=/nha pho|nha rieng|ket cau|\btret\b|ngang/.test(t)||!!dims;
  const aptCode=text.match(/\b[A-Za-z]{1,3}\d?[.-]\d{1,2}[A-Za-z]?[.-]\d{1,2}[A-Za-z]?\b/);
  const project=Object.keys(projects).find(p=>t.includes(fold(p).replace(' (suro)','')));
  const aptSign=/chung cu|can ho|ma can/.test(t)||!!aptCode||!!project;
  out.type=/shophouse/.test(t)?'Shophouse':/biet thu/.test(t)?'Biệt thự':/dat nen|dat xay|ban dat|lo dat/.test(t)?'Đất xây':
    houseSign?'Nhà phố':(aptSign||/\d\s*pn\b/.test(t))?'Chung cư':'Nhà phố';
  const selling=/gia ban|can ban|gui ban|chot ban|(^|\n)\W*ban\b/.test(t);
  out.deal=!selling&&/cho thue|gia thue|can thue/.test(t)?'Thuê':'Bán';
  out.bedrooms=find(/(\d+)\s*(?:pn\b|phong ngu|ngu\b)/);
  out.bathrooms=find(/(\d+)\s*(?:wc|toilet|phong tam)/);
  const firstM2=find(new RegExp(N+'\\s*m(?:2|²)'));
  const plain=find(new RegExp('(?:dien tich|\\bdt)\\s*[:=]?\\s*'+N+'(?!\\d|[.,]\\d|\\s*m?\\s*[x×*])'));
  if(out.type==='Chung cư'){
    out.project=project||'';out.tower=(projects[project]||[]).find(v=>t.includes(fold(v)))||'';
    out.code=aptCode?aptCode[0].toUpperCase():'';
    out.aptArea=plain||firstM2;
  } else {
    out.area=find(new RegExp('(?:cong nhan|\\bcn\\b)\\s*(?:du)?\\s*[:=]?\\s*'+N))||find(new RegExp(N+'\\s*m(?:2|²)\\s*(?:cong nhan)'))||plain||firstM2;
    out.actualArea=find(new RegExp('(?:thuc te|\\btt\\b)\\s*[:=]?\\s*'+N));
    out.width=dims?num(dims[1]):find(new RegExp('ngang\\s*[:=]?\\s*'+N));
    out.length=dims?num(dims[2]):find(new RegExp('\\bdai\\s*[:=]?\\s*'+N));
    const after=l=>l.replace(/^[^:]*:/,'').trim();
    const label=flat.findIndex(l=>/ket cau[^:]*:/.test(l));
    const floors=label>=0?after(lines[label]):(text.match(/(?:\d+\s*)?(?<![\p{L}])(?:hầm|trệt|lửng)[^.;\n]*?(?=[.;\n]|,?\s*(?:giá|hướng|sổ)|$)/iu)||[''])[0];
    out.structure=floors.replace(/,?\s*\d+\s*(?:PN|WC|phòng ngủ|toilet)(?![\p{L}])/giu,'').replace(/^[,\s]+|[,\s.]+$/g,'');
    let a=flat.findIndex(l=>/(?:dia chi|\bdc)\s*[:=]/.test(l));
    if(a<0)a=flat.findIndex(l=>/\bvi tri\s*[:=]/.test(l));
    if(a<0)a=flat.findIndex(l=>/\bdia chi\b/.test(l)&&!/dep|dac dia|trung tam/.test(l));
    if(a>=0)out.address=/:/.test(lines[a])?after(lines[a]):lines[a].replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*+]\s*)/,'').trim();
    else{a=flat.findIndex(l=>/\bduong\b|\bhem\b|mat tien/.test(l)&&!/gia|dien tich/.test(l));const line=a<0?(text.match(/(?:\d[\d/]*\s+)?(?<![\p{L}])(?:đường|hẻm|mặt tiền)\s[^,.;\n]*/iu)||[''])[0].trim():lines[a].replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*+]\s*)/,'').trim();
      // Tin viết một dòng dài thì chỉ lấy đoạn tên đường
      out.address=line.length<=80?line:(line.match(/(?:\d[\d/]*\s+)?(?:đường|hẻm|mặt tiền)\s[^,.;]*/iu)||[''])[0].trim();}
  }
  const money=/(\d+(?:[.,]\d+)?)\s*(ty\b|ti\b|trieu\b|tr\b|usd\b|\$)(?:\s*(\d{1,3})(?![\d.,]|\s*(?:pn|wc|lau|m)))?(?!\s*\/\s*m)/;
  const priced=flat.filter(l=>/gia|chot/.test(l));
  const hit=[...priced,...flat.filter(l=>!/thue|thu nhap|coc|phi|hoa hong|hdt/.test(l)||out.deal==='Thuê')].map(l=>l.match(money)).find(Boolean);
  out.price='';out.priceUnit=out.deal==='Bán'?'billion':'million';
  if(hit){const unit=hit[2][1]==='y'||hit[2]==='ti'?'billion':hit[2]==='$'||hit[2]==='usd'?'usd':'million';
    let v=Number(num(hit[1]));if(unit==='billion'&&hit[3])v+=Number('0.'+hit[3]);
    out.price=String(v);out.priceUnit=unit;}
  out.legal=/so hong|\bshr\b|so rieng/.test(t)?'Sổ hồng':/hdmb/.test(t)?'HĐMB':'';
  const dir=t.match(/huong[^a-z\n]*(dong nam|dong bac|tay nam|tay bac|dong|tay|nam|bac)\b/);
  out.direction=dir?directions.find(d=>fold(d)===dir[1])||'':'';
  return out;
}
function applyParsed(v,raw) {
  const set=k=>{if(field(k)&&v[k]!==undefined)field(k).value=v[k]??'';};
  set('type');set('deal');priceUnits();syncForm();
  if(v.type==='Chung cư'){if(v.project){set('project');towerOptions();if(v.tower)set('tower');}set('code');set('aptArea');}
  else for(const k of ['area','actualArea','width','length','structure','address'])set(k);
  for(const k of ['bedrooms','bathrooms','price','priceUnit','legal','direction','view','furnishing'])set(k);
  field('notes').value=raw;syncForm();markRequired();
}
$('#parse').onclick=()=>{
  const raw=$('#paste-text').value.trim().replace(/^["“]|["”]$/g,''); if(!raw)return setAiStatus('Chưa có nội dung tin.','err');
  applyParsed(parseListing(raw,projects,directions),raw);setAiStatus('Đã điền nhanh. Kiểm tra lại trước khi lưu.','ok');
};
function setAiStatus(msg,cls='') {
  const el=$('#ai-status'); if(!el) return;
  el.textContent=msg; el.className=cls; el.hidden=!msg;
}
$('#parse-ai').onclick=async()=>{
  const raw=$('#paste-text').value.trim(); if(!raw)return setAiStatus('Chưa có nội dung tin.','err');
  const btn=$('#parse-ai'); btn.disabled=true; btn.textContent='Đang phân tích...';
  setAiStatus('AI đang đọc tin đăng...');
  try {
    const r=await fetch('/api/parse-ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:raw})});
    const v=await r.json(); if(!r.ok) throw Error(v.error||'Không gọi được AI.');
    applyParsed(v,raw);setAiStatus('AI đã điền xong. Kiểm tra lại trước khi lưu.','ok');
  } catch(err){setAiStatus(err.message,'err');}
  finally {btn.disabled=false;btn.textContent='✨ Điền bằng AI';}
};
$('#image-list').onclick=e=>{if(e.target.dataset.index!==undefined){photos.splice(Number(e.target.dataset.index),1);showPhotos();renderEditorGallery();}};
async function resize(file) {
  const b=await createImageBitmap(file), s=Math.min(1,1600/Math.max(b.width,b.height)), c=document.createElement('canvas');
  c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext('2d').drawImage(b,0,0,c.width,c.height);b.close();return c.toDataURL('image/jpeg',.82);
}
// Thêm ảnh từ: chọn file, Ctrl+V, nút Dán ảnh, kéo thả
let photoQueue=Promise.resolve();
function addPhotos(files) {
  files=files.filter(f=>f.type.startsWith('image/'));
  if(!files.length) return toast('Không thấy ảnh. Copy ảnh rồi thử lại.');
  photoQueue=photoQueue.then(async()=>{
    const room=12-photos.length;
    try {photos.push(...await Promise.all(files.slice(0,room).map(resize)));showPhotos();renderEditorGallery();
      toast(files.length>room?'Tối đa 12 ảnh, đã bỏ bớt.':'Đã thêm '+files.length+' ảnh ('+photos.length+'/12).');}
    catch {toast('Không đọc được ảnh.');}
  });
}
$('#images').onchange=e=>{addPhotos([...e.target.files]);e.target.value='';};
document.addEventListener('paste',e=>{if(!$('#editor').open)return;
  const files=[...e.clipboardData.files];
  if(files.some(f=>f.type.startsWith('image/'))){e.preventDefault();addPhotos(files);}});
$('#editor').addEventListener('dragover',e=>e.preventDefault());
$('#editor').addEventListener('drop',e=>{e.preventDefault();addPhotos([...e.dataTransfer.files]);});
$('#paste-photo').onclick=async()=>{
  try {const files=[];for(const item of await navigator.clipboard.read()){const type=item.types.find(t=>t.startsWith('image/'));if(type)files.push(new File([await item.getType(type)],'dan.png',{type}));}addPhotos(files);}
  catch {toast('Trình duyệt chưa cho đọc ảnh đã copy. Trên máy tính bấm Ctrl+V.');}};
let saving=false;
form.onsubmit=async e=>{
  e.preventDefault(); if(saving)return; const data=Object.fromEntries(new FormData(form)); data.images=photos;
  data.ownerPhones=ownerPhones.map(p=>p.number.trim()).filter(Boolean);data.ownerPhone=data.ownerPhones[0]||'';
  for(const k of ['price','leasePrice','commission','rentCommission','aptArea','bedrooms','bathrooms','area','actualArea','width','length']) if(data[k]!==undefined && data[k]!=='') {
    const n=num(data[k]); if(!Number.isFinite(n)||n<0 || (k==='price' && n===0)){toast('Kiểm tra giá trị số ở '+k+'.');return;} data[k]=n;
  }
  if(data.type==='Chung cư') {
    const parts=splitCode(data.code); if(!parts.block) return toast('Mã căn cần dạng A.10.11 hoặc A1-10-11.');
    Object.assign(data,parts);
  }
  data.title=title(data);
  const button=form.querySelector('[type="submit"]');saving=true;button.disabled=true;button.textContent='Đang lưu...';
  try {await api(editing?'PUT':'POST',editing,data);$('#editor').close();await refresh();toast('Đã lưu sản phẩm.');}catch(err){toast(err.message);}
  finally {saving=false;button.disabled=false;button.textContent='Lưu sản phẩm';}
};
function detail(x) {
  selected=x.id; $('#detail-title').textContent=title(x);
  const rows=[['Loại hình',x.type],['Giao dịch',x.deal],['Trạng thái',x.status],['Giá',priceLabel(x)]];
  if(x.type==='Chung cư') rows.push(['Dự án',x.project],['Khu / tháp',x.tower],['Mã căn',x.code],['Diện tích',fmt(x.aptArea||x.area)+' m²'],['Vị trí tầng',floorBand(x)]);
  else rows.push(['Địa chỉ',x.address],['DT công nhận',fmt(x.area)+'m²'],['DT thực tế',x.actualArea!=='' && x.actualArea!=null ? fmt(x.actualArea)+'m²' : ''],['Ngang × dài',fmt(x.width)+' × '+fmt(x.length)+' m'],['Kết cấu',x.structure]);
  rows.push(['Phòng ngủ',x.bedrooms],['WC',x.bathrooms]);
  if(x.deal==='Bán') rows.push(['Pháp lý',x.legal],['HĐT',x.hasLease==='yes'?leaseLabel(x):'Không có HĐT']);
  rows.push(['Nội thất',x.furnishing],['Hướng',x.direction],['Phí',commissionLabel(x)]);
  const phone=String(x.ownerPhone||''), last=phone.slice(-3);
  const gallery=x.images?.length?'<div class="detail-gallery">'+x.images.map(p=>'<img src="'+esc(p)+'" alt="Ảnh sản phẩm">').join('')+'</div>':'<div class="detail-art">'+art(x)+'</div>';
  $('#detail-body').innerHTML=gallery+'<div class="detail-grid">'+rows.filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'+
    '<div class="private-box"><small>SĐT chủ nhà · nội bộ</small><div class="phone-row"><strong id="phone-mask">'+(phone?'***'+esc(last):'Chưa nhập')+'</strong>'+(phone?'<button id="hold-eye" class="icon-btn" aria-label="Giữ để xem số điện thoại" title="Giữ để xem">'+eye+'</button><a class="call-btn" href="tel:'+esc(phone.replace(/[^+\d]/g,''))+'">Gọi</a>':'')+'</div>'+(phone?'<small>Giữ biểu tượng mắt để xem số.</small>':'')+'</div>'+
    (x.notes?'<div class="private-box"><small>Ghi chú</small><p>'+esc(x.notes)+'</p></div>':'');
  const eyeBtn=$('#hold-eye');
  if(eyeBtn) {
    const reveal=()=>{$('#phone-mask').textContent=phone;eyeBtn.classList.add('revealed');};
    const hide=()=>{const mask=$('#phone-mask');if(mask)mask.textContent='***'+last;eyeBtn.classList.remove('revealed');};
    eyeBtn.addEventListener('pointerdown',e=>{e.preventDefault();eyeBtn.setPointerCapture(e.pointerId);reveal();});
    for(const ev of ['pointerup','pointercancel','lostpointercapture','blur']) eyeBtn.addEventListener(ev,hide);
    eyeBtn.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();reveal();}});
    eyeBtn.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hide();}});
    $('#detail').addEventListener('close',hide,{once:true});
  }
  $('#detail').showModal();
}

const shuffle = list => {
  const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
};
function hashtag(s) {
  return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').replace(/[^a-zA-Z0-9]+/g,'');
}





function page(name) {
  for(const p of ['inventory','zalo','khach','data','fb']) $('#'+p+'-page').hidden=p!==name;
  for(const p of ['inventory','khach','data','fb']) $('#'+p+'-tab').classList.toggle('active',name===p);
  document.body.classList.toggle('khach',name==='khach');
  if(name==='data') dLoad();
  if(name==='fb') fbLoad();
  if(name==='khach') kLoad(); else if($('#k-dlg').open) $('#k-dlg').close();
  window.scrollTo(0,0);
}
$('#inventory-tab').onclick=$('#zalo-back').onclick=()=>page('inventory');







async function copyText(text) {
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.left='-9999px';document.body.append(area);area.select();
  let ok=false;try{ok=document.execCommand('copy');}catch{}area.remove();return ok;
}

function zaloText(x,contact) {
  const name=x.type==='Chung cư'?[x.tower,'(dự án '+String(x.project||'').replace(/^The /,'')+')',floorBand(x)?'– '+floorBand(x):''].filter(Boolean).join(' '):x.address;
  const size=x.type==='Chung cư'?fmt(x.aptArea||x.area)+'m² ('+[x.bedrooms+'pn',x.bathrooms+'wc'].join(' ')+')':features(x).join(' ');
  return [ (x.deal==='Bán'?'Cần bán ':'Cần cho thuê ')+name,'','• '+size,x.direction?'• Hướng: '+x.direction:'',x.view?'• View: '+x.view:'',x.furnishing?'• '+x.furnishing:'',x.deal==='Bán'&&x.legal?'• Pháp lý: '+x.legal:'','• Giá: '+priceLabel(x),'','SĐT liên hệ: '+(contact||'')].filter((v,i)=>v||i===1||i===8).join('\n');
}
function showZalo(x) {
  zaloItem=x; $('#zalo-contact').value=settings.contact||''; $('#zalo-text').value=zaloText(x,settings.contact);
  $('#zalo-images').innerHTML=imageLinks(x); $('#zalo-download').hidden=!x.images?.length;page('zalo');
}
$('#zalo-download').onclick=()=>downloadPhotos(zaloItem?.images||[]).catch(()=>toast('Không tải được ảnh.'));
function imageLinks(x) {
  return (x.images||[]).map((p,i)=>'<a download="anh-'+(i+1)+'.jpg" href="'+esc(p)+'"><img alt="Tải ảnh '+(i+1)+'" src="'+esc(p)+'"></a>').join('');
}
$('#zalo-contact').oninput=()=>{
  const text=$('#zalo-text').value;
  if(/\nSĐT liên hệ:.*$/.test(text)) $('#zalo-text').value=text.replace(/\nSĐT liên hệ:.*$/,'\nSĐT liên hệ: '+$('#zalo-contact').value.trim());
};
$('#save-contact').onclick=async()=>{
  settings.contact=$('#zalo-contact').value.trim();
  try{await saveSettings();toast('Đã lưu SĐT liên hệ cho các tin sau.');}catch(err){toast(err.message);}
};
$('#zalo-contact').onchange=()=>$('#save-contact').click();
$('#copy-zalo').onclick=async()=>{try{await navigator.clipboard.writeText($('#zalo-text').value);toast('Đã sao chép.');}catch{$('#zalo-text').select();toast('Hãy sao chép phần đã chọn.');}};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && !$('#zalo-page').hidden && !document.querySelector('dialog[open]')) {
    e.preventDefault();page('inventory');
  }
});
$('#share-zalo').onclick=async()=>{
  const x=zaloItem,text=$('#zalo-text').value;
  if(!x)return;
  const copyPromise=copyText(text).then(ok=>{if(ok)toast('Đã chép sẵn nội dung — vào Zalo nhấn giữ → Dán.');return ok;});
  try {
    const files=await Promise.all((x.images||[]).map(async(p,i)=>new File([await (await fetch(p)).blob()],'anh-'+(i+1)+'.jpg',{type:'image/jpeg'})));
    if(files.length && navigator.canShare?.({text,files})) await navigator.share({text,files});
    else if(navigator.share) {await navigator.share({text});if(files.length)toast('Trình duyệt chưa hỗ trợ chia sẻ ảnh.');}
    else {const ok=await copyPromise;toast(ok?'Đã sao chép. Mở Zalo để dán tin.':'Hãy chọn và sao chép nội dung.');}
  } catch(err){if(err.name!=='AbortError')toast('Không chia sẻ được.');}
};











$('#close-detail').onclick=()=>$('#detail').close();
$('#detail-edit').onclick=()=>{const x=items.find(v=>v.id===selected);$('#detail').close();if(x)openEditor(x);};
$('#detail-share').onclick=()=>{const x=items.find(v=>v.id===selected);$('#detail').close();if(x)showZalo(x);};
$('#cards').onclick=e=>{
  const card=e.target.closest('.card');if(!card)return;
  const x=items.find(v=>v.id===card.dataset.id);if(!x)return;
  const action=e.target.closest('[data-action]')?.dataset.action;
  if(action==='zalo')return showZalo(x);
  if(action==='fb')return openFbFor(x);
  if(action==='delete'){deleting=x.id;return $('#delete-dialog').showModal();}
  openEditor(x);
};
$('#cards').onkeydown=e=>{
  if(e.target.matches('.card') && (e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.click();}
};
$('#delete-cancel').onclick=()=>$('#delete-dialog').close();
$('#delete-confirm').onclick=async()=>{
  try{await api('DELETE',deleting);$('#delete-dialog').close();deleting=null;await refresh();toast('Đã xóa sản phẩm.');}
  catch(err){toast(err.message);}
};
$('#deal-filter').onclick=e=>{const b=e.target.closest('[data-deal]');if(!b)return;dealFilter=dealFilter===b.dataset.deal?'':b.dataset.deal;render();};
for(const id of ['search','type','min-price','max-price','range-unit','filter-direction','filter-view','filter-bedrooms','filter-bathrooms','filter-legal','filter-furnishing','filter-lease',...rangeIds]) $('#'+id).addEventListener(['search','min-price','max-price','filter-view',...rangeIds].includes(id)?'input':'change',render);
$('#clear-range').onclick=()=>{$('#min-price').value='';$('#max-price').value='';render();};
$('#reset-filters').onclick=()=>{
  for(const id of ['search','type','min-price','max-price','filter-direction','filter-view','filter-bedrooms','filter-bathrooms','filter-legal','filter-furnishing','filter-lease',...rangeIds]) $('#'+id).value='';
  $('#range-unit').value='billion';dealFilter='';render();toast('Đã xoá toàn bộ bộ lọc.');
};
refresh().catch(()=>toast('Không tải được giỏ hàng.'));
fetch('/api/settings').then(r=>r.json()).then(s=>{settings={contact:s.contact||'',groups:s.groups||[]};}).catch(()=>toast('Không tải được cài đặt.'));


// Nút back điện thoại: đóng cửa sổ / quay về giỏ hàng
const somethingOpen=()=>!!document.querySelector('dialog[open]') || $('#inventory-page').hidden;
function guardBack(){ if(somethingOpen() && !history.state?.guard) history.pushState({guard:true},''); }
new MutationObserver(guardBack).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','hidden']});
window.addEventListener('popstate',()=>{
  const dialog=[...document.querySelectorAll('dialog[open]')].pop();
  if(dialog) dialog.close();
  else if($('#inventory-page').hidden) page('inventory');
  setTimeout(guardBack);
});

// Ô bắt buộc: dấu * đỏ, thiếu thì nhảy tới và nháy đỏ
function markRequired(){form.querySelectorAll('label').forEach(l=>{const c=l.querySelector('input,select,textarea');if(!c||c.type==='file')return;
  let cap=l.querySelector('.cap');if(!cap){if(l.firstChild.nodeType!==3)return;cap=document.createElement('span');cap.className='cap';cap.innerHTML=esc(l.firstChild.textContent.replace('*','').trim())+'<i class="ast"> *</i>';l.replaceChild(cap,l.firstChild);}
  cap.querySelector('.ast').hidden=!c.required;});}
new MutationObserver(()=>setTimeout(markRequired)).observe($('#editor'),{attributes:true,attributeFilter:['open']});
form.addEventListener('change',()=>setTimeout(markRequired));
let jumping=false;
form.addEventListener('invalid',e=>{e.preventDefault();if(jumping)return;jumping=true;setTimeout(()=>jumping=false,300);
  const c=e.target,l=c.closest('label')||c;l.classList.remove('bad');void l.offsetWidth;l.classList.add('bad');c.scrollIntoView({block:'center'});c.focus({preventScroll:true});toast('Còn thiếu mục bắt buộc.');},true);
form.addEventListener('input',e=>e.target.closest('label')?.classList.remove('bad'));

// Thẻ sản phẩm: 3 ảnh, mã căn, ngày cập nhật
const day=t=>t?new Date(t).toLocaleDateString('vi-VN'):'';
function decorate(){document.querySelectorAll('#cards .card').forEach(card=>{const x=items.find(v=>v.id===card.dataset.id);if(!x)return;
  const im=x.images||[],cover=card.querySelector('.cover');
  if(im.length>1){cover.classList.add('multi');cover.insertAdjacentHTML('beforeend','<div class="side">'+im.slice(1,3).map((p,i)=>'<span><img alt="" src="'+esc(p)+'">'+(i===1&&im.length>3?'<b>+'+(im.length-3)+'</b>':'')+'</span>').join('')+'</div>');cover.querySelectorAll('.badges,.cover-price').forEach(n=>{n.style.zIndex=2;});}
  if(x.type==='Chung cư'&&x.code)card.querySelector('h3').innerHTML='<span class="tw">'+esc(x.tower||x.project||'Chung cư')+'</span>';
  card.querySelector('.card-actions').insertAdjacentHTML('beforebegin','<div class="card-meta"><span class="commission-tag">'+esc(commissionLabel(x))+'</span><div class="upd">Cập nhật '+day(x.updatedAt||x.createdAt)+(x.status&&x.status!=='Đang giao dịch'?' · <b>'+esc(x.status)+'</b>':'')+'</div></div>');});}

// Khách hàng (giao diện theo bản quản lý khách cũ)
let customersList=[],current=null,kFilter='',kSaving=false;
const kForm=$('#k-form'),kDlg=$('#k-dlg'),wide=matchMedia('(min-width:900px)');
const ST=['Chưa gặp','Đã gặp','Đã đi xem'],SRC=['Dán bảng','Đăng tin','Video'];
async function kApi(method,id,data){const r=await fetch('/api/customers'+(id?'/'+id:''),{method,headers:{'Content-Type':'application/json'},body:data&&JSON.stringify(data)});const v=await r.json();if(!r.ok)throw Error(v.error);return v;}
const digits=s=>String(s||'').replace(/\D/g,'');
const pad=n=>String(n).padStart(2,'0');
const when=t=>{const d=new Date(t),h=d.getHours();return pad(d.getDate())+'/'+pad(d.getMonth()+1)+'/'+d.getFullYear()+' - '+(h%12||12)+':'+pad(d.getMinutes())+(h<12?'am':'pm');};
const money=c=>!c.to?'Chưa rõ tiền':!c.from?'tối đa '+c.to+' Tỷ':c.from===c.to?c.to+' Tỷ':c.from+' - '+c.to+' Tỷ';
const mask=p=>'*******'+digits(p).slice(-3);
const tag=s=>'<em class="k-tag t'+(SRC.includes(s)?SRC.indexOf(s):3)+'">'+esc(s)+'</em>';
function setSource(v){const custom=v==='Khác'||(!!v&&!SRC.includes(v)),i=$('#k-source');i.hidden=!custom;i.value=v==='Khác'?'':v;
  $('#k-pick').innerHTML=v?tag(custom?'Khác':v):'Chọn nguồn khách';$('#k-srcbox').open=false;}
$('#k-opts').innerHTML=[...SRC,'Khác'].map(v=>'<button type="button" data-s="'+v+'">'+tag(v)+'</button>').join('');
$('#k-opts').onclick=e=>{const b=e.target.closest('[data-s]');if(b)setSource(b.dataset.s);};
$('#k-export').onclick=()=>{const q=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"';};
  const rows=[['Tên','SĐT 1','SĐT 2','Nhu cầu','Từ (tỷ)','Đến (tỷ)','Nguồn','Trạng thái','Ghi chú'],...customersList.map(c=>[c.name,c.phone,c.phone2,c.need,c.from,c.to,c.source,c.status,(c.notes||[]).map(n=>n.x+' ('+when(n.t)+')').join('\n')])];
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv'}));a.download='khach-hang.csv';a.click();};
function kStats(){const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);const a=+d,b=a-6048e5;
  const t=customersList.map(c=>+new Date(c.createdAt)),n=t.filter(v=>v>=a).length,m=t.filter(v=>v>=b&&v<a).length;
  $('#k-sum').innerHTML='<small>Khách mới theo tuần (từ thứ Hai, tuần này từ '+pad(d.getDate())+'/'+pad(d.getMonth()+1)+')</small><div class="k-cols"><span>Tuần này<b>'+n+'</b></span><span>Tuần trước<b>'+m+'</b></span><span>Tất cả<b>'+customersList.length+'</b></span></div><strong style="color:'+(n<m?'#b91c1c':'#15803d')+'">'+(n===m?'Bằng tuần trước':(n>m?'▲ Tăng ':'▼ Giảm ')+Math.abs(n-m)+' khách')+'</strong>';}
function kDraw(){kStats();const q=norm($('#k-q').value),qd=digits(q);
  $('#k-tabs').innerHTML=['',...ST].map(s=>'<button type="button" data-f="'+s+'" class="'+(kFilter===s?'on':'')+'">'+(s||'Tất cả')+'</button>').join('');
  const list=customersList.filter(c=>(!kFilter||c.status===kFilter)&&(norm([c.name,c.need,c.source,...(c.notes||[]).map(n=>n.x)].join(' ')).includes(q)||(qd&&digits(c.phone+' '+c.phone2).includes(qd)))).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  $('#k-list').innerHTML=list.map(c=>'<div class="k-card'+(kDlg.open&&current?.id===c.id?' on':'')+'" data-k="'+esc(c.id)+'"><button class="k-x" data-x aria-label="Xoá khách">✕</button><div><b>'+esc(c.name||'(chưa tên)')+'</b>'+(c.source?tag(c.source):'')+'</div><span class="k-badge s'+ST.indexOf(c.status)+'">'+esc(c.status)+'</span><div>'+esc(c.need||'—')+'</div><div class="k-line"><strong>TC: '+esc(money(c))+'</strong><span>'+[c.phone,c.phone2].filter(digits).map(mask).join(' · ')+'</span></div><small>Cập nhật: '+when(c.updatedAt)+'</small></div>').join('')||'<p>Chưa có khách.</p>';}
const kLoad=()=>kApi('GET').then(v=>{customersList=v;kDraw();}).catch(e=>toast(e.message));
function kOpen(c){current=c;kForm.reset();if(c)for(const n of ['phone','phone2','name','need','from','to','source','status'])kForm.elements[n].value=c[n]||(n==='status'?ST[0]:'');
  $('#k-title').textContent=c?(c.name||'(chưa tên)'):'Thêm khách';
  $('#k-act').innerHTML=c?[c.phone,c.phone2].filter(digits).map(p=>'<a href="tel:'+digits(p)+'">📞 Gọi '+esc(p)+'</a><a class="zl" href="https://zalo.me/'+digits(p)+'" target="_blank" rel="noopener">Zalo</a>').join(''):'';
  noteEdit=noteDel=null;kNotes();$('#k-newnote').textContent=c?'Thêm ghi chú mới':'Ghi chú';
  $('#k-del').hidden=$('#k-note').hidden=!c;$('#k-save').textContent=c?'Cập nhật':'Lưu khách';setSource(c?.source||'');
  if(kDlg.open)kDlg.close();wide.matches?kDlg.show():kDlg.showModal();kDlg.scrollTop=0;kDraw();}
kDlg.addEventListener('close',()=>setTimeout(()=>{if(!kDlg.open)kDraw();}));
async function kRemove(c){if(!confirm('Bạn có chắc không? Xoá khách '+(c.name||'')+' là mất luôn ghi chú.'))return;
  try{await kApi('DELETE',c.id);kDlg.close();await kLoad();}catch(err){toast(err.message);}}
kForm.onsubmit=async e=>{e.preventDefault();if(kSaving)return;kSaving=true;
  const d=Object.fromEntries(new FormData(kForm)),note=d.note.trim();delete d.note;d.source=d.source.trim();
  const inputPhones=[digits(d.phone),digits(d.phone2)].filter(Boolean);
  const same=customersList.find(c=>c.id!==current?.id&&inputPhones.some(p=>[c.phone,c.phone2].map(digits).includes(p)));
  if(!d.source||same&&!confirm('SĐT này đã có ở khách '+(same.name||'(chưa tên)')+'. Vẫn lưu?')){kSaving=false;if(!d.source)toast('Chọn nguồn khách.');return;}
  d.notes=[...(current?.notes||[]),...(note?[{t:Date.now(),x:note}]:[])];d.createdAt=current?.createdAt;
  try{await kApi(current?'PUT':'POST',current?.id,d);kDlg.close();await kLoad();}catch(err){toast(err.message);}finally{kSaving=false;}};
function csvRows(s){const rows=[[]];let v='',q=false;s=s.replace(/^\ufeff/,'');
  for(let i=0;i<s.length;i++){const ch=s[i];if(q){if(ch!=='"')v+=ch;else if(s[i+1]==='"'){v+='"';i++;}else q=false;}
    else if(ch==='"')q=true;else if(ch===','){rows.at(-1).push(v);v='';}else if(ch==='\n'){rows.at(-1).push(v.replace(/\r$/,''));v='';rows.push([]);}else v+=ch;}
  rows.at(-1).push(v);return rows;}
$('#k-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;let added=0;
  try{const rows=csvRows(await file.text());if(rows[0][1]!=='SĐT 1')throw Error('Sai file. Chọn file xuất từ app khách cũ.');
    await kLoad();
    for(const r of rows.slice(1)){const [name,phone,phone2,need,from,to,source,status,note]=r.map(v=>String(v||'').replace(/^'/,''));
      if(!name&&!phone)continue;
      // Tách từng ghi chú kèm ngày giờ gốc
      const notes=[];let rest=String(note),m;const re=/([\s\S]*?)\s*\((\d\d)\/(\d\d)\/(\d{4}) - (\d+):(\d\d)(am|pm)\)/;
      while((m=re.exec(rest))){notes.push({t:+new Date(+m[4],m[3]-1,+m[2],m[5]%12+(m[7]==='pm'?12:0),+m[6]),x:m[1].trim()});rest=rest.slice(m[0].length);}
      if(rest.trim())notes.push({t:+new Date(2000,0,1),x:rest.trim()});
      const times=notes.map(n=>n.t).filter(t=>t>+new Date(2001,0,1));
      const data={name,phone,phone2,need,from,to,source,status,notes,createdAt:new Date(times.length?Math.min(...times):+new Date(2000,0,1)).toISOString(),updatedAt:times.length?new Date(Math.max(...times)).toISOString():undefined};
      const old=customersList.find(c=>c.name===name&&digits(c.phone)===digits(phone));
      if(!old){await kApi('POST',null,data);added++;}
      else if(data.updatedAt&&(old.notes||[]).length<=1){await kApi('PUT',old.id,{...old,...data,keepDate:true});added++;}}
    toast('Đã nhập/cập nhật '+added+' khách.');}catch(err){toast(err.message+' (đã nhập '+added+')');}
  e.target.value='';await kLoad();};
$('#k-del').onclick=()=>kRemove(current);$('#k-add').onclick=()=>kOpen(null);$('#k-close').onclick=()=>kDlg.close();
$('#k-tabs').onclick=e=>{const b=e.target.closest('[data-f]');if(b){kFilter=b.dataset.f;kDraw();}};
$('#k-list').onclick=e=>{const card=e.target.closest('[data-k]');if(!card)return;const c=customersList.find(v=>v.id===card.dataset.k);e.target.closest('[data-x]')?kRemove(c):kOpen(c);};
$('#k-q').oninput=kDraw;
$('#khach-tab').onclick=()=>page('khach');

// Dọn ảnh không còn căn nào dùng
$('#clean-photos').onclick=async()=>{
  const call=async remove=>{const r=await fetch('/api/cleanup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({remove})});const v=await r.json();if(!r.ok)throw Error(v.error);return v.count;};
  try {const n=await call(false);if(!n)return toast('Không có ảnh thừa.');
    if(!confirm('Có '+n+' ảnh không thuộc căn nào. Xoá vĩnh viễn?'))return;
    toast('Đã xoá '+await call(true)+' ảnh.');}catch(err){toast(err.message);}
};
// Ghi chú: xem, sửa, xoá, lưu ngay như bản cũ
let noteEdit=null,noteDel=null;
function noteView(n){const m=/\s*\((\d\d\/\d\d\/\d{4} - \d+:\d\d[ap]m)\)\s*$/.exec(n.x);return {text:m?n.x.slice(0,m.index):n.x,time:m?m[1]:when(n.t)};}
function kNotes(){const list=current?.notes||[];
  $('#k-log').innerHTML=!current?'':'<b>Ghi chú ('+list.length+')</b>'+(list.map((n,i)=>{const v=noteView(n);
    if(noteEdit===i)return '<div class="k-note edit"><textarea id="k-ned" rows="4" aria-label="Sửa ghi chú">'+esc(v.text)+'</textarea><div class="k-row"><button type="button" data-n="cancel">Huỷ</button><button type="button" class="on" data-n="ok" data-i="'+i+'">Lưu sửa</button></div></div>';
    return '<div class="k-note"><div>'+esc(v.text)+' <span>· '+v.time+(n.e?' · đã sửa '+when(n.e):'')+'</span></div><button type="button" data-n="edit" data-i="'+i+'" aria-label="Sửa ghi chú">✏️</button><button type="button" class="'+(noteDel===i?'go':'')+'" data-n="del" data-i="'+i+'" aria-label="Xoá ghi chú">'+(noteDel===i?'Xoá?':'✕')+'</button></div>';}).join('')||'<p>Chưa có ghi chú.</p>');}
let noteBusy=false;
async function kSaveNotes(notes){if(noteBusy)return false;noteBusy=true;
  try{current=await kApi('PUT',current.id,{...current,notes});noteEdit=noteDel=null;kNotes();await kLoad();return true;}catch(err){toast(err.message);return false;}finally{noteBusy=false;}}
$('#k-log').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;const i=Number(b.dataset.i),a=b.dataset.n,notes=[...current.notes];
  if(a==='edit'){noteEdit=i;noteDel=null;kNotes();}
  else if(a==='cancel'){noteEdit=null;kNotes();}
  else if(a==='ok'){const x=$('#k-ned').value.trim();if(!x)return toast('Ghi chú đang trống.');const t=noteView(notes[i]);notes[i]={...notes[i],x:t.text===notes[i].x?x:x+' ('+t.time+')',e:Date.now()};kSaveNotes(notes);}
  else if(noteDel!==i){noteDel=i;kNotes();}
  else{notes.splice(i,1);kSaveNotes(notes);}};
$('#k-note').onclick=async()=>{const box=kForm.elements.note,x=box.value.trim();if(!x)return toast('Gõ ghi chú mới vào ô trước đã.');
  if(await kSaveNotes([...(current.notes||[]),{t:Date.now(),x}])){box.value='';toast('Đã lưu ghi chú.');}};

// Data thô nhập từ Excel
// A01.01, A0101, a-01-01 đều thành A.01.01; dạng khác giữ nguyên
const unitCode=v=>{const m=/^([A-Z]{1,3})[\s._-]*(\d{2})[\s._-]*(\d{2}[A-Z]?)$/i.exec(v.trim());return m?(m[1]+'.'+m[2]+'.'+m[3]).toUpperCase():v.trim();};
// Một ô nhiều số: tách ra, mỗi số một nút gọi và Zalo (số bàn 02 không có Zalo)
const phoneLinks=text=>String(text).split(/[;,\/\n]+/).map(part=>{const p=part.replace(/\(.*?\)/g,'').replace(/\D/g,'');if(p.length<9)return '';
  return '<span class="d-phone"><a href="tel:'+p+'">📞 '+esc(part.trim())+'</a>'+(p.startsWith('02')?'':'<a href="https://zalo.me/'+p+'" target="_blank" rel="noopener">Zalo</a>')+'</span>';}).join('');
let leads=[], dPage=0, dProject='', dImportMode='import', dImportTarget='';
const dProjOpts=()=>[...new Set([...Object.keys(projects),...leads.map(r=>r.project).filter(Boolean)])];
function dDrawProjects() {
  const sel=$('#d-import-project'), cur=sel.value;
  sel.innerHTML='<option value="">(Chung / chưa phân dự án)</option>'+dProjOpts().map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('');
  if(cur) sel.value=cur;
  const counts=new Map();
  for(const r of leads) if(r.project) counts.set(r.project,(counts.get(r.project)||0)+1);
  const list=[...counts.keys()].sort();
  $('#d-projects').innerHTML=list.length?['',...list].map(p=>'<button type="button" class="d-chip'+(dProject===p?' on':'')+'" data-dp="'+esc(p)+'">'+(p?esc(p)+' ('+counts.get(p)+')':'Tất cả ('+leads.length+')')+'</button>').join(''):'';
}
function openDataProjectDlg(mode) {
  dImportMode=mode;
  dDrawProjects();
  $('#d-proj-title').textContent=mode==='prices'?'Cập nhật giá cho dự án nào?':'Lưu data này vào dự án nào?';
  $('#d-import-project').value=dProject||'';
  $('#d-import-new').value='';
  $('#d-proj-dlg').showModal();
}
$('#d-import-btn').onclick=()=>openDataProjectDlg('import');
$('#d-price-btn').onclick=()=>openDataProjectDlg('prices');
$('#d-proj-close').onclick=$('#d-proj-cancel').onclick=()=>$('#d-proj-dlg').close();
$('#d-proj-form').onsubmit=e=>{
  e.preventDefault();
  dImportTarget=($('#d-import-new').value||'').trim()||$('#d-import-project').value;
  $('#d-proj-dlg').close();
  $(dImportMode==='prices'?'#d-price-file':'#d-file').click();
};
function dDraw(){
  dDrawProjects();
  const q=norm($('#d-q').value);
  const list=leads.filter(r=>(!dProject||r.project===dProject)&&norm(Object.values(r).join(' ')).includes(q));
  const isMobile=matchMedia('(max-width:700px)').matches;
  const size=isMobile?10:50, pages=Math.max(1,Math.ceil(list.length/size));
  dPage=Math.min(Math.max(dPage,0),pages-1);
  $('#d-sum').textContent=list.length+' / '+leads.length+' dòng'+(dProject?' · '+dProject:'');
  $('#d-clear').textContent=dProject?'⚠ Xoá '+dProject:'⚠ Xoá hết data';
  $('#d-pager').innerHTML=pages>1?'<button type="button" data-p="0">«</button><button type="button" data-p="'+(dPage-1)+'">‹ Trước</button><select aria-label="Chọn trang">'+Array.from({length:pages},(_,i)=>'<option value="'+i+'"'+(i===dPage?' selected':'')+'>Trang '+(i+1)+'/'+pages+'</option>').join('')+'</select><button type="button" data-p="'+(dPage+1)+'">Sau ›</button><button type="button" data-p="'+(pages-1)+'">»</button>':'';
  const slice=list.slice(dPage*size,(dPage+1)*size);
  if(!slice.length) { $('#d-list').innerHTML='<p>Chưa có dữ liệu.</p>'; return; }
  if(isMobile) {
    $('#d-list').innerHTML=slice.map(r=>'<div class="d-row" data-dk="'+esc(r.key)+'"><div><span class="code">'+esc(r.code||'—')+'</span>'+(r.project?' <span class="d-proj-tag">'+esc(r.project)+'</span>':'')+'<br><b>'+esc(r.name||'(chưa tên)')+'</b>'+(r.price?'<br><span class="d-price">'+esc(r.price)+'</span>':'')+'</div><div class="d-phones">'+phoneLinks(r.phone)+'</div><div class="d-row-actions"><button type="button" class="d-del-row" data-ddel="'+esc(r.key)+'" aria-label="Xoá dòng">✕</button></div></div>').join('');
  } else {
    $('#d-list').innerHTML='<div class="d-table-wrap"><table class="d-table"><thead><tr><th>Mã căn</th><th>Tên</th><th>Giá</th><th>SĐT / Zalo</th><th></th></tr></thead><tbody>'+
      slice.map(r=>'<tr data-dk="'+esc(r.key)+'"><td><span class="code">'+esc(r.code||'—')+'</span>'+(r.project?'<br><span class="d-proj-tag">'+esc(r.project)+'</span>':'')+'</td><td><b>'+esc(r.name||'(chưa tên)')+'</b></td><td class="d-price">'+esc(r.price||'—')+'</td><td><div class="d-phones">'+phoneLinks(r.phone)+'</div></td><td><button type="button" class="d-del-row" data-ddel="'+esc(r.key)+'" title="Xoá dòng" aria-label="Xoá dòng">✕</button></td></tr>').join('')+
      '</tbody></table></div>';
  }
}
let dEditing=null;
function dOpenEdit(row) {
  dEditing=row;
  const f=$('#d-edit-form');
  f.elements.project.value=row.project||'';
  f.elements.code.value=row.code||'';
  f.elements.price.value=row.price||'';
  f.elements.name.value=row.name||'';
  f.elements.phone.value=row.phone||'';
  $('#d-edit-dlg').showModal();
}
$('#d-edit-close').onclick=$('#d-edit-cancel').onclick=()=>$('#d-edit-dlg').close();
$('#d-list').onclick=async e=>{
  if(e.target.closest('a')) return;
  const del=e.target.closest('[data-ddel]');
  if(del) {
    e.stopPropagation();
    if(!confirm('Xoá dòng này?')) return;
    try{await dCall('DELETE',null,'?key='+encodeURIComponent(del.dataset.ddel));await dLoad();toast('Đã xoá dòng.');}catch(err){toast(err.message);}
    return;
  }
  const rowEl=e.target.closest('[data-dk]');
  if(rowEl) {
    const row=leads.find(r=>r.key===rowEl.dataset.dk);
    if(row) dOpenEdit(row);
  }
};
$('#d-edit-form').onsubmit=async e=>{
  e.preventDefault(); if(!dEditing) return;
  const f=new FormData(e.target);
  const data={oldKey:dEditing.key,project:f.get('project'),code:unitCode(String(f.get('code')||'')),price:f.get('price'),name:f.get('name'),phone:f.get('phone')};
  try{await dCall('PUT',data);$('#d-edit-dlg').close();await dLoad();toast('Đã cập nhật dòng.');}catch(err){toast(err.message);}
};
$('#d-edit-del').onclick=async()=>{
  if(!dEditing||!confirm('Xoá dòng này?')) return;
  try{await dCall('DELETE',null,'?key='+encodeURIComponent(dEditing.key));$('#d-edit-dlg').close();await dLoad();toast('Đã xoá dòng.');}catch(err){toast(err.message);}
};
async function dCall(method,data,query=''){const r=await fetch('/api/data'+query,{method,headers:{'Content-Type':'application/json'},body:data&&JSON.stringify(data)});const v=await r.json();if(!r.ok)throw Error(v.error);return v;}
const dLoad=()=>dCall('GET').then(v=>{leads=v;dDraw();}).catch(e=>toast(e.message));
const loadScript=src=>new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>fail(Error('Không tải được bộ đọc Excel.'));document.head.append(s);});
async function readExcelRows(file) {
  if(!window.XLSX)await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
  const book=XLSX.read(await file.arrayBuffer());
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,defval:'',raw:false});
}
$('#d-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;
  try{
    toast('Đang đọc file...');
    const rows=await readExcelRows(file);
    const keys={name:/ten|name|chu nha|chu can|khach/,phone:/sdt|dien thoai|phone|so dt/,code:/ma can|unit|can ho|ma so|^ma$|code/,price:/gia|price/};
    const head=rows.findIndex(r=>r.some(c=>keys.phone.test(norm(String(c)))));
    if(head<0)throw Error('Không thấy cột SĐT trong file.');
    const titles=rows[head].map(c=>norm(String(c)));
    const at=Object.fromEntries(Object.entries(keys).map(([k,re])=>[k,titles.findIndex(t=>re.test(t))]));
    const project=dImportTarget;
    const data=rows.slice(head+1).map(r=>{const o=Object.fromEntries(Object.entries(at).map(([k,i])=>[k,String(i<0?'':r[i]).trim()]));if(/^[35789]\d{8}$/.test(o.phone))o.phone='0'+o.phone;o.code=unitCode(o.code);o.project=project;return o;}).filter(o=>o.phone||o.code);
    const out=await dCall('POST',{project,rows:data});
    if(project) dProject=project;
    toast('Đã nhập '+out.count+' dòng'+(project?' vào '+project:'')+'.');await dLoad();
  }catch(err){toast(err.message);}
  e.target.value='';};
$('#d-price-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;
  try{
    toast('Đang đọc file giá...');
    const rows=await readExcelRows(file);
    const keys={code:/ma can|unit|can ho|ma so|^ma$|code/,price:/gia|price/};
    const head=rows.findIndex(r=>r.some(c=>keys.code.test(norm(String(c))))&&r.some(c=>keys.price.test(norm(String(c)))));
    if(head<0)throw Error('File giá cần cột Mã căn và cột Giá.');
    const titles=rows[head].map(c=>norm(String(c)));
    const atCode=titles.findIndex(t=>keys.code.test(t)), atPrice=titles.findIndex(t=>keys.price.test(t));
    const project=dImportTarget;
    const data=rows.slice(head+1).map(r=>({code:unitCode(String(r[atCode]||'')),price:String(r[atPrice]||'').trim(),project})).filter(o=>o.code&&o.price);
    const out=await dCall('POST',{mode:'prices',project,rows:data});
    toast('Đã cập nhật giá cho '+out.updated+' dòng.');await dLoad();
  }catch(err){toast(err.message);}
  e.target.value='';};
$('#d-projects').onclick=e=>{const b=e.target.closest('[data-dp]');if(b){dProject=b.dataset.dp;dPage=0;dDraw();}};
$('#d-q').oninput=()=>{dPage=0;$('#d-q-clear').hidden=!$('#d-q').value;dDraw();};
$('#d-q-clear').onclick=()=>{$('#d-q').value='';$('#d-q-clear').hidden=true;dPage=0;dDraw();$('#d-q').focus();};
const dGo=n=>{dPage=n;dDraw();$('#data-page').scrollIntoView();};
$('#d-pager').onclick=e=>{const b=e.target.closest('[data-p]');if(b)dGo(Number(b.dataset.p));};
$('#d-pager').onchange=e=>dGo(Number(e.target.value));
$('#d-clear').onclick=async()=>{
  if(dProject) {
    if(!confirm('CẢNH BÁO: Xoá toàn bộ data của dự án "'+dProject+'"? Không thể hoàn tác!')) return;
  } else {
    const ok=prompt('CẢNH BÁO: Bạn sắp xoá TOÀN BỘ data thô của cả nhóm (không thể hoàn tác).\nGõ XOA để xác nhận:');
    if(String(ok||'').trim().toUpperCase()!=='XOA') return;
  }
  try{await dCall('DELETE',null,dProject?'?project='+encodeURIComponent(dProject):'');if(dProject)dProject='';await dLoad();}catch(err){toast(err.message);}
};
$('#data-tab').onclick=()=>page('data');

// Đăng FB: danh sách nhóm (lưu trong settings.groups) + hàng đợi (/api/fb-queue)
let fbQueueList=[], fbSelectedListing=null;
function openFbFor(x) {
  fbSelectedListing=x;
  $('#fb-text').value=zaloText(x,settings.contact);
  fbDrawSelected();
  page('fb');
}
function fbDrawSelected() {
  const el=$('#fb-selected-info');
  if(!fbSelectedListing) { el.hidden=true; el.innerHTML=''; return; }
  const imgCount=(fbSelectedListing.imageRefs||fbSelectedListing.images||[]).length;
  el.hidden=false;
  el.innerHTML='<span>Đang chọn: '+esc(title(fbSelectedListing))+(imgCount?' · '+imgCount+' ảnh':'')+'</span><button type="button" id="fb-clear-pick">✕ Bỏ chọn</button>';
  $('#fb-clear-pick').onclick=()=>{fbSelectedListing=null;fbDrawSelected();};
}
function fbDrawGroups() {
  const groups=settings.groups||[];
  $('#fb-groups').innerHTML=groups.length?groups.map((g,i)=>'<div class="fb-group-row" title="'+esc(g.url)+'"><label><input type="checkbox" class="fb-pick" data-i="'+i+'" checked><span>'+esc(g.name||'Nhóm '+(i+1))+'</span></label><button type="button" data-del-g="'+i+'" aria-label="Xoá nhóm">✕</button></div>').join(''):'<p class="muted-text">Chưa có nhóm nào. Dán link nhóm FB ở trên để thêm.</p>';
}
const FB_OPENERS=[
  '',
  'Gửi anh/chị tham khảo căn này ạ:\n',
  'Cập nhật giỏ hàng mới bên em:\n',
  'Có căn đang sẵn giao dịch, chia sẻ cả nhà:\n',
  'Anh/chị quan tâm xem nhanh thông tin nhé:\n',
  'Em xin gửi thông tin căn đẹp đang chào:\n',
  'Hôm nay bên em có căn này giá tốt:\n',
  'Chia sẻ nhanh căn mới gửi bên em:\n',
  'Chính chủ gửi em căn này, mời cả nhà tham khảo:\n',
  'Thêm lựa chọn tốt cho anh/chị đang tìm nhà:\n',
  'Gửi cả nhà thông tin chi tiết căn đang bán/thuê:\n',
  'Cả nhà tham khảo qua căn này nhé:\n'
];
const FB_CLOSERS=[
  '',
  '\nAnh/chị cần xem nhà thực tế nhắn em nhé.',
  '\nInbox hoặc gọi em để nhận thêm hình chi tiết ạ.',
  '\nHỗ trợ xem nhà linh hoạt, cảm ơn cả nhà đã xem tin.',
  '\nChi tiết pháp lý & giá tốt anh/chị liên hệ trực tiếp em nha.',
  '\nEm giữ chìa xem nhanh, anh/chị cứ nhắn em ạ.',
  '\nQuan tâm inbox em gửi sổ & layout chi tiết.',
  '\nLiên hệ em trao đổi trực tiếp và thương lượng tốt nhất.',
  '\nXem nhà báo em trước 30 phút để em sắp xếp nhé.',
  '\nCảm ơn anh/chị đã đọc tin, cần thêm thông tin cứ gọi em.',
  '\nAnh/chị thiện chí em hỗ trợ làm việc chính chủ luôn ạ.',
  '\nNhắn Zalo hoặc gọi em để đi xem thực tế ngay nhé.'
];
const FB_BULLETS=['• ','- ','▪ ','▸ ','✓ ','— '];
const FB_CONTACT_LABELS=['SĐT liên hệ:','Liên hệ:','LH xem nhà:','Call/Zalo:','Alo/Zalo:'];
const FB_PRICE_LABELS=['Giá:','Giá chào:','Mức giá:','Giá mong muốn:'];
function fbStripVary(raw) {
  let s=String(raw||'').trim();
  for(const o of FB_OPENERS) {
    const t=o.trim();
    if(t&&s.startsWith(t)) { s=s.slice(t.length).trim(); break; }
  }
  for(const c of FB_CLOSERS) {
    const t=c.trim();
    if(t&&s.endsWith(t)) { s=s.slice(0,s.length-t.length).trim(); break; }
  }
  return s;
}
function fbVaryText(raw, seed=Math.floor(Math.random()*9999)) {
  const opener=FB_OPENERS[seed%FB_OPENERS.length];
  const closer=FB_CLOSERS[(seed*3+1)%FB_CLOSERS.length];
  const bullet=FB_BULLETS[(seed*5+2)%FB_BULLETS.length];
  const contactLabel=FB_CONTACT_LABELS[seed%FB_CONTACT_LABELS.length];
  const priceLabel=FB_PRICE_LABELS[(seed+2)%FB_PRICE_LABELS.length];
  const lines=fbStripVary(raw).split('\n');
  const head=[], bullets=[], priceLines=[], contactLines=[], tail=[];
  let seenBullet=false;
  for(const line of lines) {
    const t=line.trim();
    if(!t) { if(!seenBullet) head.push(''); continue; }
    if(/^(?:SĐT liên hệ|Liên hệ|LH xem nhà|Call\/Zalo|Alo\/Zalo)\s*:/i.test(t)) {
      contactLines.push(t.replace(/^(?:SĐT liên hệ|Liên hệ|LH xem nhà|Call\/Zalo|Alo\/Zalo)\s*:/i,contactLabel));
    } else if(/^(?:•|-|▪|▸|✓|—)\s+/.test(t)) {
      seenBullet=true;
      const body=t.replace(/^(?:•|-|▪|▸|✓|—)\s+/,'');
      if(/^(?:Giá|Giá chào|Mức giá|Giá mong muốn)\s*:/i.test(body)) {
        priceLines.push(bullet+body.replace(/^(?:Giá|Giá chào|Mức giá|Giá mong muốn)\s*:/i,priceLabel));
      } else {
        bullets.push(bullet+body);
      }
    } else if(!seenBullet) {
      head.push(t);
    } else {
      tail.push(t);
    }
  }
  // Xáo thứ tự các dòng thông số (deterministic theo seed) để mỗi nhóm mỗi khác
  let s=seed+17;
  for(let i=bullets.length-1;i>0;i--) {
    s=(s*1103515245+12345)>>>0;
    const j=s%(i+1);
    [bullets[i],bullets[j]]=[bullets[j],bullets[i]];
  }
  const priceFirst=(seed%2===0);
  const mid=priceFirst?[...priceLines,...bullets]:[...bullets,...priceLines];
  const assembled=[
    ...head.filter((l,i)=>l||i>0),
    ...(mid.length?['',...mid]:[]),
    ...(tail.length?['',...tail]:[]),
    ...(contactLines.length?['',...contactLines]:[])
  ].join('\n').replace(/\n{3,}/g,'\n\n').trim();
  return (opener+assembled+closer).trim();
}
function fbDrawQueue() {
  const statusLabel={pending:'Chờ đăng',done:'Đã đăng',failed:'Lỗi'};
  $('#fb-queue').innerHTML=fbQueueList.length?fbQueueList.map(q=>'<div class="fb-q-row"><div style="flex:1;min-width:0"><span class="fb-status '+esc(q.status)+'">'+(statusLabel[q.status]||q.status)+'</span><b>'+esc(q.payload?.groupName||q.payload?.groupUrl||'Nhóm')+'</b>'+(q.payload?.lastError?'<small style="color:#b32935">'+esc(q.payload.lastError)+'</small>':'')+'<pre class="fb-q-text">'+esc(q.payload?.text||'')+'</pre></div><button type="button" class="icon-btn" data-del-q="'+esc(q.id)+'" aria-label="Xoá khỏi hàng đợi">✕</button></div>').join(''):'<p class="muted-text">Hàng đợi đang trống.</p>';
}
async function fbLoad() {
  fbDrawGroups(); fbDrawSelected();
  try {
    const r=await fetch('/api/fb-queue');
    const v=await r.json(); if(!r.ok) throw Error(v.error);
    fbQueueList=Array.isArray(v)?v:[]; fbDrawQueue();
  } catch(err){toast(err.message);}
}
$('#fb-group-form').onsubmit=async e=>{
  e.preventDefault();
  const name=$('#fb-group-name').value.trim(), url=$('#fb-group-url').value.trim();
  if(!name||!url) return;
  settings.groups=[...(settings.groups||[]),{name,url}];
  try{await saveSettings();$('#fb-group-form').reset();fbDrawGroups();toast('Đã thêm nhóm.');}catch(err){toast(err.message);}
};
$('#fb-groups').onclick=async e=>{
  const del=e.target.closest('[data-del-g]'); if(!del) return;
  settings.groups=(settings.groups||[]).filter((_,i)=>i!==Number(del.dataset.delG));
  try{await saveSettings();fbDrawGroups();toast('Đã xoá nhóm.');}catch(err){toast(err.message);}
};
$('#fb-check-all').onclick=()=>{
  const boxes=[...document.querySelectorAll('.fb-pick')];
  const allOn=boxes.every(b=>b.checked);
  boxes.forEach(b=>b.checked=!allOn);
};
$('#fb-shuffle').onclick=()=>{
  const text=$('#fb-text').value.trim(); if(!text) return toast('Chưa có nội dung để xáo trộn.');
  $('#fb-text').value=fbVaryText(text,Math.floor(Math.random()*999));
  toast('Đã xáo trộn nội dung.');
};
$('#fb-enqueue').onclick=async()=>{
  const text=$('#fb-text').value.trim();
  const chosen=[...document.querySelectorAll('.fb-pick:checked')].map(b=>settings.groups[Number(b.dataset.i)]).filter(Boolean);
  if(!text) return toast('Chưa có nội dung bài đăng.');
  if(!chosen.length) return toast('Chọn ít nhất 1 nhóm Facebook.');
  const x=fbSelectedListing;
  const base=Math.floor(Math.random()*999);
  const payload=chosen.map((g,idx)=>({listingId:x?.id||'',groupName:g.name,groupUrl:g.url,text:fbVaryText(text,base+idx*5),imageRefs:x?.imageRefs||[]}));
  try {
    const r=await fetch('/api/fb-queue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:payload})});
    const v=await r.json(); if(!r.ok) throw Error(v.error);
    toast('Đã thêm '+v.count+' bài vào hàng đợi.'); await fbLoad();
  } catch(err){toast(err.message);}
};
$('#fb-queue').onclick=async e=>{
  const del=e.target.closest('[data-del-q]'); if(!del) return;
  try{
    const r=await fetch('/api/fb-queue/'+del.dataset.delQ,{method:'DELETE'});
    const v=await r.json().catch(()=>({}));
    if(!r.ok) throw Error(v.error||'Không xoá được bài.');
    await fbLoad();toast('Đã xoá khỏi hàng đợi.');
  }catch(err){toast(err.message);}
};
$('#fb-refresh').onclick=fbLoad;
$('#fb-clear-q').onclick=async()=>{
  if(!fbQueueList.length) return toast('Hàng đợi đang trống.');
  if(!confirm('Xoá toàn bộ '+fbQueueList.length+' bài trong hàng đợi?')) return;
  try {
    const r=await fetch('/api/fb-queue',{method:'DELETE'});
    const v=await r.json().catch(()=>({}));
    if(!r.ok) throw Error(v.error||'Không xoá được hàng đợi.');
    await fbLoad(); toast('Đã xoá toàn bộ hàng đợi.');
  } catch(err){toast(err.message);}
};
$('#fb-tab').onclick=()=>page('fb');
