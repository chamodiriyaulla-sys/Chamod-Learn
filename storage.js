import {DatabaseSync} from 'node:sqlite'
import {getStore} from '@netlify/blobs'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {handle} from './backend.js'

// PDFs are independent blobs. Save the metadata snapshot only if its version still matches.
export async function run(req,store=getStore({name:'papermind-v1',consistency:'strong'}),env=process.env){
 const dir=mkdtempSync(join(tmpdir(),'pm-')),file=join(dir,'data.sqlite')
 const fail=(status,error)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}})
 try{
 const bytes=req.body?await req.arrayBuffer():undefined
 if(bytes?.byteLength>4100000)return fail(413,'Maximum 4 MB per save')
 for(let attempt=0;attempt<4;attempt++){
 const prev=await store.getWithMetadata('library.sqlite',{type:'arrayBuffer'})
 rmSync(file,{force:true})
 if(prev)writeFileSync(file,new Uint8Array(prev.data))
 const db=new DatabaseSync(file),pending=[]
 let changed=false,response
 try{
 const DB={prepare(sql){
 const stmt=db.prepare(sql)
 function bind(...args){return {all:()=>({results:stmt.all(...args)}),run:()=>{
 const result=stmt.run(...args)
 if(!sql.startsWith('CREATE')&&result.changes)changed=true
 return result
 }}}
 return {...bind(),bind}
 }}
 const BUCKET={put:(k,v)=>pending.push([k,v]),get:async k=>({body:await store.get(k,{type:'arrayBuffer'})})}
 response=await handle(new Request(req.url,{method:req.method,headers:req.headers,body:bytes}),{DB,BUCKET,ADMIN_UID:env.ADMIN_UID?.trim(),FIREBASE_WEB_API_KEY:env.FIREBASE_WEB_API_KEY?.trim(),GEMINI_API_KEY:env.GEMINI_API_KEY})
 }finally{db.close()}
 response.headers.set('Cache-Control','private, no-store')
 if(!response.ok||!changed)return response
 for(const [k,v] of pending)await store.set(k,v)
 const snapshot=readFileSync(file)
 const {modified}=await store.set('library.sqlite',snapshot.buffer.slice(snapshot.byteOffset,snapshot.byteOffset+snapshot.length),prev?{onlyIfMatch:prev.etag}:{onlyIfNew:true})
 if(modified)return response
 await Promise.all(pending.map(([key])=>store.delete(key)))
 }
 return fail(409,'Library busy. Please retry.')
 }catch(e){
 console.error('Chamod Learn request failed',e.name,e.code)
 return fail(500,'Could not process request. Check Netlify function logs.')
 }finally{rmSync(dir,{recursive:true,force:true})}
}
