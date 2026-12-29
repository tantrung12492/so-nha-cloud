const test=require('node:test');
const assert=require('node:assert/strict');
process.env.SONHA_MODE='cloud';
process.env.SUPABASE_URL='https://example.test';
process.env.SUPABASE_ANON_KEY='example';
process.env.SUPABASE_SERVICE_ROLE_KEY='example';
process.env.DATABASE_URL='postgres://example';
let saved,settings,leadsMap=new Map(),queueMap=new Map();
require('pg').Pool=class {
  async query(sql,args) {
    if(sql.startsWith('insert into sonha.listings')) {saved=args[2];return {rowCount:1};}
    if(sql.startsWith('select payload from sonha.listings')) return {rows:saved?[{payload:saved}]:[]};
    if(sql.startsWith('insert into sonha.settings')) {settings=args[1];return {rowCount:1};}
    if(sql.startsWith('select payload from sonha.settings')) return {rows:settings?[{payload:settings}]:[]};
    if(sql.startsWith('create table if not exists sonha.leads')) return {rowCount:0};
    if(sql.startsWith('select key,payload from sonha.leads')) return {rows:[...leadsMap.entries()].map(([key,payload])=>({key,payload}))};
    if(sql.startsWith('insert into sonha.leads')) {
      args[0].forEach((k,i)=>{
        const next=JSON.parse(args[1][i]), old=leadsMap.get(k);
        leadsMap.set(k,{...next,price:next.price||old?.price||''});
      });
      return {rowCount:args[0].length};
    }
    if(sql.startsWith('update sonha.leads')) {
      let count=0;
      for(const [k,v] of leadsMap) {
        if(String(v.code||'').toUpperCase()===args[1] && (!args[2]||v.project===args[2])) {
          leadsMap.set(k,{...v,price:args[0]});count++;
        }
      }
      return {rowCount:count};
    }
    if(sql.startsWith('delete from sonha.leads where key=')) {leadsMap.delete(args[0]);return {rowCount:1};}
    if(sql.startsWith('insert into sonha.leads(key,payload) values')) {leadsMap.set(args[0],args[1]);return {rowCount:1};}
    if(sql.startsWith('delete from sonha.leads')) {
      if(args?.[0]) { for(const [k,v] of leadsMap) if((v.project||'')===args[0]) leadsMap.delete(k); }
      else leadsMap.clear();
      return {rowCount:1};
    }
    if(sql.startsWith('create table if not exists sonha.post_queue')) return {rowCount:0};
    if(sql.startsWith('delete from sonha.post_queue where status in')) return {rowCount:0};
    if(sql.startsWith('insert into sonha.post_queue')) {
      queueMap.set(args[0],{id:args[0],owner_id:args[1],status:args[2],payload:args[3],created_at:args[4],updated_at:args[5]});
      return {rowCount:1};
    }
    if(sql.startsWith('select id,status,payload')) return {rows:[...queueMap.values()]};
    if(sql.startsWith('update sonha.post_queue')) {
      const row=queueMap.get(args[0]);
      if(!row) return {rowCount:0};
      row.status=args[1];row.payload.lastError=args[2];return {rowCount:1};
    }
    if(sql.startsWith('delete from sonha.post_queue where id=')) {queueMap.delete(args[0]);return {rowCount:1};}
    if(sql.startsWith('select name from storage.objects')) return {rows:args[0].map(f=>({name:'11111111-1111-1111-1111-111111111111/'+f}))};
    throw Error('Unexpected query: '+sql);
  }
};
global.fetch=async (url,opts={})=>{
  if(url.includes('/auth/v1/user')) return Response.json({id:'11111111-1111-1111-1111-111111111111'});
  if(url.includes('/auth/v1/token')) return Response.json({access_token:'a.b.c',refresh_token:'refresh'});
  if(url.includes('/object/sign/')) {
    const {paths}=JSON.parse(opts.body);
    return Response.json(paths.map(p=>({signedURL:'/object/sign/sonha-photos/'+p+'?token=sample'})));
  }
  if(url.includes('/object/sonha-photos/')) return Response.json({Key:'sample'});
  throw Error('Unexpected request');
};
const {handler}=require('../lib/api.cjs');
async function request(url,method='GET',body,authorized=true) {
  let status,result;
  const res={writeHead(s){status=s;this.headersSent=true;},end(s){result=JSON.parse(s);}};
  await handler({url,method,body,headers:authorized?{authorization:'Bearer a.b.c'}:{}},res);
  return {status,result};
}
test('cloud session, photos and listing round trip',async()=>{
  assert.equal((await request('/api/listings','GET',undefined,false)).status,401);
  assert.equal((await request('/api/session','POST',{email:'test@example.test',password:'test'},false)).status,200);
  const photo=await request('/api/photos','POST',{data:'data:image/jpeg;base64,YWJj'});
  assert.equal(photo.status,201);
  const listing=await request('/api/listings','POST',{type:'Đất xây',deal:'Bán',price:1,images:[photo.result.ref]});
  assert.equal(listing.status,201);
  const rows=await request('/api/listings');
  assert.equal(rows.result[0].imageRefs[0],photo.result.ref);
  assert.match(rows.result[0].images[0],/^https:\/\/example\.test\/storage\/v1\/object\/sign\//);
  await request('/api/settings','PUT',{contact:'test',groups:[]});
  assert.equal((await request('/api/settings')).result.contact,'test');
});
test('data import, price overwrite, and project delete',async()=>{
  const imp=await request('/api/data','POST',{project:'Empire City',rows:[{name:'A',phone:'0901234567',code:'T1.01.01',price:'10 tỷ'}]});
  assert.equal(imp.status,200);
  assert.equal(imp.result.count,1);
  const priceUp=await request('/api/data','POST',{mode:'prices',project:'Empire City',rows:[{code:'T1.01.01',price:'12 tỷ'}]});
  assert.equal(priceUp.result.updated,1);
  const rows=(await request('/api/data')).result;
  assert.equal(rows[0].price,'12 tỷ');
  assert.equal(rows[0].name,'A');
  await request('/api/data?project=Empire%20City','DELETE');
  assert.equal((await request('/api/data')).result.length,0);
});
test('parse-ai graceful fallback and fb-queue lifecycle',async()=>{
  delete process.env.GEMINI_API_KEY;
  assert.equal((await request('/api/parse-ai','POST',{text:'Bán nhà'})).status,503);
  const created=await request('/api/fb-queue','POST',{groupName:'Test',groupUrl:'https://facebook.com/groups/1',text:'Bán căn A'});
  assert.equal(created.status,201);
  const id=created.result.items[0].id;
  assert.equal((await request('/api/fb-queue')).result.length,1);
  assert.equal((await request('/api/fb-queue/'+id,'PUT',{status:'done'})).status,200);
  assert.equal((await request('/api/fb-queue')).result[0].status,'done');
  assert.equal((await request('/api/fb-queue/'+id,'DELETE')).status,200);
  assert.equal((await request('/api/fb-queue')).result.length,0);
});
