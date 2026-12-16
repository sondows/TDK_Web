/* eslint-disable @typescript-eslint/no-require-imports -- Isolated CommonJS test server. */
const http = require("node:http");
const next = require("next");
const { prepareKdsIngressHeaders } = require("../kds-ingress.cjs");
const app = next({ dev: true, hostname: "127.0.0.1", port: 3017, conf: { distDir: ".next-option4-test" } });
app.prepare().then(() => {
  const handler = app.getRequestHandler();
  http.createServer((request, response) => { prepareKdsIngressHeaders(request, { publicHost: "tdkon.myasustor.com" }); void handler(request, response); }).listen(3017, "127.0.0.1", () => console.log("Isolated OPTION-4 TEST server listening on 127.0.0.1:3017"));
}).catch(error => { console.error(error); process.exitCode = 1; });
