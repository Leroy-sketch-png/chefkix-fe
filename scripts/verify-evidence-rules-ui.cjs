// Live app and backend; no HTTP mocks. Demo allergy settings are restored in finally.
const {chromium,expect}=require('@playwright/test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'../..')
const out=path.join(root,'output',process.env.CHEFKIX_AUDIT_RUN || 'evidence-rules-v3')
const privateOut=path.join(root,'.local-demo-20261231/private',process.env.CHEFKIX_AUDIT_RUN || 'evidence-rules-v3')
const messages=JSON.parse(fs.readFileSync(path.join(root,'.local-demo-20261231/chefkix-fe/messages/en.json'),'utf8')).cooking
const base='http://localhost:3300'
const label=(key,name)=>messages[key].replaceAll('{ingredient}',name)
const receipt=process.argv.includes('--cook-only')
 ? JSON.parse(fs.readFileSync(path.join(out,'live-ui-acceptance.json'),'utf8'))
 : {scope:'Real app, backend profile and candidate policy; no response interception and no cooking-choice application',pageErrors:[],scan:{},cook:{}}
const save=()=>fs.writeFileSync(path.join(out,'live-ui-acceptance.json'),JSON.stringify(receipt,null,2)+'\n')

async function signedIn(browser,user){
 const context=await browser.newContext({serviceWorkers:'allow',viewport:{width:1440,height:1000}})
 await context.addCookies([{name:'NEXT_LOCALE',value:'en',url:base}])
 const page=await context.newPage();page.setDefaultTimeout(25000)
 const quiet=page.getByRole('button',{name:'Stay quiet',exact:true})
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
 await page.getByRole('button',{name:label('scanFindGraphSubstitutionsForIngredient','butter'),exact:true}).click()
 const found=await response;assert.equal(found.status(),200)
 await expect(page.getByTestId('scan-graph-results')).toBeVisible()
 return (await found.json()).data
}

async function scan(browser){
 const {context,page,request}=await signedIn(browser,'chef_minh')
 const row=receipt.scan
 let original
 try{
  original=await request('/api/v1/auth/settings/cooking')
  fs.writeFileSync(path.join(privateOut,'ui-preferences-before.json'),JSON.stringify(original,null,2))
  assert.ok(Array.isArray(original.allergies));assert.ok(!original.allergies.includes('milk'))
  const graph=await openButterScan(page)
  const panel=page.getByTestId('scan-graph-results')
  const ghee=panel.locator('li').filter({has:page.getByTestId('allergen-present-groups')}).filter({hasText:/ghee/i}).first()
  await expect(ghee.getByTestId('allergen-present-groups')).toHaveText(/Milk/,{timeout:45000})
  row.gheeSourceGroup=await ghee.getByTestId('allergen-present-groups').innerText()
  row.profileStatus=await ghee.getByTestId('allergen-profile-match').innerText()
  row.profileDecision=await ghee.getByTestId('backend-allergen-assessment').getAttribute('data-decision')
  row.groupRows=await ghee.locator('[data-group-id]').count();assert.equal(row.groupRows,15)
  row.sourceLinks=await ghee.getByTestId('allergen-evidence-sources').locator('a').evaluateAll(xs=>xs.map(a=>({title:a.textContent,url:a.href})))
  assert.ok(row.sourceLinks.some(s=>s.url.includes('common-allergens/milk')))
  const measure=ghee.getByTestId('ingredient-clarification')
  for(const [mass,expected] of [[100,'81.1 g'],[200,'162.2 g']]){
   if(mass===200) await measure.getByRole('button',{name:'Edit supplied information'}).click()
   await measure.locator('[data-field="quantity"]').fill(String(mass))
   await measure.locator('[data-field="unit"]').selectOption('g')
   await measure.locator('[data-field="operation"]').selectOption('cooked_sauce')
   await measure.getByRole('button',{name:'Recalculate'}).click()
   await expect(ghee.getByTestId('backend-policy-amount')).toContainText(expected,{timeout:45000})
   row['amount'+mass+'g']=await ghee.getByTestId('backend-policy-amount').innerText()
  }
  row.quantityScales=true
  await ghee.scrollIntoViewIfNeeded()
  await page.screenshot({path:path.join(out,'scan-ghee-groups-desktop.png'),fullPage:false})
  await page.setViewportSize({width:390,height:844});await ghee.scrollIntoViewIfNeeded()
  row.mobileHorizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
  await page.screenshot({path:path.join(out,'scan-ghee-groups-mobile.png'),fullPage:false})
  assert.equal(row.mobileHorizontalOverflow,false)
  await page.setViewportSize({width:1440,height:1000})
  await request('/api/v1/auth/settings/cooking',{allergies:['milk']},'PUT')
  const blocked=await openButterScan(page)
  row.savedMilkAccepted=blocked.candidates.map(c=>c.alternative)
  row.savedMilkBlockedCount=blocked.blockedCount
  assert.ok(blocked.blockedCount>=1)
  assert.ok(row.savedMilkAccepted.every(name=>!name.toLowerCase().includes('ghee')))
  const filtered=page.getByTestId('scan-graph-results')
  await expect(filtered.getByTestId('allergen-profile-groups').first()).toHaveText(/Milk/,{timeout:45000})
  const excluded=filtered.getByTestId('excluded-ingredient').filter({hasText:/ghee/i})
  await expect(excluded).toHaveAttribute('data-decision','blocked')
  await expect(excluded.locator('button[disabled]')).toBeDisabled()
  await expect(excluded.getByTestId('allergen-profile-match')).toContainText(/Milk/i)
  await excluded.getByTestId('ingredient-claim-evidence').locator('summary').click()
  row.excludedSources=await excluded.locator('a').evaluateAll(xs=>xs.map(a=>({url:a.href,reason:a.textContent})))
  assert.ok(row.excludedSources.some(x=>x.reason.includes('64')))
  assert.ok(row.excludedSources.some(x=>x.url.includes('common-allergens/milk')))
  await expect(excluded.getByTestId('backend-policy-amount')).toHaveCount(0)
  await excluded.scrollIntoViewIfNeeded()
  await page.screenshot({path:path.join(out,'scan-saved-milk-filtered.png'),fullPage:false})
  row.savedMilkGheeVisibleAndDisabled=true
 }catch(error){
  row.error=error.message
  fs.writeFileSync(path.join(privateOut,'scan-ui-failure.txt'),await page.locator('body').innerText())
  await page.screenshot({path:path.join(out,'scan-inspection.png')}).catch(()=>{})
  throw error
 }finally{
  if(original){
   await request('/api/v1/auth/settings/cooking',{allergies:original.allergies},'PUT')
   assert.deepEqual(await request('/api/v1/auth/settings/cooking'),original)
   row.profileRestored=true
  }
  save();await context.close()
 }
 row.passed=true;save();console.log('Scan UI: milk source and 15 sourced groups visible; saved milk explains and disables ghee; profile restored.')
}

async function cook(browser){
 const {context,page,request}=await signedIn(browser,'testuser')
 receipt.cook={}
 const row=receipt.cook;let before
 try{
  const saved=await request('/api/v1/auth/me')
  row.profileHasMilk=(saved.allergenFlags??[]).some(flag=>['milk','dairy','sữa'].includes(flag))
  before=await request('/api/v1/cooking-sessions/current')
  fs.writeFileSync(path.join(privateOut,'cooking-before-ui.json'),JSON.stringify(before,null,2))
  assert.equal(before.status,'in_progress')
  row.recipe=before.recipe.title;row.stepBefore=before.currentStep
  row.backendPolicyCalls=0
  page.on('response',response=>{if(new URL(response.url()).pathname==='/api/v1/knowledge/ingredient-policy/evaluate')row.backendPolicyCalls++})
  await page.goto(base+'/cook',{waitUntil:'domcontentloaded'})
  await page.getByRole('button',{name:'All ingredients',exact:true}).click({timeout:45000})
  const region=page.getByRole('region',{name:'All ingredients',exact:true})
  const step=region.getByRole('combobox',{name:label('chooseIngredientChoiceStepFor','Butter'),exact:true})
  if(await step.count())await step.selectOption('2')
  await region.getByRole('button',{name:'Find a substitute for Butter',exact:true}).click()
  const preview=page.getByTestId('recipe-grounded-preview')
  await expect(preview).toBeAttached({timeout:90000})
  await preview.locator('li > details').evaluateAll(xs=>xs.forEach(e=>{e.open=true}))
  await expect(preview.getByTestId('allergen-profile-match').first()).toBeVisible({timeout:60000})
  const gheeSummary=preview.getByTestId('cook-result-summary').filter({hasText:/ghee/i})
  if(row.profileHasMilk){
   assert.equal(await gheeSummary.count(),0,'Saved milk allergy must withhold ghee from Cook Now')
   const excluded=page.getByTestId('excluded-ingredient').filter({hasText:/ghee/i})
   await expect(excluded).toHaveAttribute('data-decision','blocked')
   await expect(excluded.locator('button[disabled]')).toBeDisabled()
   await expect(excluded.getByTestId('allergen-profile-match')).toContainText(/Milk/i)
   row.savedMilkGheeVisibleAndDisabled=true
   const proof=await request('/api/v1/knowledge/ingredient-policy/evaluate',{original:'butter',candidates:['ghee']},'POST')
   const a=proof.results[0].allergenAssessment
   assert.equal(a.decision,'blocked');assert.deepEqual(a.matchedAllergens,['milk'])
   row.gheeBlockedAssessment={decision:a.decision,presentGroups:a.presentGroups,matchedAllergens:a.matchedAllergens,sources:a.sources}
  }
  const summary=await gheeSummary.count()?gheeSummary.first():preview.getByTestId('cook-result-summary').first()
  await expect(summary.getByTestId('cook-result-amount')).not.toHaveText(/Provide this step|No verified amount|Chưa có lượng/,{timeout:45000})
  row.amount=await summary.getByTestId('cook-result-amount').innerText()
  assert.match(row.amount,/\d/)
  await expect(summary.getByTestId('recipe-measure-source')).toContainText('115 g')
  await expect(summary.locator('[data-field]')).toHaveCount(0)
  row.recipeMethod=await summary.getByTestId('recipe-method-source').innerText()
  assert.match(row.recipeMethod,/butter/i)
  row.recipeAmount=await summary.getByTestId('recipe-measure-source').innerText()
  row.method=await summary.getByTestId('cook-result-method').innerText()
  row.presentGroups=await summary.getByTestId('allergen-present-groups').innerText()
  row.profileMatch=await summary.getByTestId('allergen-profile-match').innerText()
  row.profileGroups=await summary.getByTestId('allergen-profile-groups').innerText()
  row.decision=await summary.getByTestId('backend-allergen-assessment').getAttribute('data-decision')
  assert.equal(row.decision,'allow_bounded')
  row.groupRows=await summary.locator('[data-group-id]').count();assert.equal(row.groupRows,15)
  row.sourceLinks=await summary.getByTestId('allergen-evidence-sources').locator('a').evaluateAll(xs=>xs.map(a=>({title:a.textContent,url:a.href})))
  assert.ok(row.sourceLinks.length>0)
  if(row.profileHasMilk)assert.match(row.profileGroups,/Milk/)
  row.legacyBadgeCount=await preview.locator('[data-testid^="allergen-safety-"]').count();assert.equal(row.legacyBadgeCount,0)
  await summary.scrollIntoViewIfNeeded()
  await page.screenshot({path:path.join(out,'cook-ghee-groups-desktop.png'),fullPage:false})
  await page.setViewportSize({width:390,height:844});await summary.scrollIntoViewIfNeeded()
  row.mobileHorizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
  await page.screenshot({path:path.join(out,'cook-ghee-groups-mobile.png'),fullPage:false})
  assert.equal(row.mobileHorizontalOverflow,false)
  await page.setViewportSize({width:1440,height:1000})
  await openButterScan(page)
  const scanResults=page.getByTestId('scan-graph-results')
  const chooser=scanResults.getByTestId('scan-recipe-context').first()
  await expect(chooser).toBeVisible()
  await chooser.locator('summary').click()
  await chooser.getByTestId('scan-recipe-step').selectOption('2')
  const scanCard=scanResults.locator('li').filter({has:page.getByTestId('backend-policy-amount')}).filter({hasText:/coconut oil/i}).first()
  await expect(scanCard.getByTestId('recipe-measure-source')).toContainText('115 g',{timeout:45000})
  await expect(scanCard.getByTestId('backend-policy-amount')).toHaveText(row.amount)
  await expect(scanCard.locator('[data-field]')).toHaveCount(0)
  await expect(scanCard.getByTestId('recipe-method-source')).toHaveText(row.recipeMethod)
  row.sameRecipeScanAmount=await scanCard.getByTestId('backend-policy-amount').innerText()
  await scanCard.scrollIntoViewIfNeeded()
  await page.screenshot({path:path.join(out,'scan-same-recipe.png')})
  row.passed=true
 }catch(error){
  row.error=error.message
  fs.writeFileSync(path.join(privateOut,'cook-ui-failure.txt'),await page.locator('body').innerText())
  await page.screenshot({path:path.join(out,'cook-inspection.png')}).catch(()=>{})
  throw error
 }finally{
  if(before){
   const after=await request('/api/v1/cooking-sessions/current')
   fs.writeFileSync(path.join(privateOut,'cooking-after-ui.json'),JSON.stringify(after,null,2))
   row.progressPreserved=JSON.stringify([before.sessionId,before.currentStep,before.completedSteps,before.status])===JSON.stringify([after.sessionId,after.currentStep,after.completedSteps,after.status])
   assert.equal(row.progressPreserved,true)
  }
  save();await context.close()
 }
 console.log('Cook Now UI: saved profile respected, source groups and references visible, legacy badge absent, progress preserved.')
}

async function reviewedTomato(browser) {
 const {context,page} = await signedIn(browser,'chef_minh')
 try {
  await page.goto(base+'/scan',{waitUntil:'domcontentloaded'})
  const input = page.locator('#manual-ingredient')
  await input.fill('tomato paste')
  await input.press('Enter')
  await page.getByRole('button',{name:label('scanFindGraphSubstitutionsForIngredient','tomato paste'),exact:true}).click()
  const card = page.getByTestId('scan-graph-results').locator('li').filter({
   has:page.getByTestId('ingredient-clarification'),hasText:/sun-dried tomatoes/i
  }).first()
  const fields = card.getByTestId('ingredient-clarification')
  await fields.locator('[data-field=quantity]').fill('1/2')
  await fields.locator('[data-field=unit]').selectOption('tbsp')
  await fields.locator('[data-field=operation]').selectOption('red_sauce')
  await fields.locator('[data-field=candidateForm]').selectOption('blended')
  await fields.getByRole('button',{name:'Recalculate'}).click()
  await expect(card.getByTestId('backend-policy-amount')).toHaveText('0.5 tbsp')
  await expect(card).toContainText(/finished paste/i)
  const cited = await card.locator('a').evaluateAll(links=>links.some(link=>link.href.includes('redgoldtomatoes.com')))
  assert.equal(cited,true)
  await card.screenshot({path:path.join(out,'tomato-scan.png')})
  fs.writeFileSync(path.join(out,'tomato-scan.json'),JSON.stringify({amount:'0.5 tbsp',form:'blended',redGoldSource:cited,pageErrors:receipt.pageErrors},null,2))
  assert.deepEqual(receipt.pageErrors,[])
 } finally { await context.close() }
}

async function main(){
 const browser=await chromium.launch({channel:'msedge',headless:true})
 if(process.argv.includes('--reviewed-tomato')) {
  try { await reviewedTomato(browser) } finally { await browser.close() }
  return
 }
 try{if(!process.argv.includes('--cook-only'))await scan(browser);await cook(browser);assert.deepEqual(receipt.pageErrors,[]);receipt.completedAtUtc=new Date().toISOString()}
 finally{save();await browser.close()}
}
main().catch(error=>{console.error(error.stack||error.message);process.exitCode=1})
