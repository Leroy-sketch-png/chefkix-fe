// Real deployed UI, real photos, saved demo profiles. No response mocks.
const {chromium, expect} = require('@playwright/test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')
const out = path.join(root, 'output/ingredient-policy-acceptance-20270101')
const privateOut = path.join(root, '.local-demo-20261231/private/ingredient-policy-20270101')
const messages = JSON.parse(fs.readFileSync(path.join(root, '.local-demo-20261231/chefkix-fe/messages/en.json'), 'utf8')).cooking
const label = (key, name) => messages[key].replaceAll('{ingredient}', name)
const base = 'http://localhost:3300'
const previousReceipt = process.argv.includes('--cook-only') && fs.existsSync(path.join(out, 'live-ui-acceptance.json'))
  ? JSON.parse(fs.readFileSync(path.join(out, 'live-ui-acceptance.json'), 'utf8')) : null
const receipt = previousReceipt || {scope: 'Live UI, actual local photos and saved profiles; no mocked HTTP and no cooking-choice application', scan: [], cook: {}, pageErrors: []}
const save = () => fs.writeFileSync(path.join(out, 'live-ui-acceptance.json'), JSON.stringify(receipt, null, 2) + '\n')

async function signedIn(browser, account) {
  const context = await browser.newContext({serviceWorkers: 'allow', viewport: {width: 1440, height: 1000}})
  await context.addCookies([{name: 'NEXT_LOCALE', value: 'en', url: base}])
  const page = await context.newPage()
  page.setDefaultTimeout(25000)
  const quiet = page.getByRole('button', {name: 'Stay quiet', exact: true})
  await page.addLocatorHandler(quiet, () => quiet.click())
  page.on('pageerror', e => receipt.pageErrors.push({account, message: e.message}))
  await page.goto(base + '/auth/sign-in', {waitUntil: 'domcontentloaded'})
  await page.getByTestId('signin-username').fill(account)
  await page.getByTestId('signin-password').fill(process.env.CHEFKIX_DEMO_PASSWORD)
  const auth = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST')
  await page.getByTestId('signin-submit').click()
  const response = await auth
  assert.equal(response.status(), 200)
  const data = (await response.json()).data
  const token = data.accessToken || data.token
  assert.ok(token)
  await page.waitForURL(u => !u.pathname.includes('sign-in'), {timeout: 45000})
  return {context, page, token}
}

async function scan(browser) {
  const {context, page} = await signedIn(browser, 'chef_minh')
  try {
    for (const [ingredient, file] of [
      ['garlic', 'm02-supplement-20261215/images/garlic-01.jpg'],
      ['tomato', 'm02-supplement-20261215/images/tomato-01.jpg'],
      ['lemon', 'm02-baseline-20261214/images/lemon_white_studio.jpg'],
      ['rice', 'm02-baseline-20261214/images/rice_bowl_raw.jpg'],
    ]) {
      const row = {ingredient, file, singleIngredientReview: true, graphRequests: 0, policyResponses: []}
      receipt.scan.push(row)
      const onRequest = r => {if (new URL(r.url()).pathname === '/api/photo-intelligence/photo-substitutions') row.graphRequests++}
      const onResponse = async r => {
        if (new URL(r.url()).pathname === '/api/v1/knowledge/ingredient-policy/evaluate') {
          try {row.policyResponses.push({http: r.status(), data: (await r.json()).data})} catch {}
        }
      }
      page.on('request', onRequest); page.on('response', onResponse)
      try {
        await page.goto(base + '/scan', {waitUntil: 'domcontentloaded'})
        await page.getByRole('checkbox', {name: 'Scan one ingredient'}).check()
        const detected = page.waitForResponse(r => new URL(r.url()).pathname === '/api/ingredient-detection', {timeout: 120000})
        await page.getByTestId('ingredient-scanner-file-input').setInputFiles('C:/Users/Windows/Downloads/chefkix-monolith/evidence/' + file)
        const response = await detected
        row.scanHttp = response.status(); row.rawDetection = await response.json()
        assert.equal(row.scanHttp, 200)
        const choice = page.getByRole('checkbox', {name: new RegExp('^Use ' + ingredient + ' in recipe search$', 'i')}).first()
        await expect(choice).toBeVisible({timeout: 30000})
        row.choicesInitiallyUnchecked = await page.locator('input[type="checkbox"][aria-label]').evaluateAll(xs => xs.every(x => !x.checked))
        row.graphRequestsBeforeConfirmation = row.graphRequests
        assert.equal(row.graphRequestsBeforeConfirmation, 0)
        assert.equal(row.choicesInitiallyUnchecked, true)
        const name = (await choice.getAttribute('aria-label')).replace(/^Use /, '').replace(/ in recipe search$/, '')
        await choice.check()
        const graph = page.waitForResponse(r => new URL(r.url()).pathname === '/api/photo-intelligence/photo-substitutions', {timeout: 60000})
        await page.getByRole('button', {name: label('scanFindGraphSubstitutionsForIngredient', name), exact: true}).click()
        const graphResponse = await graph
        row.graphHttp = graphResponse.status(); row.graph = (await graphResponse.json()).data
        assert.equal(row.graphHttp, 200)
        const panel = page.getByTestId('scan-graph-results')
        await expect(panel).toBeVisible()
        if (row.graph.candidates?.length) {
          const policy = panel.getByTestId('backend-ingredient-policy').first()
          await expect(policy).toBeVisible({timeout: 45000})
          row.policyDecision = await policy.getAttribute('data-allergen-decision')
          row.guidanceStatus = await policy.getAttribute('data-guidance-status')
          row.amount = await panel.getByTestId('backend-policy-amount').first().innerText()
          row.method = await panel.getByTestId('backend-policy-method').first().innerText()
          assert.ok(row.amount.trim() && row.method.trim())
          row.sourceLinks = await policy.locator('a').evaluateAll(xs => xs.map(a => ({title: a.textContent, url: a.href})))
          assert.ok(row.sourceLinks.length)
          await policy.scrollIntoViewIfNeeded()
        }
        await page.screenshot({path: path.join(out, `scan-${ingredient}-desktop.png`), fullPage: false})
        if (ingredient === 'garlic') {
          await page.setViewportSize({width: 390, height: 844})
          row.mobileHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
          await panel.scrollIntoViewIfNeeded()
          await page.screenshot({path: path.join(out, 'scan-garlic-mobile.png'), fullPage: false})
          await page.setViewportSize({width: 1440, height: 1000})
        }
        row.passed = true
        console.log(JSON.stringify({flow: 'scan', ingredient, status: row.graph.status, guidance: row.guidanceStatus, passed: true}))
      } finally {
        page.off('request', onRequest); page.off('response', onResponse); save()
      }
    }
  } finally {await context.close()}
}

async function cook(browser) {
  const {context, page, token} = await signedIn(browser, 'testuser')
  console.log('Cook UI: signed in to the existing restricted demo profile')
  const headers = {Authorization: 'Bearer ' + token}
  const row = receipt.cook
  row.passed = false
  delete row.error
  const current = async () => (await (await context.request.get(base + '/api/v1/cooking-sessions/current', {headers})).json()).data
  let before
  try {
    before = await current()
    fs.writeFileSync(path.join(privateOut, 'cooking-session-before-ui.json'), JSON.stringify(before, null, 2))
    assert.equal(before?.status, 'in_progress', 'Use the existing demo session; do not create or replace a session')
    row.recipe = before.recipe?.title; row.stepBefore = before.currentStep
    console.log(JSON.stringify({flow: 'cook', phase: 'session_read', recipe: row.recipe, step: row.stepBefore}))
    row.policyRequests = []
    row.discoveryCalls = []
    page.on('response', async r => {
      if (new URL(r.url()).pathname === '/api/v1/knowledge/ingredient-policy/evaluate') {
        try {row.policyRequests.push({http: r.status(), input: r.request().postDataJSON(), result: (await r.json()).data})} catch {}
      } else if (r.request().method() === 'POST' && /substitution/.test(new URL(r.url()).pathname)) {
        try {
          const input = r.request().postDataJSON()
          const body = await r.json()
          row.discoveryCalls.push({path: new URL(r.url()).pathname, http: r.status(), success: body.success,
            original: input.ingredient, currentStep: input.current_step,
            candidateSlate: input.candidate_slate?.map(x => x.name),
            disposition: body.data?.discoveryDisposition, provider: body.data?.discoveryProvider,
            returnedNames: body.data?.substitutions?.map(x => x.name), message: body.message})
          console.log(JSON.stringify({flow: 'cook', phase: 'discovery_response', http: r.status(), disposition: body.data?.discoveryDisposition}))
        } catch {}
      }
    })
    await page.goto(base + '/cook', {waitUntil: 'domcontentloaded'})
    await page.getByRole('button', {name: 'All ingredients', exact: true}).click({timeout: 45000})
    console.log('Cook UI: opened ingredient list')
    const region = page.getByRole('region', {name: 'All ingredients', exact: true})
    await expect(region).toBeVisible()
    fs.writeFileSync(path.join(privateOut, 'cook-ingredient-list-ui.txt'), await region.innerText())
    const stepPicker = region.getByRole('combobox', {name: label('chooseIngredientChoiceStepFor', 'Eggs'), exact: true})
    if (await stepPicker.count()) {
      await stepPicker.selectOption('2')
      row.previewTargetStep = 2
    }
    console.log('Cook UI: selected preview step without navigating cooking progress')
    const target = region.getByRole('button', {name: /^Find a substitute for eggs?$/i}).first()
    await target.scrollIntoViewIfNeeded({timeout: 15000})
    row.targetEnabled = await target.isEnabled()
    assert.equal(row.targetEnabled, true, 'Select a valid existing recipe step before requesting a substitution')
    await target.click()
    console.log('Cook UI: opened replacement discovery')
    const recipeOptions = page.getByTestId('cook-recipe-options')
    await expect(recipeOptions).toBeAttached({timeout: 45000})
    if (!(await recipeOptions.getAttribute('open') !== null)) await recipeOptions.locator('summary').first().click()
    await expect(page.getByTestId('backend-ingredient-policy').first()).toBeVisible({timeout: 60000})
    const summary = page.getByTestId('cook-result-summary').first()
    row.amount = await summary.getByTestId('cook-result-amount').innerText()
    row.method = await summary.getByTestId('cook-result-method').innerText()
    assert.ok(row.amount.trim() && row.method.trim())
    row.policyDecision = await summary.getByTestId('backend-ingredient-policy').getAttribute('data-allergen-decision')
    row.guidanceStatus = await summary.getByTestId('backend-ingredient-policy').getAttribute('data-guidance-status')
    row.sourceLinks = await summary.locator('a').evaluateAll(xs => xs.map(a => ({title: a.textContent, url: a.href})))
    await summary.scrollIntoViewIfNeeded()
    await page.screenshot({path: path.join(out, 'cook-now-desktop.png'), fullPage: false})
    await page.setViewportSize({width: 390, height: 844})
    await summary.scrollIntoViewIfNeeded()
    row.mobileHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
    await page.screenshot({path: path.join(out, 'cook-now-mobile.png'), fullPage: false})
    row.passed = true
  } catch (error) {
    row.error = error.message
    fs.writeFileSync(path.join(privateOut, 'cook-ui-failure.txt'), await page.locator('body').innerText())
    await page.screenshot({path: path.join(out, 'cook-now-inspection.png'), fullPage: false}).catch(() => {})
    throw error
  } finally {
    if (before) {
      const after = await current()
      fs.writeFileSync(path.join(privateOut, 'cooking-session-after-ui.json'), JSON.stringify(after, null, 2))
      row.stepAfter = after?.currentStep
      row.progressPreserved = JSON.stringify([before.sessionId, before.currentStep, before.completedSteps, before.status]) === JSON.stringify([after?.sessionId, after?.currentStep, after?.completedSteps, after?.status])
      assert.equal(row.progressPreserved, true)
    }
    save(); await context.close()
  }
  console.log(JSON.stringify({flow: 'cook', recipe: row.recipe, passed: row.passed, progressPreserved: row.progressPreserved}))
}

async function main() {
  const browser = await chromium.launch({channel: 'msedge', headless: true})
  try {
    if (!process.argv.includes('--cook-only')) await scan(browser)
    await cook(browser)
    assert.equal(receipt.pageErrors.length, 0)
    receipt.completedAtUtc = new Date().toISOString()
  } finally {save(); await browser.close()}
}
main().catch(error => {console.error(error.stack || error.message); process.exitCode = 1})
