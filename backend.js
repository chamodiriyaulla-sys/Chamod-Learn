import papers from './papers.json' with {type:'json'}
import {interpret,refine,matchPapers,norm,geminiParse} from './assistant.js'
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
const json=v=>Response.json(v,{headers:{'Cache-Control':'private,no-store'}})
const err=(status,error)=>Response.json({error},{status})
export async function handle(req,env){
 let ready
 const url=new URL(req.url),path=url.pathname,db=env.DB
 if(req.method!=='GET'&&req.headers.get('Origin')!==url.origin)return err(403,'Invalid origin')
 let admin=false
 const run=(sql,...args)=>db.prepare(sql).bind(...args).run()
 const all=async(sql)=>(await db.prepare(sql).all()).results
 if(!ready)ready=Promise.all([
 'CREATE TABLE IF NOT EXISTS firebase_settings(id INTEGER PRIMARY KEY,config TEXT)',
 'CREATE TABLE IF NOT EXISTS paper_views (paper INTEGER,day TEXT,viewer TEXT,PRIMARY KEY(paper,day,viewer))',
 'CREATE TABLE IF NOT EXISTS paper_ratings (paper INTEGER,voter TEXT,stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), PRIMARY KEY(paper,voter))',
 'CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY, paper INTEGER, author TEXT, body TEXT, stamp INTEGER, owner TEXT)',
 'CREATE TABLE IF NOT EXISTS catalog (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT, hidden INTEGER DEFAULT 0)',
 'CREATE TABLE IF NOT EXISTS totals (day TEXT,paper INTEGER,n INTEGER DEFAULT 0,PRIMARY KEY(day,paper))',
 'CREATE TABLE IF NOT EXISTS visits (day TEXT,visitor TEXT,PRIMARY KEY(day,visitor))',
 'CREATE TABLE IF NOT EXISTS moderated (id INTEGER PRIMARY KEY)'
 ].map(s=>db.prepare(s).run())).catch(e=>{ready=null;throw e})
 await ready
 const day=new Date(Date.now()+19800000).toISOString().slice(0,10)
 const cfg=env.FIREBASE_WEB_API_KEY?{projectId:'chamod-ai',authDomain:'chamod-ai.firebaseapp.com',appId:'1:945459702002:web:5e5352bfe2a1e43223886b',apiKey:env.FIREBASE_WEB_API_KEY}:null
 if(path==='/firebase-config')return json(cfg)
 let guest=req.headers.get('X-Guest')||''
 if(!/^[a-f0-9-]{36}$/.test(guest))guest=''
 const token=req.headers.get('X-Firebase-Token')
 if(token){

 if(!cfg||token.length>8192)return err(401,'Sign in again')
 try{
 const payload=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')
 const claims=JSON.parse(atob(payload.padEnd(Math.ceil(payload.length/4)*4,'=')))
 if(claims.aud!==cfg.projectId||claims.iss!=='https://securetoken.google.com/'+cfg.projectId||claims.firebase?.sign_in_provider!=='google.com'||!(claims.exp>Date.now()/1000))return err(401,'Invalid account')
 const r=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+cfg.apiKey,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),signal:AbortSignal.timeout(9000)})
 if(!r.ok)return err(401,'Sign in again')
 const u=(await r.json()).users?.[0]
 if(!u?.localId||u.disabled||!u.emailVerified||u.localId!==claims.sub||!u.providerUserInfo?.some(p=>p.providerId==='google.com'))return err(401,'Invalid account')
 admin=!!env.ADMIN_UID&&u.localId===env.ADMIN_UID
 guest='google:'+await hash(cfg.projectId+':'+u.localId)
 }catch{return err(401,'Google verification unavailable')}
 }
 if(path==='/firebase-session')return token?json({verified:true,admin}):err(401,'Sign in required')

 if(path.startsWith('/admin/')&&!admin)return err(403,'Admin access required')
 const base=papers.map(({file,...p},id)=>({...p,id,year:'2026',medium:'English',kind:'Practice paper',minutes:'15',hidden:0}))
 const list=async()=>{
 const out=base.slice()
 for(const row of await all('SELECT * FROM catalog ORDER BY id')){
 const id=row.id-1
 out[id]={...out[id],...JSON.parse(row.data),id,hidden:row.hidden}
 }
 return out.filter(Boolean)
 }
 if(path==='/assistant'){
 if(req.method!=='POST')return err(405,'Use POST')
 if(Number(req.headers.get('Content-Length'))>6000)return err(413,'Too long')
 const input=await req.json().catch(()=>null)
 if(typeof input?.q!=='string'||!input.q.trim()||input.q.length>300)return err(400,'Invalid search')
 const items=(await list()).filter(p=>!p.hidden)
 const q=input.q.trim(),local=interpret(q,items)
 const key=env.GEMINI_API_KEY
 let engine='local',intent=local
 if(key&&input.useAI===true){
 try{
 const parsed=await geminiParse(key,q,items)
 intent={...parsed,...local}
 engine='gemini'
 }catch{engine='fallback'}
 }
 const f=refine(intent,input.previous)
 const generic=['all papers','සියලුම ප්‍රශ්න පත්‍ර','සියලුම පේපර්','ඔක්කොම','okkoma','all'].some(w=>norm(q).includes(norm(w)))
 const clarify=!generic&&!Object.keys(f).length
 const ids=clarify?[]:matchPapers(f,items)
 const reply=clarify?'ඔයාට අවශ්‍ය ශ්‍රේණිය, විෂය හෝ වසර කියන්න. උදාහරණයක් විදිහට “11 ශ්‍රේණිය ගණිතය” කියලා ලියන්න.':!ids.length?'ඒ විස්තරවලට ගැළපෙන ප්‍රශ්න පත්‍රයක් තවම Chamod Learn එකේ නැහැ. වෙනත් විෂයක් හෝ ශ්‍රේණියක් තෝරලා බලන්න.':ids.length===1?'ගැළපෙන ප්‍රශ්න පත්‍රයක් හමු වුණා. පහළින් බලන්න හෝ PDF එක බාගන්න.':'ගැළපෙන ප්‍රශ්න පත්‍ර '+ids.length+'ක් හමු වුණා. පහළින් තෝරන්න.'
 return json({reply,ids,filters:f,engine})
 }
 if(path==='/my-comments'){
 if(!guest)return err(403,'Guest profile required')
 const ids=new Set((await list()).filter(x=>!x.hidden).map(x=>x.id))
 const result=await db.prepare('SELECT id,paper,body,stamp FROM comments WHERE owner=? AND id NOT IN (SELECT id FROM moderated) ORDER BY id DESC LIMIT 100').bind(guest).all()
 return json(result.results.filter(c=>ids.has(c.paper)))
 }
 const voter=async()=>hash('rating:'+guest)
 async function engagement(id=null){
 const where=id===null?'':' WHERE paper=?'
 const args=id===null?[]:[id]
 const [views,ratings]=await Promise.all([
 db.prepare("SELECT paper,count(*) views,sum(day BETWEEN date(?,'-6 days') AND ?) recent FROM paper_views"+where+" GROUP BY paper").bind(day,day,...args).all(),
 db.prepare("SELECT paper,count(*) votes,round(avg(stars),1) score,max(CASE WHEN voter=? THEN stars ELSE 0 END) mine FROM paper_ratings"+where+" GROUP BY paper").bind(await voter(),...args).all()])
 const byId=new Map()
 for(const row of [...views.results,...ratings.results])byId.set(row.paper,{...byId.get(row.paper),...row})
 return i=>({views:0,recent:0,votes:0,score:0,mine:0,...byId.get(i)})
 }
 const match=path.match(/^\/(previewed|rate)\/(\d+)$/)
 if(match){
 if(!guest)return err(403,'Missing guest')
 const i=Number(match[2])
 if(!(await list()).some(p=>p.id===i&&!p.hidden))return err(404,'Paper unavailable')
 if(req.method==='POST'&&match[1]==='previewed')await run('INSERT OR IGNORE INTO paper_views VALUES(?,?,?)',i,day,await hash(day+':'+i+':'+guest))
 else if(match[1]==='rate'&&req.method==='POST'){
 const stars=(await req.json().catch(()=>null))?.stars
 if(!Number.isInteger(stars)||stars<1||stars>5)return err(400,'Select 1 to 5 stars')
 await run('INSERT INTO paper_ratings VALUES(?,?,?) ON CONFLICT(paper,voter) DO UPDATE SET stars=excluded.stars',i,await voter(),stars)
 }else if(match[1]==='rate'&&req.method==='DELETE')await run('DELETE FROM paper_ratings WHERE paper=? AND voter=?',i,await voter())
 else return err(405,'Invalid method')
 return json((await engagement(i))(i))
 }
 if(path==='/catalog'){
 if(guest)await run('INSERT OR IGNORE INTO visits VALUES(?,?)',day,await hash(day+guest))
 const metrics=await engagement()
 return json((await list()).filter(p=>!p.hidden).map(p=>({...p,...metrics(p.id)})).reverse())
 }
 if(path==='/admin/stats'){
 const items=await list()
 const days=await all('SELECT day,count(*) n FROM visits GROUP BY day ORDER BY day DESC LIMIT 7')
 const downloads=await all('SELECT paper,sum(n) n FROM totals GROUP BY paper')
 const comments=await all('SELECT c.id,c.author,c.body,c.stamp,c.paper,m.id IS NOT NULL AS hidden FROM comments c LEFT JOIN moderated m ON c.id=m.id ORDER BY c.id DESC')
 return json({items,days,downloads,comments,day})
 }
 if(path==='/admin/moderate'&&req.method==='POST'){
 const {id,hide}=await req.json()
 await run(hide?'INSERT OR IGNORE INTO moderated VALUES(?)':'DELETE FROM moderated WHERE id=?',id)
 return json(true)
 }
 if(path==='/admin/save'&&req.method==='POST'){
 const form=await req.formData(),id=Number(form.get('id')),orig=(await list()).find(p=>p.id===id)
 if(id!==-1&&!orig)return err(404,'Unknown paper')
 const data={}
 for(const key of ['sub','g','t','year','medium','kind','minutes']){
 const s=String(form.get(key)||'').trim()
 if(!s||s.length>90||/[<>"`]/.test(s)||(s.includes('&')&&key!=='t'))return err(400,'Check '+key+' and avoid special characters.')
 data[key]=s
 }
 if(!/^([1-9]|1[0-3])$/.test(data.g)||!/^\d{4}$/.test(data.year)||!/^\d{1,3}$/.test(data.minutes))return err(400,'Check grade, duration and year')
 data.exam=String(form.get('exam')||'School')
 const groups={School:[1,13],Scholarship:[5,5],'O/L':[10,11],'A/L':[12,13]}
 if(!Object.hasOwn(groups,data.exam)||Number(data.g)<groups[data.exam][0]||Number(data.g)>groups[data.exam][1])return err(400,'Select a grade that matches the exam.')
 if(!['English','Sinhala','Tamil'].includes(data.medium))return err(400,'Check medium')
 if(['pdf','answers'].reduce((n,k)=>n+(form.get(k)?.size||0),0)>4000000)return err(413,'Upload up to 4 MB per save')
 const uploads=[]
 for(const k of ['pdf','answers']){
 const f=form.get(k)
 if(f?.size){
 if(f.size>4000000||!(await f.slice(0,5).text()).startsWith('%PDF-'))return err(400,'Choose a PDF up to 4 MB.')
 data[k]=crypto.randomUUID()+'.pdf';uploads.push([data[k],f])
 }else if(orig?.[k])data[k]=orig[k]
 }
 if(id===-1&&!data.pdf)return err(400,'Add a question paper')
 for(const [k,f] of uploads)await env.BUCKET.put(k,await f.arrayBuffer())
 if(id===-1)await run('INSERT INTO catalog(id,data) SELECT MAX(10,COALESCE(MAX(id),0)+1),? FROM catalog',JSON.stringify(data))
 else await run('INSERT INTO catalog(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',id+1,JSON.stringify(data))
 return json(true)
 }
 if(path==='/admin/archive'&&req.method==='POST'){
 const {id,hide}=await req.json()
 if(!(await list()).some(p=>p.id===id))return err(404,'Missing paper')
 await run("INSERT INTO catalog(id,data,hidden) VALUES(?,'{}',?) ON CONFLICT(id) DO UPDATE SET hidden=excluded.hidden",id+1,hide?1:0)
 return json(true)
 }
 const m=path.match(/^\/(pdf|answers|comments|view)\/(\d+)$/)
 if(!m)return err(404,'Not found')
 const i=+m[2],p=(await list()).find(p=>p.id===i&&!p.hidden)
 if(!p)return err(404,'Paper not available')
 if(m[1]!=='comments'){
 const key=m[1]==='answers'?p.answers:p.pdf
 const body=key?(await env.BUCKET.get(key))?.body:papers[i]&&m[1]!=='answers'?Uint8Array.from(atob(papers[i].file),c=>c.charCodeAt(0)):null
 if(!body)return err(404,'No document')
 if(m[1]==='pdf')await run('INSERT INTO totals VALUES(?,?,1) ON CONFLICT(day,paper) DO UPDATE SET n=n+1',day,i)
 return new Response(body,{headers:{'Content-Type':'application/pdf','Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Content-Disposition':(m[1]==='view'?'inline':'attachment')+'; filename="Chamod-Learn-'+p.g+'-'+i+'-'+m[1]+'.pdf"'}})
 }
 let key=guest
 if(!key)return new Response('',{status:403})
 if(req.method!=='GET'){
 if(req.headers.get('Origin')!==url.origin)return new Response('',{status:403})
 if(req.method==='POST'){
 const {author,body}=await req.json()
 if(typeof body!=='string'||!body.trim()||body.length>450||typeof author!=='string'||author.length>26)return new Response('',{status:400})
 await db.prepare('INSERT INTO comments(paper,author,body,stamp,owner) VALUES(?,?,?,?,?)').bind(i,author.trim()||'Guest',body.trim(),Date.now(),key).run()
 }else if(req.method==="DELETE"){await db.prepare('DELETE FROM comments WHERE id=? AND paper=? AND owner=?').bind(url.searchParams.get('id'),i,key).run();await db.prepare("DELETE FROM moderated WHERE id NOT IN (SELECT id FROM comments)").run()}
 }
 return Response.json((await db.prepare('SELECT id, author,body,stamp,owner=? as mine FROM comments WHERE paper=? AND id NOT IN (SELECT id FROM moderated) ORDER BY id DESC LIMIT 100').bind(key,i).all()).results,{headers:{'Cache-Control':'no-store'}})
}
