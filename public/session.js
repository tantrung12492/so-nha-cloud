(() => {
  const nativeFetch=window.fetch.bind(window);
  const refs=new Map();
  let session=null, cloud=false;
    // Giữ nguyên link ảnh đã ký (còn hạn) để trình duyệt dùng lại ảnh trong cache, khỏi tải lại
  const URL_KEY='sonha-photo-urls-7d', KEEP=6*86400*1000;
  try { localStorage.removeItem('sonha-photo-urls'); } catch {} // link kiểu cũ chỉ sống 24 giờ
  // Thu ảnh còn cạnh dài 800px cho thẻ ngoài danh sách
  window.sonhaThumb=async src=>{
    const img=new Image();img.src=src;await img.decode();
    const s=Math.min(1,800/Math.max(img.width,img.height)), c=document.createElement('canvas');
    c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    return c.toDataURL('image/jpeg',.75);
  };
  function keepUrls(rows) {
    let cache={};
    try { cache=JSON.parse(localStorage.getItem(URL_KEY))||{}; } catch {}
    const now=Date.now();
    for(const ref in cache) if(!(now-cache[ref][1]<KEEP)) delete cache[ref];
    const kept=(key,url)=>(cache[key]||=[url,now])[0];
    for(const row of rows) {
      (row.images||[]).forEach((url,i)=>{
        const ref=row.imageRefs?.[i];
        if(!ref||!url) return;
        row.images[i]=kept(ref,url);
        refs.set(row.images[i],ref);
      });
      (row.thumbs||[]).forEach((url,i)=>{ if(url) row.thumbs[i]=kept(row.imageRefs[i]+'_t',url); });
    }
    try { localStorage.setItem(URL_KEY,JSON.stringify(cache)); } catch {}
    return rows;
  }
  function saved() {
    try { return JSON.parse(localStorage.getItem('sonha-session')||'null'); } catch { return null; }
  }
  session=saved();
  function remember(s) {
    session=s;
    if(window.sonhaNoSave) return;
    try {
      if(s) localStorage.setItem('sonha-session',JSON.stringify(s));
      else { localStorage.removeItem('sonha-session');localStorage.removeItem(URL_KEY); }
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
        const images=new Array(data.images.length); let n=0;
        await Promise.all([1,2,3,4].map(async()=>{
          while(n<data.images.length) {
            const i=n++, image=data.images[i];
            if(refs.has(image)) images[i]=refs.get(image);
            else if(/^data:image\/jpeg;base64,/.test(image)) {
              const r=await window.fetch('/api/photos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:image,thumb:i<3?await window.sonhaThumb(image).catch(()=>undefined):undefined})});
              const result=await r.json();
              if(!r.ok) throw Error(result.error||'Không tải được ảnh.');
              refs.set(image,result.ref);images[i]=result.ref;
            } else throw Error('Ảnh chưa được tải lên. Hãy mở lại sản phẩm.');
          }
        }));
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
    if(response.ok && url.split('?')[0]==='/api/listings' && method==='GET') {
      const rows=await response.clone().json();
      return new Response(JSON.stringify(keepUrls(rows)),{status:response.status,headers:{'Content-Type':'application/json'}});
    }
    return response;
  };
    function loadApp() {
    document.querySelector('#login-panel')?.remove();
    const script=document.createElement('script');script.src='/app.js';document.body.append(script);
    if(cloud) {
      let name='';
      try { name=String(JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).email||'').split('@')[0]; } catch {}
      for(const id of ['hello','menu-name']) document.querySelector('#'+id).textContent=name?'Xin chào, '+name:'Xin chào';
      for(const id of ['change-pw','logout','usage','clean-photos']) document.querySelector('#'+id).hidden=false;
      document.querySelector('#change-pw').onclick=()=>passwordBox(false);
      document.querySelector('#logout').onclick=()=>{remember(null);location.reload();};
    }
  }
    function passwordBox(recovery) {
    const box=document.createElement('dialog');box.style.cssText='width:min(360px,92vw)';
    box.innerHTML='<form style="display:grid;gap:10px"><h3 style="margin:0">'+(recovery?'Đặt mật khẩu mới':'Đổi mật khẩu')+'</h3>'
      +(recovery?'':'<input name="old" type="password" required placeholder="Mật khẩu hiện tại" autocomplete="current-password" style="padding:12px">')
      +'<input name="password" type="password" required minlength="8" placeholder="Mật khẩu mới (ít nhất 8 ký tự)" autocomplete="new-password" style="padding:12px"><input name="again" type="password" required placeholder="Gõ lại mật khẩu mới" autocomplete="new-password" style="padding:12px"><label><input type="checkbox" data-show> Hiện mật khẩu</label><p role="status" style="margin:0;color:#b32935"></p><button class="primary">Lưu</button><button type="button" data-close>Đóng</button></form>';
    document.body.append(box);box.showModal();
    box.addEventListener('close',()=>box.remove());
    box.querySelector('[data-close]').onclick=()=>box.close();
    box.querySelector('[data-show]').onchange=e=>box.querySelectorAll('input:not([type=checkbox])').forEach(i=>i.type=e.target.checked?'text':'password');
    box.querySelector('form').onsubmit=async e=>{
      e.preventDefault();const f=new FormData(e.target),status=box.querySelector('[role=status]');
      if(f.get('password')!==f.get('again')) {status.textContent='Hai lần gõ không giống nhau.';return;}
      const r=await window.fetch('/api/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({old:f.get('old'),password:f.get('password'),recovery})});
      const out=await r.json();
      if(!r.ok) {status.textContent=out.error;return;}
      box.close();alert('Đã đổi mật khẩu.');
    };
  }
  function panel(message='') {
    const overlay=document.createElement('div');overlay.id='login-panel';
    overlay.innerHTML=`<style>
#login-panel{position:fixed;inset:0;z-index:1000;overflow:auto;display:grid;place-items:center;padding:16px;background:linear-gradient(140deg,#0f4c75,#1b8fc4 55%,#7fd0e0)}
#login-panel form{box-sizing:border-box;width:min(380px,100%);background:#fff;padding:32px 26px;border-radius:22px;box-shadow:0 20px 50px #0004;display:grid;gap:14px;color:#17364f}
#login-panel h2{margin:0;text-align:center;font-size:26px}
#login-panel .sub{margin:-8px 0 6px;text-align:center;font-size:13px;color:#6a8296}
#login-panel label{display:grid;gap:6px;font-size:13px;font-weight:600}
#login-panel input:not([type=checkbox]){box-sizing:border-box;width:100%;padding:13px 14px;font-size:16px;border:1px solid #cfdfea;border-radius:12px}
#login-panel .pw{position:relative}
#login-panel .pw input{padding-right:52px}
#login-panel .eye{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:44px;height:40px;border:0;background:none;font-size:18px;cursor:pointer}
#login-panel .keep{display:flex;align-items:center;gap:8px;font-weight:400}
#login-panel .keep input{width:18px;height:18px;margin:0}
#login-panel p[role=status]{margin:0;text-align:center;font-size:13px;color:#b32935;min-height:18px}
</style>
<form>
<h2>🏠 Sổ Nhà</h2><div class="sub">Quản lý giỏ hàng bất động sản</div>
<label>Email<input name="email" type="email" required autocomplete="username" placeholder="email@gmail.com"></label>
<label>Mật khẩu<span class="pw"><input name="password" type="password" required autocomplete="current-password" placeholder="Nhập mật khẩu"><button type="button" class="eye" aria-label="Hiện mật khẩu">👁</button></span></label>
<label class="keep"><input name="keep" type="checkbox" checked> Ghi nhớ đăng nhập</label>
<button class="primary" type="submit">Đăng nhập</button>
<button type="button" data-forgot style="border:0;background:none;text-decoration:underline;color:#0877b8;cursor:pointer">Quên mật khẩu?</button>
<p role="status"></p>
</form>`;
    overlay.querySelector('p').textContent=message;document.body.append(overlay);
    const password=overlay.querySelector('[name=password]'), eye=overlay.querySelector('.eye');
    eye.onclick=()=>{
      const show=password.type==='password';
      password.type=show?'text':'password';eye.textContent=show?'🙈':'👁';
      eye.setAttribute('aria-label',show?'Ẩn mật khẩu':'Hiện mật khẩu');
    };
    overlay.querySelector('[data-forgot]').onclick=async()=>{
      const email=overlay.querySelector('[name=email]').value.trim(),status=overlay.querySelector('p');
      if(!email) {status.textContent='Gõ email vào ô trên trước.';return;}
      const r=await nativeFetch('/api/recover',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
      status.textContent=r.ok?'Đã gửi (nếu email có tài khoản). Mở hộp thư và bấm link.':(await r.json()).error;
    };
    overlay.querySelector('form').onsubmit=async e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      const status=overlay.querySelector('p'), submit=overlay.querySelector('[type=submit]');
      status.textContent='';submit.disabled=true;submit.textContent='Đang đăng nhập...';
      try {
        const r=await nativeFetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({email:f.get('email'),password:f.get('password')})});
        if(!r.ok) throw Error('Email hoặc mật khẩu chưa đúng.');
        window.sonhaNoSave=!f.get('keep');
        if(window.sonhaNoSave) localStorage.removeItem('sonha-session');
        remember(await r.json());loadApp();
      } catch(err) {status.textContent=err.message;submit.disabled=false;submit.textContent='Đăng nhập';}
    };
  }
  const menu=document.querySelector('#menu'), menuBtn=document.querySelector('#menu-btn');
  const showMenu=open=>{menu.hidden=!open;menuBtn.setAttribute('aria-expanded',open);};
  menuBtn.onclick=e=>{e.stopPropagation();showMenu(menu.hidden);};
  document.addEventListener('click',e=>{if(e.target!==menuBtn) showMenu(false);});
  document.addEventListener('keydown',e=>{if(e.key==='Escape') showMenu(false);});
  (async()=>{
    try {
      const r=await nativeFetch('/api/config');const config=await r.json();
      cloud=config.cloud;
      if(!config.configured) {panel('Chưa cấu hình Supabase. Xem README.md.');return;}
      const link=new URLSearchParams(location.hash.slice(1));
      if(cloud && link.get('type')==='recovery' && link.get('access_token')) {
        remember({access_token:link.get('access_token'),refresh_token:link.get('refresh_token')});
        history.replaceState(null,'',location.pathname);loadApp();passwordBox(true);return;
      }
      if(cloud && !session?.access_token) panel();
      else loadApp();
    } catch {panel('Không kết nối được máy chủ.');}
  })();
})();
