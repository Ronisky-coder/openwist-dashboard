import asyncio, subprocess, time, os, json, shutil
from playwright.async_api import async_playwright
UD='/tmp/owm-ud'; shutil.rmtree(UD, ignore_errors=True); open('/tmp/exa_req.log','w').close()
env=dict(os.environ, OWM_EXA_BASE_URL='http://127.0.0.1:9911/v1', OWM_TEST_PASSWORD_STORE='basic')
GOOD='exa_sk_GOODKEY1234567890abcd'
async def main():
    mock=subprocess.Popen(['node','scripts/e2e/mock-exa-server.cjs']); time.sleep(0.8)
    app=subprocess.Popen(['xvfb-run','-a','-s','-screen 0 1600x1000x24','npx','electron','.','--no-sandbox','--password-store=basic',f'--user-data-dir={UD}','--remote-debugging-port=9333'],cwd='.',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        async with async_playwright() as p:
            b=None
            for _ in range(60):
                try: b=await p.chromium.connect_over_cdp('http://127.0.0.1:9333'); break
                except Exception: time.sleep(0.5)
            pg=b.contexts[0].pages[0]
            await pg.set_viewport_size({'width':1440,'height':900})
            await pg.wait_for_selector('.sidebar',timeout=20000)
            await pg.screenshot(path='/tmp/x_01_fab.png')
            await pg.click('.exa-fab'); await pg.wait_for_selector('.exa-panel')
            print('empty state:', (await pg.inner_text('.exa-empty')).replace('\n',' | '))
            await pg.screenshot(path='/tmp/x_02_notsetup.png')
            await pg.click('.exa-empty .btn')
            await pg.wait_for_selector('.exa-form')
            await pg.screenshot(path='/tmp/x_03_setup.png')
            inputs=pg.locator('.exa-form input')
            await inputs.nth(0).fill(GOOD); await inputs.nth(1).fill('correct horse'); await inputs.nth(2).fill('correct horse')
            await pg.click('text=Save and enable'); await pg.wait_for_selector('.chips',timeout=8000)
            print('setup done -> chat ready')
            await pg.screenshot(path='/tmp/x_04_ready.png')
            # ask a factual question via chip
            await pg.click('.chip >> nth=0'); await pg.wait_for_selector('.exa-msg.bot .md table',timeout=10000)
            await pg.wait_for_selector('.exa-meta',timeout=5000)
            await pg.screenshot(path='/tmp/x_05_answer.png')
            # advice question
            await pg.fill('.exa-composer textarea','Should we hire earlier?'); await pg.keyboard.press('Enter')
            await pg.wait_for_selector('.advice',timeout=10000); await pg.wait_for_selector('.exa-msg.bot >> nth=1 >> .exa-meta',timeout=5000)
            print('advice label:', (await pg.inner_text('.advice-h')).replace('\n',' '), '|', (await pg.inner_text('.advice-f')))
            await pg.screenshot(path='/tmp/x_06_advice.png')
            # stop mid-stream
            await pg.fill('.exa-composer textarea','slow please'); await pg.keyboard.press('Enter')
            await pg.wait_for_selector('.send.stop'); await pg.wait_for_timeout(500); await pg.click('.send.stop')
            await pg.wait_for_selector('.exa-note:has-text("Stopped")',timeout=5000); print('stop works')
            # security: renderer cannot see key
            st=await pg.evaluate("window.owm.exa.status()")
            print('status keys:', sorted(st['status'].keys()), '| leaks key:', GOOD in json.dumps(st))
            blob=await pg.evaluate("JSON.stringify([Object.keys(window.owm.exa), localStorage, sessionStorage])")
            print('renderer surface has key:', GOOD in blob, '| exa api:', await pg.evaluate("Object.keys(window.owm.exa).join(',')"))
            await pg.wait_for_timeout(1200)
            disk=open(f'{UD}/exa-advisor.json').read(); auto=open(f'{UD}/working-project.json').read() if os.path.exists(f'{UD}/working-project.json') else ''
            print('plaintext key on disk:', 'GOODKEY' in disk, '/', 'GOODKEY' in auto, '| passcode on disk:', 'correct horse' in disk)
            # settings: lock, wrong then right passcode, test connection
            await pg.click('.exa-head .icon[title="Settings"]'); await pg.wait_for_selector('.exa-statusrow')
            await pg.click('text=Lock'); await pg.wait_for_selector('text=Sign in')
            await pg.screenshot(path='/tmp/x_07_locked.png')
            await pg.fill('.exa-form input','wrong passcode'); await pg.click('button:has-text("Sign in")'); await pg.wait_for_selector('.exa-form-msg.bad')
            print('wrong passcode ->', await pg.inner_text('.exa-form-msg.bad'))
            await pg.fill('.exa-form input','correct horse'); await pg.click('button:has-text("Sign in")'); await pg.wait_for_selector('text=Test connection')
            await pg.click('text=Test connection'); await pg.wait_for_selector('.exa-form-msg.ok'); print('test connection ->', await pg.inner_text('.exa-form-msg.ok'))
            await pg.screenshot(path='/tmp/x_08_admin.png')
            # replace with a rejected key -> chat error + retry
            await pg.fill('.exa-form input >> nth=0','exa_sk_REVOKED99999999999'); await pg.click('.exa-form button:text-is("Save")'); await pg.wait_for_selector('.exa-form-msg.ok:has-text("Saved")'); print('new key hint ->', await pg.inner_text('.exa-statusrow'))
            await pg.click('.exa-head .icon[title="Back"]')
            await pg.fill('.exa-composer textarea','Cash position?'); await pg.keyboard.press('Enter')
            await pg.wait_for_selector('.exa-err',timeout=8000); print('error shown ->', (await pg.inner_text('.exa-err')).replace('\n',' '))
            await pg.screenshot(path='/tmp/x_09_error.png')
            await b.close()
        log=[json.loads(l) for l in open('/tmp/exa_req.log') if l.strip()]
        print('API calls received:', len(log), '| auth ok:', all(r['auth']==f'Bearer {GOOD}' for r in log[:3]), '| model:', log[0]['model'], '| stream:', log[0]['stream'])
        s=log[0]['system']; print('system has rules:', 'You are Exa Advisor' in s, '| facts:', 'FACTS' in s, '| forecast:', 'FORECAST BY YEAR' in s, '| size:', len(s))
        print('system leaks key/owner:', GOOD in s)
        print('history grows:', [r['n'] for r in log])
    finally:
        app.terminate(); mock.terminate(); subprocess.run(['pkill','-x','electron'],stdout=subprocess.DEVNULL)
asyncio.run(main())
