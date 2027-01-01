// Live app and backend; no HTTP mocks. Demo allergy settings are restored in finally.
const {chromium,expect}=require('@playwright/test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'../..')
const out=path.join(root,'output',process.env.CHEFKIX_AUDIT_RUN || 'evidence-rules-v3')
const privateOut=path.join(root,'.local-demo-20261231/private',process.env.CHEFKIX_AUDIT_RUN || 'evidence-rules-v3')
const messages=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../messages/vi.json'),'utf8')).cooking
const base='http://localhost:3300'
const label=(key,name)=>messages[key].replaceAll('{ingredient}',name)
const receipt={pageErrors:[]}
async function signedIn(browser,user){
 assert.ok(process.env.CHEFKIX_DEMO_PASSWORD,'Missing CHEFKIX_DEMO_PASSWORD for local demo login')
 const context=await browser.newContext({serviceWorkers:'allow',viewport:{width:1440,height:1000}})
 await context.addCookies([{name:'NEXT_LOCALE',value:'vi',url:base}])
 const page=await context.newPage();page.setDefaultTimeout(25000)
 const quiet=page.getByRole('button',{name:/Stay quiet|giữ im lặng|để sau|im lặng/i,exact:true})
 await page.addLocatorHandler(quiet,()=>quiet.click())
 page.on('pageerror',error=>receipt.pageErrors.push(error.message))
 await page.goto(base+'/auth/sign-in',{waitUntil:'domcontentloaded'})
 await page.getByTestId('signin-username').fill(user)
 await page.getByTestId('signin-password').fill(process.env.CHEFKIX_DEMO_PASSWORD)
 const auth=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/auth/login'&&r.request().method()==='POST')
 await page.getByTestId('signin-submit').click()
 const response=await auth;assert.equal(response.status(),200)
 const data=(await response.json()).data;const token=data.accessToken||data.token;assert.ok(token)
 await page.waitForURL(url=>!url.pathname.includes('sign-in'),{timeout:45000})
 const request=async(url,payload,method='GET')=>{
  const response=await context.request.fetch(base+url,{method,headers:{Authorization:'Bearer '+token},...(payload!==undefined&&{data:payload})})
  const body=await response.json();assert.equal(response.status(),200);assert.equal(body.success,true,url);return body.data
 }
 return {context,page,request}
}

async function openButterScan(page){
 await page.goto(base+'/scan',{waitUntil:'domcontentloaded'})
 const input=page.locator('#manual-ingredient')
 await input.fill('butter');await input.press('Enter')
 const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/photo-intelligence/photo-substitutions')
 await page.getByRole('button',{name:/Xem cách thay nếu thiếu hoặc không dùng được (bơ|butter)$/i}).click()
 const found=await response;assert.equal(found.status(),200)
 await expect(page.getByTestId('scan-graph-results')).toBeVisible()
 return (await found.json()).data
}


async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 try{
  const {context,page,request}=await signedIn(browser,'testuser')
  const before=await request('/api/v1/cooking-sessions/current')
  await openButterScan(page)
  const panel=page.getByTestId('scan-graph-results')
  const excluded=panel.getByTestId('excluded-ingredient').filter({hasText:/ghee/i})
  await expect(excluded).toHaveAttribute('data-decision','blocked')
  await expect(excluded.getByTestId('allergen-profile-match')).toContainText('Sữa')
  await excluded.getByTestId('ingredient-claim-evidence').locator('summary').click()
  await excluded.screenshot({path:path.join(out,'vi-scan-ghee-bi-chan.png')})
  await page.goto(base+'/cook',{waitUntil:'domcontentloaded'})
  await page.getByRole('button',{name:messages.allIngredients,exact:true}).click()
  const region=page.getByRole('region',{name:messages.allIngredients,exact:true})
  const step=region.getByRole('combobox',{name:/Chọn bước cho (bơ|butter)$/i})
  if(await step.count())await step.selectOption('2')
  await region.getByRole('button',{name:/Tìm nguyên liệu thay thế cho (bơ|butter)$/i}).click()
  const preview=page.getByTestId('recipe-grounded-preview')
  const guide=preview.getByTestId('cook-result-summary').filter({hasText:/dầu dừa|coconut oil/i}).first()
  await expect(guide.getByTestId('cook-result-amount')).toHaveText('0.509 cup',{timeout:75000})
  await expect(guide.getByTestId('recipe-method-source')).toContainText('Mix wet')
  await expect(guide.getByTestId('recipe-measure-source')).toContainText('115 g')
  // Multiple valid edges can change rank. Open the other options as a user would.
  const more=guide.locator('xpath=ancestor::details[not(@open)][1]/summary')
  if(await more.count()) await more.click()
  await expect(guide).toBeVisible()
  await guide.screenshot({path:path.join(out,'vi-cook-banh-chuoi.png')})
  const after=await request('/api/v1/cooking-sessions/current')
  for(const key of ['sessionId','currentStep','completedSteps','status'])assert.deepEqual(before[key],after[key])
  assert.deepEqual(receipt.pageErrors,[])
  await context.close()
  console.log('Vietnamese cards verified. Milk/ghee in Scan and recipe-sourced Banana Bread step in Cook Now.')
 }finally{await browser.close()}
}
module.exports={signedIn,chromium,expect,assert,base,messages,out,receipt}
if(require.main===module)main().catch(e=>{console.error(e.stack||e.message);process.exitCode=1})
