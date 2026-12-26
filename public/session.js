(() => {
  const nativeFetch=window.fetch.bind(window);
  const refs=new Map();
  let session=null, cloud=false;
    function saved() {
    try { return JSON.parse(localStorage.getItem('sonha-session')||'null'); } catch { return null; }
  }
  session=saved();
  function remember(s) {
    session=s;
    try {
      if(s) localStorage.setItem('sonha-session',JSON.stringify(s));
      else localStorage.removeItem('sonha-session');
    } catch {}
  }
  async function refresh() {
    const latest=saved();
    if(latest && latest.access_token!==session?.access_token) { session=latest; return true; }
    if(!session?.refresh_token) return false;
    const r=await nativeFetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'refresh',refresh_token:session.refresh_token})});
    if(!r.ok) { remember(null); return false; }
    remember(await r.json());return true;
  }
  window.fetch=async (input,init={}) => {
    const url=typeof input==='string' ? input : '';
    if(!cloud || !url.startsWith('/api/')) return nativeFetch(input,init);
    let options={...init};
    const method=(options.method||'GET').toUpperCase();
    if(/^\/api\/listings(?:\/[0-9a-f-]+)?$/i.test(url) && ['POST','PUT'].includes(method) && options.body) {
      const data=JSON.parse(options.body);
      if(Array.isArray(data.images)) {
        const images=[];
        for(const image of data.images) {
          if(refs.has(image)) images.push(refs.get(image));
          else if(/^data:image\/jpeg;base64,/.test(image)) {
            const r=await window.fetch('/api/photos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:image})});
            const result=await r.json();
            if(!r.ok) throw Error(result.error||'Không tải được ảnh.');
            refs.set(image,result.ref);images.push(result.ref);
          } else throw Error('Ảnh chưa được tải lên. Hãy mở lại sản phẩm.');
        }
        data.images=images;delete data.imageRefs;options.body=JSON.stringify(data);
      }
    }
    const send=() => {
      const headers=new Headers(options.headers||{});
      if(session?.access_token) headers.set('Authorization','Bearer '+session.access_token);
      return nativeFetch(input,{...options,headers});
    };
    let response=await send();
    if(response.status===401) {
      if(await refresh()) response=await send();
      if(response.status===401 && !document.querySelector('#login-panel')) panel('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    if(response.ok && url==='/api/listings' && method==='GET') {
      const rows=await response.clone().json();
      for(const row of rows) (row.images||[]).forEach((url,i)=>{if(url) refs.set(url,row.imageRefs?.[i]);});
    }
    return response;
  };
    function loadApp() {
    document.querySelector('#login-panel')?.remove();
    // Nút Thêm sản phẩm luôn nổi ở góc dưới phải
    const add=document.querySelector('#add');
    add.style.cssText='position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom, 0px));z-index:8;box-shadow:0 6px 18px #0004';
      if(matchMedia('(max-width:700px)').matches) {
      add.textContent='＋';add.setAttribute('aria-label','Thêm sản phẩm');
      add.style.cssText+=';width:52px;height:52px;border-radius:50%;padding:0;font-size:28px;line-height:1';
    }
    const home=document.querySelector('#inventory-page');
    home.style.paddingBottom='90px';home.append(add);
    document.querySelector('#toast').style.bottom='84px';
    const script=document.createElement('script');script.src='/app.js';document.body.append(script);
    if(cloud) {
      let name='';
      try { name=String(JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).email||'').split('@')[0]; } catch {}
      const bar=document.createElement('div');
      bar.style.cssText='display:flex;justify-content:flex-end;align-items:center;gap:10px;padding:6px 14px;font-size:13px;color:#42647b';
      const hello=document.createElement('span');hello.textContent=name?'Xin chào, '+name+'!':'Xin chào!';
      const button=document.createElement('button');button.textContent='Đăng xuất';
      button.style.cssText='border:0;background:none;padding:4px;color:#b32935;font:inherit;font-weight:600;text-decoration:underline;cursor:pointer';
      button.onclick=()=>{remember(null);location.reload();};
      bar.append(hello,button);document.querySelector('.topbar').prepend(bar);
    }
  }
  function panel(message='') {
    const overlay=document.createElement('div');overlay.id='login-panel';
    overlay.style.cssText='position:fixed;inset:0;z-index:1000;background:#eef6fb;display:grid;place-items:center;padding:16px';
    overlay.innerHTML='<form style="width:min(380px,100%);background:white;padding:24px;border-radius:18px;display:grid;gap:12px"><h2>Sổ Nhà · Đăng nhập</h2><label>Email<input name="email" type="email" required autocomplete="username"></label><label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label><button class="primary" type="submit">Đăng nhập</button><p role="status"></p></form>';
    overlay.querySelector('p').textContent=message;document.body.append(overlay);
    overlay.querySelector('form').onsubmit=async e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      const status=overlay.querySelector('p');status.textContent='Đang đăng nhập...';
      try {
        const r=await nativeFetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({email:f.get('email'),password:f.get('password')})});
        if(!r.ok) throw Error('Email hoặc mật khẩu chưa đúng.');
        remember(await r.json());loadApp();
      } catch(err) {status.textContent=err.message;}
    };
  }
  (async()=>{
    try {
      const r=await nativeFetch('/api/config');const config=await r.json();
      cloud=config.cloud;
      if(!config.configured) {panel('Chưa cấu hình Supabase. Xem README.md.');return;}
      if(cloud && !session?.access_token) panel();
      else loadApp();
    } catch {panel('Không kết nối được máy chủ.');}
  })();
})();
