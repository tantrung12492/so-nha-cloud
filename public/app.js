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
async function refresh() { items=await api('GET'); render(); }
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
    if(min||max) { const v=rangeValue(x,unit); if(v===null || min&&v<num(min) || max&&v>num(max)) return false; } return true;
  });
  $('#count').textContent=filtered.length+' sản phẩm';
  document.querySelectorAll('[data-deal]').forEach(b=>b.classList.toggle('selected',b.dataset.deal===dealFilter));
  $('#cards').innerHTML=filtered.length ? filtered.map(x=>'<article class="card" data-id="'+esc(x.id)+'" tabindex="0" role="button" aria-label="Mở '+esc(title(x))+'"><div class="cover">'+(x.images?.length?'<img alt="Ảnh sản phẩm" src="'+esc(x.images[0])+'">':art(x))+'<div class="badges"><span class="badge deal '+(x.deal==='Thuê'?'rent':'')+'">'+esc(x.deal)+'</span><span class="badge">'+esc(x.type)+'</span></div><span class="cover-price">'+esc(priceLabel(x))+'</span></div><div class="card-body"><div class="card-heading"><h3>'+esc(title(x))+'</h3><span class="commission-tag">'+esc(commissionLabel(x))+'</span></div>'+(x.type==='Chung cư'&&x.project?'<div class="project-line"><span class="project-tag '+(projectColors[x.project]||'')+'">'+esc(x.project)+'</span></div>':'')+'<div class="features">'+features(x).map(pill).join('')+'</div><div class="tags">'+tags(x).map(v=>'<span class="tag '+tagClass(v)+'">'+esc(v)+'</span>').join('')+'</div><div class="card-actions"><button data-action="zalo">Share</button><button data-action="draft">Soạn tin</button><button class="delete" data-action="delete">Xóa</button></div></div></article>').join('') : '<div class="empty">Chưa có sản phẩm phù hợp. Thêm sản phẩm hoặc thay đổi bộ lọc.</div>';
  decorate();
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
function syncForm() {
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
function renderOwnerPhones() {
  $('#owner-phones').innerHTML=ownerPhones.map((p,i)=>'<div class="owner-phone-row">'+
    (p.visible?'<input type="tel" data-phone="'+i+'" aria-label="SĐT chủ nhà '+(i+1)+'" value="'+esc(p.number)+'" placeholder="Nhập số điện thoại">':'<strong>SĐT: '+esc(maskPhone(p.number))+'</strong>')+
    '<button type="button" class="icon-btn '+(p.visible?'revealed':'')+'" data-eye="'+i+'" aria-label="Hiện hoặc ẩn số '+(i+1)+'" aria-pressed="'+p.visible+'">'+eye+'</button>'+
    (p.number?'<a class="call-btn" href="tel:'+esc(p.number.replace(/[^+\d]/g,''))+'">Gọi</a>':'')+
    (i?'<button type="button" class="mini-btn" data-remove-phone="'+i+'" aria-label="Bỏ số này">×</button>':'')+'</div>').join('');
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
$('#parse').onclick=()=>{
  const raw=$('#paste-text').value.trim(), t=norm(raw); if(!raw)return toast('Chưa có nội dung.');
  const set=(k,v)=>{if(v!==undefined&&v!==null)field(k).value=v;};
  const number=re=>{const m=t.match(re);return m?m[1].replace(',','.'):null;};
  const apt=/chung cu|can ho|\b\d+\s*pn\b/.test(t);
  set('type',apt?'Chung cư':'Nhà phố');set('deal',/cho thue|can thue/.test(t)?'Thuê':'Bán');priceUnits();
  if(apt) {
    const p=Object.keys(projects).find(v=>t.includes(norm(v).replace(' (suro)',''))); if(p){set('project',p);towerOptions();}
    const tower=(projects[p]||[]).find(v=>t.includes(norm(v)));if(tower)set('tower',tower);
    const code=raw.match(/\b[A-Za-z]+\d*[.-]\d+[.-]\d+\b/);if(code)set('code',code[0].toUpperCase());
    set('aptArea',number(/(?:dien tich|dt)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/));
    set('bedrooms',number(/(\d+)\s*(?:pn|phong ngu)/));set('bathrooms',number(/(\d+)\s*wc/));
  } else {
    set('area',number(/(?:dt|dien tich)\s*(?:cong nhan)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)/));
    set('actualArea',number(/(?:dt|dien tich)\s*thuc te\s*[:=]?\s*(\d+(?:[.,]\d+)?)/));
    set('width',number(/(?:ngang|rong)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/));
    set('length',number(/dai\s*[:=]?\s*(\d+(?:[.,]\d+)?)/));
  }
  const price=t.match(/(\d+(?:[.,]\d+)?)\s*(ty|trieu|usd|\$)/);
  if(price){set('price',price[1]);set('priceUnit',price[2]==='ty'?'billion':price[2]==='trieu'?'million':'usd');}
  if(t.includes('so hong'))set('legal','Sổ hồng');else if(t.includes('hdmb'))set('legal','HĐMB');
  set('notes',raw);syncForm();toast('Đã điền thử. Kiểm tra lại trước khi lưu.');
};
$('#image-list').onclick=e=>{if(e.target.dataset.index!==undefined){photos.splice(Number(e.target.dataset.index),1);showPhotos();renderEditorGallery();}};
async function resize(file) {
  const b=await createImageBitmap(file), s=Math.min(1,1600/Math.max(b.width,b.height)), c=document.createElement('canvas');
  c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext('2d').drawImage(b,0,0,c.width,c.height);b.close();return c.toDataURL('image/jpeg',.82);
}
$('#images').onchange=async e=>{try{const files=[...e.target.files];if(photos.length+files.length>12)return toast('Tối đa 12 ảnh.');photos.push(...await Promise.all(files.map(resize)));showPhotos();renderEditorGallery();}catch{toast('Không đọc được ảnh.');}finally{e.target.value='';}};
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
let draftVariants=[], selectedGroups=new Set(), postingPlan=[], planTimer;
const shuffle = list => {
  const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;
};
function hashtag(s) {
  return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').replace(/[^a-zA-Z0-9]+/g,'');
}
function makeVariants(x,contact,count=5) {
  const apt=x.type==='Chung cư';
  const place=apt?[x.tower,x.project?'('+x.project+')':''].filter(Boolean).join(' '):x.address||x.type;
  const action=x.deal==='Bán'?'bán':'cho thuê', englishAction=x.deal==='Bán'?'for sale':'for rent';
  const propertyEn={'Chung cư':'apartment','Nhà phố':'townhouse','Biệt thự':'villa','Đất xây':'land','Shophouse':'shophouse'}[x.type]||'property';
  const priceUnit=x.priceUnit||(x.deal==='Thuê'?'million':'billion');
  const fmtEn=v=>Number(v||0).toLocaleString('en-US',{maximumFractionDigits:4});
  const englishPrice=priceUnit==='usd'?'USD '+fmtEn(x.price)+(x.deal==='Thuê'?'/month':''):priceUnit==='billion'?'VND '+fmtEn(x.price)+' billion':'VND '+fmtEn(x.price)+' million/month';
  const size=apt?[fmt(x.aptArea||x.area)+'m²',x.bedrooms!=null&&x.bedrooms!==''?x.bedrooms+' phòng ngủ':'',x.bathrooms!=null&&x.bathrooms!==''?x.bathrooms+' WC':''].filter(Boolean).join(' · '):features(x).join(' · ');
  const floor=apt?floorBand(x):'';
  const floorEn={'Tầng thấp':'Low floor','Tầng trung':'Mid floor','Tầng cao':'High floor'};
  const directionEn={'Bắc':'North','Đông Bắc':'Northeast','Đông':'East','Đông Nam':'Southeast','Nam':'South','Tây Nam':'Southwest','Tây':'West','Tây Bắc':'Northwest'};
  const furnishingEn={'Full nội thất':'Fully furnished','Nội thất cơ bản':'Basic furnishings','Nhà trống':'Unfurnished'};
  const legalEn={'Sổ hồng':'Pink book ownership certificate','HĐMB':'Sale and purchase contract'};
  const structureEn=value=>{
    const s=String(value||'').trim(),floors=s.match(/^(\d+)\s*tầng$/i),town=s.match(/^(\d+)\s*trệt\s*(?:\+|và)?\s*(\d+)\s*lầu$/i);
    return floors?floors[1]+' floors':town?town[1]+' ground floor plus '+town[2]+' upper floors':s;
  };
  const facts=[floor&&'Vị trí: '+floor,x.direction&&'Hướng: '+x.direction,x.view&&'View: '+x.view,x.furnishing&&'Nội thất: '+x.furnishing,x.deal==='Bán'&&x.legal&&'Pháp lý: '+x.legal,x.deal==='Bán'&&x.hasLease==='yes'&&'Đang có HĐT '+leaseLabel(x)].filter(Boolean);
  const beds=x.bedrooms!==''&&x.bedrooms!=null?x.bedrooms+' bedrooms':'';
  const baths=x.bathrooms!==''&&x.bathrooms!=null?x.bathrooms+' bathrooms':'';
  const enSize=apt?[fmt(x.aptArea||x.area)+' sqm',beds,baths].filter(Boolean).join(' · '):[
    (x.area?fmtEn(x.area)+' sqm land area':''),x.width&&x.length?fmtEn(x.width)+' × '+fmtEn(x.length)+' m':'',beds,baths,x.structure&&'Structure: '+structureEn(x.structure)
  ].filter(Boolean).join(' · ');
  const enFacts=[floor&&'Floor: '+(floorEn[floor]||floor),x.direction&&'Direction: '+(directionEn[x.direction]||x.direction),x.view&&'View: '+x.view,x.furnishing&&'Furnishing: '+(furnishingEn[x.furnishing]||x.furnishing),x.deal==='Bán'&&x.legal&&'Legal status: '+(legalEn[x.legal]||x.legal),x.deal==='Bán'&&x.hasLease==='yes'&&'Currently rented'].filter(Boolean);
  const vnDetails=facts.map(v=>'• '+v);
  const enDetails=enFacts.map(v=>'• '+v);
  const variants=[
    {open:'🏡 '+(apt?'Căn hộ':x.type)+' '+action+' tại '+place+'.',body:['Diện tích và bố trí: '+size+'.',...vnDetails],en:'A '+propertyEn+' '+englishAction+' at '+place+'.'},
    {open:'📍 Thông tin '+(x.deal==='Bán'?'cần bán':'cho thuê')+' tại '+place,body:['Thông số chính: '+size+'.',...vnDetails],en:'Property '+englishAction+' at '+place+'.'},
    {open:'✨ '+place+' | '+(x.deal==='Bán'?'Bán':'Cho thuê'),body:['Diện tích: '+fmt(apt?(x.aptArea||x.area):x.area)+'m².',!apt&&x.structure?'Kết cấu: '+x.structure+'.':apt?'Bố trí: '+size+'.':'',...vnDetails],en:'Available '+englishAction+' in '+place+'.'},
    {open:'🔑 '+(apt?'Căn hộ':x.type)+' '+action+' — '+place,body:['Mời tham khảo thông tin sản phẩm:',size,...vnDetails],en:'A '+propertyEn+' '+englishAction+' at '+place+'.'},
    {open:'🌿 '+place+' · '+(x.deal==='Bán'?'Sản phẩm bán':'Sản phẩm cho thuê'),body:['Chi tiết diện tích và công năng: '+size+'.',...vnDetails],en:'Details for this property '+englishAction+' at '+place+'.'}
  ];
  const base=[x.project,x.tower,x.type==='Chung cư'?'CănHộThuThiem':x.type,x.deal==='Bán'?'CanBan':'CanChoThue','BatDongSan','NhaDat','DiaOc'].map(hashtag).filter(Boolean);
  const tags=[...new Set(base)].slice(0,6).map(t=>'#'+t).join(' ');
  const leads=['Thông tin dành cho khách đang tìm sản phẩm phù hợp.','Mời xem thêm một lựa chọn tại khu vực này.','Gửi anh chị tham khảo căn đang giao dịch.','Một sản phẩm đáng xem tại '+place+'.','Cập nhật thông tin căn dành cho người đang quan tâm.'];
  const angles=['Sản phẩm có thông tin rõ ràng, tiện tham khảo.','Có thể trao đổi thêm để biết chi tiết và xem nhà.','Phù hợp để cân nhắc theo nhu cầu thực tế.','Liên hệ để nhận thêm thông tin và hình ảnh.','Mời nhắn để trao đổi về lịch xem phù hợp.'];
  const closings=['Anh chị quan tâm có thể liên hệ để trao đổi thêm.','Nhắn tin để nhận thông tin chi tiết hơn.','Có thể hẹn xem thực tế theo thời gian phù hợp.','Liên hệ trực tiếp để được hỗ trợ thêm.','Mời trao đổi nếu sản phẩm phù hợp nhu cầu.'];
  return shuffle(Array.from({length:count},(_,i)=>{const v=variants[i%variants.length];return [
    i>=variants.length?leads[i%5]+' '+angles[Math.floor(i/5)%5]+' '+closings[Math.floor(i/25)%5]:'',
    v.open,'',...v.body.filter(Boolean),'','💎 Giá '+(x.deal==='Bán'?'bán':'thuê')+': '+priceLabel(x)+'.',
    contact?'📞 Liên hệ: '+contact:'',
    '🇬🇧 English','',v.en,'','• '+enSize,...enDetails,
    '• Price: '+englishPrice+'.',contact?'• Contact: '+contact:'',
    '','Thủ Thiêm Home',tags
  ].filter(Boolean).join('\n');}));
}
let draftItemId=null;
function showDraft(id) {
  page('draft');
  $('#fb-contact').value=settings.contact||'';
  if(id) {draftItemId=id;makeDraft();}
  else if(!draftItemId) {$('#draft-product').textContent='Chọn một căn trong Giỏ hàng rồi bấm Soạn tin.';$('#draft-variants').innerHTML='';}
}
function makeDraft() {
  const x=items.find(v=>v.id===draftItemId); if(!x)return toast('Chọn căn trong Giỏ hàng rồi bấm Soạn tin.');
  const count=Math.max(1,selectedGroups.size);
  draftVariants=makeVariants(x,$('#fb-contact').value.trim(),count);
  $('#draft-product').innerHTML='<strong>Đang soạn:</strong> '+esc(title(x))+' · '+esc(x.deal)+' · '+esc(priceLabel(x));
  $('#draft-variants').innerHTML=draftVariants.map((v,i)=>'<div class="variant"><div class="variant-head"><strong>Bài '+(i+1)+(selectedGroups.size?' · nhóm '+(i+1):'')+'</strong><button class="secondary" data-copy-variant="'+i+'">Sao chép</button></div><textarea rows="9" data-variant="'+i+'">'+esc(v)+'</textarea></div>').join('');
  $('#draft-images').innerHTML=(x.images||[]).map((p,i)=>'<a download="anh-'+(i+1)+'.jpg" href="'+esc(p)+'"><img alt="Tải ảnh '+(i+1)+'" src="'+esc(p)+'"></a>').join('');
  $('#draft-download').hidden=!x.images?.length;
}
$('#draft-download').onclick=()=>downloadPhotos(items.find(v=>v.id===draftItemId)?.images||[]).catch(()=>toast('Không tải được ảnh.'));
function page(name) {
  for(const p of ['inventory','draft','groups','zalo','khach','data']) $('#'+p+'-page').hidden=p!==name;
  for(const p of ['inventory','draft','groups','khach','data']) $('#'+p+'-tab').classList.toggle('active',name===p);
  document.body.classList.toggle('khach',name==='khach');
  if(name==='data') dLoad();
  if(name==='khach') kLoad(); else if($('#k-dlg').open) $('#k-dlg').close();
  window.scrollTo(0,0);
}
$('#inventory-tab').onclick=$('#zalo-back').onclick=()=>page('inventory');
$('#draft-tab').onclick=()=>showDraft();
$('#groups-tab').onclick=()=>page('groups');
$('#open-groups').onclick=()=>page('groups');
$('#groups-done').onclick=()=>{page('draft');makeDraft();};
$('#make-draft').onclick=makeDraft;
$('#draft-variants').oninput=e=>{if(e.target.dataset.variant!==undefined)draftVariants[Number(e.target.dataset.variant)]=e.target.value;};
$('#draft-variants').onclick=async e=>{
  const b=e.target.closest('[data-copy-variant]');if(!b)return;
  if(await copyText(draftVariants[Number(b.dataset.copyVariant)]))toast('Đã sao chép.');
  else {const area=$('[data-variant="'+b.dataset.copyVariant+'"]');area.focus();area.select();toast('Hãy sao chép nội dung đã chọn.');}
};
async function copyText(text) {
  try{await navigator.clipboard.writeText(text);return true;}catch{}
  const area=document.createElement('textarea');area.value=text;area.style.position='fixed';area.style.left='-9999px';document.body.append(area);area.select();
  let ok=false;try{ok=document.execCommand('copy');}catch{}area.remove();return ok;
}
$('#fb-contact').onchange=async()=>{settings.contact=$('#fb-contact').value.trim();try{await saveSettings();}catch(err){toast(err.message);}};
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
  const text=$('#zalo-text').value.replace(/\nSĐT liên hệ:.*$/,'');
  $('#zalo-text').value=text+'\nSĐT liên hệ: '+$('#zalo-contact').value.trim();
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
  copyText(text).then(ok=>{if(ok)toast('Đã chép chữ: vô Zalo nhấn giữ → Dán.');});
  try {
    const files=await Promise.all((x.images||[]).map(async(p,i)=>new File([await (await fetch(p)).blob()],'anh-'+(i+1)+'.jpg',{type:'image/jpeg'})));
    if(files.length && navigator.canShare?.({text,files})) await navigator.share({text,files});
    else if(navigator.share) {await navigator.share({text});if(files.length)toast('Trình duyệt chưa hỗ trợ chia sẻ ảnh.');}
    else {const ok=await copyText(text);toast(ok?'Đã sao chép. Bấm Mở Zalo để dán tin.':'Hãy chọn và sao chép nội dung.');}
  } catch(err){if(err.name!=='AbortError')toast('Không chia sẻ được.');}
};
function renderGroups() {
  const q=norm($('#group-search').value);
  const matches=settings.groups.map((g,i)=>({g,i})).filter(({g})=>norm([g.note,g.name,g.url].join(' ')).includes(q));
  $('#group-count').textContent=selectedGroups.size+' đã chọn / '+settings.groups.length+' nhóm';
  $('#group-list').innerHTML=matches.length?matches.map(({g,i})=>'<div class="group-row"><label class="group-check"><input type="checkbox" data-select-group="'+i+'" '+(selectedGroups.has(g.url)?'checked':'')+'><span>'+esc(g.note||g.name||g.url)+'</span></label><button class="icon-btn" data-remove-group="'+i+'" aria-label="Xoá nhóm">×</button></div>').join(''):'<p class="muted-text">'+(q?'Không tìm thấy nhóm.':'Chưa lưu nhóm nào.')+'</p>';
  $('#selected-summary').textContent=selectedGroups.size?selectedGroups.size+' nhóm đã chọn · sẽ tạo '+selectedGroups.size+' bài riêng.':'Chưa chọn nhóm.';
}
$('#group-search').oninput=renderGroups;
$('#clear-groups').onclick=async()=>{selectedGroups.clear();settings.groups.forEach(g=>g.selected=false);try{await saveSettings();}catch(err){toast(err.message);}renderGroups();};
$('#group-form').onsubmit=async e=>{
  e.preventDefault(); const name=$('#group-name').value.trim(), url=$('#group-url').value.trim();
  try {
    const u=new URL(url);
    if(!['facebook.com','www.facebook.com','m.facebook.com'].includes(u.hostname)||!u.pathname.startsWith('/groups/')) return toast('Nhập liên kết nhóm Facebook.');
    if(settings.groups.some(g=>g.url===url))return toast('Liên kết nhóm đã được lưu.');
    settings.groups.push({note:name,url,selected:false});await saveSettings();e.target.reset();renderGroups();toast('Đã lưu nhóm.');
  } catch(err){toast(err.message||'Liên kết chưa hợp lệ.');}
};
$('#group-list').onclick=async e=>{
  const remove=e.target.closest('[data-remove-group]');
  if(remove) {
    if(!confirm('Bỏ liên kết nhóm này?'))return;
    const [g]=settings.groups.splice(Number(remove.dataset.removeGroup),1);selectedGroups.delete(g.url);
    try{await saveSettings();renderGroups();}catch(err){toast(err.message);}
  }
};
$('#group-list').onchange=e=>{
  if(e.target.dataset.selectGroup===undefined)return;
  const g=settings.groups[Number(e.target.dataset.selectGroup)];
  if(e.target.checked)selectedGroups.add(g.url);else selectedGroups.delete(g.url);
  g.selected=e.target.checked;$('#group-count').textContent=selectedGroups.size+' đã chọn / '+settings.groups.length+' nhóm';
  renderGroups();saveSettings().catch(err=>toast(err.message));
  if(draftItemId&&$('#draft-page').hidden===false)makeDraft();
};
function planTime(t) {return new Date(t).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});}
function paintPlan() {
  const el=$('#posting-plan');el.hidden=!postingPlan.length;if(!postingPlan.length)return;
  el.innerHTML='<div class="section-head"><h2>Lịch đăng dự kiến</h2><button class="secondary" id="stop-plan">Dừng lịch</button></div><p class="muted-text">Giữ trang này mở để nhận nhắc. Mở từng nhóm, dán nội dung và tự xác nhận đăng trên Facebook.</p>'+
    postingPlan.map((p,i)=>{
      const wait=Math.max(0,Math.ceil((p.time-Date.now())/60000));
      return '<div class="plan-row"><div><strong>'+esc(p.group.note||p.group.name||'Nhóm '+(i+1))+'</strong><small>Bản '+(p.variant+1)+' · '+planTime(p.time)+' · '+(p.opened?'Đã mở nhóm':wait?'Còn '+wait+' phút':'Đến lượt')+'</small></div><div class="plan-actions"><button class="secondary" data-plan-open="'+i+'" '+(wait?'disabled':'')+'>Sao chép & mở ↗</button>'+(wait?'':'<a href="'+esc(p.group.url)+'" target="_blank" rel="noopener noreferrer">Mở nhóm</a>')+'</div></div>';
    }).join('');
}
async function openPlanned(i) {
  const p=postingPlan[i];if(!p||Date.now()<p.time)return;
  const tab=window.open('about:blank','_blank');
  if(!await copyText(p.text)) {
    if(tab)tab.close();
    let area=$('#manual-plan-copy');
    if(!area){area=document.createElement('textarea');area.id='manual-plan-copy';$('#posting-plan').after(area);}
    area.value=p.text;area.focus();area.select();toast('Hãy sao chép nội dung đã chọn rồi mở nhóm.');return;
  }
  if(tab){tab.opener=null;tab.location.replace(p.group.url);p.opened=true;paintPlan();toast('Đã sao chép. Dán tin và đính kèm ảnh trong nhóm.');}
  else {toast('Đã sao chép. Hãy mở nhóm bằng liên kết bên dưới.');}
}
$('#start-plan').onclick=()=>{
  const x=items.find(v=>v.id===draftItemId);if(!x)return toast('Chọn căn trong Giỏ hàng rồi bấm Soạn tin.');
  const groups=settings.groups.filter(g=>selectedGroups.has(g.url));
  if(!groups.length)return toast('Chọn ít nhất 1 nhóm.');
  const min=Number($('#delay-min').value),max=Number($('#delay-max').value);
  if(!Number.isInteger(min)||!Number.isInteger(max)||min<1||max<min||max>30)return toast('Khoảng cách phải nằm trong 1–30 phút.');
  draftVariants=makeVariants(x,$('#fb-contact').value.trim(),groups.length);
  let time=Date.now();
  postingPlan=groups.map((group,i)=>{
    if(i)time+=(min+Math.floor(Math.random()*(max-min+1)))*60000;
    const variant=i;return {group,time,variant,opened:false,text:draftVariants[variant]};
  });
  clearInterval(planTimer);planTimer=setInterval(paintPlan,15000);paintPlan();$('#posting-plan').scrollIntoView({behavior:'smooth'});openPlanned(0);
};
$('#posting-plan').onclick=async e=>{
  if(e.target.closest('#stop-plan')){postingPlan=[];clearInterval(planTimer);$('#manual-plan-copy')?.remove();paintPlan();return;}
  const b=e.target.closest('[data-plan-open]');if(!b)return;
  await openPlanned(Number(b.dataset.planOpen));
};
$('#close-detail').onclick=()=>$('#detail').close();
$('#detail-edit').onclick=()=>{const x=items.find(v=>v.id===selected);$('#detail').close();if(x)openEditor(x);};
$('#detail-share').onclick=()=>showDraft(selected);
$('#cards').onclick=e=>{
  const card=e.target.closest('.card');if(!card)return;
  const x=items.find(v=>v.id===card.dataset.id);if(!x)return;
  const action=e.target.closest('[data-action]')?.dataset.action;
  if(action==='zalo')return showZalo(x);
  if(action==='draft')return showDraft(x.id);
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
for(const id of ['search','type','min-price','max-price','range-unit','filter-direction','filter-view','filter-bedrooms','filter-bathrooms','filter-legal','filter-furnishing','filter-lease']) $('#'+id).addEventListener(['search','min-price','max-price','filter-view'].includes(id)?'input':'change',render);
$('#clear-range').onclick=()=>{$('#min-price').value='';$('#max-price').value='';render();};
$('#reset-filters').onclick=()=>{
  for(const id of ['search','type','min-price','max-price','filter-direction','filter-view','filter-bedrooms','filter-bathrooms','filter-legal','filter-furnishing','filter-lease']) $('#'+id).value='';
  $('#range-unit').value='billion';dealFilter='';$('.price-filter').open=false;render();toast('Đã xoá toàn bộ bộ lọc.');
};
refresh().catch(()=>toast('Không tải được giỏ hàng.'));
fetch('/api/settings').then(r=>r.json()).then(s=>{settings={contact:s.contact||'',groups:s.groups||[]};selectedGroups=new Set(settings.groups.filter(g=>g.selected).map(g=>g.url));renderGroups();}).catch(()=>toast('Không tải được cài đặt.'));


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
  if(x.type==='Chung cư'&&x.code)card.querySelector('h3').innerHTML='<span class="tw">'+esc(x.tower||x.project||'Chung cư')+'</span><span class="cd">'+esc(x.code)+'</span>';
  card.querySelector('.card-actions').insertAdjacentHTML('beforebegin','<div class="upd">Cập nhật '+day(x.updatedAt||x.createdAt)+(x.status&&x.status!=='Đang giao dịch'?' · <b>'+esc(x.status)+'</b>':'')+'</div>');});}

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
  const same=customersList.find(c=>c.id!==current?.id&&digits(d.phone)&&[c.phone,c.phone2].map(digits).includes(digits(d.phone)));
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
let leads=[];
function dDraw(){const q=norm($('#d-q').value),list=leads.filter(r=>norm(Object.values(r).join(' ')).includes(q));
  $('#d-sum').textContent=list.length+' / '+leads.length+' dòng'+(list.length>200?' · hiện 200 dòng đầu, gõ để lọc':'');
  $('#d-list').innerHTML=list.slice(0,200).map(r=>'<div class="d-row"><div><span class="code">'+esc(r.code||'—')+'</span><br><b>'+esc(r.name||'(chưa tên)')+'</b>'+(r.price?'<br>'+esc(r.price):'')+'</div><div class="d-phones">'+phoneLinks(r.phone)+'</div></div>').join('')||'<p>Chưa có dữ liệu.</p>';}
async function dCall(method,data){const r=await fetch('/api/data',{method,headers:{'Content-Type':'application/json'},body:data&&JSON.stringify(data)});const v=await r.json();if(!r.ok)throw Error(v.error);return v;}
const dLoad=()=>dCall('GET').then(v=>{leads=v;dDraw();}).catch(e=>toast(e.message));
const loadScript=src=>new Promise((ok,fail)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>fail(Error('Không tải được bộ đọc Excel.'));document.head.append(s);});
$('#d-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;
  try{toast('Đang đọc file...');if(!window.XLSX)await loadScript('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js');
    const book=XLSX.read(await file.arrayBuffer()),rows=XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,defval:'',raw:false});
    const keys={name:/ten|name|chu nha|chu can|khach/,phone:/sdt|dien thoai|phone|so dt/,code:/ma can|unit|can ho|ma so|^ma$|code/,price:/gia|price/};
    const head=rows.findIndex(r=>r.some(c=>keys.phone.test(norm(String(c)))));
    if(head<0)throw Error('Không thấy cột SĐT trong file.');
    const titles=rows[head].map(c=>norm(String(c)));
    const at=Object.fromEntries(Object.entries(keys).map(([k,re])=>[k,titles.findIndex(t=>re.test(t))]));
    const data=rows.slice(head+1).map(r=>{const o=Object.fromEntries(Object.entries(at).map(([k,i])=>[k,String(i<0?'':r[i]).trim()]));if(/^[35789]\d{8}$/.test(o.phone))o.phone='0'+o.phone;o.code=unitCode(o.code);return o;}).filter(o=>o.phone||o.code);
    const out=await dCall('POST',{rows:data});toast('Đã nhập '+out.count+' dòng.');await dLoad();}catch(err){toast(err.message);}
  e.target.value='';};
$('#d-q').oninput=dDraw;
$('#d-clear').onclick=async()=>{if(!confirm('Xoá TOÀN BỘ data thô của cả nhóm?'))return;try{await dCall('DELETE');await dLoad();}catch(err){toast(err.message);}};
$('#data-tab').onclick=()=>page('data');
