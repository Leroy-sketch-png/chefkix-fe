const { chromium } = require('@playwright/test')
const fs = require('node:fs')
const path = require('node:path')
const out = path.resolve(__dirname, '../../output/mapping-live-rollout-20270101')

async function main() {
  const browser = await chromium.launch({channel: 'msedge', headless: true})
  try {
    const context = await browser.newContext({serviceWorkers: 'block', viewport: {width: 1440, height: 1000}})
    await context.addCookies([{name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3300'}])
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto('http://localhost:3300/auth/sign-in', {waitUntil: 'domcontentloaded', timeout: 60000})
    await page.getByTestId('signin-username').fill('testuser')
    await page.getByTestId('signin-password').fill(process.env.CHEFKIX_DEMO_PASSWORD)
    const login = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST')
    await page.getByTestId('signin-submit').click()
    if ((await login).status() !== 200) throw new Error('real_login_failed')
    await page.waitForURL(url => !url.pathname.includes('sign-in'), {timeout: 45000})
    await page.goto('http://localhost:3300/scan', {waitUntil: 'domcontentloaded', timeout: 60000})
    await page.getByTestId('ingredient-scanner-file-input').waitFor({state: 'attached'})
    const state = await page.locator('body').innerText()
    fs.writeFileSync(path.join(out, 'scan-ui-probe.txt'), state)
    await page.screenshot({path: path.join(out, 'scan-before-upload.png'), fullPage: false})
    console.log(JSON.stringify({url: page.url(), fileInputs: await page.getByTestId('ingredient-scanner-file-input').count(),
      checkboxes: await page.getByRole('checkbox').evaluateAll(xs => xs.map(x => ({label:x.getAttribute('aria-label'),text:x.parentElement?.textContent}))),
      pageErrors: errors}))
    await context.storageState({path: path.resolve(__dirname, '../../.local-demo-20261231/private/mapping-audit/browser-state.json')})
  } finally { await browser.close() }
}
main().catch(e => { console.error(e.message); process.exitCode = 1 })
