import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests/e2e',fullyParallel:false,workers:1,timeout:60000,
  expect:{timeout:10000},retries:process.env.CI?1:0,
  reporter:process.env.CI?[['list'],['html',{open:'never'}]]:'list',
  use:{baseURL:'http://svog.test:4180',locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width:1280,height:800},reducedMotion:'reduce',trace:'retain-on-failure',screenshot:'only-on-failure'},
  projects:[{name:'chromium',use:{browserName:'chromium',channel:process.platform==='win32'?'msedge':undefined,launchOptions:{args:['--host-resolver-rules=MAP svog.test 127.0.0.1','--no-proxy-server']}}}],
  webServer:{command:'node tests/e2e/server.mjs',url:'http://127.0.0.1:4180/health',reuseExistingServer:false,timeout:30000}
});
