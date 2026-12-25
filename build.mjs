// Assemble the offline HTML. No package install, server or network access.
import { readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { strict as assert } from 'node:assert';

const file = name => new URL(name,import.meta.url);
const read = name => readFileSync(file(name),'utf8').replace(/\r\n/g,'\n');
const embed = name => readFileSync(file(name)).toString('base64');
const icons = JSON.parse(read('icons.json'));
const sprite = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="0" height="0" style="position:absolute"><defs>\n'
  + Object.entries(icons).map(([k,v])=>'<symbol id="i-'+k+'" viewBox="0 0 24 24">'+v+'</symbol>').join('\n')
  + '\n</defs></svg>';
const parts = {
  icons:sprite, style:read('style.css'), engine:read('engine.js'), links:read('links.js'),
  client:read('client.js'), batch:read('batch.js'), poster:embed('poster.webp'), sample:embed('sunset.webm')
};
// Syntax check the application as the browser sees it, without running it.
new Script([parts.engine,parts.links,parts.client,parts.batch].join('\n'));
const html=read('index.template')
  .replace(/~(\w+)~/g,(_,key)=>{
    assert.ok(Object.hasOwn(icons,key),'Unknown icon '+key);
    return '<svg class="i" aria-hidden="true"><use href="#i-'+key+'"/></svg>';
  })
  .replace(/@@(\w+)@@/g,(_,key)=>{
    assert.ok(Object.hasOwn(parts,key),'Unknown template slot '+key);
    return parts[key];
  });
const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate element ID');
for(const [,id,target] of (parts.client+'\n'+parts.batch).matchAll(/\b(?:text|display|on)\('([^']+)'|\$\('([^']+)'\)/g)){
  assert.ok(ids.includes(id||target),'Unknown element ID '+(id||target));
}
if(process.argv.includes('--check')){
  if(read('index.html')!==html)throw Error('index.html is stale. Run node build.mjs and commit the updated page.');
  console.log('Standalone app matches its sources.');
}else{
  writeFileSync(file('index.html'),html);
  console.log('Built index.html ('+Buffer.byteLength(html)+' bytes).');
}
