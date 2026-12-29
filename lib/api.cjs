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
async function leads(req,res) {
  if(cloud) await (leadTable ||= db().query('create table if not exists sonha.leads(key text primary key, payload jsonb not null)').catch(e=>{leadTable=null;throw e;}));
  let all=cloud?null:localRead('data-tho.json',[]);
  if(req.method==='GET') return reply(res,200,cloud?(await db().query('select payload from sonha.leads')).rows.map(v=>v.payload):all);
  if(req.method==='DELETE') { if(cloud) await db().query('delete from sonha.leads'); else localWrite('data-tho.json',[]); return reply(res,200,{ok:true}); }
  if(req.method!=='POST') return reply(res,405,{error:'Không hỗ trợ.'});
  const rows=((await body(req)).rows||[]).slice(0,5000).map(r=>({name:String(r.name||''),phone:String(r.phone||''),code:String(r.code||''),price:String(r.price||'')}));
  // Trùng SĐT + mã căn thì lấy dòng mới
  const map=new Map(rows.map(r=>[r.phone+'|'+r.code,r]));
  if(cloud) { if(map.size) await db().query('insert into sonha.leads(key,payload) select * from unnest($1::text[],$2::jsonb[]) on conflict(key) do update set payload=excluded.payload',[[...map.keys()],[...map.values()].map(v=>JSON.stringify(v))]); }
  else localWrite('data-tho.json',[...new Map([...all.map(r=>[r.phone+'|'+r.code,r]),...map]).values()]);
  return reply(res,200,{count:map.size});
}
async function handler(req,res) {
  const pathname=new URL(req.url,'http://localhost').pathname;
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
    if(pathname==='/api/data') return leads(req,res);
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
