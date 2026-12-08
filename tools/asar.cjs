// Minimal asar reader (Electron pickle format).
//
// Usage:
//   node tools/asar.cjs <archive.asar> list
//   node tools/asar.cjs <archive.asar> extract "<path/inside/asar>"
// Example (Windows DSH desktop):
//   node tools/asar.cjs "D:/programs/DSH/resources/app.asar" list
//   node tools/asar.cjs "D:/programs/DSH/resources/app.asar" \
//     extract "dsh/node_modules/@deepseek-ai/dsh-client-ui-session/package.json"
//
//   0: uint32 = 4
//   4: uint32 headerSize (pickle payload at offset 8)
//   8: pickle: [uint32 jsonLen][json][padding]
//   8 + headerSize: contents
const fs = require('fs');

const path = process.argv[2];
const cmd = process.argv[3];
const arg = process.argv[4];

const fd = fs.openSync(path, 'r');
const sizeBuf = Buffer.alloc(8);
fs.readSync(fd, sizeBuf, 0, 8, 0);
const headerSize = sizeBuf.readUInt32LE(4);
const headerBuf = Buffer.alloc(headerSize);
fs.readSync(fd, headerBuf, 0, headerSize, 8);
// Locate JSON start defensively by finding '{"' after first 8 bytes.
let jsonStart = 0;
if (headerBuf[0] === 0x7b /* { */) jsonStart = 0;
else {
  for (let i = 0; i + 1 < headerBuf.length; i++) {
    if (headerBuf[i] === 0x7b && headerBuf[i + 1] === 0x22) { jsonStart = i; break; }
  }
}
// JSON ends at last '}'
let jsonEnd = headerBuf.lastIndexOf(0x7d);
const json = headerBuf.toString('utf8', jsonStart, jsonEnd + 1);
const header = JSON.parse(json);
const contentOffset = 8 + headerSize;

const headerRoot = header.header || header;
function findEntry(name) {
  const parts = name.split('/').filter(Boolean);
  let node = headerRoot;
  for (const p of parts) {
    if (!node.files || !node.files[p]) return null;
    node = node.files[p];
  }
  return node;
}

function walk(node, prefix, out) {
  for (const [name, child] of Object.entries(node.files || {})) {
    const full = prefix ? prefix + '/' + name : name;
    if (child.files) walk(child, full, out);
    else out.push(full);
  }
}

if (cmd === 'list') {
  const out = [];
  walk(headerRoot, '', out);
  const filtered = arg ? out.filter(p => p.includes(arg)) : out;
  process.stdout.write(filtered.join('\n'));
} else if (cmd === 'extract') {
  const e = findEntry(arg);
  if (!e || e.files) { process.exit(2); }
  const start = contentOffset + parseInt(e.offset, 10);
  const buf = Buffer.alloc(e.size);
  fs.readSync(fd, buf, 0, e.size, start);
  process.stdout.write(buf);
}
fs.closeSync(fd);
