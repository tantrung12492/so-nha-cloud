const fs=require('node:fs');
const path=require('node:path');
const base=(process.env.SONHA_IMPORT_URL||'').replace(/\/$/,'');
async function run() {
  if(!base || !process.env.SONHA_IMPORT_EMAIL || !process.env.SONHA_IMPORT_PASSWORD)
    throw Error('Thiếu SONHA_IMPORT_URL, SONHA_IMPORT_EMAIL hoặc SONHA_IMPORT_PASSWORD trong .env.');
  async function call(route,method,body,token) {
    const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    const result=await r.json();if(!r.ok) throw Error(result.error||'Yêu cầu thất bại.');return result;
  }
  const config=await (await fetch(base+'/api/config')).json();
  if(!config.cloud || !config.configured) throw Error('Đích phải là bản cloud đã cấu hình.');
  const session=await call('/api/session','POST',{email:process.env.SONHA_IMPORT_EMAIL,password:process.env.SONHA_IMPORT_PASSWORD});
  const file=process.env.SONHA_IMPORT_FILE || path.join(__dirname,'..','data','listings.json');
  const rows=JSON.parse(fs.readFileSync(file,'utf8'));
  for(const row of rows) {
    const images=[];
    for(const data of row.images||[]) {
      const photo=await call('/api/photos','POST',{data},session.access_token);images.push(photo.ref);
    }
    const {id,createdAt,...rest}=row;
    await call('/api/listings','POST',{...rest,images},session.access_token);
    console.log('Đã nhập',row.title||id);
  }
  const settingsFile=path.join(path.dirname(file),'settings.json');
  if(fs.existsSync(settingsFile)) await call('/api/settings','PUT',JSON.parse(fs.readFileSync(settingsFile,'utf8')),session.access_token);
  console.log('Hoàn tất. Dữ liệu gốc vẫn được giữ nguyên.');
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
