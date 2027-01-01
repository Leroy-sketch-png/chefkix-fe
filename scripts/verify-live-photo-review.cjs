const {chromium} = require('@playwright/test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root=path.resolve(__dirname,'../..')
const out=path.join(root,'output/mapping-live-rollout-20270101')
const messages=JSON.parse(fs.readFileSync(path.join(root,'.local-demo-20261231/chefkix-fe/messages/en.json'),'utf8')).cooking
const text=(key,name)=>messages[key].replaceAll('{ingredient}',name)
const cases=[
  ['tomato','m02-supplement-20261215/images/tomato-01.jpg',true],
  ['lemon','m02-baseline-20261214/images/lemon_white_studio.jpg',true],
  ['rice','m02-baseline-20261214/images/rice_bowl_raw.jpg',true],
  ['tomato','m02-supplement-20261215/images/tomato-01.jpg',false],
]
async function main(){
  const browser=await chromium.launch({channel:'msedge',headless:true})
  const rows=[]
  try{
    for(const [ingredient,file,single] of cases){
      const context=await browser.newContext({serviceWorkers:'allow',viewport:{width:1440,height:1000}})
      await context.addCookies([{name:'NEXT_LOCALE',value:'en',url:'http://localhost:3300'}])
      const page=await context.newPage();page.setDefaultTimeout(20000)
      const row={ingredient,file,singleIngredient:single,graphRequests:0,pageErrors:[]}
      rows.push(row)
      const quiet=page.getByRole('button',{name:'Stay quiet',exact:true})
      await page.addLocatorHandler(quiet,async()=>quiet.click())
      page.on('pageerror',e=>row.pageErrors.push(e.message))
      page.on('request',r=>{if(new URL(r.url()).pathname==='/api/photo-intelligence/photo-substitutions')row.graphRequests++})
      await page.goto('http://localhost:3300/auth/sign-in',{waitUntil:'domcontentloaded'})
      await page.getByTestId('signin-username').fill('chef_minh')
      await page.getByTestId('signin-password').fill(process.env.CHEFKIX_DEMO_PASSWORD)
      await page.getByTestId('signin-submit').click()
      await page.waitForURL(u=>!u.pathname.includes('sign-in'),{timeout:45000})
      await page.goto('http://localhost:3300/scan',{waitUntil:'domcontentloaded'})
      if(single)await page.getByRole('checkbox',{name:'Scan one ingredient'}).check()
      const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/ingredient-detection',{timeout:120000})
      await page.getByTestId('ingredient-scanner-file-input').setInputFiles('C:/Users/Windows/Downloads/chefkix-monolith/evidence/'+file)
      const scanned=await response;row.scanHttp=scanned.status()
      await page.locator('input[type="checkbox"][aria-label]').first().waitFor()
      row.visibleChoices=await page.locator('input[type="checkbox"][aria-label]').evaluateAll(xs=>xs.map(x=>({label:x.getAttribute('aria-label'),checked:x.checked})))
      row.graphRequestsBeforeConfirmation=row.graphRequests
      assert.equal(row.graphRequestsBeforeConfirmation,0)
      assert.ok(row.visibleChoices.every(x=>!x.checked))
      const expected=page.getByRole('checkbox',{name:new RegExp('^Use '+ingredient+' in recipe search$','i')}).first()
      row.expectedIngredientOffered=await expected.count()>0
      if(row.expectedIngredientOffered){
        const name=(await expected.getAttribute('aria-label')).replace(/^Use /,'').replace(/ in recipe search$/,'')
        await expected.check()
        const graph=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/photo-intelligence/photo-substitutions',{timeout:45000})
        await page.getByRole('button',{name:text('scanFindGraphSubstitutionsForIngredient',name)}).click()
        const res=await graph;row.graphHttp=res.status();row.graph=(await res.json()).data
        assert.equal(res.status(),200)
        await page.getByTestId('scan-graph-results').waitFor()
      }else row.limitation='Expected ingredient not offered in this review mode; a manual correction is required'
      await page.screenshot({path:path.join(out,`live-${ingredient}-${single?'single':'multi'}-review.png`),fullPage:false})
      fs.writeFileSync(path.join(out,'live-photo-ui-review.json'),JSON.stringify(rows,null,2)+'\n')
      console.log(JSON.stringify({ingredient,single,expectedIngredientOffered:row.expectedIngredientOffered,graphStatus:row.graph?.status,choices:row.visibleChoices}))
      await context.close()
    }
  }finally{fs.writeFileSync(path.join(out,'live-photo-ui-review.json'),JSON.stringify(rows,null,2)+'\n');await browser.close()}
}
main().catch(e=>{console.error(e.stack??e.message);process.exitCode=1})
