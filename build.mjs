import {existsSync, writeFileSync} from 'node:fs'
// Recreate missing entry points if the GitHub upload omitted subfolders.
const defaults = {
  "routes.js": "export function route(req,assistant=false){\n const url=new URL(req.url)\n const raw=url.searchParams.get('route')||url.pathname\n const target=assistant?'/assistant':raw\n if(!assistant&&!/^\\/(?:catalog|firebase-config|firebase-session|my-comments|admin\\/(?:stats|archive|save|moderate)|(?:view|answers|pdf|comments|rate|previewed)\\/\\d+)$/.test(target))return null\n url.pathname=target\n url.searchParams.delete('route')\n return new Request(url,{method:req.method,headers:req.headers,body:req.body,duplex:'half'})\n}\n",
  "netlify/functions/api.js": "import {run} from '../../storage.js'\nimport {route} from '../../routes.js'\nexport default async function api(req){\n const mapped=route(req)\n return mapped?run(mapped):Response.json({error:'Unknown route'},{status:404})\n}\n",
  "netlify/functions/gemini.js": "import {run} from '../../storage.js'\nimport {route} from '../../routes.js'\nexport const config={rateLimit:{windowSize:60,windowLimit:12,aggregateBy:['ip']}}\nexport default async function gemini(req){return run(route(req,true))}\n"
}
mkdirSync('netlify/functions',{recursive:true})
for (const [name, source] of Object.entries(defaults)) {
 if (!existsSync(name)) {
  writeFileSync(name, source, {flag:'wx'})
  console.log('Created '+name)
 }
}
import {readFileSync,mkdirSync,copyFileSync} from 'node:fs'
import vm from 'node:vm'
new vm.Script(readFileSync('index.html','utf8').split('<script>').at(-1).split('</script>')[0])
mkdirSync('dist',{recursive:true})
copyFileSync('index.html','dist/index.html')
if (existsSync('favicon.png')) {
  copyFileSync('favicon.png', 'dist/favicon.png')
}
writeFileSync('dist/version.txt','Chamod Learn CL-02')
console.log('Chamod Learn CL-02 ready')
for(const file of ['netlify/functions/api.js','netlify/functions/gemini.js','routes.js','storage.js','backend.js','assistant.js','papers.json','netlify.toml']){
 if(!readFileSync(file,'utf8').trim())throw Error('Missing file '+file)
}
