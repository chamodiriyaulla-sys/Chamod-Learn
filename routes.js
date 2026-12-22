export function route(req,assistant=false){
 const url=new URL(req.url)
 const raw=url.searchParams.get('route')||url.pathname
 const target=assistant?'/assistant':raw
 if(!assistant&&!/^\/(?:catalog|firebase-config|firebase-session|my-comments|admin\/(?:stats|archive|save|moderate)|(?:view|answers|pdf|comments|rate|previewed)\/\d+)$/.test(target))return null
 url.pathname=target
 url.searchParams.delete('route')
 return new Request(url,{method:req.method,headers:req.headers,body:req.body,duplex:'half'})
}
