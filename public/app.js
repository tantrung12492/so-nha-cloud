const $ = s => document.querySelector(s);
const form = $('#listing-form');
const field = n => form.elements.namedItem(n);
const PER_PAGE=20, MAX_PHOTOS=8;
let pageNo=1, pageSig='';
let shown = [], items = [], editing = null, selected = null, deleting = null, photos = [], dealFilter = '', toastTimer;
let settings={contact:'',groups:[]}, zaloItem=null, ownerPhones=[], galleryImages=[], galleryIndex=0;
const directions=['Bắc','Đông Bắc','Đông','Đông Nam','Nam','Tây Nam','Tây','Tây Bắc'];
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
// Căn vừa sửa hoặc vừa thêm nằm trên đầu
const changedAt=x=>String(x.updatedAt||x.createdAt||'');
// Tải từng đợt 200 căn để không vượt giới hạn dung lượng một lần trả về
async function loadAll() {
  const all=new Map();
  for(let offset=0;;offset+=200) {
    let rows;
    for(let tried=1;;tried++) {
      try {
        const r=await fetch('/api/listings?offset='+offset);
        rows=await r.json().catch(()=>({}));
        if(!r.ok||!Array.isArray(rows)) throw Error(rows.error||'Máy chủ lỗi '+r.status);
        break;
      } catch(err) { if(tried===3) throw err; await new Promise(ok=>setTimeout(ok,tried*1500)); }
    }
    for(const x of rows) all.set(x.id,x);
    if(rows.length!==200) return [...all.values()];
  }
}
let loadSeq=0;
async function refresh() {
  const seq=++loadSeq, rows=await loadAll();
  if(seq!==loadSeq) return; // đã có lần tải mới hơn, bỏ kết quả cũ
  items=rows.sort((a,b)=>changedAt(b).localeCompare(changedAt(a))); render();
}
async function saveSettings() {
  const r=await fetch('/api/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(settings)});
  if(!r.ok)throw Error('Không lưu được cài đặt.');
}
function title(x) { return x.address||x.type; }
function priceLabel(x) {
  const unit=x.priceUnit || (x.deal==='Thuê'?'million':'billion');
  return fmt(x.price)+' '+({billion:'Tỷ',million:'Triệu',usd:'$'}[unit] || '')+(x.deal==='Thuê'?'/tháng':'');
}
function leaseLabel(x) { return fmt(x.leasePrice)+(x.leaseUnit==='usd'?' $':'tr')+'/tháng'; }
function commissionLabel(x) { const v=x.deal==='Thuê'?x.rentCommission:x.commission; if(v===''||v==null) return ''; return x.deal==='Thuê' ? 'Phí '+fmt(x.rentCommission)+' tháng' : 'Phí '+fmt(x.commission)+'%'; }
function art(x) {
  return '<svg viewBox="0 0 360 165" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="sky" x2="1" y2="1"><stop stop-color="#bfd9f5"/><stop offset="1" stop-color="#d9d7f5"/></linearGradient></defs><rect width="360" height="165" fill="url(#sky)"/><circle cx="294" cy="35" r="20" fill="#fff" opacity=".55"/>'+'<path d="M77 150V72l65-29 48 22v85zM183 150V91l51-22 40 20v61z" fill="#eff2ef"/><path d="m142 43 48 22v85h-48zM234 69l40 20v61h-40z" fill="#9baed0"/><path d="m67 72 75-38 58 29-10 8-48-25-66 32z" fill="#687fa5"/><g fill="#9eb5d7"><rect x="87" y="82" width="15" height="19" rx="2"/><rect x="111" y="72" width="17" height="20" rx="2"/><rect x="88" y="112" width="15" height="30" rx="2"/><rect x="111" y="104" width="17" height="22" rx="2"/></g>'+'<path d="M0 150h360v15H0z" fill="#849fa2"/><g fill="#78a39b"><circle cx="40" cy="139" r="15"/><circle cx="56" cy="144" r="11"/><circle cx="300" cy="139" r="14"/></g></svg>';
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
  return ['DT '+fmt(x.area)+'m²'+(x.width&&x.length?' ('+fmt(x.width)+' × '+fmt(x.length)+')':''),...rooms,x.structure].filter(Boolean);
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
  const all=n+(dealFilter?1:0)+($('#search').value?1:0);
  $('#map-filter-count').textContent=all;$('#map-filter-count').hidden=!all;
  $('#map-filter-btn').classList.toggle('on',all>0);
  const adv=['direction','view','bedrooms','bathrooms','legal','furnishing','lease'].filter(k=>$('#filter-'+k).value).length;
  $('#adv-toggle').textContent='Bộ lọc nâng cao'+(adv?' ('+adv+')':'')+($('.extra-filters').classList.contains('adv')?' ▴':' ▾');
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
    if(type&&x.type!==type || dealFilter&&x.deal!==dealFilter || direction&&x.direction!==direction || view&&!norm(x.view).includes(view) || !norm([title(x),x.address,x.direction,x.view].join(' ')).includes(q)) return false;
    if(beds!=='' && (x.bedrooms==null || Number(x.bedrooms)!==Number(beds)) || baths!=='' && (x.bathrooms==null || Number(x.bathrooms)!==Number(baths)) || legal&&x.legal!==legal || furnishing&&x.furnishing!==furnishing || lease&&(x.deal!=='Bán'||x.hasLease!==lease)) return false;
    if($('#has-photo').checked && !x.images?.some(Boolean)) return false;
    // Lọc khoảng diện tích, ngang, dài: căn không có số đó thì ẩn khi đang lọc
    for(const k of RANGES) { const lo=$('#min-'+k).value, hi=$('#max-'+k).value; if(!lo&&!hi) continue;
      const v=num(x[k]); if(!v || lo&&v<num(lo) || hi&&v>num(hi)) return false; }
    if(min||max) { const v=rangeValue(x,unit); if(v===null || min&&v<num(min) || max&&v>num(max)) return false; } return true;
  });
  const order=$('#sort').value, vnd=x=>Number(x.price||0)*({billion:1000,million:1,usd:0.026}[x.priceUnit||(x.deal==='Thuê'?'million':'billion')]);
  if(order) filtered.sort((a,b)=>order==='up'?vnd(a)-vnd(b):vnd(b)-vnd(a)); // để trống = mới nhất
  shown=filtered;
  const sig=[dealFilter,order,$('#has-photo').checked,...[...document.querySelectorAll('.filters input,.filters select,.extra-filters input,.extra-filters select')].map(e=>e.value)].join('|');
  if(sig!==pageSig) { pageSig=sig; pageNo=1; }
  const pageCount=Math.max(1,Math.ceil(filtered.length/PER_PAGE)); pageNo=Math.min(pageNo,pageCount);
  $('#pager').hidden=pageCount<2;
  $('#pager-page').innerHTML=Array.from({length:pageCount},(_,i)=>'<option value="'+(i+1)+'">Trang '+(i+1)+'/'+pageCount+'</option>').join('');$('#pager-page').value=pageNo;
  $('#list-count').innerHTML='Trang '+pageNo+'/'+pageCount+'<span> · '+filtered.length+' căn</span>';
  $('#pager-first').disabled=pageNo===1;
  $('#filter-done').textContent='✓ Xem '+filtered.length+' căn';
  $('#pager-prev').disabled=pageNo===1; $('#pager-next').disabled=pageNo===pageCount;
  $('#import-undo').hidden=!items.some(x=>x.sourceId);
  document.querySelectorAll('[data-deal]').forEach(b=>b.classList.toggle('selected',b.dataset.deal===dealFilter));
  $('#cards').innerHTML=filtered.length ? filtered.slice((pageNo-1)*PER_PAGE,pageNo*PER_PAGE).map(x=>'<article class="card" data-id="'+esc(x.id)+'" tabindex="0" role="button" aria-label="Mở '+esc(title(x))+'"><div class="cover">'+(x.images?.length?cardImg(x,0,'Ảnh sản phẩm'):art(x))+'<div class="badges"><span class="badge deal '+(x.deal==='Thuê'?'rent':'')+'">'+esc(x.deal)+'</span><span class="badge">'+esc(x.type)+'</span></div><span class="cover-price">'+esc(priceLabel(x))+'</span></div><div class="card-body"><div class="card-heading"><h3>'+esc(title(x))+'</h3>'+'</div><div class="features">'+features(x).filter(v=>String(v).length<=40).map(pill).join('')+'</div><div class="tags">'+tags(x).map(v=>'<span class="tag '+tagClass(v)+'">'+esc(v)+'</span>').join('')+'</div><div class="card-actions"><button data-action="zalo">Share</button><button class="fb-btn" data-action="fb">FB</button><button class="delete" data-action="delete">Xóa</button></div></div></article>').join('') : '<div class="empty">Chưa có sản phẩm phù hợp. Thêm sản phẩm hoặc thay đổi bộ lọc.</div>';
  decorate();
  filterBadge();
  if(!$('#map-page').hidden) showMap().catch(err=>toast(err.message));
}
function options(select,values,placeholder) {
  select.innerHTML=(placeholder?'<option value="">'+esc(placeholder)+'</option>':'')+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
}
const RANGES=['area','width','length'], rangeIds=RANGES.flatMap(k=>['min-'+k,'max-'+k]);
function syncForm() {
  const sale=field('deal').value==='Bán', lease=sale&&field('hasLease').value==='yes';
  $('#sale-fields').hidden=!sale; $('#lease-fields').hidden=!lease;
  $('#sale-commission').hidden=!sale; $('#rent-commission').hidden=sale;
  for(const [id,enabled] of [['sale-fields',sale],['lease-fields',lease],['sale-commission',sale],['rent-commission',!sale]]) {
    const el=$('#'+id); const controls=el.matches('input,select')?[el.querySelector('input,select')]:[...el.querySelectorAll('input,select')];
    controls.filter(Boolean).forEach(c=>c.disabled=!enabled);
  }
  field('legal').disabled=!sale; field('hasLease').disabled=!sale;
  field('leasePrice').disabled=!lease; field('leaseUnit').disabled=!lease;
  for(const n of ['area','width','length','address']) field(n).required=true;
  field('structure').required=['Nhà phố','Biệt thự'].includes(field('type').value);
  field('legal').required=sale; field('leasePrice').required=lease; field('commission').required=false; field('rentCommission').required=false;
}
function priceUnits(preferred) {
  const sale=field('deal').value==='Bán';
  field('priceUnit').innerHTML=(sale?'<option value="billion">Tỷ</option>':'<option value="million">Triệu/tháng</option>')+'<option value="usd">USD'+(sale?'':'/tháng')+'</option>';
  if(preferred) field('priceUnit').value=preferred;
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
  // Vùng này luôn hiện, kể cả khi chưa có ảnh, để lúc nào cũng có nút tải lên
  el.innerHTML=(photos.length?'<div class="thumb-strip">'+photos.map((p,i)=>'<span class="thumb-wrap"><button type="button" class="thumb" data-gallery="'+i+'"><img src="'+esc(p)+'" alt="Ảnh '+(i+1)+'"></button><button type="button" class="thumb-x" data-del="'+i+'" aria-label="Xoá ảnh '+(i+1)+'">✕</button></span>').join('')+'</div>':'')+
    '<div class="photo-actions"><button type="button" class="mini-btn upload-photos">↑ Tải ảnh lên</button>'+(photos.length?'<button type="button" class="mini-btn download-photos">↓ Tải toàn bộ ảnh</button>':'')+'</div>';
}
$('#editor-gallery').onclick=async e=>{
  const del=e.target.closest('[data-del]');
  if(del) return removePhoto(Number(del.dataset.del));
  const thumb=e.target.closest('[data-gallery]');
  if(thumb)openGallery(photos,Number(thumb.dataset.gallery));
  if(e.target.closest('.upload-photos')) $('#images').click();
  if(e.target.closest('.download-photos'))try{await downloadPhotos(photos);}catch{toast('Không tải được ảnh.');}
};
function openGallery(images,index) {
  galleryImages=images;galleryIndex=index;paintGallery();$('#gallery-dialog').showModal();
}
function paintGallery() {
  $('#gallery-delete').hidden=galleryImages!==photos;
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
  editing=x?.id || null; form.reset(); for(const n of ['guessLat','guessLng','guessFor']) field(n).value=''; $('#guess-msg').hidden=true;
  $('.paste-box').open=false;$('.paste-box').hidden=!!x;$('#paste-text').value='';
  photos=[...(x?.images||[])];
  if(x) {
    for(const k of Object.keys(x)) if(field(k)&&k!=='images') field(k).value=x[k] ?? '';
    if(x.direction && !directions.includes(x.direction)) {field('direction').value='';if(!x.view)field('view').value=x.direction;}
  }
  priceUnits(x?.priceUnit); syncForm();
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
field('hasLease').onchange=syncForm;
options(field('direction'),directions,'Chọn hướng');
options($('#filter-direction'),directions,'Hướng');
// Loại hình theo chữ trong tin. Phải giữ dấu: "đất trống" khác "đất trong hẻm", "đất trồng cây"
function findType(raw) {
  const s=String(raw||'').normalize('NFC').toLowerCase();
  if(/(?<!\p{L})đất trống(?!\p{L})/u.test(s)) return 'Đất xây';
  const at=re=>{const m=re.exec(s);return m?m.index:Infinity;};
  const found=[
    ['Biệt thự',at(/(?<!khu |khu vực )(?:biệt thự|biet thu)/)],
    ['Nhà phố',at(/(?<!khu |khu vực )(?:nhà phố|nha pho)/)],
    ['Đất xây',at(/(?<!\p{L})(?:đất nền|đất xây|bán đất|lô đất|nền đất|dat nen|dat xay|ban dat|lo dat)(?!\p{L})/u)]
  ].sort((a,b)=>a[1]-b[1])[0]; // nhiều loại thì lấy chữ xuất hiện trước (thường là tiêu đề)
  return found[1]===Infinity?'':found[0];
}
// Đọc tin copy từ Zalo, trả về các ô cần điền
function parseListing(raw,directions){
  const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase();
  const text=raw.normalize('NFC').replace(/\r/g,''),t=fold(text),lines=text.split('\n'),flat=lines.map(fold);
  const N='(\\d+(?:[.,]\\d+)?)',num=v=>v.replace(',','.'),find=(re,s=t)=>{const m=s.match(re);return m?num(m[1]):'';};
  const out={};
  const dims=t.match(new RegExp(N+'\\s*m?\\s*[x×*]\\s*'+N+'(?!\\d|\\s*(?:pn|wc))'));
  out.type=findType(raw)||'Nhà phố';
  const selling=/gia ban|can ban|gui ban|chot ban|(^|\n)\W*ban\b/.test(t);
  out.deal=!selling&&/cho thue|gia thue|can thue/.test(t)?'Thuê':'Bán';
  out.bedrooms=find(/(\d+)\s*(?:pn\b|phong ngu|ngu\b)/);
  out.bathrooms=find(/(\d+)\s*(?:wc|toilet|phong tam)/);
  const firstM2=find(new RegExp(N+'\\s*m(?:2|²)'));
  const plain=find(new RegExp('(?:dien tich|\\bdt)\\s*[:=]?\\s*'+N+'(?!\\d|[.,]\\d|\\s*m?\\s*[x×*])'));
    out.area=find(new RegExp('(?:cong nhan|\\bcn\\b)\\s*(?:du)?\\s*[:=]?\\s*'+N))||find(new RegExp(N+'\\s*m(?:2|²)\\s*(?:cong nhan)'))||plain||firstM2;
    // Bỏ qua số nhà (1/6), kích thước (4x20) và số quá nhỏ để khỏi lấy nhầm làm diện tích
    out.actualArea=find(new RegExp('(?:thuc te|\\btt\\b)\\s*[:=]?\\s*'+N+'(?![\\d/]|[.,]\\d|\\s*[x×*])'));
    if(Number(out.actualArea)<15) out.actualArea='';
    out.width=dims?num(dims[1]):find(new RegExp('ngang\\s*[:=]?\\s*'+N));
    out.length=dims?num(dims[2]):find(new RegExp('\\bdai\\s*[:=]?\\s*'+N));
    const after=l=>l.replace(/^[^:]*:/,'').trim();
    const label=flat.findIndex(l=>/ket cau[^:]*:/.test(l));
    const floors=label>=0?after(lines[label]):(text.match(/(?:\d+\s*)?(?<![\p{L}])(?:hầm|trệt|lửng)[^.;\n]*?(?=[.;\n]|,?\s*(?:giá|hướng|sổ)|$)/iu)||[''])[0];
    out.structure=floors.replace(/,?\s*\d+\s*(?:PN|WC|phòng ngủ|toilet)(?![\p{L}])/giu,'').replace(/^[,\s]+|[,\s.]+$/g,'');
    // "4 tầng", "3 lầu" không kèm chữ trệt/lửng
    if(!out.structure||out.structure.length>40) { const f=text.match(/(\d+)\s*(tầng|lầu)(?![\p{L}])/iu); if(f) out.structure=f[1]+' '+f[2].toLowerCase(); }
    let a=flat.findIndex(l=>/(?:dia chi|\bdc)\s*[:=]/.test(l));
    if(a<0)a=flat.findIndex(l=>/\bvi tri\s*[:=]/.test(l));
    if(a<0)a=flat.findIndex(l=>/\bdia chi\b/.test(l)&&!/dep|dac dia|trung tam/.test(l));
    if(a>=0)out.address=/:/.test(lines[a])?after(lines[a]):lines[a].replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*+]\s*)/,'').trim();
    else{a=flat.findIndex(l=>/\bduong\b|\bhem\b|mat tien/.test(l)&&!/gia|dien tich/.test(l));const line=a<0?(text.match(/(?:\d[\d/]*\s+)?(?<![\p{L}])(?:đường|hẻm|mặt tiền)\s[^,.;\n]*/iu)||[''])[0].trim():lines[a].replace(/^\s*(?:\d{1,2}[.)]\s+|[-•*+]\s*)/,'').trim();
      // Tin viết một dòng dài thì chỉ lấy đoạn tên đường
      out.address=line.length<=80?line:(line.match(/(?:\d[\d/]*\s+)?(?:đường|hẻm|mặt tiền)\s[^,.;]*/iu)||[''])[0].trim();}
  const money=/(\d+(?:[.,]\d+)*)\s*(ty\b|ti\b|trieu\b|tr\b|usd\b|\$)(?:\s*(\d{1,3})(?!\d|[.,]\d|\s*(?:pn|wc|lau|m)))?(?!\s*\/\s*m)/;
  const priced=flat.filter(l=>/gia|chot/.test(l));
  const hit=[...priced,...flat.filter(l=>!/thue|thu nhap|coc|phi|hoa hong|hdt/.test(l)||out.deal==='Thuê')].map(l=>l.match(money)).find(Boolean);
  out.price='';out.priceUnit=out.deal==='Bán'?'billion':'million';
  if(hit){const unit=hit[2][1]==='y'||hit[2]==='ti'?'billion':hit[2]==='$'||hit[2]==='usd'?'usd':'million';
    let v=unit==='usd'?usdNum(hit[1]):Number(num(hit[1]));if(unit==='billion'&&hit[3])v+=Number('0.'+hit[3]);
    out.price=String(v);out.priceUnit=unit;}
  out.legal=/so hong|\bshr\b|so rieng/.test(t)?'Sổ hồng':/hdmb/.test(t)?'HĐMB':'';
  const dir=t.match(/huong[^a-z\n]*(dong nam|dong bac|tay nam|tay bac|dong|tay|nam|bac)\b/);
  out.direction=dir?directions.find(d=>fold(d)===dir[1])||'':'';
  return out;
}
// Quy tắc giỏ hàng: đọc HĐT, và giá bán ghi kiểu "230tr" là 230tr/m2
const plain=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
// "4.500$", "4,500$" là 4500; "4,5k$" cũng là 4500
function usdNum(v,k) {
  const n=/^\d{1,3}([.,]\d{3})+$/.test(v)?Number(v.replace(/[.,]/g,'')):Number(v.replace(',','.'));
  return k?n*1000:n;
}
function findHdt(raw) {
  for(const line of plain(raw).split(/[\n;]/)) {
    const re=/(hdt|hd thue|hop dong thue|thu nhap|dang (?:cho )?thue)([^0-9\n$]{0,25}?)(\$\s*)?(\d+(?:[.,]\d+)*)\s*(k(?![a-z]))?\s*(trieu|tr(?![a-z])|usd|\$)?(?!\s*\/\s*(?:m2|m²|nam))/g;
    for(const m of line.matchAll(re)) {
      const usd=Boolean(m[3]) || /usd|\$/.test(m[6]||'');
      if(!usd && !m[6]) continue;
      if(/du kien|chua co|khong co|tiem nang|co the/.test(line.slice(Math.max(0,m.index-20),m.index)+m[1]+m[2])) continue;
      return {price:usd?usdNum(m[4],m[5]):Number(m[4].replace(',','.')),unit:usd?'usd':'million'};
    }
  }
  return null;
}
// Số "triệu" trên dòng giá (bỏ qua thuê, HĐT, thu nhập, cọc, phí)
function millionPrice(raw) {
  for(const line of plain(raw).split(/[\n;]/)) {
    if(!/gia|chot|\/\s*m(?:2|²)/.test(line)) continue;
    const m=line.replace(/(hdt|hd thue|hop dong thue|thu nhap|thue|coc|phi|hoa hong)[^0-9]{0,20}\d+(?:[.,]\d+)?\s*(?:trieu|tr)/g,'')
      .match(/(\d+(?:[.,]\d+)?)\s*(?:trieu|tr(?![a-z]))(?!\s*\/\s*thang)/);
    if(m) return Number(m[1].replace(',','.'));
  }
  return 0;
}
// Diện tích đọc được phải khớp tương đối với ngang × dài
function fixArea(x,raw) {
  const n=v=>Number(String(v??'').replace(',','.'))||0, area=n(x.area), s=n(x.width)*n(x.length);
  if(!s) return area>=15?area:0;
  if(area>=s*0.5&&area<=s*2) return area;
  const near=[...plain(raw).matchAll(/(\d+(?:[.,]\d+)?)\s*m(?:2|²)/g)].map(m=>n(m[1])).filter(v=>Math.abs(v-s)<=s*0.25).sort((a,b)=>Math.abs(a-s)-Math.abs(b-s))[0];
  return near || (area<s*0.5?Math.round(s*10)/10:area);
}
// x: {price,priceUnit,area,width,length,deal}. Trả về các ô cần đổi
function smartFields(x,raw,gia) {
  const out={}, t=plain(raw), g=plain(gia), hdt=findHdt(raw), area=fixArea(x,raw), oldArea=Number(String(x.area||'').replace(',','.'))||0;
  if(area&&area!==oldArea) out.area=area;
  // Dòng "Giá: ... /tháng" (không kèm tỷ, không phải thu nhập/HĐT) là giá thuê
  const rentLine=t.split(/[\n;]/).find(l=>/^\W*gia\b.*\/\s*thang/.test(l) && !/\d\s*t[yi](?![a-z])|gia ban|thu nhap|hdt/.test(l))||'';
  const rent=!!rentLine || /\/\s*thang/.test(g) || /gia (?:cho )?thue|can cho thue|(?:^|\n)\W*cho thue/.test(t);
  const hasTy=/\d\s*t[yi](?![a-z])/.test(g) || (x.priceUnit==='billion'&&Number(x.price)>0);
  // Căn đang Thuê chỉ đổi sang Bán khi ghi chú nói rõ giá bán
  const saleClear=/tr(?:ieu)?\s*\/\s*m|can ban|gia ban/.test(t);
  // Ghi chú ghi usd/tháng mà đang lưu kiểu khác (vd 130 triệu, hoặc đã lỡ đổi thành Bán) thì trả về usd
  const usd=rentLine.match(/(?:\$\s*(\d[\d.,]*)|(\d[\d.,]*)\s*(?:usd|\$))\s*\/\s*thang/);
  if(usd && x.priceUnit!=='usd' && !saleClear && !/\d\s*t[yi](?![a-z])/.test(t) && (x.deal==='Thuê'||/cho thue/.test(t))) {
    const s=usd[1]||usd[2], v=Number(/^\d{1,3}([.,]\d{3})+$/.test(s)?s.replace(/[.,]/g,''):s.replace(',','.'));
    if(v>0) Object.assign(out,{deal:'Thuê',price:v,priceUnit:'usd'});
  }
  if(!rent&&!hasTy&&(x.deal!=='Thuê'||saleClear)) {
    const v=x.priceUnit==='million'&&Number(x.price)>0 ? Number(x.price) : millionPrice(g?'gia '+g:raw)||millionPrice(raw);
    const selling=/can ban|gia ban|gui ban|chot ban|(?:^|\n)\W*ban(?![a-z])/.test(t);
    if(v>=30 && v<1000 && (v>=80||selling||hdt)) {
      out.deal='Bán';out.perM2=v;
      if(area>0) {out.price=Math.round(v*area)/1000;out.priceUnit='billion';} else out.needArea=true;
    }
  }
  // Căn đã lỡ nhân với diện tích sai: suy lại giá mỗi m2 rồi tính lại
  const wrong=oldArea>0&&oldArea<15&&area>=15&&x.priceUnit==='billion'&&x.deal==='Bán', unit=wrong?Number(x.price)*1000/oldArea:0;
  if(unit>=30&&unit<1000&&Math.abs(unit-Math.round(unit))<0.01) {out.perM2=Math.round(unit);out.price=Math.round(out.perM2*area)/1000;out.priceUnit='billion';}
  if((out.deal||x.deal)==='Bán' && hdt) {out.hasLease='yes';out.leasePrice=hdt.price;out.leaseUnit=hdt.unit;}
  return out;
}
const MAP_LINK=/https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.com\/|(?:www\.)?google\.com(?:\.vn)?\/maps)[^\s"'<>]*/i;
function applyParsed(v,raw) {
  const link=raw.match(MAP_LINK)?.[0]; if(link) field('mapLink').value=link.replace(/[).,;\]]+$/,'');
  const set=k=>{if(field(k)&&v[k]!==undefined)field(k).value=v[k]??'';};
  v={...v,type:findType(raw)||(v.type==='Shophouse'?'Nhà phố':v.type)};
  set('type');set('deal');priceUnits();syncForm();
  for(const k of ['area','actualArea','width','length','structure','address'])set(k);
  for(const k of ['bedrooms','bathrooms','price','priceUnit','legal','direction','view','furnishing'])set(k);
  const f=smartFields(v,raw);
  if(f.deal){field('deal').value=f.deal;priceUnits();syncForm();if(f.needArea)field('price').value='';}
  for(const k of ['area','price','priceUnit','hasLease','leasePrice','leaseUnit']) if(f[k]!==undefined) field(k).value=f[k];
  field('notes').value=raw;syncForm();markRequired();
}
$('#parse').onclick=()=>{
  const raw=$('#paste-text').value.trim().replace(/^["“]|["”]$/g,''); if(!raw)return setAiStatus('Chưa có nội dung tin.','err');
  applyParsed(parseListing(raw.replace(/https?:\/\/\S+/g,' '),directions),raw);setAiStatus('Đã điền nhanh. Kiểm tra lại trước khi lưu.','ok');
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
    const room=Math.max(0,MAX_PHOTOS-photos.length); // căn cũ nhiều hơn giới hạn thì giữ nguyên, chỉ không thêm được
    try {photos.push(...await Promise.all(files.slice(0,room).map(resize)));renderEditorGallery();
      toast(files.length>room?'Tối đa '+MAX_PHOTOS+' ảnh, đã bỏ bớt.':'Đã thêm '+files.length+' ảnh ('+photos.length+'/'+MAX_PHOTOS+').');}
    catch {toast('Không đọc được ảnh.');}
  });
}
$('#images').onchange=e=>{addPhotos([...e.target.files]);e.target.value='';};
document.addEventListener('paste',e=>{if(!$('#editor').open)return;
  const files=[...e.clipboardData.files];
  if(files.some(f=>f.type.startsWith('image/'))){e.preventDefault();addPhotos(files);}});
$('#editor').addEventListener('dragover',e=>e.preventDefault());
$('#editor').addEventListener('drop',e=>{e.preventDefault();addPhotos([...e.dataTransfer.files]);});
let saving=false;
form.onsubmit=async e=>{
  e.preventDefault(); if(saving)return; const data=Object.fromEntries(new FormData(form)); data.images=photos;
  data.ownerPhones=ownerPhones.map(p=>p.number.trim()).filter(Boolean);data.ownerPhone=data.ownerPhones[0]||'';
  for(const k of ['price','leasePrice','commission','rentCommission','bedrooms','bathrooms','area','actualArea','width','length']) if(data[k]!==undefined && data[k]!=='') {
    const usd=k==='price'&&data.priceUnit==='usd' || k==='leasePrice'&&data.leaseUnit==='usd';
    const n=usd?usdNum(String(data[k]).trim()):num(data[k]); if(!Number.isFinite(n)||n<0 || (k==='price' && n===0)){toast('Kiểm tra giá trị số ở '+k+'.');return;} data[k]=n;
  }
  if(data.deal==='Bán'&&data.priceUnit==='million'&&data.price>=30&&data.price<1000&&data.area>0) {
    const total=Math.round(data.price*data.area)/1000;
    if(confirm(data.price+'tr là giá mỗi m2?\nOK: giá bán = '+fmt(total)+' tỷ\nHuỷ: giữ nguyên '+data.price+' triệu')) {data.price=total;data.priceUnit='billion';}
  }
  data.title=title(data);
  const old=items.find(x=>x.id===editing); for(const k of ['sourceId','importBatch']) if(old?.[k]) data[k]=old[k];
  const button=form.querySelector('[type="submit"]');saving=true;button.disabled=true;button.textContent='Đang lưu...';
  try {const out=await api(editing?'PUT':'POST',editing,data);$('#editor').close();if(!editing) pageNo=1; // sửa căn thì đứng yên trang đang xem
    await refresh().then(()=>toast('Đã lưu sản phẩm.'),()=>toast('Đã lưu, nhưng chưa tải lại được danh sách. Đừng lưu lần nữa.'));
    if(out.noCoords) alert('Đã lưu, nhưng link vị trí không có toạ độ nên chưa lên bản đồ. Giữ ngón tay trên Google Maps, copy toạ độ rồi dán vào ô Link vị trí.');}catch(err){toast(err.message);}
  finally {saving=false;button.disabled=false;button.textContent='Lưu sản phẩm';}
};
function detail(x) {
  selected=x.id; $('#detail-title').textContent=title(x);
  const rows=[['Loại hình',x.type],['Giao dịch',x.deal],['Trạng thái',x.status],['Giá',priceLabel(x)]];
  rows.push(['Địa chỉ',x.address],['DT công nhận',fmt(x.area)+'m²'],['DT thực tế',x.actualArea!=='' && x.actualArea!=null ? fmt(x.actualArea)+'m²' : ''],['Ngang × dài',fmt(x.width)+' × '+fmt(x.length)+' m'],['Kết cấu',x.structure]);
  rows.push(['Phòng ngủ',x.bedrooms],['WC',x.bathrooms]);
  if(x.deal==='Bán') rows.push(['Pháp lý',x.legal],['HĐT',x.hasLease==='yes'?leaseLabel(x):'Không có HĐT']);
  rows.push(['Nội thất',x.furnishing],['Hướng',x.direction],['Phí',commissionLabel(x)]);
  const phones=(x.ownerPhones?.length?x.ownerPhones:[x.ownerPhone]).map(p=>String(p||'').trim()).filter(Boolean);
  const gallery=x.images?.length?'<div class="detail-photos"><div class="detail-gallery">'+x.images.map(p=>'<img src="'+esc(p)+'" alt="Ảnh sản phẩm">').join('')+'</div><button type="button" class="zoom-btn">🔍 Phóng to</button></div>':'<div class="detail-art">'+art(x)+'</div>';
  $('#detail-body').innerHTML=gallery+'<div class="detail-grid">'+rows.filter(([,v])=>v!==undefined&&v!==null&&v!=='').map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div>'+
    '<div class="private-box"><small>SĐT chủ nhà · nội bộ</small>'+(phones.length?phones.map((p,n)=>{
      const clean=p.replace(/\D/g,'');
      return '<div class="phone-row"><strong>***'+esc(p.slice(-3))+'</strong><button type="button" class="icon-btn" data-show="'+n+'" title="Hiện / ẩn số" aria-label="Hiện hoặc ẩn số điện thoại">'+eye+'</button><a class="call-btn" href="tel:'+esc(p.replace(/[^+\d]/g,''))+'">Gọi</a>'+
        (clean.length>=9&&!clean.startsWith('02')?'<a class="zalo-btn" href="https://zalo.me/'+clean+'" target="_blank" rel="noopener">Zalo</a>':'')+'</div>';
    }).join(''):'<div class="phone-row"><strong>Chưa nhập</strong></div>')+'</div>'+
    (x.notes?'<div class="private-box"><small>Ghi chú</small><p>'+esc(x.notes)+'</p></div>':'');
  if(x.lat!=null) $('#detail-body').insertAdjacentHTML('beforeend','<p>'+(x.approx?'<i>⚠️ Ghim ước chừng</i><br>':'')+'<a href="'+directionsUrl(x)+'"'+(x.approx?' class="approx-go"':'')+' target="_blank" rel="noopener">📍 Chỉ đường</a> <button type="button" class="mini-btn" id="share-loc">Share vị trí</button></p>');
  if(x.lat!=null) $('#share-loc').onclick=()=>shareLocation(x);
  for(const btn of $('#detail-body').querySelectorAll('[data-show]')) btn.onclick=()=>{
    const p=phones[Number(btn.dataset.show)], shownNow=btn.classList.toggle('revealed');
    btn.previousElementSibling.textContent=shownNow?p:'***'+p.slice(-3);
  };
  $('#detail').showModal();
}

function page(name) {
  for(const p of ['inventory','zalo','map','khach','fb']) $('#'+p+'-page').hidden=p!==name;
  for(const p of ['inventory','map','khach','fb']) $('#'+p+'-tab').classList.toggle('active',name===p);
  document.body.classList.toggle('khach',name==='khach');
  if(name!=='map') stopWatch();
  placeFilters(name==='map');
  if(name==='fb') fbLoad();
  if(name==='map') showMap().catch(err=>toast(err.message));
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
  return [ (x.deal==='Bán'?'Cần bán ':'Cần cho thuê ')+x.address,'','• '+features(x).join(' '),x.direction?'• Hướng: '+x.direction:'',x.view?'• View: '+x.view:'',x.furnishing?'• '+x.furnishing:'',x.deal==='Bán'&&x.legal?'• Pháp lý: '+x.legal:'','• Giá: '+priceLabel(x),'','SĐT liên hệ: '+(contact||'')].filter((v,i)=>v||i===1||i===8).join('\n');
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

$('#detail-close').onclick=()=>$('#detail').close();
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
  $('#range-unit').value='billion';$('#has-photo').checked=false;$('#sort').value='';dealFilter='';render();toast('Đã xoá toàn bộ bộ lọc.');
};
let loadFailed=false;
function firstLoad() {
  loadFailed=false;
  refresh().catch(err=>{
    loadFailed=true;
    $('#cards').innerHTML='<div class="load-error"><p>Không tải được giỏ hàng ('+esc(err.message)+'). Hàng vẫn còn trên máy chủ.</p><button type="button" class="primary" data-retry>Thử lại</button></div>';
    $('[data-retry]').onclick=firstLoad;
  });
}
firstLoad();
// Máy ngủ dậy hoặc có mạng lại thì tự tải lại
addEventListener('online',()=>{if(loadFailed) firstLoad();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&loadFailed) firstLoad();});
fetch('/api/settings').then(r=>r.json()).then(s=>{settings={contact:s.contact||'',groups:s.groups||[]};}).catch(()=>toast('Không tải được cài đặt.'));

// Nút back điện thoại: đóng cửa sổ / quay về giỏ hàng
const somethingOpen=()=>!!document.querySelector('dialog[open]') || $('#inventory-page').hidden;
function guardBack(){ if(somethingOpen() && !history.state?.guard) history.pushState({guard:true},''); }
new MutationObserver(guardBack).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','hidden']});
window.addEventListener('popstate',()=>{
  const dialog=[...document.querySelectorAll('dialog[open]')].pop();
  if(dialog) dialog.close();
  else if(!closeMapLayer() && $('#inventory-page').hidden) page('inventory');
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
// Thẻ dùng ảnh nhỏ; căn cũ chưa có thì hiện ảnh gốc rồi tạo ảnh nhỏ cho lần sau
function cardImg(x,i,alt) {
  const small=x.thumbs?.[i], ref=x.imageRefs?.[i];
  return '<img loading="lazy" decoding="async" alt="'+alt+'" src="'+esc(small||x.images[i])+'"'+(!small&&ref?' data-thumb="'+esc(ref)+'"':'')+'>';
}
const thumbSeen=new Set(); let thumbJob=Promise.resolve();
$('#cards').addEventListener('load',e=>{
  const ref=e.target.dataset?.thumb, src=e.target.src;
  if(!ref||!src||thumbSeen.has(ref)) return;
  thumbSeen.add(ref);
  thumbJob=thumbJob.then(async()=>{ // từng ảnh một để không làm chậm lúc đang lướt
    const blob=URL.createObjectURL(await (await fetch(src)).blob());
    try { await fetch('/api/thumbs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref,data:await window.sonhaThumb(blob)})}); }
    finally { URL.revokeObjectURL(blob); }
  }).catch(()=>{});
},true);
const day=t=>t?new Date(t).toLocaleDateString('vi-VN'):'';
function decorate(){document.querySelectorAll('#cards .card').forEach(card=>{const x=items.find(v=>v.id===card.dataset.id);if(!x)return;
  const im=x.images||[],cover=card.querySelector('.cover');
  const stamp={'Đã giao dịch':'sold','Tạm ngưng':'paused'}[x.status];
  if(stamp) {card.classList.add('off',stamp);cover.insertAdjacentHTML('beforeend','<span class="stamp">'+esc(x.status)+'</span>');}
  if(im.length>1){cover.classList.add('multi');cover.insertAdjacentHTML('beforeend','<div class="side">'+im.slice(1,3).map((p,i)=>'<span>'+cardImg(x,i+1,'')+(i===1&&im.length>3?'<b>+'+(im.length-3)+'</b>':'')+'</span>').join('')+'</div>');cover.querySelectorAll('.badges,.cover-price').forEach(n=>{n.style.zIndex=2;});}
  card.querySelector('.card-actions').insertAdjacentHTML('beforebegin','<div class="card-meta">'+(commissionLabel(x)?'<span class="commission-tag">'+esc(commissionLabel(x))+'</span>':'')+'<div class="upd">Cập nhật '+day(x.updatedAt||x.createdAt)+(x.status&&x.status!=='Đang giao dịch'?' · <b>'+esc(x.status)+'</b>':'')+'</div></div>');});}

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
  $('#k-list').innerHTML=list.map(c=>'<div class="k-card'+(kDlg.open&&current?.id===c.id?' on':'')+'" data-k="'+esc(c.id)+'"><div class="k-head"><div><b>'+esc(c.name||'(chưa tên)')+'</b>'+(c.source?tag(c.source):'')+'</div><span class="k-badge s'+ST.indexOf(c.status)+'">'+esc(c.status)+'</span></div><div>'+esc(c.need||'—')+'</div><div class="k-line"><strong>TC: '+esc(money(c))+'</strong><span>'+[c.phone,c.phone2].filter(digits).map(mask).join(' · ')+'</span></div><small>Cập nhật: '+when(c.updatedAt)+'</small></div>').join('')||'<p>Chưa có khách.</p>';}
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
$('#k-list').onclick=e=>{const card=e.target.closest('[data-k]');if(!card)return;const c=customersList.find(v=>v.id===card.dataset.k);kOpen(c);};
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
  'Em xin gửi thông tin căn đang chào:\n',
  'Hôm nay bên em có căn này:\n',
  'Chia sẻ nhanh căn mới gửi bên em:\n',
  'Mời cả nhà tham khảo căn này:\n',
  'Thêm lựa chọn cho anh/chị đang tìm nhà:\n',
  'Gửi cả nhà thông tin chi tiết căn đang bán/thuê:\n',
  'Cả nhà tham khảo qua căn này nhé:\n'
];
const FB_CLOSERS=[
  '',
  '\nAnh/chị cần xem nhà thực tế nhắn em nhé.',
  '\nInbox hoặc gọi em để nhận thêm hình chi tiết ạ.',
  '\nHỗ trợ xem nhà linh hoạt, cảm ơn cả nhà đã xem tin.',
  '\nCần thêm thông tin anh/chị liên hệ trực tiếp em nha.',
  '\nMuốn xem nhà anh/chị cứ nhắn em ạ.',
  '\nQuan tâm inbox em gửi thêm chi tiết.',
  '\nLiên hệ em để trao đổi trực tiếp.',
  '\nXem nhà báo em trước 30 phút để em sắp xếp nhé.',
  '\nCảm ơn anh/chị đã đọc tin, cần thêm thông tin cứ gọi em.',
  '\nAnh/chị quan tâm em hỗ trợ ngay ạ.',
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

// Bản đồ: ghim các căn đang lọc ở Giỏ hàng (ẩn căn đã giao dịch)
const directionsUrl=x=>'https://www.google.com/maps/dir/?api=1&destination='+Number(x.lat)+','+Number(x.lng);
// Chỉ gửi link toạ độ, không kèm thông tin căn hay SĐT
async function shareLocation(x) {
  if(x.approx&&!confirm('Đây là ghim ước chừng, có thể sai. Vẫn chia sẻ?')) return;
  const url='https://www.google.com/maps?q='+Number(x.lat)+','+Number(x.lng);
  if(navigator.share) { try { await navigator.share({url}); return; } catch(err) { if(err.name==='AbortError') return; } }
  try { await navigator.clipboard.writeText(url); alert('Đã copy link vị trí:\n'+url); }
  catch { prompt('Copy link vị trí:',url); }
}
const LEAFLET='https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet';
let map, pins, leafletReady;
function loadLeaflet() {
  return leafletReady ||= new Promise((ok,fail)=>{
    const css=document.createElement('link');css.rel='stylesheet';css.href=LEAFLET+'.min.css';
    const js=document.createElement('script');js.src=LEAFLET+'.min.js';js.onload=ok;
    js.onerror=()=>{leafletReady=null;js.remove();fail(Error('Không tải được bản đồ.'));};
    document.head.append(css,js);
  });
}
// Lớp nền bản đồ: đường (OpenStreetMap) hoặc vệ tinh (Esri). Nhớ lựa chọn, áp cho cả bản đồ chính lẫn lúc ghim vị trí
const baseMaps=[];
let satellite=false;
try { satellite=localStorage.getItem('sonha-satellite')==='1'; } catch {}
function paintBase(b) {
  b.map.removeLayer(satellite?b.street:b.sat);
  (satellite?b.sat:b.street).addTo(b.map);
  b.button.textContent=satellite?'Bản đồ':'Vệ tinh'; // chữ trên nút là lớp sẽ chuyển sang
}
function addBaseLayers(m) {
  const b={map:m,
    street:L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}),
    sat:L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,maxNativeZoom:18,attribution:'Ảnh © Esri, Maxar, Earthstar Geographics'})};
  const control=L.control({position:'topleft'});
  control.onAdd=()=>{
    const button=b.button=L.DomUtil.create('button','base-toggle');button.type='button';
    L.DomEvent.disableClickPropagation(button);
    button.onclick=()=>{
      satellite=!satellite;
      try { localStorage.setItem('sonha-satellite',satellite?'1':'0'); } catch {}
      baseMaps.forEach(paintBase);
    };
    return button;
  };
  control.addTo(m);baseMaps.push(b);paintBase(b);
}
async function showMap() {
  await loadLeaflet();
  if(!map) {
    map=L.map('map').setView([10.78,106.72],12);
    addBaseLayers(map);
    pins=L.layerGroup().addTo(map);
    map.attributionControl.setPrefix(false); // bỏ chữ Leaflet, vẫn giữ ghi công OpenStreetMap
  }
  map.invalidateSize();pins.clearLayers();
  const active=shown.filter(x=>x.status!=='Đã giao dịch'), placed=active.filter(x=>x.lat!=null&&x.lng!=null);
  for(const x of placed) {
    const icon=L.divIcon({className:'',iconSize:[0,0],html:'<span class="pin'+(x.deal==='Thuê'?' rent':'')+(x.approx?' approx':'')+'">'+esc(priceLabel(x))+'</span>'});
    const box=document.createElement('div');
    box.innerHTML=(x.approx?'<i>Ghim ước chừng</i><br>':'')+'<b>'+esc(title(x))+'</b><br>'+esc(priceLabel(x))+' · '+esc(fmt(x.area))+'m²<br><button type="button" class="mini-btn">Xem căn</button> <button type="button" class="mini-btn share">Share vị trí</button> <a href="'+directionsUrl(x)+'"'+(x.approx?' class="approx-go"':'')+' target="_blank" rel="noopener">Chỉ đường</a>';
    box.querySelector('button').onclick=()=>detail(x);
    box.querySelector('.share').onclick=()=>shareLocation(x);
    L.marker([x.lat,x.lng],{icon}).bindPopup(box).addTo(pins);
  }
  if(placed.length && watchId===null) map.fitBounds(placed.map(x=>[x.lat,x.lng]),{padding:[40,40],maxZoom:16});
  $('#map-sum').textContent=placed.length+' căn trên bản đồ'+(active.length>placed.length?' · '+(active.length-placed.length)+' căn chưa có vị trí':'');
}
$('#map-tab').onclick=()=>page('map');
// Chấm vị trí chạy theo: bấm ◎ để bật, bấm lại để tắt
let me, watchId=null;
function stopWatch() {
  if(watchId===null) return;
  navigator.geolocation.clearWatch(watchId); watchId=null;
  me?.remove(); me=null;
  $('#map-me').classList.remove('on');
}
$('#map-me').onclick=()=>{
  if(watchId!==null) return stopWatch();
  if(!map) return;
  if(!navigator.geolocation) return alert('Máy này không hỗ trợ định vị.');
  let follow=true, first=true;
  map.once('dragstart',()=>follow=false); // kéo bản đồ thì thôi bám theo
  $('#map-me').classList.add('on');
  toast('Đang lấy vị trí...');
  watchId=navigator.geolocation.watchPosition(({coords})=>{
    const at=[coords.latitude,coords.longitude];
    if(!me) me=L.layerGroup([L.circle(at,{radius:coords.accuracy,weight:1}),L.circleMarker(at,{radius:8,color:'#fff',weight:3,fillColor:'#d93025',fillOpacity:1})]).addTo(map);
    else { me.eachLayer(l=>l.setLatLng(at)); me.getLayers()[0].setRadius(coords.accuracy); }
    if(first) { map.setView(at,16); first=false; }
    else if(follow) map.panTo(at);
  },err=>{
    if(err.code===1) { stopWatch(); alert('Chưa cho phép định vị. Bật quyền Vị trí cho trình duyệt rồi thử lại.'); }
    else toast('Đang mất tín hiệu vị trí...');
  },{enableHighAccuracy:true,timeout:15000});
};
// Dùng chung bộ lọc với Giỏ hàng: dời qua bản đồ, rời tab thì trả về chỗ cũ
const filterBars=[$('.filters'),$('.extra-filters')];
function placeFilters(onMap) {
  $('#map-filter').hidden=true;
  if(onMap) $('#map-filter-body').append(...filterBars);
  else $('.import-bar').before(...filterBars);
}
$('#map-filter-btn').onclick=()=>$('#map-filter').hidden=!$('#map-filter').hidden;
$('#map-filter-reset').onclick=()=>$('#reset-filters').click();
$('#adv-toggle').onclick=()=>{$('.extra-filters').classList.toggle('adv');filterBadge();};
$('#map-filter-x').onclick=$('#map-filter-done').onclick=()=>$('#map-filter').hidden=true;
// Đóng lần lượt cái đang mở trên bản đồ (Esc, nút back điện thoại)
function closeMapLayer() {
  if($('#map-page').hidden) return false;
  if(!$('#map-results').hidden) $('#map-results').hidden=true;
  else if(!$('#map-filter').hidden) $('#map-filter').hidden=true;
  else if($('#map-box').classList.contains('full')) $('#map-full').click();
  else return false;
  return true;
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&closeMapLayer()) e.preventDefault();});
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#map-filter,#map-filter-btn,dialog')) $('#map-filter').hidden=true;
  if(!e.target.closest('#map-find')) $('#map-results').hidden=true;
});
// Tìm tên đường (Nominatim của OpenStreetMap, miễn phí: chỉ tìm khi bấm Enter)
let found;
$('#map-q').onkeydown=async e=>{
  const q=e.target.value.trim(), box=$('#map-results');
  if(e.key!=='Enter'||!q||!map) return;
  e.preventDefault();box.hidden=false;box.textContent='Đang tìm...';
  const b=map.getBounds();
  try {
    const res=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&dedupe=0&polygon_geojson=1&countrycodes=vn&accept-language=vi&viewbox='+[b.getWest(),b.getNorth(),b.getEast(),b.getSouth()].join(',')+'&q='+encodeURIComponent(q));
    if(!res.ok) throw Error();
    const list=await res.json();
    box.textContent=list.length?'':'Không thấy. Thử gõ thêm phường, quận.';
    const near=(a,c)=>a.name===c.name && Math.abs(a.lat-c.lat)<.03 && Math.abs(a.lon-c.lon)<.03;
    for(const r of list.filter((r,i)=>list.findIndex(o=>o.display_name===r.display_name)===i).slice(0,6)) {
      const btn=document.createElement('button');btn.type='button';btn.textContent=r.display_name;
      btn.onclick=()=>{
        found?.remove();
        found=L.geoJSON(list.filter(o=>o===r||near(o,r)).map(o=>({type:'Feature',geometry:o.geojson||{type:'Point',coordinates:[Number(o.lon),Number(o.lat)]}})),{
          style:{color:'#ff2d55',weight:9,opacity:.65,fillOpacity:.15},
          pointToLayer:(_,at)=>L.circleMarker(at,{radius:18,color:'#ff2d55',weight:5,fillOpacity:.25}),
        }).addTo(map);
        map.fitBounds(found.getBounds(),{maxZoom:17,padding:[40,40]});
        box.hidden=true;$('#map-q').blur();
      };
      box.append(btn);
    }
  } catch { box.textContent='Không tìm được, thử lại sau.'; }
};
$('#map-q').oninput=e=>{if(!e.target.value){found?.remove();$('#map-results').hidden=true;}};
$('#map-full').onclick=()=>{
  const full=$('#map-box').classList.toggle('full');
  $('#map-full').textContent=full?'✕':'⛶';
  map?.invalidateSize();
};

// Xem ảnh toàn màn hình: nút +/−, chụm 2 ngón, chạm đúp, kéo để xem góc khuất
let zList=[], zAt=0, zScale=1, zPinch=null, zDrag=null;
const zStage=$('#zoom-stage'), zImg=$('#zoom-img');
function zSize(scale, cx=zStage.clientWidth/2, cy=zStage.clientHeight/2) {
  if(!zImg.naturalWidth) return;
  const fit=Math.min(zStage.clientWidth/zImg.naturalWidth, zStage.clientHeight/zImg.naturalHeight);
  const next=Math.min(5,Math.max(1,scale)), r=zImg.getBoundingClientRect(), s=zStage.getBoundingClientRect();
  const px=r.width?(s.left+cx-r.left)/r.width:.5, py=r.height?(s.top+cy-r.top)/r.height:.5;
  zScale=next; zImg.style.width=zImg.naturalWidth*fit*next+'px'; zImg.style.height=zImg.naturalHeight*fit*next+'px';
  zStage.scrollLeft=zImg.offsetLeft+px*zImg.offsetWidth-cx; zStage.scrollTop=zImg.offsetTop+py*zImg.offsetHeight-cy;
}
function zShow(i) {
  zAt=Math.min(zList.length-1,Math.max(0,i)); zScale=1; zImg.style.width=zImg.style.height='0';
  zImg.onload=()=>zSize(1); zImg.src=zList[zAt]; if(zImg.complete) zSize(1);
  $('#zoom-count').textContent=(zAt+1)+' / '+zList.length;
  $('#zoom-prev').disabled=zAt===0; $('#zoom-next').disabled=zAt===zList.length-1;
}
function zOpen(list,i) { zList=list; $('#zoom').showModal(); zShow(i); }
$('#detail-body').addEventListener('click',e=>{
  const box=e.target.closest('.detail-photos'); if(!box) return;
  const imgs=[...box.querySelectorAll('img')], g=box.firstElementChild;
  const seen=imgs.findIndex(m=>m.offsetLeft+m.offsetWidth/2>g.scrollLeft+imgs[0].offsetLeft);
  const i=e.target.tagName==='IMG'?imgs.indexOf(e.target):e.target.closest('.zoom-btn')?Math.max(0,seen):-1;
  if(i>=0) zOpen(imgs.map(m=>m.src),i);
});
$('#gallery-image').onclick=()=>zOpen(galleryImages,galleryIndex);
$('#zoom-close').onclick=()=>$('#zoom').close();
$('#zoom-in').onclick=()=>zSize(zScale*1.5);
$('#zoom-out').onclick=()=>zSize(zScale/1.5);
$('#zoom-prev').onclick=()=>zShow(zAt-1);
$('#zoom-next').onclick=()=>zShow(zAt+1);
zStage.ondblclick=e=>{const s=zStage.getBoundingClientRect();zSize(zScale>1?1:2.5,e.clientX-s.left,e.clientY-s.top);};
const zGap=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
zStage.addEventListener('touchstart',e=>{if(e.touches.length===2) zPinch={gap:zGap(e.touches),scale:zScale};},{passive:true});
zStage.addEventListener('touchmove',e=>{
  if(!zPinch||e.touches.length!==2) return; e.preventDefault();
  const t=e.touches, s=zStage.getBoundingClientRect();
  zSize(zPinch.scale*zGap(t)/zPinch.gap,(t[0].clientX+t[1].clientX)/2-s.left,(t[0].clientY+t[1].clientY)/2-s.top);
},{passive:false});
zStage.addEventListener('touchend',e=>{if(e.touches.length<2) zPinch=null;});
zStage.onpointerdown=e=>{if(e.pointerType!=='mouse') return; zDrag={x:e.clientX+zStage.scrollLeft,y:e.clientY+zStage.scrollTop}; zStage.setPointerCapture(e.pointerId);};
zStage.onpointermove=e=>{if(zDrag){zStage.scrollLeft=zDrag.x-e.clientX;zStage.scrollTop=zDrag.y-e.clientY;}};
zStage.onpointerup=zStage.onpointercancel=()=>zDrag=null;

// Nhập file tin-da-lay.json
// Đổi link ảnh công ty thành ảnh thu nhỏ; ảnh nào lỗi thì bỏ, đếm lại để báo
async function loadPhotos(x,miss) {
  const src=x.images, out=new Array(src.length); let n=0;
  await Promise.all([1,2,3,4].map(async()=>{
    while(n<src.length) {
      const i=n++;
      try {
        const r=await fetch('/api/company-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:src[i]})});
        if(!r.ok) throw Error();
        out[i]=await resize(await (await fetch((await r.json()).data)).blob());
      } catch { miss.n++; }
    }
  }));
  x.images=out.filter(Boolean);
}
// Phường cũ thuộc Quận 2
const Q2_WARDS=['Bình Trưng Đông','Bình Trưng Tây','Thạnh Mỹ Lợi','An Lợi Đông','Thảo Điền','An Khánh','Bình Khánh','Bình An','Thủ Thiêm','Cát Lái','An Phú'];
// raw: cả ghi chú; dòng nào có số nhà + tên đường kèm phường rõ ràng thì ưu tiên phường đó
function viTriAddress(s,raw) {
  const parts=String(s).split(/[\n,]/).map(l=>l.trim()).filter(Boolean);
  const get=n=>parts.map(l=>l.match(new RegExp('^'+n+'\\s*:\\s*(.+)$','i'))?.[1]).find(Boolean)||'';
  const area=/^(phường|p\.|xã|quận|q\.|tỉnh|thành phố|tp)/i;
  const street=get('Đường')||parts.find(l=>!l.includes(':')&&!area.test(l))||'', number=get('Số nhà');
  let ward=get('Phường')||(parts.find(l=>/^phường\s/i.test(l))||'').replace(/^phường\s+/i,''), district=get('Quận');
  const core=plain(street).replace(/^duong\s+(?:so\s+)?/,''), has=(line,v)=>new RegExp('(^|[^\\w/])'+v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^\\w/])').test(line);
  if(number&&core) for(const line of plain(raw).split('\n')) {
    if(/^vi tri/.test(line)||!has(line,plain(number))||!has(line,core)) continue;
    const found=Q2_WARDS.find(w=>new RegExp('(?:phuong|p\\.)\\s*'+plain(w)+'(?![a-z])').test(line));
    if(found) {ward=found;district='Quận 2';break;}
  }
  return [[number,street].filter(Boolean).join(' '),ward&&'P. '+ward,district].filter(Boolean).join(', ');
}
function importItem(r) {
  const loc=String(r.viTri||''), raw=(loc?'Vị trí: '+loc.replace(/\n+/g,', ')+'\n':'')+String(r.chiTiet||''), p=parseListing(raw,directions);
  const lab=n=>(raw.match(new RegExp('^\\s*'+n+'\\s*:\\s*([^\\n]+)','mi'))||[])[1]?.trim()||'';
  const so=s=>{const m=String(s).match(/\d+(?:[.,]\d+)?/);return m?Number(m[0].replace(',','.')):'';};
  const gia=String(r.gia||'').toLowerCase(), price=so(gia)||0, ty=/t[ỷỉ]/.test(gia);
  const deal=ty||price>=200?'Bán':'Thuê', tang=so(lab('Số tầng'));
  const dir=lab('Hướng nhà');
  const x={type:p.type,deal,price,priceUnit:ty?'billion':'million',address:viTriAddress(loc,raw)||p.address.replace(/^.*?(địa chỉ|đc)\s*[:=]\s*/i,'')||'Tin '+r.maTin,
    area:p.area||so(lab('DT đất')),actualArea:p.actualArea?Number(p.actualArea):'',width:so(lab('Ngang'))||so(p.width),length:so(lab('Dài'))||so(p.length),
    bedrooms:so(lab('Số phòng ngủ'))||so(p.bedrooms),bathrooms:so(lab('Số toilet'))||so(p.bathrooms),structure:tang?tang+' tầng':(p.structure&&p.structure.length<=40?p.structure:'Chưa rõ kết cấu'),
    direction:directions.find(d=>d.toLowerCase()===dir.toLowerCase())||p.direction,legal:p.legal,view:'',furnishing:'',
    commission:'',rentCommission:'',notes:raw,images:(r.anhLink||[]).slice(0,MAX_PHOTOS),mapLink:(r.link||raw.match(MAP_LINK)?.[0]||'').replace(/[).,;\]]+$/,''),ownerPhones:[],ownerPhone:'',sourceId:'HP-'+r.maTin};
  if(x.area!=='') x.area=Number(x.area);
  const f=smartFields({...x,deal:p.deal,price:ty?price:0},raw,r.gia);
  if(f.needArea) x.price=0;
  delete f.perM2;delete f.needArea;Object.assign(x,f);
  x[x.deal==='Bán'?'commission':'rentCommission']=so(r.phiMG);
  x.title=title(x); return x;
}
let busy=false, wake=null;
async function keepAwake() {
  try {
    if(busy&&!document.hidden&&!wake) { wake=await navigator.wakeLock?.request('screen')||null; wake?.addEventListener('release',()=>wake=null); }
    else if(!busy&&wake) { await wake.release(); wake=null; }
  } catch {}
}
document.addEventListener('visibilitychange',keepAwake);
addEventListener('beforeunload',e=>{if(busy) e.preventDefault();});
function setBusy(text) {
  busy=Boolean(text);keepAwake();
  $('#busy').textContent=text?text+' · đừng tắt trang':'';$('#busy').hidden=!text;
  for(const id of ['import-btn','import-undo','rescan','clean-photos']) $('#'+id).disabled=busy;
}
$('#import-btn').onclick=()=>$('#import-file').click();
$('#import-file').onchange=async e=>{
  const file=e.target.files[0]; e.target.value=''; if(!file||busy) return;
  try {
    const rows=JSON.parse(await file.text()); if(!Array.isArray(rows)) throw Error();
    setBusy('Đang đọc file...');await refresh();
    const seen=new Set(), batch=new Date().toISOString(), list=[], updates=[], noPriceIds=[]; let dup=0;
    for(const r of rows) {
      if(!r.maTin) continue;
      const x=importItem(r);
      if(seen.has(x.sourceId)) continue;
      seen.add(x.sourceId);
      const old=items.find(v=>v.sourceId===x.sourceId);
      if(old) {
        // Căn đã có: chỉ bù link vị trí và ảnh còn thiếu, không đụng các ô khác
        const link=x.mapLink&&!old.mapLink&&(old.lat==null||old.approx)?x.mapLink:'';
        const pics=x.images.length&&(!old.images?.length||old.photoMiss>0)?x.images:null;
        if(link||pics) updates.push({old,link,pics}); else dup++;
      } else if(!x.price) noPriceIds.push(r.maTin);
      else {x.importBatch=batch;list.push(x);}
    }
    const note=noPriceIds.length?'\nThiếu giá hoặc DT: '+noPriceIds.length+' tin (mã '+noPriceIds.join(', ')+')':'';
    if(!list.length&&!updates.length) return alert('Không có gì mới. Trùng: '+dup+' tin.'+note);
    if(!confirm('Nhập '+list.length+' tin mới.\nBổ sung vị trí/ảnh cho '+updates.length+' tin đã có.\nBỏ qua '+dup+' tin trùng.'+note)) return;
    let ok=0, fail=0, added=0, links=0, noCoords=0; const miss={n:0};
    for(const x of list.reverse()) {
      setBusy('Đang nhập '+(ok+fail+1)+'/'+list.length);
      try { const before=miss.n; await loadPhotos(x,miss); x.photoMiss=miss.n-before; await api('POST',null,x); ok++; } catch { fail++; }
    }
    for(const [i,u] of updates.entries()) {
      setBusy('Đang bổ sung '+(i+1)+'/'+updates.length);
      try {
        const next={...u.old}; let changed=false;
        if(u.link) {next.mapLink=u.link;changed=true;}
        if(u.pics) {
          const got={images:u.pics}, before=miss.n; await loadPhotos(got,miss);
          if(got.images.length>(u.old.images?.length||0)) {next.images=got.images;next.photoMiss=miss.n-before;changed=true;}
        }
        if(changed) { const res=await api('PUT',next.id,next); added++; if(u.link) {links++; if(res.noCoords) noCoords++;} }
      } catch { fail++; }
    }
    await refresh();
    alert('Đã nhập '+ok+' tin mới, bổ sung '+added+' tin (có '+links+' link vị trí'+(noCoords?', '+noCoords+' link không ra toạ độ':'')+').'+(miss.n?'\nKhông tải được '+miss.n+' ảnh, nhập lại file để bù.':'')+(fail?'\nLỗi '+fail+' tin, nhập lại file để thử tiếp.':''));
  } catch { alert('Không nhập được. Kiểm tra mạng và chọn đúng file tin-da-lay.json.'); }
  finally { setBusy(''); }
};

$('#import-undo').onclick=async()=>{
  const imported=items.filter(x=>x.sourceId);
  const last=imported.map(x=>x.importBatch||'').sort().pop();
  const list=imported.filter(x=>(x.importBatch||'')===last);
  if(!list.length || !confirm('Xoá '+list.length+' tin '+(last?'của lần nhập gần nhất':'đã nhập từ file')+'?\nCả tin bạn đã sửa sau khi nhập cũng bị xoá. Không hoàn tác được.')) return;
  let done=0, fail=0;
  for(const x of list) {
    setBusy('Đang xoá '+(done+fail+1)+'/'+list.length);
    try { await api('DELETE',x.id); done++; } catch { fail++; }
  }
  setBusy('');
  await refresh(); toast('Đã xoá '+done+' tin'+(fail?', lỗi '+fail:'')+'.');
};
const turnPage=step=>{pageNo+=step;render();$('.import-bar').scrollIntoView();};
$('#pager-prev').onclick=()=>turnPage(-1);
$('#pager-next').onclick=()=>turnPage(1);

function removePhoto(i) {
  if(!confirm('Xoá ảnh '+(i+1)+'? Bấm "Lưu sản phẩm" thì mới xoá hẳn.')) return false;
  photos.splice(i,1); renderEditorGallery(); focusSave(); return true;
}
$('#gallery-delete').onclick=()=>{
  if(!removePhoto(galleryIndex)) return;
  if(!photos.length) return $('#gallery-dialog').close();
  galleryIndex=Math.min(galleryIndex,photos.length-1); paintGallery();
};
$('#pager-first').onclick=()=>turnPage(1-pageNo);
$('#pager-page').onchange=e=>turnPage(Number(e.target.value)-pageNo);

// Sau khi xoá ảnh, trỏ lại vào nút Lưu để bấm Enter là lưu
function focusSave() { if($('#editor').open) form.querySelector('[type="submit"]').focus({preventScroll:true}); }
$('#gallery-dialog').addEventListener('close',()=>setTimeout(focusSave));

// Đóng khung lọc ở giỏ hàng: bấm "Xem N căn" hoặc Enter
function closeFilters() {
  if(!$('#inventory-page .extra-filters.open')) return;
  document.activeElement?.blur(); $('#filter-toggle').click(); $('.import-bar').scrollIntoView({block:'nearest'});
}
$('#filter-done').onclick=closeFilters;
$('#inventory-page').addEventListener('keydown',e=>{
  if(e.key==='Enter' && e.target.matches('input,select')) { e.preventDefault(); closeFilters(); }
});

// Quét lại căn đã có: xem trước rồi mới ghi
let scanList=[];
$('#rescan').onclick=async()=>{
  try { await refresh(); } catch(err) { return toast(err.message); }
  scanList=[]; const manual=[];
  for(const x of items) {
    const f=smartFields(x,x.notes||''), next={...x}, what=[];
    if(f.needArea) manual.push((x.address||title(x))+' ('+f.perM2+'tr/m2, thiếu DT)');
    else if(f.priceUnit==='usd') {
      Object.assign(next,{deal:'Thuê',price:f.price,priceUnit:'usd'});
      if(x.deal==='Bán') {next.rentCommission=x.commission;next.commission='';}
      what.push('Giá thuê: '+priceLabel(x)+' → '+priceLabel(next));
    }
    else if(f.perM2) {
      Object.assign(next,{deal:'Bán',price:f.price,priceUnit:'billion',area:f.area||x.area});
      if(x.deal==='Thuê') {next.commission=x.rentCommission;next.rentCommission='';}
      what.push('Giá: '+priceLabel(x)+' → '+priceLabel(next)+' ('+f.perM2+' × '+fmt(next.area)+'m²)');
    }
    if(f.area && !f.needArea) {next.area=f.area;what.push('DT: '+fmt(x.area)+' → '+fmt(f.area)+'m²');}
    const badUsd=f.leaseUnit==='usd' && x.leaseUnit==='usd' && Number(x.leasePrice)<100 && f.leasePrice===Math.round(Number(x.leasePrice)*1000);
    if(f.hasLease && (x.hasLease!=='yes'||badUsd) && !f.needArea) {
      Object.assign(next,{hasLease:'yes',leasePrice:f.leasePrice,leaseUnit:f.leaseUnit});what.push('HĐT: '+leaseLabel(next));
    }
    const p=parseListing(x.notes||'',directions);
    // DT thực tế từng bị lấy nhầm từ số nhà, vd "thực tế 1/6"
    const wrongArea=Number(x.actualArea);
    if(wrongArea&&new RegExp('(?:thuc te|\\btt\\b)\\s*[:=]?\\s*'+wrongArea+'\\s*/').test(plain(x.notes))) {
      next.actualArea=p.actualArea?Number(p.actualArea):'';what.push('DT thực tế: '+fmt(wrongArea)+' → '+(next.actualArea?fmt(next.actualArea)+'m²':'để trống'));
    }
    const type=findType(x.notes);
    if(type&&type!==x.type) {next.type=type;what.push('Loại hình: '+x.type+' → '+type);}
    if(next.type!=='Đất xây'&&(!x.structure||x.structure==='Chưa rõ kết cấu')&&p.structure&&p.structure.length<=40) {next.structure=p.structure;what.push('Kết cấu: '+p.structure);}
    for(const [k,label] of [['bedrooms','PN'],['bathrooms','WC']]) if(!Number(x[k])&&p[k]) {next[k]=Number(p[k]);what.push(label+': '+p[k]);}
    const loc=x.sourceId&&(x.notes||'').match(/^Vị trí:\s*(.+)$/m)?.[1];
    if(loc) {
      const full=viTriAddress(loc,x.notes), base=viTriAddress(loc,'');
      if(full&&full!==x.address&&(x.address===base||full.startsWith(x.address))) {next.address=full;what.push('Địa chỉ: '+x.address+' → '+full);}
    }
    if(what.length) { next.title=title(next); scanList.push({next,what}); }
  }
  $('#scan-list').innerHTML=(scanList.map((c,i)=>'<label class="scan-row"><input type="checkbox" checked data-i="'+i+'"><span><b>'+esc(c.next.address||c.next.title)+'</b><br>'+c.what.map(esc).join('<br>')+'</span></label>').join('')||'<p>Không có căn nào cần sửa.</p>')+
    (manual.length?'<p><b>Cần điền tay:</b><br>'+manual.map(esc).join('<br>')+'</p>':'');
  $('#scan-ok').hidden=!scanList.length;$('#scan-dialog').showModal();
};
$('#scan-x').onclick=()=>$('#scan-dialog').close();
$('#scan-ok').onclick=async()=>{
  const button=$('#scan-ok'), picked=[...document.querySelectorAll('#scan-list input:checked')].map(b=>scanList[b.dataset.i].next);
  button.disabled=true; let ok=0, fail=0;
  for(const x of picked) { try { await api('PUT',x.id,x); ok++; } catch { fail++; } button.textContent='Đang sửa '+(ok+fail)+'/'+picked.length; }
  button.disabled=false;button.textContent='Cập nhật căn đã chọn';$('#scan-dialog').close();
  await refresh();toast('Đã sửa '+ok+' căn'+(fail?', lỗi '+fail:'')+'.');
};

// Chọn vị trí: ghim đứng giữa, kéo bản đồ
let pickMap;
async function pickSearch() {
  const q=$('#pick-q').value.trim(); if(!q) return;
  try {
    const r=await (await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&q='+encodeURIComponent(q))).json();
    if(r[0]) pickMap.setView([r[0].lat,r[0].lon],17); else toast('Không tìm thấy, kéo bản đồ bằng tay.');
  } catch { toast('Không tìm được lúc này.'); }
}
$('#pick-btn').onclick=async()=>{
  try { await loadLeaflet(); } catch(err) { return toast(err.message); }
  $('#pick-dialog').showModal();
  if(!pickMap) {
    pickMap=L.map('pick-map');
    addBaseLayers(pickMap);
    pickMap.attributionControl.setPrefix(false);
  }
  pickMap.invalidateSize();
  const typed=field('mapLink').value.match(/(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})/), old=items.find(x=>x.id===editing);
  const at=typed?[typed[1],typed[2]]:!field('mapLink').value&&field('guessLat').value?[field('guessLat').value,field('guessLng').value]:old?.lat!=null&&old.mapLink===field('mapLink').value?[old.lat,old.lng]:null;
  // Địa chỉ "12 Đường A, P. B, Quận C": bỏ số nhà cho dễ tìm
  $('#pick-q').value=field('address').value.replace(/^\s*(?:số\s*)?\d[\w\/]*\s+/i,'');
  pickMap.setView(at||[10.78,106.72],at?18:13);
  if(!at) pickSearch();
};
$('#pick-find').onclick=pickSearch;
$('#pick-q').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();pickSearch();}};
$('#pick-me').onclick=()=>navigator.geolocation.getCurrentPosition(p=>pickMap.setView([p.coords.latitude,p.coords.longitude],18),()=>toast('Chưa được cấp quyền vị trí.'),{enableHighAccuracy:true});
$('#pick-x').onclick=()=>$('#pick-dialog').close();
$('#pick-ok').onclick=()=>{
  const c=pickMap.getCenter().wrap();
  field('mapLink').value=c.lat.toFixed(6)+', '+c.lng.toFixed(6);$('#pick-dialog').close();toast('Đã chọn vị trí. Bấm Lưu sản phẩm.');
};

$('#usage').onclick=async()=>{
  try {const r=await fetch('/api/usage'),v=await r.json(); if(!r.ok) throw Error(v.error);
    alert('Ảnh đang lưu: '+v.count+' ảnh, '+fmt(Math.round(v.bytes/1048576))+' MB.\nGiới hạn tuỳ gói Supabase (gói free khoảng 1.000 MB).');}
  catch(err){toast(err.message);}
};

$('#has-photo').onchange=$('#sort').onchange=()=>render();

// Enter là lưu. Trong ô Ghi chú thì Enter xuống dòng, Ctrl+Enter mới lưu
$('#editor').addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing) return;
  const t=e.target, force=e.ctrlKey||e.metaKey;
  if(!force && (t.matches('textarea,button,a,summary,input[type=file]'))) return;
  e.preventDefault();form.requestSubmit(form.querySelector('[type="submit"]'));
});
// Mở cửa sổ căn là trỏ sẵn vào nút Lưu, không phải nút ✕
new MutationObserver(()=>{if($('#editor').open) setTimeout(focusSave);}).observe($('#editor'),{attributes:true,attributeFilter:['open']});

document.addEventListener('click',e=>{
  if(e.target.closest('a.approx-go') && !confirm('Đây là ghim ước chừng, có thể sai. Vẫn chỉ đường?')) e.preventDefault();
},true);

// Đoán vị trí theo tên đường (Nominatim): chỉ chạy khi bấm nút, chỉ nhận kết quả trong TPHCM cũ
const HCM=[[11.16,106.47],[11.12,106.54],[11.03,106.6],[10.97,106.64],[10.91,106.69],[10.895,106.72],[10.895,106.775],[10.865,106.79],[10.9,106.84],[10.88,106.88],[10.8,106.875],[10.75,106.83],[10.68,106.79],[10.64,106.86],[10.56,106.97],[10.45,107.02],[10.36,106.92],[10.4,106.75],[10.5,106.72],[10.63,106.69],[10.65,106.62],[10.63,106.55],[10.7,106.52],[10.77,106.45],[10.85,106.45],[10.93,106.42],[11,106.35],[11.1,106.35]];
function inHCM(lat,lng) {
  let inside=false;
  for(let i=0,j=HCM.length-1;i<HCM.length;j=i++) {
    const [a,b]=HCM[i],[c,d]=HCM[j];
    if((a>lat)!==(c>lat) && lng<(d-b)*(lat-a)/(c-a)+b) inside=!inside;
  }
  return inside;
}
// Trả về các câu tìm, từ chi tiết tới rộng. Không có tên đường hoặc khu vực thì trả rỗng.
function guessQueries(address,notes) {
  const parts=String(address||'').normalize('NFC').split(/,| - /).map(s=>s.trim()
    .replace(/^(q\.\s*|q\s*(?=\d))/i,'Quận ').replace(/^(p\.\s*|p\s*(?=\d))/i,'Phường ').replace(/^h\.\s*/i,'Huyện '))
    .filter(s=>s && !/^tin /i.test(s) && !/^(tp\.?\s*)?(hcm|hồ chí minh|thành phố hồ chí minh|sài gòn)$/i.test(s) && !/^việt nam$/i.test(s));
  const isArea=s=>/^(phường|quận|huyện|xã|thị trấn|tp\.?\s*thủ đức|thủ đức|thành phố thủ đức)/i.test(s);
  let street='';
  if(parts.length && !isArea(parts[0])) {
    street=parts.shift()
      .replace(/^(địa chỉ|đc)\s*[:=]?\s*/i,'')
      .replace(/^(mặt tiền|mt|hẻm|hxh|ngõ)\s+/i,'')
      .replace(/^(số\s+)?\d+[a-z]?([\/-]\d+[a-z]?)*\s+(?!tháng)/i,'')
      .replace(/^(mặt tiền|mt|đường(?!\s+(số\s+)?\d))\s+/i,'').trim();
  }
  if(!street) street=(String(notes||'').normalize('NFC').match(/[Đđ]ường\s+(số\s+\d+|(?:(?![PQ](?!\p{L})|(?:Phường|Quận|Huyện|Xã)(?!\p{L}))\p{Lu}\p{Ll}*[ \t]*){2,4})/u)||[])[1]?.trim().replace(/^số/i,'Đường số')||'';
  let areas=parts.filter(s=>s!==street);
  if(!areas.length) areas=(String(notes||'').normalize('NFC').match(/(?<!\p{L})([Pp]hường|[Xx]ã|[Qq]uận|[Hh]uyện|[PpQq]\.|Q(?=\d))[ \t]*(\d+|(?:(?![PQ](?!\p{L})|(?:Phường|Quận|Huyện|Xã)(?!\p{L}))\p{Lu}\p{Ll}*[ \t]*){1,3})/gu)||[])
    .map(s=>s.trim().replace(/^q(\.\s*|(?=\d))/i,'Quận ').replace(/^p\.\s*/i,'Phường ')).slice(0,2);
  if(!street || /^\d+\s*m\b/i.test(street) || !areas.length) return [];
  const q=list=>[street,...list,'Hồ Chí Minh'].join(', ');
  return [...new Set([q(areas),q(areas.slice(-1)),q(areas.slice(0,1))])];
}
let lastGuess=0, guessTimer;
const guessCache=new Map();
function guessNote(text,bad) {
  const m=$('#guess-msg'); m.textContent=text; m.className=bad?'bad':''; m.hidden=false;
  clearTimeout(guessTimer); guessTimer=setTimeout(()=>m.hidden=true,3500);
}
$('#guess-btn').onclick=async()=>{
  if(field('mapLink').value.trim()) return guessNote('Đã có link vị trí. Xoá ô link nếu muốn đoán.');
  const btn=$('#guess-btn'), address=field('address').value, id=editing;
  const queries=guessQueries(address,field('notes').value);
  if(!queries.length) return guessNote('Đoán không ra: cần tên đường và phường hoặc quận',true);
  btn.disabled=true; btn.textContent='Đang tìm...';
  try {
    for(const q of queries) {
      if(!guessCache.has(q)) {
        await new Promise(ok=>setTimeout(ok,Math.max(0,lastGuess+1100-Date.now()))); lastGuess=Date.now();
        const res=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=vn&accept-language=vi&q='+encodeURIComponent(q));
        if(!res.ok) return guessNote('Dịch vụ bản đồ đang từ chối, thử lại sau',true);
        guessCache.set(q,(await res.json()).find(r=>(r.category==='highway'||['house','building'].includes(r.addresstype)) && inHCM(Number(r.lat),Number(r.lon))));
      }
      const hit=guessCache.get(q);
      // Đã đóng form hoặc đổi địa chỉ trong lúc chờ thì bỏ kết quả
      if(editing!==id || field('address').value!==address || field('mapLink').value.trim()) return;
      if(!hit) continue;
      field('guessLat').value=hit.lat; field('guessLng').value=hit.lon; field('guessFor').value=address;
      return guessNote('📍 Ghim ước chừng. Bấm Lưu sản phẩm.');
    }
    guessNote('Đoán không ra',true);
  } catch { guessNote('Không kết nối được dịch vụ bản đồ',true); }
  finally { btn.disabled=false; btn.textContent='Đoán vị trí'; }
};
