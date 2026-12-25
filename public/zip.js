// Create a ZIP of the selected product photos using the standard ZIP format.
async function downloadPhotos(images) {
  if (!images.length) return;
  const encoder = new TextEncoder(), parts = [], directory = [];
  const table = Uint32Array.from({length:256}, (_, n) => {
    for (let k=0;k<8;k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc = bytes => {
    let c = 0xffffffff;
    for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const header = size => { const bytes = new Uint8Array(size); return [bytes, new DataView(bytes.buffer)]; };
  let offset = 0, dirSize = 0;
  for (let i=0;i<images.length;i++) {
    const response = await fetch(images[i]);
    if (!response.ok) throw Error('Không tải được ảnh.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    const name = encoder.encode('anh-' + String(i+1).padStart(2,'0') + '.jpg'), checksum = crc(bytes);
    const [local, l] = header(30);
    l.setUint32(0,0x04034b50,true); l.setUint16(4,20,true); l.setUint32(14,checksum,true);
    l.setUint32(18,bytes.length,true); l.setUint32(22,bytes.length,true); l.setUint16(26,name.length,true);
    parts.push(local,name,bytes);
    const [central, c] = header(46);
    c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true);
    c.setUint32(16,checksum,true); c.setUint32(20,bytes.length,true); c.setUint32(24,bytes.length,true);
    c.setUint16(28,name.length,true); c.setUint32(42,offset,true);
    directory.push(central,name); dirSize += central.length + name.length;
    offset += local.length + name.length + bytes.length;
  }
  const [end, e] = header(22);
  e.setUint32(0,0x06054b50,true); e.setUint16(8,images.length,true); e.setUint16(10,images.length,true);
  e.setUint32(12,dirSize,true); e.setUint32(16,offset,true);
  const url = URL.createObjectURL(new Blob([...parts,...directory,end],{type:'application/zip'}));
  const a = document.createElement('a'); a.href=url; a.download='so-nha-hinh-anh.zip'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}
