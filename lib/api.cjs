const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const cloud = process.env.VERCEL === '1' || process.env.SONHA_MODE === 'cloud';
const base = (process.env.SUPABASE_URL || '').replace(/\/$/,'');
const anon = process.env.SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const configured = Boolean(base && anon && service && process.env.DATABASE_URL);
let pool;
function db() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString:process.env.DATABASE_URL, max:3, idleTimeoutMillis:10000 });
  }
  return pool;
}
function reply(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}
async function body(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let size=0; const chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if(size>40000000) throw Error('body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}
async function supabase(route, options={}, key=anon, token=key) {
  const r=await fetch(base+route,{...options,headers:{
    apikey:key, ...(token?.includes('.') ? {Authorization:'Bearer '+token} : {}), ...(options.headers || {})
  }});
  if(!r.ok) throw Error('Supabase '+r.status);
  return r;
}
async function userFor(req) {
  const token=(req.headers.authorization || '').replace(/^Bearer\s+/i,'');
  if(!token) return null;
  try {
    const u=await (await supabase('/auth/v1/user',{},anon,token)).json();
    return u.id ? u : null;
  } catch { return null; }
}
const dataDir=path.join(__dirname,'..','data');
function localRead(name,fallback) {
  const file=path.join(dataDir,name);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : fallback;
}
function localWrite(name,value) {
  fs.mkdirSync(dataDir,{recursive:true});
  const file=path.join(dataDir,name), tmp=file+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(value,null,2));fs.renameSync(tmp,file);
}
const validType=['Nhà phố','Đất xây','Biệt thự'];
function valid(x) {
  return x && validType.includes(x.type) && ['Bán','Thuê'].includes(x.deal) && Number(x.price)>0
        && (!['Nhà phố','Biệt thự'].includes(x.type) || String(x.structure||'').trim());
}
const photoRef=/^sb:([0-9a-f-]{36})$/i;
function photoPath(ref,owner) {
  const match=photoRef.exec(String(ref));
  if(!match) throw Error('invalid photo');
  return owner+'/'+match[1]+'.jpg';
}
// Supabase chỉ ký tối đa 1000 đường dẫn mỗi lần, nên chia nhỏ
const SIGN_BATCH=500;
// Ảnh nhỏ cho thẻ nằm cạnh ảnh gốc, tên thêm _t. Link ký sống 7 ngày để máy giữ được ảnh trong cache
const CARD_PHOTOS=3, SIGN_SECONDS=7*86400;
async function hydrate(rows) {
  const all=[...new Set(rows.flatMap(x=>x.images||[]).filter(x=>photoRef.test(x)))];
  if(!all.length) return rows;
  const covers=[...new Set(rows.flatMap(x=>(x.images||[]).slice(0,CARD_PHOTOS)).filter(x=>photoRef.test(x)))];
  const file=key=>key.slice(3)+'.jpg';
  const found=await db().query("select name from storage.objects where bucket_id='sonha-photos' and split_part(name,'/',2)=any($1)",[[...all,...covers.map(r=>r+'_t')].map(file)]);
  const byFile=new Map(found.rows.map(v=>[v.name.split('/')[1],v.name]));
  const refs=[...all,...covers.map(r=>r+'_t').filter(k=>byFile.has(file(k)))];
  const urls=new Map();
  const batches=[];
  for(let i=0;i<refs.length;i+=SIGN_BATCH) batches.push(refs.slice(i,i+SIGN_BATCH));
  // Một đợt ký lỗi thì thử lại một lần; vẫn lỗi thì chỉ thiếu ảnh đợt đó, giỏ hàng vẫn tải
  await Promise.all(batches.map(async batch=>{
    const paths=batch.map(r=>byFile.get(file(r))||file(r));
    for(let tried=1;tried<=2;tried++) {
      try {
        const r=await supabase('/storage/v1/object/sign/sonha-photos',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({paths,expiresIn:SIGN_SECONDS})
        },service);
        const signed=await r.json();
        batch.forEach((ref,i)=>{
          const s=signed[i]?.signedURL || signed[i]?.signedUrl;
          if(s) urls.set(ref,base+'/storage/v1'+s);
        });
        return;
      } catch(err) { console.error('Photo signing failed (try '+tried+', '+batch.length+' photos):',err.message); }
    }
  }));
  return rows.map(x=>({...x,imageRefs:x.images||[],images:(x.images||[]).map(r=>urls.get(r)||''),thumbs:(x.images||[]).slice(0,CARD_PHOTOS).map(r=>urls.get(r+'_t')||'')}));
}
function thumbBytes(data) {
  const match=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(data||'');
  const bytes=match && Buffer.from(match[1],'base64');
  return bytes && bytes.length<=400000 ? bytes : null;
}
const putPhoto=(path,bytes)=>supabase('/storage/v1/object/sonha-photos/'+path,{
  method:'POST',headers:{'Content-Type':'image/jpeg','Cache-Control':'max-age=31536000','x-upsert':'true'},body:bytes
},service);
// Bỏ loại Shophouse: dữ liệu cũ được xem như Nhà phố
const fixType=x=>x&&x.type==='Shophouse'?{...x,type:'Nhà phố'}:x;
// Rút toạ độ từ link Google Maps hoặc chuỗi "10.78, 106.70"
const MAP_HOSTS=/^(maps\.app\.goo\.gl|goo\.gl|maps\.google\.com|(www\.)?google\.com(\.vn)?)$/;
function findCoords(text) {
  let s=String(text||''); try { s=decodeURIComponent(s); } catch {}
  const N='(-?\\d{1,3}\\.\\d{3,})', pair=N+'[,\\s+]+'+N;
  for(const re of ['!3d'+N+'!4d'+N,'[?&](?:q|query|ll|destination)=(?:loc:)?'+pair,'/(?:search|place|dir)/'+pair,'@'+pair,'^\\s*'+pair+'\\s*$']) {
    const m=new RegExp(re).exec(s);
    if(m && Math.abs(m[1])<=90 && Math.abs(m[2])<=180) return {lat:Number(m[1]),lng:Number(m[2])};
  }
  return null;
}
// Link vị trí là ghim thật. Không có link thì giữ ghim đoán, miễn địa chỉ chưa đổi.
function withCoords(b,at) {
  const {guessLat,guessLng,guessFor,...rest}=b, lat=Number(guessLat), lng=Number(guessLng);
  if(!at && !String(b.mapLink||'').trim() && guessFor===b.address && lat && lng && Math.abs(lat)<=90 && Math.abs(lng)<=180)
    return {...rest,guessLat:lat,guessLng:lng,guessFor,lat,lng,approx:true};
  return {...rest,lat:at?.lat??null,lng:at?.lng??null,approx:false};
}
async function coordsFrom(link) {
  let url=String(link||'').trim();
  for(let hop=0;hop<5 && url;hop++) {
    const found=findCoords(url); if(found) return found;
    try {
      const u=new URL(url);
      if(u.protocol!=='https:' || !MAP_HOSTS.test(u.hostname)) return null;
      const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(6000)});
      const next=r.headers.get('location');
      url=next ? new URL(next,u).href : '';
    } catch { return null; }
  }
  return null;
}
function cleanListing(x) {
  const {imageRefs,thumbs,...rest}=x;
  return rest;
}
let customerTable;
async function customers(req,res,id,owner) {
  if(cloud) await (customerTable ||= db().query('create table if not exists sonha.customers(id uuid primary key, owner_id uuid not null, payload jsonb not null)').catch(e=>{customerTable=null;throw e;}));
  const all=cloud?null:localRead('customers.json',[]);
  if(req.method==='GET') return reply(res,200,cloud?(await db().query('select payload from sonha.customers where owner_id=$1',[owner])).rows.map(v=>v.payload):all);
  if(req.method==='DELETE' && id) {
    if(cloud) await db().query('delete from sonha.customers where id=$1 and owner_id=$2',[id,owner]);
    else localWrite('customers.json',all.filter(v=>v.id!==id));
    return reply(res,200,{ok:true});
  }
  if(!['POST','PUT'].includes(req.method)) return reply(res,405,{error:'Không hỗ trợ.'});
  const b=await body(req);
  if(!String(b.name||'').trim() && !String(b.phone||'').trim()) return reply(res,400,{error:'Cần ít nhất tên hoặc SĐT.'});
  const {keepDate,...data}=b;
  const v={...data,id:id||randomUUID(),updatedAt:((req.method==='POST'||keepDate)&&b.updatedAt)||new Date().toISOString()};
  v.createdAt=v.createdAt||v.updatedAt;
  if(cloud) await db().query('insert into sonha.customers(id,owner_id,payload) values($1,$2,$3) on conflict(id) do update set payload=excluded.payload where sonha.customers.owner_id=$2',[v.id,owner,v]);
  else localWrite('customers.json',[v,...all.filter(x=>x.id!==v.id)]);
  return reply(res,200,v);
}
// Xoá file ảnh không còn căn nào dùng. Lỗi ở đây không làm hỏng việc xoá/sửa sản phẩm.
async function removePhotos(refs) {
  try {
    const files=refs.filter(v=>photoRef.test(v)).flatMap(v=>[v.slice(3)+'.jpg',v.slice(3)+'_t.jpg']);
    if(!files.length) return;
    const found=await db().query("select name from storage.objects o where bucket_id='sonha-photos' and split_part(name,'/',2)=any($1) and not exists(select 1 from sonha.listings l where l.payload->'images' ? ('sb:'||regexp_replace(split_part(o.name,'/',2),'(_t)?\\.jpg$','')))",[files]);
    if(found.rows.length) await supabase('/storage/v1/object/sonha-photos',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:found.rows.map(v=>v.name)})},service);
  } catch(err) { console.error('remove photos',err); }
}
let queueTable;
async function fbQueue(req,res,id,owner) {
  if(cloud) await (queueTable ||= db().query("create table if not exists sonha.post_queue(id uuid primary key, owner_id uuid not null, status text not null default 'pending', payload jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())").catch(e=>{queueTable=null;throw e;}));
  const prune=()=>{ if(cloud) db().query("delete from sonha.post_queue where status in ('done','failed') and updated_at < now() - interval '7 days'").catch(()=>{}); };
  if(req.method==='GET') {
    prune();
    if(cloud) {
      const r=await db().query('select id,status,payload,created_at,updated_at from sonha.post_queue where owner_id=$1 order by (status=\'pending\') desc, case when status=\'pending\' then created_at end asc, updated_at desc limit 100',[owner]);
      return reply(res,200,r.rows);
    }
    const q=localRead('fb-queue.json',[]);
    return reply(res,200,[...q.filter(r=>r.status==='pending'),...q.filter(r=>r.status!=='pending').sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)))].slice(0,100));
  }
  if(req.method==='POST') {
    const b=await body(req);
    const items=(Array.isArray(b.items)?b.items:[b]).slice(0,50).filter(x=>x&&String(x.text||'').trim()&&String(x.groupUrl||'').trim());
    if(!items.length) return reply(res,400,{error:'Thiếu nội dung hoặc link nhóm.'});
    const created=[];
    for(const x of items) {
      const row={id:randomUUID(),owner_id:owner||'local',status:'pending',payload:{
        listingId:String(x.listingId||''),groupName:String(x.groupName||''),groupUrl:String(x.groupUrl||'').trim(),
        text:String(x.text||'').trim(),imageRefs:Array.isArray(x.imageRefs)?x.imageRefs.slice(0,10):[]
      },created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
      if(cloud) await db().query('insert into sonha.post_queue(id,owner_id,status,payload,created_at,updated_at) values($1,$2,$3,$4,$5,$6)',[row.id,owner,row.status,row.payload,row.created_at,row.updated_at]);
      created.push(row);
    }
    if(!cloud) localWrite('fb-queue.json',[...localRead('fb-queue.json',[]),...created]);
    return reply(res,201,{count:created.length,items:created});
  }
  if(req.method==='PUT' && id) {
    const b=await body(req), status=['pending','done','failed'].includes(b.status)?b.status:'done';
    const note=String(b.error||'').slice(0,300);
    if(cloud) {
      const r=await db().query("update sonha.post_queue set status=$2, payload=payload || jsonb_build_object('lastError',$3::text), updated_at=now() where id=$1 and owner_id=$4",[id,status,note,owner]);
      if(!r.rowCount) return reply(res,404,{error:'Không tìm thấy bài.'});
    } else {
      const all=localRead('fb-queue.json',[]).map(r=>r.id===id?{...r,status,updated_at:new Date().toISOString(),payload:{...r.payload,lastError:note}}:r);
      localWrite('fb-queue.json',all);
    }
    return reply(res,200,{ok:true});
  }
  if(req.method==='DELETE') {
    if(id) {
      if(cloud) await db().query('delete from sonha.post_queue where id=$1 and owner_id=$2',[id,owner]);
      else localWrite('fb-queue.json',localRead('fb-queue.json',[]).filter(r=>r.id!==id));
    } else {
      if(cloud) await db().query('delete from sonha.post_queue where owner_id=$1',[owner]);
      else localWrite('fb-queue.json',[]);
    }
    return reply(res,200,{ok:true});
  }
  return reply(res,405,{error:'Không hỗ trợ.'});
}
async function parseAi(req,res) {
  const key=process.env.GEMINI_API_KEY;
  if(!key) return reply(res,503,{error:'Chưa gắn GEMINI_API_KEY trên Vercel/máy chủ.'});
  const b=await body(req), raw=String(b.text||'').trim().slice(0,5000);
  if(!raw) return reply(res,400,{error:'Chưa có nội dung tin để phân tích.'});
  const prompt='Trích xuất thông tin bất động sản Việt Nam từ tin đăng sau thành JSON duy nhất (không markdown, không giải thích). '+
    'Các trường: type ("Nhà phố"|"Đất xây"|"Biệt thự"; đất trống là "Đất xây"), deal ("Bán"|"Thuê"), '+
    'area (số m2 đất/công nhận), actualArea (số m2 thực tế nếu có), '+
    'width (ngang m), length (dài m), structure (kết cấu nhà), address (chỉ lấy địa chỉ thực tế, KHÔNG lấy câu tiêu đề quảng cáo), '+
    'bedrooms (số), bathrooms (số), direction ("Bắc"|"Đông Bắc"|"Đông"|"Đông Nam"|"Nam"|"Tây Nam"|"Tây"|"Tây Bắc"|""), '+
    'view (chuỗi ngắn), furnishing ("Nội thất cơ bản"|"Full nội thất"|"Nhà trống"|""), '+
    'legal ("Sổ hồng"|"HĐMB"|"Khác"|""), price (số), priceUnit ("billion"|"million"|"usd"). '+
    'Trường nào không có thì để chuỗi rỗng "".\n\nTIN ĐĂNG:\n'+raw;
  const models=[...new Set([process.env.GEMINI_MODEL||'gemini-flash-lite-latest','gemini-flash-latest','gemini-3.8-flash'])];
  let lastStatus=502, lastMsg='';
  for(const model of models) {
    const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),10000);
    try {
      const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent?key='+encodeURIComponent(key),{
        method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,
        body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',temperature:0.1}})
      });
      if(r.ok) {
        const json=await r.json();
        const txt=json?.candidates?.[0]?.content?.parts?.[0]?.text||'{}';
        return reply(res,200,JSON.parse(txt.replace(/^```json\s*|\s*```$/g,'').trim()));
      }
      lastStatus=r.status;
      try { const ej=await r.json(); lastMsg=String(ej?.error?.message||'').slice(0,120); } catch {}
      if(![404,429,503].includes(r.status)) break;
    } catch(err) {
      lastMsg=err.name==='AbortError'?'Quá thời gian chờ (20s).':String(err.message||'').slice(0,100);
      break;
    } finally { clearTimeout(timer); }
  }
  return reply(res,502,{error:'AI không phản hồi ('+lastStatus+(lastMsg?': '+lastMsg:'')+').'});
}
async function handler(req,res) {
  const parsedUrl=new URL(req.url,'http://localhost');
  const pathname=parsedUrl.pathname;
  try {
    if(pathname==='/api/config' && req.method==='GET') return reply(res,200,{cloud,configured:!cloud||configured});
    if(cloud && !configured) return reply(res,503,{error:'Chưa cấu hình Supabase.'});
    if(pathname==='/api/session' && req.method==='POST' && cloud) {
      const b=await body(req);
      const refresh=b.action==='refresh';
      const payload=refresh ? {refresh_token:b.refresh_token} : {email:b.email,password:b.password};
      try {
        const r=await supabase('/auth/v1/token?grant_type='+(refresh?'refresh_token':'password'),{
          method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
        });
        const s=await r.json();
        return reply(res,200,{access_token:s.access_token,refresh_token:s.refresh_token});
      } catch { return reply(res,401,{error:'Không đăng nhập được.'}); }
    }
    if((pathname==='/api/recover'||pathname==='/api/password') && req.method==='POST' && cloud) {
      const b=await body(req), json={'Content-Type':'application/json'};
      try {
        if(pathname==='/api/recover') {
          const proto=String(req.headers['x-forwarded-proto']||'').split(',')[0].trim()||(/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host||'')?'http':'https');
          await supabase('/auth/v1/recover?redirect_to='+encodeURIComponent(proto+'://'+req.headers.host),{method:'POST',headers:json,body:JSON.stringify({email:b.email})});
        } else {
          const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
          if(String(b.password||'').length<8) return reply(res,400,{error:'Mật khẩu mới cần ít nhất 8 ký tự.'});
          const me=await (await supabase('/auth/v1/user',{},undefined,token)).json();
          // Đổi mật khẩu thường thì phải đúng mật khẩu cũ; đổi qua link email thì không
          if(!b.recovery) await supabase('/auth/v1/token?grant_type=password',{method:'POST',headers:json,body:JSON.stringify({email:me.email,password:b.old})});
          await supabase('/auth/v1/user',{method:'PUT',headers:json,body:JSON.stringify({password:b.password})},undefined,token);
        }
        return reply(res,200,{ok:true});
      } catch(err) { console.error(pathname,err.message); return reply(res,400,{error:pathname==='/api/recover'?'Chưa gửi được email. Kiểm tra cấu hình gửi mail.':'Không đổi được. Kiểm tra mật khẩu cũ.'}); }
    }
    const user=cloud ? await userFor(req) : null;
    if(cloud && !user) return reply(res,401,{error:'Vui lòng đăng nhập.'});
    const owner=user?.id;
    // Tải ảnh từ máy chủ ảnh công ty (trình duyệt bị CORS chặn). Chỉ nhận đúng một tên miền.
    if(pathname==='/api/company-image' && req.method==='POST') {
      let u; try { u=new URL((await body(req)).url); } catch {}
      if(!u || u.protocol!=='https:' || u.hostname!=='static.batdongsanhanhphuc.vn' || u.port) return reply(res,400,{error:'Link ảnh không hợp lệ.'});
      const r=await fetch(u,{redirect:'error',headers:{Referer:'https://tqt.batdongsanhanhphuc.vn/'},signal:AbortSignal.timeout(8000)});
      const type=(r.headers.get('content-type')||'').split(';')[0];
      if(!r.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return reply(res,502,{error:'Máy chủ công ty không trả ảnh.'});
      const bytes=Buffer.from(await r.arrayBuffer());
      if(bytes.length>3000000) return reply(res,413,{error:'Ảnh quá lớn.'});
      return reply(res,200,{data:'data:'+type+';base64,'+bytes.toString('base64')});
    }
    if(pathname==='/api/photos' && req.method==='POST' && cloud) {
      const b=await body(req), match=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(b.data||'');
      if(!match) return reply(res,400,{error:'Ảnh không hợp lệ.'});
      const bytes=Buffer.from(match[1],'base64');
      if(bytes.length>3000000) return reply(res,413,{error:'Ảnh quá lớn.'});
      const ref='sb:'+randomUUID(), path=photoPath(ref,owner);
      await putPhoto(path,bytes);
      const small=thumbBytes(b.thumb);
      // Thiếu ảnh nhỏ thì thẻ dùng ảnh gốc, không làm hỏng việc lưu
      if(small) await putPhoto(path.replace('.jpg','_t.jpg'),small).catch(e=>console.error('thumb',e.message));
      return reply(res,201,{ref});
    }
    if(pathname==='/api/thumbs' && req.method==='POST' && cloud) {
      const b=await body(req), small=thumbBytes(b.data);
      if(!small || !photoRef.test(String(b.ref))) return reply(res,400,{error:'Ảnh không hợp lệ.'});
      const r=await db().query("select name from storage.objects where bucket_id='sonha-photos' and split_part(name,'/',2)=any($1)",[[b.ref.slice(3)+'.jpg']]);
      if(!r.rows.length) return reply(res,404,{error:'Không thấy ảnh gốc.'});
      await putPhoto(r.rows[0].name.replace('.jpg','_t.jpg'),small);
      return reply(res,201,{ok:true});
    }
    if(pathname==='/api/settings') {
      if(req.method==='GET') {
        if(!cloud) return reply(res,200,localRead('settings.json',{contact:'',groups:[]}));
        const r=await db().query('select payload from sonha.settings where owner_id=$1',[owner]);
        return reply(res,200,r.rows[0]?.payload || {contact:'',groups:[]});
      }
      if(req.method==='PUT') {
        const b=await body(req), value={contact:String(b.contact||''),groups:Array.isArray(b.groups)?b.groups:[]};
        if(cloud) await db().query('insert into sonha.settings(owner_id,payload) values($1,$2) on conflict(owner_id) do update set payload=excluded.payload',[owner,value]);
        else localWrite('settings.json',value);
        return reply(res,200,value);
      }
    }
    if(pathname==='/api/usage' && req.method==='GET' && cloud) {
      const r=await db().query("select (count(*) filter (where right(name,6)<>'_t.jpg'))::int as count, coalesce(sum((metadata->>'size')::bigint),0)::float8 as bytes from storage.objects where bucket_id='sonha-photos'");
      return reply(res,200,r.rows[0]);
    }
    if(pathname==='/api/cleanup' && req.method==='POST' && cloud) {
      const {remove}=await body(req);
      // Ảnh cũ hơn 1 giờ (tránh ảnh đang nhập dở) và không căn nào nhắc tới
      const names=(await db().query("select name from storage.objects o where bucket_id='sonha-photos' and created_at < now() - interval '1 hour' and not exists(select 1 from sonha.listings l where position(regexp_replace(split_part(o.name,'/',2),'(_t)?\\.jpg$','') in l.payload::text) > 0)")).rows.map(v=>v.name);
      if(remove) for(let i=0;i<names.length;i+=100) await supabase('/storage/v1/object/sonha-photos',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:names.slice(i,i+100)})},service);
      return reply(res,200,{count:names.length});
    }
    if(pathname==='/api/parse-ai' && req.method==='POST') return parseAi(req,res);
    const qm=/^\/api\/fb-queue(?:\/([0-9a-f-]{36}))?$/i.exec(pathname);
    if(qm) return fbQueue(req,res,qm[1],owner);
        const k=/^\/api\/customers(?:\/([0-9a-f-]{36}))?$/i.exec(pathname);
    if(k) return customers(req,res,k[1],owner);
    const m=/^\/api\/listings(?:\/([0-9a-f-]{36}))?$/i.exec(pathname);
    if(!m) return reply(res,404,{error:'Không tìm thấy.'});
    const id=m[1];
    if(req.method==='GET' && !id) {
      const offset=Math.max(0,Math.floor(Number(parsedUrl.searchParams.get('offset'))||0));
      if(!cloud) return reply(res,200,localRead('listings.json',[]).slice(offset,offset+200));
      const t0=Date.now();
      const r=await db().query('select payload from sonha.listings order by created_at desc, id limit 200 offset $1',[offset]);
      const t1=Date.now();
      const rows=await hydrate(r.rows.map(v=>fixType(v.payload)));
      // Xem ở F12 → Network → bấm request → tab Timing
      res.setHeader?.('Server-Timing','db;dur='+(t1-t0)+', photos;dur='+(Date.now()-t1));
      return reply(res,200,rows);
    }
    if(!['POST','PUT','DELETE'].includes(req.method) || (req.method==='POST' ? !!id : !id))
      return reply(res,405,{error:'Không hỗ trợ.'});
    let b=req.method==='DELETE' ? null : fixType(cleanListing(await body(req)));
    if(b && !valid(b)) return reply(res,400,{error:'Kiểm tra thông tin sản phẩm.'});
    if(cloud && b) {
      if(!Array.isArray(b.images) || b.images.some(r=>!photoRef.test(r))) return reply(res,400,{error:'Ảnh chưa được tải lên.'});
    }
    let noCoords=false;
    if(b) {
      const at=await coordsFrom(b.mapLink);
      b=withCoords(b,at);
      noCoords=Boolean(String(b.mapLink||'').trim()) && !at;
    }
    if(req.method==='POST') {
      b={...b,id:randomUUID(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
      if(cloud) await db().query('insert into sonha.listings(id,owner_id,payload,created_at) values($1,$2,$3,$4)',[b.id,owner,b,b.createdAt]);
      else { const all=localRead('listings.json',[]);all.unshift(b);localWrite('listings.json',all); }
      return reply(res,201,{id:b.id,noCoords});
    }
    if(cloud) {
      const old=(await db().query('select payload from sonha.listings where id=$1',[id])).rows[0]?.payload;
      const r=req.method==='DELETE'
        ? await db().query('delete from sonha.listings where id=$1',[id])
        : await db().query("update sonha.listings set payload=$2::jsonb || jsonb_build_object('id',id,'createdAt',created_at) where id=$1",[id,JSON.stringify({...b,updatedAt:new Date().toISOString()})]);
      if(!r.rowCount) return reply(res,404,{error:'Không tìm thấy sản phẩm.'});
      await removePhotos((old?.images||[]).filter(v=>!(b?.images||[]).includes(v)));
    } else {
      const all=localRead('listings.json',[]), i=all.findIndex(x=>x.id===id);
      if(i<0) return reply(res,404,{error:'Không tìm thấy sản phẩm.'});
      if(req.method==='DELETE') all.splice(i,1); else all[i]={...all[i],...b,updatedAt:new Date().toISOString(),id,createdAt:all[i].createdAt};
      localWrite('listings.json',all);
    }
    return reply(res,200,{ok:true,noCoords});
   } catch(err) {
    console.error('API error', req.method, pathname, err);
    const code=String(err.code || err.cause?.code || (/^Supabase \d+$/.test(err.message) ? err.message : err.name));
    if(!res.headersSent) return reply(res,500,{error:'Không xử lý được dữ liệu (mã lỗi: '+code+').'});
  }
}
module.exports={handler,findCoords,withCoords};
