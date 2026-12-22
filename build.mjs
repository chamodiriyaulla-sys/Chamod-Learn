import {readFileSync,mkdirSync,copyFileSync} from 'node:fs'
import vm from 'node:vm'
new vm.Script(readFileSync('index.html','utf8').split('<script>').at(-1).split('</script>')[0])
mkdirSync('dist',{recursive:true})
copyFileSync('index.html','dist/index.html')
