import fs from 'node:fs'; import vm from 'node:vm';
const html = fs.readFileSync('../design/idle-quest-design/sprite-forge.html','utf8');
const code = html.match(/<script id="forge">([\s\S]*?)<\/script>/)[1];
const sb={}; vm.createContext(sb); vm.runInContext(code,sb); const F=sb.SpriteForge;
const out={};
for (const seed of ['hero-001','alpha','zeta-9','12345','dawn','idle-fantasy','todd','aurora','ember','tbse'])
  for (const L of [100,200,500]) { const it=F.generate(seed,'sword',L); out[`${seed}|${L}`]={name:it.name,size:it.size,pixels:Array.from(it.pixels)}; }
fs.writeFileSync('swords.json',JSON.stringify(out));
