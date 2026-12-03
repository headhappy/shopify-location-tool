// Exercise actual label UI and Chromium print page size with no live Shopify calls.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
const root=process.cwd();
const server=createServer(async(req,res)=>{
 try{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/api/labels/locations'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({locations:[]}));}
  const file=p.startsWith('/vendor/bwip-js/')?path.join(root,'node_modules/bwip-js/dist',path.basename(p)):path.join(root,'public',p.slice(1));
  const type=p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':'text/html';
  res.setHeader('Content-Type',type);res.end(await readFile(file));
 }catch(e){res.statusCode=404;res.end(String(e));}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.print=()=>{window.__printCalls=(window.__printCalls||0)+1;};});
 await page.goto('http://127.0.0.1:'+server.address().port+'/label-station.html');
 await page.waitForFunction(()=>document.querySelector('#labelPreview .label-page')&&window.bwipjs?.toSVG);
 const assertWidth=async w=>{
  const mm=await page.locator('#labelPreview .label-page').evaluate(el=>parseFloat(getComputedStyle(el).width)*25.4/96);
  assert.ok(Math.abs(mm-w)<.05,'Preview width: '+mm);
  assert.equal(await page.locator('#previewLabelSize').textContent(),w+' × 25 mm');
 };
 await assertWidth(40);
 await page.selectOption('#labelSize','50');await assertWidth(50);
 await page.reload();await page.waitForFunction(()=>document.querySelector('#labelPreview .label-page'));
 assert.equal(await page.locator('#labelSize').inputValue(),'50');await assertWidth(50);
 await page.selectOption('#locationCodeStyle','qr');
 await page.locator('#manualLocationForm').evaluate(el=>el.closest('details').open=true);
 await page.fill('#manualLocationCode','BLUE 2 BIN 1');
 await page.locator('#manualLocationForm button').click();
 await page.waitForSelector('#labelPreview .location-qr-symbol svg');
 assert.equal(await page.locator('#labelPreview .location-code-readable').getAttribute('aria-label'),'BLUE 2 BIN 1');
 assert.equal(await page.locator('#labelPreview .location-qr-symbol').getAttribute('title'),'BLUE 2 BIN 1');
 await page.locator('#queueList input[data-role="copies"]').fill('2');
 await page.locator('#queueList input[data-role="copies"]').press('Tab');
 for(const w of [50,40]){
  await page.selectOption('#labelSize',String(w));await assertWidth(w);
  const before=await page.evaluate(()=>window.__printCalls||0);
  await page.click('#printQueueBtn');await page.waitForFunction(n=>(window.__printCalls||0)>n,before);
  assert.equal(await page.locator('#printSheet .label-page').count(),2);
  const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true});
  const boxes=[...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
  assert.ok(boxes.length>=2,'Expected two physical PDF pages');
  for(const box of boxes){assert.ok(Math.abs(Number(box[1])-w*72/25.4)<1.5,'Wrong paper width '+box[1]);assert.ok(Math.abs(Number(box[2])-25*72/25.4)<1.5,'Wrong paper height '+box[2]);}
  assert.equal(await page.locator('#queueList .queue-row').count(),1);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: both physical paper sizes, persisted preference, QR payload and retained two-copy queue');
}finally{await browser.close();await new Promise(r=>server.close(r));}
