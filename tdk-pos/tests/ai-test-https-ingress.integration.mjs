import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { X509Certificate, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer, request as httpsRequest } from "node:https";
import { checkServerIdentity } from "node:tls";
import { isIP } from "node:net";
import { runInNewContext } from "node:vm";
import ingress from "../kds-ingress.cjs";

// The existing development certificate is read only. All listeners are
// ephemeral loopback listeners and no application, database, or OpenAI traffic is sent.
assert.ok(process.env.LOCALAPPDATA);
const directory=join(process.env.LOCALAPPDATA,"TDKON","DevHttps");
const address=process.env.DEV_HTTPS_ADDRESS||"192.168.0.54";
const ca=new X509Certificate(readFileSync(join(directory,"root-ca.cer"))).toString();
const pfx=readFileSync(join(directory,"server.pfx"));
const passphrase=readFileSync(join(directory,"pfx-password.txt"),"utf8").trim();
const secret=randomBytes(32).toString("hex");
const code=readFileSync(resolve("kds-ingress.cjs"),"utf8");
let origin,prepare;
const listen=server=>new Promise((resolveListen,reject)=>{
  server.once("error",reject);
  server.listen(0,"127.0.0.1",()=>resolveListen(server.address().port));
});
const close=server=>new Promise(resolveClose=>{if(!server?.listening)return resolveClose();server.close(()=>resolveClose());});
const upstream=createHttpServer((req,res)=>{
  const kind=prepare(req,{publicHost:"tdkon.myasustor.com",appBindHost:"127.0.0.1"});
  const secure=kind==="test-https"&&req.headers["x-tdk-verified-https"]==="1"&&
    req.headers.origin===origin.origin&&req.headers.host===origin.host;
  assert.equal(req.headers["x-tdk-test-https-proxy-secret"],undefined);
  res.writeHead(secure?200:403,{"Content-Type":"text/plain"}).end(secure?"verified":"denied");
});
let proxy;
try {
  const upstreamPort=await listen(upstream);
  proxy=createHttpsServer({pfx,passphrase,minVersion:"TLSv1.2"},(req,res)=>{
    const headers=ingress.prepareTestHttpsProxyHeaders(req,origin,secret);
    if(!headers){res.writeHead(421).end();return;}
    const forwarded=httpRequest({hostname:"127.0.0.1",port:upstreamPort,path:req.url,method:req.method,headers},
      reply=>{res.writeHead(reply.statusCode||502,reply.headers);reply.pipe(res);});
    forwarded.on("error",()=>res.writeHead(502).end());
    req.pipe(forwarded);
  });
  const port=await listen(proxy);
  origin=ingress.testHttpsOrigin(`https://${address}:${port}`);
  assert.ok(origin);
  const sandboxModule={exports:{}};
  runInNewContext(code,{module:sandboxModule,Buffer,URL,process:{env:{NODE_ENV:"development",DB_NAME:"TDK_POS_TEST",
    TDK_TEST_HTTPS_ORIGIN:origin.origin,TDK_TEST_HTTPS_PROXY_SECRET:secret}},
    require:name=>name==="node:net"?{isIP}:name==="node:crypto"?{timingSafeEqual}:{isWindowsDevOwnerSetupEnabled:()=>false}});
  prepare=sandboxModule.exports.prepareKdsIngressHeaders;
  const call=(browserOrigin,host=origin.host)=>new Promise((resolveCall,reject)=>{
    // Use the loopback socket without weakening certificate validation. The
    // certificate must be signed by the existing CA and valid for the real LAN IP.
    const req=httpsRequest({hostname:"127.0.0.1",port,method:"POST",path:"/test",
      ca,rejectUnauthorized:true,checkServerIdentity:(_host,certificate)=>checkServerIdentity(address,certificate),
      headers:{host,origin:browserOrigin,"x-tdk-verified-https":"forged","x-tdk-test-https-proxy-secret":"forged"},
      timeout:5000},res=>{res.resume();res.on("end",()=>resolveCall(res.statusCode));});
    req.on("error",reject);req.on("timeout",()=>req.destroy(Error("TLS test timeout")));req.end();
  });
  assert.equal(await call(origin.origin),200);
  assert.equal(await call("https://other.example"),403);
  assert.equal(await call(origin.origin,"other.example"),421);
  const directStatus=await new Promise((resolveCall,reject)=>{
    const req=httpRequest({hostname:"127.0.0.1",port:upstreamPort,method:"POST",
      headers:{host:origin.host,origin:origin.origin,"x-tdk-verified-https":"1","x-tdk-test-https-proxy-secret":"0".repeat(64)}},
      res=>{res.resume();res.on("end",()=>resolveCall(res.statusCode));});
    req.on("error",reject);req.end();
  });
  assert.equal(directStatus,403);
  console.log("PASS actual certificate-verified TLS on isolated loopback, same-origin preserved, cross-origin/wrong host/direct HTTP denied");
} finally {await close(proxy);await close(upstream);}
