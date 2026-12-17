const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const path = require('node:path');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const ctx = await browser.newContext();
    let available = false, orders = 0, verified = 0;
    const marketingRequests = [];
    const root = path.resolve('frontend');
    await ctx.route('**/*', async route => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, '.' + url.pathname);
      if (url.host === '127.0.0.1:8777' && file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile())
        return route.fulfill({ path: file });
      if (url.pathname.endsWith('/checkout-status')) return route.fulfill({ json: {ok: true, available} });
      if (url.pathname.endsWith('/marketing/consent') && route.request().method() === 'POST') {
        const body = route.request().postDataJSON();
        marketingRequests.push(body);
        return route.fulfill({ json: { ok: true, note: body.consent ? 'Fixture consent saved.' : 'Fixture consent withdrawn.' } });
      }
      if (url.pathname.endsWith('/create-order')) {
        assert.equal(route.request().postDataJSON().checkoutAccepted, true);
        orders++;
        return route.fulfill({ json: {ok:true, order_id:'fixture', amount:19900, currency:'INR'} });
      }
      if (url.pathname.endsWith('/verify-payment')) {
        verified++;
        return route.fulfill({ json:{ok:true,verified:true,tier:'pro'} });
      }
      return route.fulfill({json:{ok:true,tier:'free',profile:{},applications:[]}});
    });
    await ctx.addInitScript(() => {
      const payload = btoa(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,sub:'fixture',email:'test@example.test',role:'authenticated'}));
      localStorage.setItem('jxa_token',btoa('{"alg":"HS256"}')+'.'+payload+'.fixture');
      localStorage.setItem('jxa_user_email','test@example.test');
      localStorage.setItem('jxa_tier','free');
      sessionStorage.setItem('jxa_onboarding_draft_test@example.test',JSON.stringify({stage:'plans'}));
      localStorage.setItem('jxa_last_active',String(Date.now()));
      window.Razorpay = class {
        constructor(o){ window.fixtureOptions=o; }
        on(){}
        open(){}
      };
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const dialog = page.locator('#jxa-paywall-modal');
    const open = () => page.evaluate(()=>window.JobXApplyPaywall.show({title:'Review your upgrade',message:'Get full ATS results, all résumé templates and tailored exports.'}));
    for(const [width,height] of [[1366,768],[1440,900],[1920,1080],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.emulateMedia({reducedMotion:width===390?'reduce':'no-preference'});
      await page.goto('http://127.0.0.1:8777/pricing.html');
      await page.locator('a[href="auth.html?plan=pro"]').last().click();
      await page.getByText(/Checkout is paused/).waitFor();
      assert.equal(await page.locator('#jxa-pw-upgrade').isVisible(),false);
      await page.keyboard.press('Escape');
      available=true;
      await open();
      await page.locator('#jxa-pw-accept').waitFor();
      assert.equal(await page.locator('#jxa-pw-upgrade').isDisabled(),true);
      assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth && d.getBoundingClientRect().right<=innerWidth));
      assert.equal(await dialog.evaluate(d=>getComputedStyle(d).animationName),width===390?'none':'jxaCheckoutIn');
      const axe=await new AxeBuilder({page}).include('#jxa-paywall-modal').analyze();
      assert.deepEqual(axe.violations.filter(v=>['serious','critical'].includes(v.impact)).map(v=>v.id),[]);
      if(width===390 || width===1366) await dialog.screenshot({path:path.join(require('os').tmpdir(),'checkout-'+width+'.png')});
      await page.locator('#jxa-pw-close').click();
      available=false;
      console.log('PASS',width);
    }
    assert.equal(orders,0);
    available=true;
    for(const cancel of [true,false]) {
      await open();
      await page.locator('#jxa-pw-accept').check();
      await page.locator('#jxa-pw-upgrade').click();
      await page.waitForFunction(()=>!!window.fixtureOptions);
      await page.evaluate(async cancel=>{
        const o=window.fixtureOptions;
        delete window.fixtureOptions;
        if (!cancel) await o.handler({razorpay_order_id:'fixture'});
        o.modal.ondismiss();
      },cancel);
      if(cancel) {
        await page.getByText('Check payment in Settings').waitFor();
        await page.keyboard.press('Escape');
      }
    }
    assert.equal(orders,2);
    assert.equal(verified,1);
    assert.equal(await dialog.count(),0);
    available=false;
    for (const [name,button] of [['settings','#btn-settings-upgrade'],['onboarding','#btn-choose-pro']]) {
      await page.goto('http://127.0.0.1:8777/'+name+'.html');
      await page.locator(button).click();
      await page.getByText(/Checkout is paused/).waitFor();
      await page.keyboard.press('Escape');
      assert.equal(orders,2);
      if (name === 'settings') {
        assert.equal(await page.locator('#chk-settings-marketing').count(), 0);
        assert.equal(marketingRequests.length, 0);
        await page.locator('[data-filter-cards="privacy"]').click();
        await page.locator('#marketing-segment').selectOption('returner');
        await page.locator('#marketing-opt-in').click();
        await page.getByText('Fixture consent saved.').waitFor();
        await page.locator('#marketing-opt-out').click();
        await page.getByText('Fixture consent withdrawn.').waitFor();
        assert.deepEqual(marketingRequests.map(({ consent, segment, version }) => [consent, segment, version]), [
          [true, 'returner', 'career-tips-v1'], [false, 'returner', 'career-tips-v1']
        ]);
        console.log('PASS single explicit consent control and withdrawal');
      }
      console.log('PASS paused',name);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS mocked consent, cancellation, verified success and late dismissal');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
