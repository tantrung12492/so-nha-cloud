const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { handler } = require('./lib/api.cjs');
const root = path.join(__dirname, 'public');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
http.createServer(async (req,res) => {
  const pathname = new URL(req.url,'http://localhost').pathname;
  if (pathname.startsWith('/api/')) return handler(req,res);
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (req.method !== 'GET' || !/^[a-zA-Z0-9_.-]+$/.test(name)) { res.writeHead(404); return res.end(); }
  fs.readFile(path.join(root,name),(err,body) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200,{'Content-Type':types[path.extname(name)] || 'application/octet-stream'}); res.end(body);
  });
}).listen(process.env.PORT || 3002,process.env.HOST || '127.0.0.1',() => console.log('Sổ Nhà: http://localhost:'+(process.env.PORT || 3002)));
