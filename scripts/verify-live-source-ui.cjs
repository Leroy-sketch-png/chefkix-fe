// Exercise the deployed app. No network response interception or synthetic detections.
const {chromium, expect} = require('@playwright/test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const out = path.join(root, 'output/mapping-live-rollout-20270101')
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'))
const approved = read(path.join(root, 'output/source-integrity-audit-20261231/coverage-after.json')).rows
const messages = read(path.join(root, '.local-demo-20261231/chefkix-fe/messages/en.json'))
const label = (key, values = {}) => Object.entries(values).reduce((s,[k,v]) => s.replaceAll(`{${k}}`,v), messages.cooking[key])

async function main() {
  const formsOnly=process.argv.includes('--forms-only')
  const supplementalOnly=process.argv.includes('--supplemental-only')
  const browser = await chromium.launch({channel:'msedge',headless:true})
  let page
  const result = {scope:'Live app, real authentication, real local image, no mocked HTTP responses', rows:[], selections:[], pageErrors:[], requests:[]}
  try {
    const context = await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'allow'})
    await context.addCookies([{name:'NEXT_LOCALE',value:'en',url:'http://localhost:3300'}])
    page = await context.newPage()
    page.setDefaultTimeout(20000)
    const quiet=page.getByRole('button',{name:'Stay quiet',exact:true})
    await page.addLocatorHandler(quiet,async()=>{
      await quiet.click()
      result.voicePrompt='Chose Stay quiet in this test browser; existing cooking progress was preserved'
    })
    page.on('pageerror',e=>result.pageErrors.push(e.message))
    page.on('response',r=>{
      const p=new URL(r.url()).pathname
      if (p.includes('/ingredient-detection')||p.includes('/photo-substitutions')||p.includes('/knowledge/product/'))
        result.requests.push({path:p,http:r.status()})
    })
    await page.goto('http://localhost:3300/auth/sign-in',{waitUntil:'domcontentloaded',timeout:60000})
    const account=process.env.MAPPING_QA_USER??'chef_minh'
    result.account=account
    await page.getByTestId('signin-username').fill(account)
    await page.getByTestId('signin-password').fill(process.env.CHEFKIX_DEMO_PASSWORD)
    const auth=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/auth/login'&&r.request().method()==='POST')
    await page.getByTestId('signin-submit').click()
    assert.equal((await auth).status(),200)
    await page.waitForURL(u=>!u.pathname.includes('sign-in'),{timeout:45000})
    await page.goto('http://localhost:3300/scan',{waitUntil:'domcontentloaded',timeout:60000})
    await page.getByRole('checkbox',{name:'Scan one ingredient'}).check()
    const detection=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/ingredient-detection'&&r.request().method()==='POST',{timeout:120000})
    await page.getByTestId('ingredient-scanner-file-input').setInputFiles('C:/Users/Windows/Downloads/chefkix-monolith/evidence/m02-supplement-20261215/images/garlic-01.jpg')
    const detected=await detection
    result.detection={http:detected.status(),body:await detected.json()}
    assert.equal(detected.status(),200)
    const names=(result.detection.body.data?.detections??[]).map(x=>x.name)
    const garlic=names.find(x=>x.toLowerCase()==='garlic')
    if (!garlic) throw new Error('Garlic photo was not identified as garlic; do not claim a successful automatic scan')
    await page.getByRole('checkbox',{name:label('scanUseDetection',{ingredient:garlic})}).check()
    const graphResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/photo-intelligence/photo-substitutions',{timeout:45000})
    await page.getByRole('button',{name:label('scanFindGraphSubstitutionsForIngredient',{ingredient:garlic})}).click()
    const graph=await graphResponse
    result.substitutions={http:graph.status(),body:await graph.json()}
    assert.equal(graph.status(),200)
    assert.equal(result.substitutions.body.data.status,'recommendations')
    const panel=page.getByTestId('scan-graph-results')
    const card=panel.locator('ul').first().locator(':scope > li').filter({hasText:/garlic powder/i}).first()
    await card.waitFor({state:'visible'})
    const detail=card.locator('details').filter({has:page.locator('[data-testid="photo-substitution-foodb-crosswalk"]')}).first()
    if (await detail.count()) await detail.evaluate(e=>{e.open=true;e.dispatchEvent(new Event('toggle'))})
    const picker=card.locator('summary').filter({hasText:messages.usdaFoundation.chooseReferenceForms}).first()
    await picker.click()
    const input=card.locator('input[list]').first()
    await input.waitFor({state:'visible'})
    const resolution=card.getByTestId('usda-reference-resolution').first()
    for(const expected of formsOnly||supplementalOnly?[]:approved) {
      await input.fill(expected.name)
      await expect(resolution).toHaveAttribute('data-reference-input',expected.name)
      await expect(resolution).toHaveAttribute('data-reference-status',expected.usdaStatus)
      const actualStatus=await resolution.getAttribute('data-reference-status')
      const actualId=await resolution.getAttribute('data-reference-fdc-id')
      assert.equal(actualId,expected.usdaAutomaticId==null?'':String(expected.usdaAutomaticId))
      const visibleChoices=await resolution.locator('button[data-fdc-id]').evaluateAll(xs=>xs.map(x=>Number(x.getAttribute('data-fdc-id'))))
      if(['needs_form','needs_product'].includes(expected.usdaStatus)) {
        assert.deepEqual(visibleChoices,expected.usdaCandidateIds)
        for(const id of visibleChoices) {
          await resolution.locator(`button[data-fdc-id="${id}"]`).click()
          await expect(resolution).toHaveAttribute('data-reference-fdc-id',String(id))
          result.selections.push({ingredient:expected.name,fdcId:id,passed:true})
        }
      }
      result.rows.push({ingredient:expected.name,expectedStatus:expected.usdaStatus,actualStatus,
        automaticId:actualId||null,visibleChoices,passed:true})
      if(result.rows.length%20===0) console.log('Checked live source picker',result.rows.length)
    }
    for(const item of formsOnly||supplementalOnly?[]:[
      {label:'all-purpose flour',ids:[168894]},
      {label:'unsalted crushed crackers',ids:[]},
      {label:'raw coconut milk',ids:[170172]},
    ]) {
      await input.fill(item.label)
      await expect(resolution).toHaveAttribute('data-reference-input',item.label)
      const ids=await resolution.locator('button[data-fdc-id]').evaluateAll(xs=>xs.map(x=>Number(x.getAttribute('data-fdc-id'))))
      assert.deepEqual(ids,item.ids)
    }
    if(supplementalOnly) {
      const profiles=read(path.join(root,'chefkix-fe/src/features/graph-explorer/data/ingredientCompletionProfiles.json')).profiles
      result.supplementalSelections=[]
      for(const ingredient of [...new Set(profiles.map(p=>p.ingredient))]) {
        await input.fill(ingredient)
        await expect(resolution).toHaveAttribute('data-reference-input',ingredient)
        const summary=card.locator('summary').filter({hasText:messages.usdaFoundation.completionTitle}).first()
        const detail=summary.locator('..')
        await summary.waitFor()
        if(!(await detail.getAttribute('open')!==null))await summary.click()
        assert.equal(await detail.getByTestId('ingredient-completion-selected').count(),0)
        for(const profile of profiles.filter(p=>p.ingredient===ingredient)) {
          await detail.locator(`button[data-completion-profile-id="${profile.id}"]`).click()
          const selected=detail.getByTestId('ingredient-completion-selected')
          await expect(selected).toHaveAttribute('data-completion-profile-id',profile.id)
          await expect(selected).toHaveAttribute('data-completion-stage',profile.stage)
          await expect(selected.getByText(profile.basis,{exact:true})).toBeVisible()
          result.supplementalSelections.push({ingredient,profileId:profile.id,stage:profile.stage,basis:profile.basis,passed:true})
        }
      }
    } else if(formsOnly) {
      await input.fill('garlic')
      await expect(resolution).toHaveAttribute('data-reference-input','garlic')
      await resolution.locator('button[data-fdc-id="169230"]').click()
      const descriptors=read(path.join(root,'chefkix-fe/src/features/graph-explorer/data/foodbFormReferences.json'))
      const catalog=read(path.join(root,'chefkix-monolith/culinary/src/main/resources/knowledge/foodb-form-evidence-v1.json'))
      const first=descriptors.forms.find(f=>f.ingredients.includes('garlic')&&f.parentFoodId==='8'&&f.status==='available')
      const second=descriptors.forms.find(f=>f.ingredients.includes('garlic powder')&&f.parentFoodId==='8'&&f.status==='available')
      assert.ok(first&&second)
      const summary=card.locator('summary').filter({hasText:messages.usdaFoundation.foodbFormsTitle}).first()
      await summary.click()
      const evidence=summary.locator('..')
      await evidence.locator('select').nth(0).selectOption(first.formId)
      await evidence.locator('select').nth(1).selectOption(second.formId)
      const a=catalog.forms.find(f=>f.formId===first.formId).compounds
      const b=catalog.forms.find(f=>f.formId===second.formId).compounds
      const shared=a.filter(x=>b.some(y=>x.id===y.id&&x.name===y.name)).length
      const sharedText=messages.usdaFoundation.foodbSharedCount.replace('{count}',String(shared))
      await expect(evidence.getByText(sharedText,{exact:true})).toBeVisible({timeout:30000})
      result.formEvidence={firstForm:first.formId,secondForm:second.formId,sharedCount:shared,catalogSha256:descriptors.catalogSha256}
    } else {
      await input.fill('coconut aminos')
      await expect(resolution).toHaveAttribute('data-reference-input','coconut aminos')
      await expect(resolution.getByText(/invalid source code/)).toBeVisible()
    }
    const screenshotPrefix=supplementalOnly?'live-supplemental-profiles':formsOnly?'live-garlic-form-evidence':'live-source-picker'
    await card.scrollIntoViewIfNeeded()
    await page.screenshot({path:path.join(out,screenshotPrefix+'-desktop.png'),fullPage:false})
    await page.setViewportSize({width:390,height:844})
    await input.scrollIntoViewIfNeeded()
    result.mobileHorizontalOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth)
    await page.screenshot({path:path.join(out,screenshotPrefix+'-mobile.png'),fullPage:false})
    assert.equal(result.mobileHorizontalOverflow,false)
    result.completed=true
    console.log(JSON.stringify({ingredients:result.rows.length,confirmedSelections:result.selections.length,pageErrors:result.pageErrors,mobileHorizontalOverflow:result.mobileHorizontalOverflow}))
  } catch (error) {
    result.failure=error.message
    if(page) {
      fs.writeFileSync(path.join(out,'live-ui-failure.txt'),await page.locator('body').innerText().catch(()=>''))
      await page.screenshot({path:path.join(out,'live-ui-failure.png'),fullPage:false}).catch(()=>{})
    }
    throw error
  } finally {
    fs.writeFileSync(path.join(out,supplementalOnly?'live-ui-supplemental-13.json':formsOnly?'live-ui-form-evidence.json':'live-ui-79.json'),JSON.stringify(result,null,2)+'\n')
    await browser.close()
  }
}
main().catch(e=>{console.error(e.stack??e.message);process.exitCode=1})
