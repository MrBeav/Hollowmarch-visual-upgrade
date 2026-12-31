// Run from the feature checkout with node tools/build-bell-preview.mjs.
// Publish only preview/ on the Pages branch. It shares the original game's
// assets and unmodified modules, so no second copy of the 84 MB art library.
import {mkdir, readFile, writeFile, copyFile, readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const files = ['main.js','arms.js','weapons.js','duel.js','materials.js','world.js','vault.js','bell-shrine.js','chapel.js','post.js','tideworks.js','actors.js'];
const hash = createHash('sha256');
await mkdir('preview',{recursive:true});
for(const name of files) {
  hash.update(await readFile('game/'+name));
  await copyFile('game/'+name,'preview/'+name);
}
const version = '?v='+hash.digest('hex').slice(0,10);
const html = await readFile('game/index.html','utf8');
const map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]);
// Resolve shared dependencies to the same URL regardless of importing folder.
for(const name of (await readdir('game')).filter(n=>n.endsWith('.js')).sort()) {
  const local = './'+name, preview = '../preview/'+name;
  if(files.includes(name)) map.imports[local] = preview+version;
  map.imports[preview] = files.includes(name) ? preview+version : local;
}
const page = html.replace('<html lang="en">','<html lang="en" data-bell-preview>')
  .replace('<title>Hollowmarch','<base href="../game/"><title>The Tideworks | Hollowmarch')
  .replace('<button id="go">Enter the dungeon</button>', '<button id="mill">Enter the Tideworks</button><button id="go">Start at the bell</button>')
  .replace(/The dead keep the keys[^<]+/,'The Tideworks · Turn both brass wheels with E. Dodge the Lockkeeper’s fire rings with Space and claim Undertow.')
  .replace(/<script type="importmap">.*?<\/script>/s,'<script type="importmap">'+JSON.stringify(map,null,2)+'</script>')
  .replace('src="./main.js"','src="../preview/main.js'+version+'"');
await writeFile('preview/index.html',page);
console.log('Preview built',version);
