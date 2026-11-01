import json, time, re, sys
from playwright.sync_api import sync_playwright
B = sys.argv[1] if len(sys.argv) > 1 else 'https://verishipped.pages.dev'
PW = open('/workspace/verishipped/.admin-password').read().strip()
S = '/workspace/verishipped/screenshots/v5/'
EM = f'northwind.demo+{int(time.time())}@example.com'
res = {}
HIDE = "localStorage.setItem('consent','no');document.getElementById('cc')?.remove();document.getElementById('chatBtn')?.style.setProperty('display','none');scrollTo(0,0)"
def ok(k, v): res[k] = v; print(('PASS ' if v else 'FAIL ') + k, flush=True)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    cx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    pg = cx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    # 1 quote via UI form API
    pg.goto(B + '/quote?pkg=mvp'); pg.fill('#qf [name=name]', 'Dana Reyes'); pg.fill('#qf [name=email]', EM); pg.fill('#qf [name=company]', 'Northwind Metrics (E2E concept)')
    pg.fill('#qf [name=description]', 'SaaS analytics dashboard MVP: auth, Stripe billing, team workspaces, CSV import, charts. E2E test.')
    for sel in ['budget', 'timeline']:
        el = pg.locator(f'#qf [name={sel}]')
        if el.evaluate('e=>e.tagName') == 'SELECT': el.select_option(index=1)
        else: el.fill('4-6 weeks')
    with pg.expect_response(lambda r: '/api/quote' in r.url) as rr: pg.click('#qf button >> nth=-1')
    qid = rr.value.json().get('id'); pg.wait_for_selector('#qdone:not(.hidden)', timeout=10000); ok('quote submit (UI form)', bool(qid))
    pg.screenshot(path=S + 'after-quote-done.png')
    # contact form
    pg.goto(B + '/contact'); pg.fill('#cf [name=name]', 'Dana Reyes'); pg.fill('#cf [name=email]', EM); pg.fill('#cf [name=note]', 'E2E contact test')
    with pg.expect_response(lambda r: '/api/lead' in r.url) as rr: pg.click('#cf button >> nth=-1')
    ok('contact form', rr.value.ok)
    # 2 admin login + pipeline
    pg.goto(B + '/admin'); pg.fill('#pw', PW); pg.click('#lgf button'); pg.wait_for_selector('.kcol', timeout=15000)
    ok('admin login', True); pg.wait_for_timeout(600)
    # move lead via drag
    card = pg.locator(f'.kc:has-text("{EM}")').first
    card.drag_to(pg.locator('.kcol[data-stage="contacted"]')); pg.wait_for_timeout(1500)
    ok('kanban drag', pg.locator(f'.kcol[data-stage="contacted"] .kc:has-text("{EM}")').count() == 1)
    # 3 proposal from quote
    pg.click('[data-t=quotes]'); pg.click(f'[data-prop="{qid}"]')
    pg.fill('#mbox [name=title]', 'Northwind Metrics — MVP build'); pg.fill('#mbox [name=amount]', '9800'); pg.fill('#mbox [name=timeline]', '5 weeks')
    pg.click('#mbox button.btn'); pg.wait_for_timeout(2500)
    ok('proposal created', pg.locator('table.adm >> text=Northwind Metrics — MVP build').count() > 0)
    # 4 dev magic link
    pg.click('[data-t=settings]'); pg.wait_for_timeout(500)
    link = pg.locator(f'#ml tr:has-text("{EM}") a').first.get_attribute('href'); ok('dev magic link shown', bool(link))
    # 5 client portal
    c2 = br.new_context(viewport={'width': 1440, 'height': 900}); cp = c2.new_page(); cp.on('pageerror', lambda e: errs.append(str(e)))
    cp.goto(link); cp.wait_for_selector('[data-acc]', timeout=15000); ok('magic link sign-in', '/portal' in cp.url)
    cp.screenshot(path=S + 'portal-proposal.png')
    cp.on('dialog', lambda d: d.accept()); cp.click('[data-acc]'); cp.wait_for_selector('[data-pid]', timeout=15000)
    ok('proposal accept -> project + deposit invoice', cp.locator('[data-pay]').count() == 1)
    cp.fill('form.msgf textarea', 'Hi! Excited to start. Brand assets attached.'); cp.click('form.msgf button'); cp.wait_for_timeout(2500)
    open('/tmp/brand.txt', 'w').write('Northwind brand notes: navy #0b1f3a, Inter, logo TBD.')
    cp.set_input_files('form.up input[type=file]', '/tmp/brand.txt'); cp.click('form.up button'); cp.wait_for_timeout(2500)
    ok('client message + file upload', cp.locator('text=Excited to start').count() > 0 and cp.locator('a:has-text("brand.txt")').count() > 0)
    cp.click('[data-pay]'); cp.wait_for_timeout(2500)
    ok('pay -> honest "not configured" (no fake payment)', cp.locator('[data-pay]').count() == 1 and '/portal' in cp.url)
    reloaded = cp.request.get(B + '/api/me').json()
    # csrf check: write without header must fail
    bad = cp.request.post(B + f"/api/projects/{reloaded['projects'][0]['id']}/messages", data='{"body":"x"}', headers={'content-type': 'application/json'})
    ok('CSRF enforced', bad.status in (401, 403))
    # 6 admin: tick milestones, staging, studio reply
    pg.click('#rf'); pg.wait_for_timeout(2500); pg.click('[data-t=projects]'); pg.wait_for_timeout(800)
    art = pg.locator(f'article:has-text("{EM}")').first
    for i in range(2): art.locator('.mst').nth(i).check(); pg.wait_for_timeout(1800); art = pg.locator(f'article:has-text("{EM}")').first
    art.locator('.psu').fill('https://staging.northwind-demo.pages.dev'); art.locator('.pst').select_option('build'); art.locator('.psave').click(); pg.wait_for_timeout(1800)
    art = pg.locator(f'article:has-text("{EM}")').first
    art.locator('.msg input').fill('Spec approved — design comps land Friday.'); art.locator('.msg button').click(); pg.wait_for_timeout(2000)
    cp.reload(); cp.wait_for_selector('[data-pid]'); ok('admin updates visible in portal', cp.locator('text=40%').count() > 0 and cp.locator('text=design comps').count() > 0)
    cp.screenshot(path=S + 'portal.png', full_page=True); cp.set_viewport_size({'width': 1440, 'height': 1000}); cp.evaluate(HIDE); cp.wait_for_timeout(300); cp.screenshot(path=S + 'shot-portal.png')
    # 7 booking
    bp = c2.new_page(); bp.goto(B + '/book'); bp.wait_for_selector('.tbtn'); bp.locator('.dbtn').nth(2).click(); bp.locator('.tbtn').nth(3).click()
    bp.fill('#bn', 'Dana Reyes'); bp.fill('#be', EM); bp.fill('#bx', 'Concept demo booking'); bp.evaluate(HIDE); bp.screenshot(path=S + 'shot-book.png')
    bp.click('#bb'); bp.wait_for_selector('#ok:not(.hidden)', timeout=10000); ok('booking', True)
    # 8 newsletter
    bp.goto(B + '/'); bp.fill('#nlF input[name=email]', EM); bp.click('#nlF button'); bp.wait_for_timeout(2000)
    # 9 blog create + view
    pg.click('[data-t=blog]'); pg.click('button[data-post=""]'); slugt = f'What a fixed-price MVP really includes {int(time.time())%1000}'
    pg.fill('#mbox [name=title]', slugt); pg.fill('#mbox [name=excerpt]', 'Scope, tests, launch and handoff — line by line.')
    pg.fill('#mbox [name=body]', '## The short version\n\nA fixed price only works when scope is **written down**.\n\n- Written spec\n- Automated tests\n- Launch & handoff'); pg.click('#mbox button.btn'); pg.wait_for_timeout(2000)
    bp.goto(B + '/blog'); bp.wait_for_timeout(2000); bp.fill('#bs', 'fixed-price'); bp.wait_for_timeout(400); ok('blog search', bp.locator(f'text={slugt}').count() > 0); bp.click(f'text={slugt}'); bp.wait_for_selector('#b h2', timeout=10000); ok('blog CMS create + public view', True)
    # 10 chat
    bp.goto(B + '/pricing'); bp.wait_for_timeout(800)
    try:
        bp.click('#chatBtn', timeout=5000); bp.wait_for_selector('#vsChat textarea'); bp.screenshot(path=S + 'chat-welcome.png')
        bp.fill('#vsChat textarea', 'How much is an app audit?'); bp.keyboard.press('Enter'); bp.wait_for_timeout(1200); bp.screenshot(path=S + 'chat-streaming.png'); bp.wait_for_timeout(9000)
        ok('AI chat reply', '$' in bp.locator('.vc-log').inner_text()); ok('chat package card', bp.locator('.vc-card .vc-price').count() > 0)
        ok('chat follow-up chips', bp.locator('.vc-chip').count() > 0); bp.screenshot(path=S + 'chat-desktop.png')
        bp.fill('#vsChat textarea', 'I want to book a call'); bp.keyboard.press('Enter'); bp.wait_for_selector('.vc-days button', timeout=20000)
        bp.locator('.vc-times button').nth(2).click(); f = bp.locator('.vc-mini').last; f.locator('[name=name]').fill('Dana Reyes'); f.locator('[name=email]').fill(EM); bp.screenshot(path=S + 'chat-book-card.png')
        f.locator('button').click(); bp.wait_for_selector('.vc-done', timeout=10000); ok('chat booking card', True); bp.screenshot(path=S + 'chat-booked.png')
        bp.reload(); bp.wait_for_selector('#vsChat .vc-m', timeout=8000); ok('chat persists on reload', bp.locator('.vc-m').count() >= 4)
        m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); mp = m.new_page(); mp.goto(B + '/')
        mp.evaluate("localStorage.setItem('consent','no')"); mp.reload(); mp.click('#chatBtn'); mp.wait_for_selector('#vsChat textarea'); mp.screenshot(path=S + 'chat-mobile-welcome.png')
        mp.fill('#vsChat textarea', 'Can you rescue a half-built app?'); mp.keyboard.press('Enter'); mp.wait_for_timeout(10000); mp.screenshot(path=S + 'chat-mobile.png'); m.close()
    except Exception as e: ok('AI chat reply', False); print(e)
    # admin screenshots
    pg.click('[data-t=subscribers]'); ok('newsletter in admin', pg.locator(f'text={EM}').count() > 0)
    pg.click('#rf'); pg.wait_for_timeout(2000)
    for t in ['pipeline', 'quotes', 'projects', 'invoices', 'bookings', 'chats', 'blog', 'analytics', 'settings']:
        pg.click(f'[data-t={t}]'); pg.wait_for_timeout(500); pg.screenshot(path=S + f'admin-{t}.png')
    pg.click('[data-t=pipeline]'); pg.wait_for_timeout(400); pg.screenshot(path=S + 'shot-pipeline.png'); pg.click('[data-t=projects]'); pg.wait_for_timeout(400); pg.screenshot(path=S + 'shot-admin.png')
    ok('no JS errors', not errs); print(errs[:5])
    br.close()
json.dump(res, open('/workspace/verishipped/screenshots/v5/e2e-results.json', 'w'), indent=1)
print(sum(res.values()), '/', len(res))
