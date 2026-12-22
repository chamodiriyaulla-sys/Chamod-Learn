import {route} from './routes.js'
import {BlobsServer} from '@netlify/blobs/server'
import {getStore} from '@netlify/blobs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {run} from './storage.js'
const directory=mkdtempSync(join(tmpdir(),'pm-test-'))
const server=new BlobsServer({directory,token:'testing'})
const {port}=await server.start()
try{
const store=getStore({name:'papermind-v1',apiURL:'http://127.0.0.1:'+port,siteID:'test',token:'testing',consistency:'strong'})
const env={ADMIN_UID:'owner',FIREBASE_WEB_API_KEY:'example'}
const real=globalThis.fetch
globalThis.fetch=async(url,...args)=>{
 if(!String(url).startsWith('https://identitytoolkit.googleapis.com/'))return real(url,...args)
 const id=JSON.parse(args[0].body).idToken.split('.')[2]
 return Response.json({users:[{localId:id,emailVerified:true,providerUserInfo:[{providerId:'google.com'}]}]})
}
const site='https://example.org'
function request(path,user,body){
 const headers={Origin:site,'X-Guest':'0'.repeat(36)}
 if(user)headers['X-Firebase-Token']='test.'+Buffer.from(JSON.stringify({aud:'chamod-ai',iss:'https://securetoken.google.com/chamod-ai',sub:user,exp:Date.now()/1000+600,firebase:{sign_in_provider:'google.com'}})).toString('base64url')+'.'+user
 return run(route(new Request(site+'/.netlify/functions/api?route='+path,{method:body?'POST':'GET',headers,body:body instanceof FormData?body:JSON.stringify(body)}),path==='/assistant'),store,env)
}
assert.equal((await request('/admin/stats')).status,403)
assert.equal((await request('/admin/stats','student')).status,403)
assert.equal((await request('/firebase-session','owner')).status,200)
assert.equal((await(await request('/catalog')).json()).length,9)
const form=new FormData()
for(const [k,v] of Object.entries({id:-1,g:11,t:'Test',sub:'Science',exam:'O/L',year:2025,medium:'Sinhala',kind:'Past paper',minutes:90}))form.set(k,v)
const pdf=await(await request('/pdf/0')).blob()
form.set('pdf',pdf,'q.pdf');form.set('answers',pdf,'a.pdf')
assert.equal((await request('/admin/save','student',form)).status,403)
assert.equal((await request('/admin/save','owner',form)).status,200)
assert.equal((await(await request('/admin/stats','owner')).json()).items.length,10)
assert.deepEqual((await(await request('/assistant',null,{q:'2025 science'})).json()).ids,[9])
for(const p of ['answers','view','pdf'])assert.equal((await(await request('/'+p+'/9')).blob()).size,pdf.size)
form.delete('pdf');form.delete('answers');form.set('id',9);form.set('medium','Tamil')
assert.equal((await request('/admin/save','owner',form)).status,200)
assert.equal((await(await request('/catalog')).json())[0].medium,'Tamil')
assert.equal((await request('/comments/9',null,{author:'Guest',body:'Test'})).status,200)
assert.equal((await request('/admin/moderate','owner',{id:1,hide:true})).status,200)
assert.equal((await(await request('/comments/9')).json()).length,0)
for(const hide of [true,false]){
 assert.equal((await request('/admin/archive','owner',{id:9,hide})).status,200)
 assert.equal((await request('/pdf/9')).status,hide?404:200)
}
console.log('Access checks, storage, uploads, edits, search, comments, archive and restore passed')
}finally{await server.stop();rmSync(directory,{recursive:true,force:true})}
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
const page=readFileSync('dist/index.html','utf8')
const papers=[]
let warning=''
const context=vm.createContext({papers,document:{getElementById:()=>({textContent:page.split('id="sampleData" type="application/json">')[1].split('</script>')[0]})},window:{},location:{protocol:'https:'},URL,Blob,atob,draw(){},esc:String,profileHeaders:async()=>({}),requestAPI:async()=>new Response('Unavailable',{status:404}),$:()=>({insertAdjacentHTML:(p,text)=>{warning=text}})})

await vm.runInContext(page.slice(page.indexOf('async function launch()'),page.indexOf("window.addEventListener('DOMContentLoaded'"))+';launch()',context)
assert.equal(papers.length,9)
assert.match(warning,/HTTP 404/)
assert.ok(papers.every(p=>p.localPdf.startsWith('blob:')))
console.log('HTTP 404 sample fallback verified')
