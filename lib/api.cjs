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
const validType=['Nhà phố','Chung cư','Đất xây','Shophouse','Biệt thự'];
function valid(x) {
  return x && validType.includes(x.type) && ['Bán','Thuê'].includes(x.deal) && Number(x.price)>0
    && (x.type!=='Chung cư' || (x.bedrooms!=='' && x.bedrooms!=null && x.bathrooms!=='' && x.bathrooms!=null))
    && (!['Nhà phố','Biệt thự','Shophouse'].includes(x.type) || String(x.structure||'').trim());
}
const photoRef=/^sb:([0-9a-f-]{36})$/i;
function photoPath(ref,owner) {
  const match=photoRef.exec(String(ref));
  if(!match) throw Error('invalid photo');
  return owner+'/'+match[1]+'.jpg';
}
async function hydrate(rows) {
  const refs=[...new Set(rows.flatMap(x=>x.images||[]).filter(x=>photoRef.test(x)))];
  if(!refs.length) return rows;
  const found=await db().query("select name from storage.objects where bucket_id='sonha-photos' and split_part(name,'/',2)=any($1)",[refs.map(r=>r.slice(3)+'.jpg')]);
  const byFile=new Map(found.rows.map(v=>[v.name.split('/')[1],v.name]));
  const paths=refs.map(r=>byFile.get(r.slice(3)+'.jpg')||r.slice(3)+'.jpg');
  const r=await supabase('/storage/v1/object/sign/sonha-photos',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({paths,expiresIn:86400})
  },service);
  const signed=await r.json(), urls=new Map();
  refs.forEach((ref,i)=>{
    const s=signed[i]?.signedURL || signed[i]?.signedUrl;
    if(s) urls.set(ref,base+'/storage/v1'+s);
  });
  return rows.map(x=>({...x,imageRefs:x.images||[],images:(x.images||[]).map(r=>urls.get(r)||'')}));
}
function cleanListing(x) {
  const {imageRefs,...rest}=x;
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
    const files=refs.filter(v=>photoRef.test(v)).map(v=>v.slice(3)+'.jpg');
    if(!files.length) return;
    const found=await db().query("select name from storage.objects o where bucket_id='sonha-photos' and split_part(name,'/',2)=any($1) and not exists(select 1 from sonha.listings l where l.payload->'images' ? ('sb:'||replace(split_part(o.name,'/',2),'.jpg','')))",[files]);
    if(found.rows.length) await supabase('/storage/v1/object/sonha-photos',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:found.rows.map(v=>v.name)})},service);
  } catch(err) { console.error('remove photos',err); }
}
let leadTable;
async function leads(req,res,query) {
  if(cloud) await (leadTable ||= db().query('create table if not exists sonha.leads(key text primary key, payload jsonb not null)').catch(e=>{leadTable=null;throw e;}));
  let all=cloud?null:localRead('data-tho.json',[]);
  const keyOf=r=>(r.project?r.project+'|':'')+r.phone+'|'+r.code;
  if(req.method==='GET') {
    const rows=cloud?(await db().query('select key,payload from sonha.leads')).rows.map(v=>({...v.payload,key:v.key})):all.map(v=>({...v,key:keyOf(v)}));
    return reply(res,200,rows);
  }
  if(req.method==='DELETE') {
    const singleKey=String(query?.get('key')||'');
    const project=String(query?.get('project')||'').trim();
    if(cloud) {
      if(singleKey) await db().query('delete from sonha.leads where key=$1',[singleKey]);
      else if(project) await db().query("delete from sonha.leads where coalesce(payload->>'project','')=$1",[project]);
      else await db().query('delete from sonha.leads');
    } else {
      if(singleKey) localWrite('data-tho.json',all.filter(r=>keyOf(r)!==singleKey));
      else localWrite('data-tho.json',project?all.filter(r=>String(r.project||'')!==project):[]);
    }
    return reply(res,200,{ok:true});
  }
  if(req.method==='PUT') {
    const b=await body(req), oldKey=String(b.oldKey||'');
    if(!oldKey) return reply(res,400,{error:'Thiếu mã dòng cần sửa.'});
    const next={
      name:String(b.name||'').trim(),
      phone:String(b.phone||'').trim(),
      code:String(b.code||'').trim().toUpperCase(),
      price:String(b.price||'').trim(),
      project:String(b.project||'').trim(),
      tower:String(b.tower||'').trim()
    };
    const newKey=keyOf(next);
    if(cloud) {
      if(newKey!==oldKey) await db().query('delete from sonha.leads where key=$1',[oldKey]);
      await db().query('insert into sonha.leads(key,payload) values($1,$2) on conflict(key) do update set payload=excluded.payload',[newKey,next]);
    } else {
      const filtered=all.filter(r=>keyOf(r)!==oldKey&&keyOf(r)!==newKey);
      filtered.unshift(next);
      localWrite('data-tho.json',filtered);
    }
    return reply(res,200,{...next,key:newKey});
  }
  if(req.method!=='POST') return reply(res,405,{error:'Không hỗ trợ.'});
  const b=await body(req);
  const project=String(b.project||'').trim(), tower=String(b.tower||'').trim();
  const mode=b.mode==='prices'?'prices':'import';
  const rows=(b.rows||[]).slice(0,5000).map(r=>({
    name:String(r.name||'').trim(),
    phone:String(r.phone||'').trim(),
    code:String(r.code||'').trim().toUpperCase(),
    price:String(r.price||'').trim(),
    project:String(r.project||project||'').trim(),
    tower:String(r.tower||tower||'').trim()
  }));
  if(mode==='prices') {
    const priceByCode=new Map(rows.filter(r=>r.code&&r.price).map(r=>[(r.project||'')+'|'+r.code,r.price]));
    let updated=0;
    if(cloud) {
      for(const [k,price] of priceByCode) {
        const sep=k.indexOf('|'), p=k.slice(0,sep), code=k.slice(sep+1);
        const r=await db().query(
          "update sonha.leads set payload=jsonb_set(payload,'{price}',to_jsonb($1::text)) where upper(coalesce(payload->>'code',''))=$2 and ($3='' or coalesce(payload->>'project','')=$3)",
          [price,code,p]
        );
        updated+=r.rowCount||0;
      }
    } else {
      const next=all.map(r=>{
        const code=String(r.code||'').toUpperCase(), p=String(r.project||'');
        const hit=priceByCode.get(p+'|'+code)||priceByCode.get('|'+code);
        if(hit){updated++;return {...r,price:hit};}
        return r;
      });
      localWrite('data-tho.json',next);
    }
    return reply(res,200,{updated,codes:priceByCode.size});
  }
  // Trùng dự án + SĐT + mã căn thì lấy dòng mới (giữ lại giá cũ nếu file mới không có cột giá)
  const map=new Map(rows.map(r=>[keyOf(r),r]));
  if(cloud) {
    if(map.size) await db().query(
      "insert into sonha.leads(key,payload) select * from unnest($1::text[],$2::jsonb[]) on conflict(key) do update set payload=excluded.payload || case when coalesce(excluded.payload->>'price','')='' and coalesce(sonha.leads.payload->>'price','')<>'' then jsonb_build_object('price',sonha.leads.payload->>'price') else '{}'::jsonb end",
      [[...map.keys()],[...map.values()].map(v=>JSON.stringify(v))]
    );
  } else {
    const merged=new Map(all.map(r=>[keyOf(r),r]));
    for(const [k,v] of map) {
      const old=merged.get(k);
      merged.set(k,{...v,price:v.price||old?.price||''});
    }
    localWrite('data-tho.json',[...merged.values()]);
  }
  return reply(res,200,{count:map.size});
}
let queueTable;
async function fbQueue(req,res,id,owner) {
  if(cloud) await (queueTable ||= db().query("create table if not exists sonha.post_queue(id uuid primary key, owner_id uuid not null, status text not null default 'pending', payload jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())").catch(e=>{queueTable=null;throw e;}));
  const prune=()=>{ if(cloud) db().query("delete from sonha.post_queue where status in ('done','failed') and updated_at < now() - interval '7 days'").catch(()=>{}); };
  if(req.method==='GET') {
    prune();
    if(cloud) {
      const r=await db().query('select id,status,payload,created_at,updated_at from sonha.post_queue where owner_id=$1 order by created_at asc limit 100',[owner]);
      return reply(res,200,r.rows);
    }
    return reply(res,200,localRead('fb-queue.json',[]));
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
    'Các trường: type ("Chung cư"|"Nhà phố"|"Đất xây"|"Shophouse"|"Biệt thự"), deal ("Bán"|"Thuê"), '+
    'project (tên dự án nếu chung cư), tower (tên tháp/phân khu nếu có), code (mã căn nếu có), '+
    'aptArea (số m2 nếu chung cư), area (số m2 đất/công nhận nếu nhà/đất), actualArea (số m2 thực tế nếu có), '+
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
    if(pathname==='/api/photos' && req.method==='POST' && cloud) {
      const b=await body(req), match=/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(b.data||'');
      if(!match) return reply(res,400,{error:'Ảnh không hợp lệ.'});
      const bytes=Buffer.from(match[1],'base64');
      if(bytes.length>3000000) return reply(res,413,{error:'Ảnh quá lớn.'});
      const ref='sb:'+randomUUID();
      await supabase('/storage/v1/object/sonha-photos/'+photoPath(ref,owner),{
        method:'POST',headers:{'Content-Type':'image/jpeg'},body:bytes
      },service);
      return reply(res,201,{ref});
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
    if(pathname==='/api/cleanup' && req.method==='POST' && cloud) {
      const {remove}=await body(req);
      // Ảnh cũ hơn 1 giờ (tránh ảnh đang nhập dở) và không căn nào nhắc tới
      const names=(await db().query("select name from storage.objects o where bucket_id='sonha-photos' and created_at < now() - interval '1 hour' and not exists(select 1 from sonha.listings l where position(replace(split_part(o.name,'/',2),'.jpg','') in l.payload::text) > 0)")).rows.map(v=>v.name);
      if(remove) for(let i=0;i<names.length;i+=100) await supabase('/storage/v1/object/sonha-photos',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefixes:names.slice(i,i+100)})},service);
      return reply(res,200,{count:names.length});
    }
    if(pathname==='/api/parse-ai' && req.method==='POST') return parseAi(req,res);
    const qm=/^\/api\/fb-queue(?:\/([0-9a-f-]{36}))?$/i.exec(pathname);
    if(qm) return fbQueue(req,res,qm[1],owner);
    if(pathname==='/api/data') return leads(req,res,parsedUrl.searchParams);
    const k=/^\/api\/customers(?:\/([0-9a-f-]{36}))?$/i.exec(pathname);
    if(k) return customers(req,res,k[1],owner);
    const m=/^\/api\/listings(?:\/([0-9a-f-]{36}))?$/i.exec(pathname);
    if(!m) return reply(res,404,{error:'Không tìm thấy.'});
    const id=m[1];
    if(req.method==='GET' && !id) {
      if(!cloud) return reply(res,200,localRead('listings.json',[]));
      const r=await db().query('select payload from sonha.listings order by created_at desc');
      return reply(res,200,await hydrate(r.rows.map(v=>v.payload)));
    }
    if(!['POST','PUT','DELETE'].includes(req.method) || (req.method==='POST' ? !!id : !id))
      return reply(res,405,{error:'Không hỗ trợ.'});
    let b=req.method==='DELETE' ? null : cleanListing(await body(req));
    if(b && !valid(b)) return reply(res,400,{error:'Kiểm tra thông tin sản phẩm.'});
    if(cloud && b) {
      if(!Array.isArray(b.images) || b.images.some(r=>!photoRef.test(r))) return reply(res,400,{error:'Ảnh chưa được tải lên.'});
    }
    if(req.method==='POST') {
      b={...b,id:randomUUID(),createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),demo:false};
      if(cloud) await db().query('insert into sonha.listings(id,owner_id,payload,created_at) values($1,$2,$3,$4)',[b.id,owner,b,b.createdAt]);
      else { const all=localRead('listings.json',[]);all.unshift(b);localWrite('listings.json',all); }
      return reply(res,201,{id:b.id});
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
    return reply(res,200,{ok:true});
   } catch(err) {
    console.error('API error', req.method, pathname, err);
    const code=String(err.code || err.cause?.code || (/^Supabase \d+$/.test(err.message) ? err.message : err.name));
    if(!res.headersSent) return reply(res,500,{error:'Không xử lý được dữ liệu (mã lỗi: '+code+').'});
  }
}
module.exports={handler};
