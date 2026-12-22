import {readFileSync,mkdirSync,copyFileSync} from 'node:fs'
import vm from 'node:vm'
new vm.Script(readFileSync('index.html','utf8').split('<script>').at(-1).split('</script>')[0])
mkdirSync('dist',{recursive:true})
copyFileSync('index.html','dist/index.html')
copyFileSync('preview.js','dist/preview.js')
for(const file of ['netlify/functions/api.js','netlify/functions/gemini.js','routes.js','storage.js','backend.js','assistant.js','papers.json','netlify.toml']){
 if(!readFileSync(file,'utf8').trim())throw Error('Missing file '+file)
}
