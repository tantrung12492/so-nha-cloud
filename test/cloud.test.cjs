const test=require('node:test');
const assert=require('node:assert/strict');
process.env.SONHA_MODE='cloud';
process.env.SUPABASE_URL='https://example.test';
process.env.SUPABASE_ANON_KEY='example';
process.env.SUPABASE_SERVICE_ROLE_KEY='example';
process.env.DATABASE_URL='postgres://example';
let saved,settings;
require('pg').Pool=class {
  async query(sql,args) {
    if(sql.startsWith('insert into sonha.listings')) {saved=args[2];return {rowCount:1};}
    if(sql.startsWith('select payload from sonha.listings')) return {rows:saved?[{payload:saved}]:[]};
    if(sql.startsWith('insert into sonha.settings')) {settings=args[1];return {rowCount:1};}
    if(sql.startsWith('select payload from sonha.settings')) return {rows:settings?[{payload:settings}]:[]};
    if(sql.startsWith('select name from storage.objects')) return {rows:args[0].map(f=>({name:'11111111-1111-1111-1111-111111111111/'+f}))};
    throw Error('Unexpected query');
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
