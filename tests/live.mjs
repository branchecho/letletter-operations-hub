import { authChecks } from "./auth-browser.mjs";
import { chromium } from "playwright-core";
import { preview } from "vite";
const server=await preview({base:"/letletter-operations-hub/",build:{outDir:"dist/live-test"},preview:{host:"127.0.0.1",port:4185}})
const browser=await chromium.launch({channel:"chrome"})
try{
const page=await browser.newPage()
await authChecks(page,server.resolvedUrls.local[0],true)
}finally{await browser.close();server.httpServer.closeAllConnections();server.httpServer.close()}
