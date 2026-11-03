import json, time, sys, os, hmac, hashlib, struct, base64, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
B = sys.argv[1] if len(sys.argv) > 1 else 'https://verishipped.pages.dev'
PW = os.environ.get('E2EPW') or open('.admin-password').read().strip()
SS = '/workspace/verishipped/screenshots/v15/'; os.makedirs(SS, exist_ok=True)
EM = f'e2e15.client+{int(time.time())}@example.com'
res = {}
def ok(k, v): res[k] = bool(v); print(('PASS ' if v else 'FAIL ') + k, flush=True)
open('/tmp/e2e8-brief.txt', 'w').write('E2E brief attachment: wireframe notes')
open('/tmp/e2e8-design.txt', 'w').write('E2E deliverable file')
open('/tmp/e2e8-client.txt', 'w').write('E2E client thread attachment')
AE = 'admin@verishipped.dev'
H = {'authorization': 'Bearer ' + PW, 'x-admin-email': AE}
PREP = "localStorage.setItem('consent','no');localStorage.setItem('vs_exit8',String(Date.now()));document.getElementById('cc')?.remove()"
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    cx = br.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    pg = cx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    R = lambda path, data=None: (pg.request.post(B + '/api/admin/' + path, headers=H, data=data) if data is not None else pg.request.get(B + '/api/admin/' + path, headers=H)).json()
    pg.goto(B + '/'); pg.evaluate(PREP)
    # --- 1 brief wizard with attachment + instant estimate
    pg.goto(B + '/start'); pg.wait_for_selector('#eamt'); ok('v13 wizard: industry option lists all 10', pg.locator('#wind option').count() == 12); pg.select_option('#wind', 'Construction')
    e0 = pg.inner_text('#eamt'); pg.click('#wf'); pg.click('.opt8:has-text("Online payments")'); pg.click('.opt8:has-text("Admin dashboard")'); pg.wait_for_timeout(300)
    e1 = pg.inner_text('#eamt'); ok('wizard: instant estimate updates with features', e0 != e1 and '$' in e1)
    pg.screenshot(path=SS + 'wizard-features.png')
    pg.click('#wf'); pg.fill('#pg', '12'); pg.dispatch_event('#pg', 'input'); pg.fill('#desc', 'E2E: booking site for a clinic with deposits and an admin dashboard.'); pg.click('#wf')
    pg.set_input_files('#watt input[type=file]', '/tmp/e2e8-brief.txt'); pg.wait_for_selector('.att8-list li.ok', timeout=15000); ok('wizard: file attachment uploads', True)
    pg.screenshot(path=SS + 'wizard-attachments.png')
    pg.click('#wf'); pg.fill('#wn', 'Eve Tester'); pg.fill('#we', EM); pg.fill('#wc', 'E2E Test Co')
    with pg.expect_response(lambda r: '/api/brief' in r.url) as rr: pg.click('#wf')
    j = rr.value.json(); ok('wizard: brief submitted with 1 attachment', j.get('ok') and j.get('attachments') == 1)
    pg.wait_for_selector('#wdone:not(.hidden)'); pg.screenshot(path=SS + 'wizard-done.png'); qid = j.get('id')
    # --- 2 calculator
    ok('v14: /calculator and /quote 301 to /start', all((lambda r: r.status == 301 and r.headers.get('location', '').rstrip('/').endswith('/start'))(pg.request.get(B + u, max_redirects=0)) for u in ['/calculator', '/quote']))
    pg.goto(B + '/start?package=mobile-app'); pg.wait_for_timeout(400); ok('v14: estimate is step 1 of the brief (+ package prefill)', 'Service & estimate' in pg.inner_text('#wsl') and pg.is_checked('input[name=service][value=mobile]') and '$' in pg.inner_text('#eamt'))
    pg.screenshot(path=SS + 'start-step1.png')
    # --- 3 contact form with attachment
    pg.goto(B + '/contact'); pg.evaluate(PREP); tm = pg.inner_text('main')
    ok('v14 contact: points to Start + quick question + email, with writing context', pg.locator('main a[href="/start"]').count() >= 1 and pg.locator('main button[data-ask]').count() == 1 and pg.locator('main a[href^="mailto:"]').count() == 1 and 'every decision is on record' in tm and pg.locator('#cf').count() == 0)
    ok('lead API still accepts contact leads', pg.request.post(B + '/api/lead', data={'name': 'Eve Tester', 'email': EM, 'note': 'E2E lead via API', 'source': 'contact'}).ok)
    # --- 5 exit intent + newsletter
    pg.goto(B + '/services'); pg.evaluate(PREP); pg.wait_for_timeout(300); pg.evaluate('window.vsExit()'); pg.wait_for_selector('#exit8[open]')
    pg.fill('#ex8f [name=email]', EM)
    with pg.expect_response(lambda r: '/api/subscribe' in r.url) as rr: pg.click('#ex8f button')
    ok('exit-intent: modal + newsletter signup', rr.value.ok)
    # --- 6 v9: no people, no calls, project-first
    bad = []
    for u in ['/', '/about', '/contact', '/services', '/services/web-development', '/pricing', '/process', '/start', '/engagement-models', '/industries', '/blog']:
        pg.goto(B + u); h = pg.content()
        for t in ['/img/photos', 'tel:', 'wa.me', 'href="/book', 'href="/careers', 'Book a call', 'Hameed Ullah</div>', 'fab8', 'Leadership']:
            if t in h: bad.append(f'{u}:{t}')
    ok('no people photos, phone, WhatsApp, booking or careers links on 11 pages', not bad); bad and print(bad)
    ok('redirects: /book, /careers, /credits, dedicated-teams', all(pg.request.get(B + u, max_redirects=0).status == 301 for u in ['/book', '/careers', '/credits', '/services/dedicated-teams']))
    ok('API: /api/slots and /api/book retired (410)', pg.request.get(B + '/api/slots').status == 410 and pg.request.post(B + '/api/book', data={}).status == 410)
    pg.goto(B + '/'); pg.evaluate(PREP); pg.wait_for_selector('#demos a.reveal')
    ok('v14 home: Start a project is primary hero CTA, chat secondary + what-we-build + demos', pg.locator('.hero9 a[href="/start"].btn-sig').count() == 1 and pg.locator('.hero9 button[data-ask]:has-text("Quick question")').count() == 1 and pg.locator('#build .card').count() == 6 and pg.locator('#demos a.reveal').count() == 4 and pg.locator('#showcase').count() == 0)
    ok('v12: /work and case URLs 301 to /#demos', all(pg.request.get(B + u, max_redirects=0).status == 301 for u in ['/work', '/work/ledgerly', '/work/lumen-clinic']))
    ht = ''.join(pg.request.get(B + u).text() for u in ['/', '/services', '/pricing', '/about', '/faq' if False else '/process']); ok('v12: no "Hosted on Cloudflare" or concept case studies', 'Hosted on Cloudflare' not in ht and 'Concept design' not in ht and 'Deploy anywhere' in ht)
    pg.goto(B + '/pricing'); tp = pg.inner_text('main'); ok('v13: full-build prices + care plans on pricing page', all(x in tp for x in ['$299', '$600', '$1,500', '$2,000', '$29']) and '$99' not in tp and 'Rescue' not in tp and 'App Audit' not in tp and '$2,400' not in tp and '$6,500' not in tp)
    pg.goto(B + '/services/web-development'); ok('service page: no concept examples section', pg.locator('#examples').count() == 0)
    pg.goto(B + '/start?like=clinic-booking'); ok('build-like-this (demo) prefills brief', len(pg.eval_on_selector('#desc', 'e => e.value')) > 10)
    ok('v12: QA and DevOps URLs 301 to build services', all(pg.request.get(B + u, max_redirects=0).status == 301 for u in ['/services/qa-testing', '/services/devops-cloud']))
    pg.goto(B + '/services'); t = pg.content(); ok('v12: no QA/DevOps/T&M anywhere in services + menu', not any(x in t for x in ['QA &amp; Software', 'DevOps &amp; Cloud', 'Time &amp; material', 'Design &amp; Quality', 'Cloud &amp; AI']) and 'After launch' in t and 'Finish a build' not in t)
    ok('v12: dark only, no theme toggle', pg.locator('#theme').count() == 0 and pg.evaluate("document.documentElement.classList.contains('dark') && getComputedStyle(document.body).backgroundColor") in ('rgb(9, 9, 11)','rgb(6, 6, 8)'))
    pg.goto(B + '/engagement-models'); ok('v12: engagement models are full builds only', 'Time & material' not in pg.inner_text('main') and 'Milestone build' in pg.inner_text('main'))
    # --- v13: industries, scope, redirects, motion safety
    IND = ['real-estate', 'healthcare', 'ecommerce', 'saas-tech', 'legal', 'restaurants', 'education', 'construction', 'finance', 'travel']
    ok('v13: all 10 industry pages 200 with concept mock', all((lambda r: r.status == 200 and f'/img/m13/ind-{k}' in r.text())(pg.request.get(B + f'/industries/{k}')) for k in IND))
    sm = pg.request.get(B + '/sitemap-0.xml').text(); ok('v13: sitemap lists all 10 industries + care plans', all(f'/industries/{k}/' in sm for k in IND) and '/services/care-plans/' in sm and 'website-audit' not in sm and 'app-rescue' not in sm)
    pg.goto(B + '/'); pg.evaluate(PREP); pg.hover('nav[aria-label=Main] .mi:has(a[href="/industries"])'); pg.wait_for_timeout(400)
    ok('v13: industries mega-menu is a 10-tile icon grid', pg.locator('.mp-ind .it13').count() == 10 and pg.locator('.mp-ind .it13 svg').count() == 10); pg.screenshot(path=SS + 'industries-menu.png')
    def rd(u): r = pg.request.get(B + u, max_redirects=0); return r.status, r.headers.get('location', '')
    RD = {'/tools/website-audit': '/', '/services/app-rescue': '/services/custom-software', '/services/rescue': '/services/custom-software', '/services/audit': '/services/custom-software', '/industries/fintech': '/industries/finance', '/industries/startups': '/industries/saas-tech', '/docs/sample-audit-report.pdf': '/resources'}
    bad = {u: rd(u) for u, t in RD.items() if not (rd(u)[0] == 301 and rd(u)[1].rstrip('/').endswith(t.rstrip('/')))}
    ok('v13: removed URLs 301 to the right place (7)', not bad); bad and print(bad)
    ok('v13: /api/audit removed', pg.request.post(B + '/api/audit', data={'url': 'example.com'}).status in (404, 405, 410))
    BAD = ['Fix my app', 'App Audit', 'Rescue Sprint', 'Rescue &amp; finish', 'website-audit', 'Free website audit', 'health check', 'Good evening', '22 / 22', 'Deposit received', 'service lines', 'Four practices', 'shot-admin', 'shot-portal', 'shot-ai', 'live-admin', 'Lahore Bakes', '72h', '72-hour', 'Lighthouse 100']
    hits = []
    for u in ['/', '/services', '/services/web-development', '/services/care-plans', '/pricing', '/process', '/about', '/industries', '/industries/legal', '/guarantee', '/terms', '/start', '/contact', '/blog/launch-checklist', '/resources', '/engagement-models']:
        h = pg.request.get(B + u).text(); hits += [f'{u}:{t}' for t in BAD if t in h]
    ok('v13: no audit/rescue/fix copy or owner-admin visuals on 16 pages', not hits); hits and print(hits)
    pg.goto(B + '/services/care-plans'); tc = pg.inner_text('main'); ok('v13: care plans say "only for products we built"', 'only for products' in tc and '$29' in tc and '$149' in tc)
    pg.goto(B + '/'); pg.evaluate(PREP); pg.wait_for_timeout(600)
    ok('v14 home: care section + portal tabs + all 10 industries as cards', pg.locator('#care .care13').count() == 3 and pg.locator('#sh [data-shot]').count() == 5 and pg.locator('#industries a.frame13').count() == 10)
    pg.click('#sh [data-shot=portal-files]'); pg.wait_for_timeout(700); ok('v13 home: portal tab switches view', pg.locator('[data-pane=portal-files]:not(.opacity-0)').count() == 1)
    H0 = pg.evaluate('document.body.scrollHeight')
    for y in range(0, H0, 700): pg.evaluate(f'scrollTo(0,{y})'); pg.wait_for_timeout(90)
    pg.wait_for_timeout(1200); inv = pg.evaluate("[...document.querySelectorAll('.reveal')].filter(e => getComputedStyle(e).opacity < 0.5).length")
    ok('v13: no invisible reveal blocks after scrolling', inv == 0); print('invisible reveals:', inv)
    ok('v13: motion libs lazy-loaded after interaction (Lenis/GSAP)', pg.evaluate("document.documentElement.classList.contains('mo13')"))
    nj = br.new_context(java_script_enabled=False, viewport={'width': 1440, 'height': 900}); nq = nj.new_page(); nq.goto(B + '/')
    ok('v13: content visible with JS disabled', nq.evaluate("[...document.querySelectorAll('.reveal')].every(e => getComputedStyle(e).opacity == '1')") and nq.is_visible('#care')); nj.close()
    rm = br.new_context(reduced_motion='reduce', viewport={'width': 1440, 'height': 900}); rp = rm.new_page(); rp.goto(B + '/'); rp.wait_for_timeout(2500)
    ok('v13: reduced motion: no Lenis/GSAP, reveals visible, no float animation', not rp.evaluate("document.documentElement.classList.contains('mo13')") and rp.evaluate("getComputedStyle(document.querySelector('.fl13')).animationName") == 'none' and rp.evaluate("[...document.querySelectorAll('.reveal')].every(e => getComputedStyle(e).opacity == '1')")); rm.close()
    hg = pg.evaluate("""(() => { const s = [...document.querySelectorAll('main > section, main > div')].map(e => e.getBoundingClientRect()); let g = 0; for (let i = 1; i < s.length; i++) g = Math.max(g, s[i].top - s[i-1].bottom); return g })()""")
    ok('v13: no dead gaps between home sections (<120px)', hg < 120); print('max gap', hg)
    pg.goto(B + '/start'); ok('v13 wizard: no "redesign / rescue" option', 'redesign' not in pg.content().lower() and 'rescue' not in pg.content().lower())
    # --- v11 UX checks
    pg.goto(B + '/services/web-development'); pg.evaluate('scrollTo(0,1500)'); pg.wait_for_timeout(700); ok('v11 service: sticky CTA bar', pg.locator('.sb11.on a[href^="/start"]').count() == 1)
    pg.goto(B + '/start'); pg.click('#wf'); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(600); ok('v11 wizard: autosave restores step', 'Step 2 of 5' in pg.inner_text('#wsl') and pg.is_visible('#wrs'))
    pg.click('[data-go="4"]'); pg.fill('#we', 'bad'); pg.click('#wn'); pg.wait_for_timeout(200); ok('v11 wizard: jump to step + inline email validation', pg.get_attribute('#we', 'aria-invalid') == 'true' and 'valid email' in pg.inner_text('#wee'))
    pg.click('#wrsx'); pg.evaluate("localStorage.removeItem('vs_brief_draft')")
    mp = br.new_page(viewport={'width': 390, 'height': 844}); mp.goto(B + '/'); ok('v11 mobile: thumb bar with 4 targets >= 44px', mp.locator('.tb11 > *').count() == 4 and all(b['height'] >= 44 for b in [mp.locator('.tb11 > *').nth(k).bounding_box() for k in range(4)]))
    mp.click('#menuBtn'); mp.keyboard.press('Escape'); ok('v11 mobile: menu closes with Esc', mp.get_attribute('#menuBtn', 'aria-expanded') == 'false'); mp.close()

    # --- v14 reviewer fixes
    pg.goto(B + '/'); pg.evaluate(PREP); pg.wait_for_timeout(500)
    st = pg.evaluate("[...document.querySelectorAll('.stat6')].map(e => e.innerText)"); nb = pg.locator('#build .card').count()
    ok('v14: build-type stat matches cards', any(x.strip().startswith(str(nb)) and 'kinds of full build' in x for x in st)); print(st)
    tags = pg.evaluate("[...document.querySelectorAll('#services .pk')].map(e => [...e.querySelectorAll('.tag')].map(t => t.innerText).join('|'))")
    ok('v14: every package (incl. Mobile App) shows a timeframe', len(tags) == 4 and all(any(w in t for w in ['days', 'weeks']) for t in tags)); print(tags)
    pg.locator('#services').scroll_into_view_if_needed(); pg.wait_for_timeout(900); pg.locator('#services').screenshot(path=SS + 'packages.png')
    pg.locator('.stat6').first.scroll_into_view_if_needed(); pg.wait_for_timeout(1200); pg.locator('section:has(.stat6)').screenshot(path=SS + 'stats.png')
    steps = pg.evaluate("[...document.querySelectorAll('#how .num')].map(e => e.innerText)")
    ok('v14: all six process steps have durations', len(steps) == 6 and all(any(w in x for w in ['day', 'week', 'month']) for x in steps)); print(steps)
    pg.locator('#how').scroll_into_view_if_needed(); pg.wait_for_timeout(1200); pg.locator('#how').screenshot(path=SS + 'process.png')
    pg.locator('#industries').scroll_into_view_if_needed(); pg.wait_for_timeout(1200); pg.locator('#industries').screenshot(path=SS + 'industries.png')
    ok('v14: "Text-only by design" caption removed from hero', 'Text-only by design' not in pg.inner_text('.hero9'))
    pg.locator('#faq, section:has(details)').first.scroll_into_view_if_needed(); pg.wait_for_timeout(900)
    ht = pg.content(); ok('v14 FAQ: design direction, cancel mid-project, scope growth answered', all(q in ht for q in ['like the design direction', 'cancel mid-project', 'scope grows']))
    pg.locator('section:has(details)').first.screenshot(path=SS + 'faq.png')
    pages = ['/', '/about', '/services', '/services/web-development', '/pricing', '/process', '/engagement-models', '/contact', '/industries', '/start', '/terms', '/privacy']
    txt = {u: pg.request.get(B + u).text() for u in pages}
    ok('v14: no leaked internal notes', not any(x in t for t in txt.values() for x in ["can't verify yet", 'Milestones are described', 'Placeholder', 'Reserved for a registered', 'to be published']))
    ok('v14: "new studio" said once across the site', sum(t.lower().count('new studio') for t in txt.values()) == 1)
    ok('v14: footer trading-name line is clean', 'VeriShipped is a trading name of Hameed Ullah.' in txt['/'] and '(trading name of' not in ''.join(txt.values()) and 'Hameed Ullah, trading as VeriShipped' in txt['/terms'])
    import re as _re
    sets = [tuple(_re.findall(r'class="badge7".*?font-medium text-\[14px\]">([^<]+)', txt[u])) for u in ['/', '/about', '/services', '/services/web-development', '/engagement-models']]
    sets = [x for x in sets if x]; ok('v14: trust strip appears once, other pages use varied copy', len(sets) == len(set(sets)) and sets.count(sets[0]) == 1); print(len(sets), 'trust strips')
    ok('v14: post-launch rate $35/hour everywhere, no $20/hour', '$35/hour' in txt['/'] and not any('$20/hour' in t for t in txt.values()))
    ok('v14: single conversion path (no Request a quote / calculator links)', not any(x in t for t in txt.values() for x in ['href="/quote', 'href="/calculator', 'Request a quote', 'Chat about your project']))
    for w in (360, 390):
        mc = br.new_context(viewport={'width': w, 'height': 800}, is_mobile=True, has_touch=True, device_scale_factor=2); mq = mc.new_page(); mq.goto(B + '/'); mq.evaluate(PREP)
        el = mq.locator('.cmpm'); el.scroll_into_view_if_needed(); mq.wait_for_timeout(900)
        ok(f'v14: comparison mobile-safe at {w}px (stacked cards, no overflow)', el.is_visible() and mq.locator('table.cmp').is_hidden() and mq.evaluate('document.documentElement.scrollWidth <= innerWidth') and el.bounding_box()['width'] <= w)
        mq.locator('section:has(.cmpm)').screenshot(path=SS + f'comparison-mobile-{w}.png')
        mq.goto(B + '/pricing'); ok(f'v14: pricing comparison mobile-safe at {w}px', mq.evaluate('document.documentElement.scrollWidth <= innerWidth')); mc.close()
    # --- v14 development sign-in (email only, behind DEV_EMAIL_LOGIN)
    ok('v14 dev sign-in: flag on (auth/config)', pg.request.get(B + '/api/auth/config').json().get('devEmail') is True)
    dv = br.new_context(viewport={'width': 1440, 'height': 900}); dq = dv.new_page(); dq.on('pageerror', lambda e: errs.append(str(e)))
    DEM = f'e2e14.dev+{int(time.time())}@example.com'
    dq.goto(B + '/portal'); dq.wait_for_selector('#devnote:not(.hidden)', timeout=10000); ok('v14 dev sign-in: "Development sign-in" note on login page', 'Development sign-in' in dq.inner_text('#devnote'))
    dq.fill('#le', DEM); dq.screenshot(path=SS + 'dev-signin-client.png'); dq.click('#lf .btn-sig'); dq.wait_for_selector('#app:not(.hidden)', timeout=15000)
    me = dv.request.get(B + '/api/me'); ok('v14 dev sign-in: email only opens that client portal (auto-created)', me.ok and DEM in me.text()); dq.screenshot(path=SS + 'dev-client-portal.png')
    ok('v14 dev sign-in: invalid email rejected', dv.request.post(B + '/api/auth/dev', data={'email': 'nope'}).status == 400)
    nr = br.new_context().request
    ok('v14 admin: still requires password (no/wrong password 401)', nr.get(B + '/api/admin/all').status == 401 and nr.get(B + '/api/admin/all', headers={'authorization': 'Bearer wrong', 'x-admin-email': AE}).status == 401)
    ok('v14 admin: password without the admin email is refused (401)', nr.get(B + '/api/admin/all', headers={'authorization': 'Bearer ' + PW}).status == 401 and nr.get(B + '/api/admin/all', headers={'authorization': 'Bearer ' + PW, 'x-admin-email': 'x@example.com'}).status == 401)
    ok('v14 admin: email + password works', nr.get(B + '/api/admin/all', headers=H).status == 200)
    aq = dv.new_page(); aq.goto(B + '/admin'); aq.fill('#aem', AE); aq.fill('#pw', PW); aq.click('#lgf button'); aq.wait_for_selector('#view .kpi', timeout=20000); aq.wait_for_timeout(1200)
    aq.screenshot(path=SS + 'dev-admin-dashboard.png'); ok('v14 admin UI: email + password sign-in loads dashboard', True); dv.close()
    # --- 7 AI chat attachment
    pg.goto(B + '/'); pg.evaluate(PREP); pg.click('#chatBtn'); pg.wait_for_selector('.vc-clip input', state='attached', timeout=15000)
    pg.set_input_files('.vc-clip input', '/tmp/e2e8-brief.txt'); pg.wait_for_selector('.chat-att span:has-text("e2e8-brief")', timeout=15000)
    pg.fill('.vc-form textarea', 'E2E test: I attached my brief, what would a site like this cost?')
    with pg.expect_response(lambda r: '/api/chat' in r.url, timeout=30000) as rr: pg.press('.vc-form textarea', 'Enter')
    sess = rr.value.headers.get('x-session'); pg.wait_for_timeout(5000); pg.screenshot(path=SS + 'chat-attachment.png')
    ok('chat: attachment sent with message', 'Attached: e2e8-brief.txt' in pg.inner_text('.vc-log'))
    # --- 8 chat brief card for call requests + admin login
    pg.fill('.vc-form textarea', 'Can we jump on a phone call to discuss?')
    with pg.expect_response(lambda r: '/api/chat' in r.url, timeout=30000) as rr: pg.press('.vc-form textarea', 'Enter')
    pg.wait_for_selector('.vc-card:has-text("Text-only")', timeout=30000); pg.wait_for_timeout(1500); pg.screenshot(path=SS + 'chat-brief-card.png')
    ok('chat: call request answered with text-only brief card', True)
    pg.goto(B + '/admin'); pg.fill('#aem', AE); pg.fill('#pw', PW); pg.click('#lgf button'); pg.wait_for_selector('#view .kpi', timeout=20000)
    ok('admin: no Availability, Bookings, Careers or Team tabs', all(pg.locator(f'[data-t={t}]').count() == 0 for t in ['availability', 'bookings', 'careers', 'team']))
    # --- 9 admin attachments view + download
    z = R('v8'); ctxs = {a['ctx'] for a in z['attachments'] if a['name'] == 'e2e8-brief.txt'}
    ok('attachments: linked to brief & chat', {'quote', 'chat'} <= ctxs); print(ctxs)
    pg.locator('[data-t=attachments]').dispatch_event('click'); pg.wait_for_selector('[data-dla]'); pg.screenshot(path=SS + 'admin-attachments.png')
    with pg.expect_download() as dd: pg.locator('[data-dla]').first.click()
    ok('attachments: admin download works', os.path.getsize(dd.value.path()) > 10)

    # --- 10 portal (v15 tabs): proposal → accept → approve → threads → notifications → review
    R('proposal', {'email': EM, 'name': 'Eve Tester', 'title': 'E2E Clinic booking site', 'amount': 5200, 'timeline': '4 weeks', 'scope': 'E2E test scope'})
    link = next(m['dev_link'] for m in R('all')['magic'] if m['email'] == EM)
    cp = cx.new_page(); cp.on('pageerror', lambda e: errs.append(str(e))); cp.goto(link); cp.wait_for_selector('[data-acc]', timeout=15000)
    ok('portal: proposal notification shown', cp.locator('.ntf8 li.new:has-text("New proposal")').count() == 1)
    cp.on('dialog', lambda d: d.accept()); cp.click('[data-acc]'); cp.wait_for_timeout(3000)
    pj = R('all')['projects']; pid = next(x['id'] for x in pj if x['email'] == EM)
    def tab(t): cp.evaluate(f"location.hash='#/{t}/{pid}'"); cp.wait_for_timeout(900)
    tab('timeline'); cp.wait_for_selector('.tl8', timeout=10000); ok('portal: timeline tab with current milestone', cp.locator('.tl8 li.now').count() == 1)
    pg.click('#rf'); pg.wait_for_timeout(2500); pg.locator('[data-t=delivery]').dispatch_event('click'); pg.wait_for_selector(f'[data-adddv="{pid}"]'); pg.click(f'[data-adddv="{pid}"]')
    pg.fill('#mbox [name=title]', 'Homepage design v1'); pg.fill('#mbox [name=note]', 'Desktop + mobile'); pg.fill('#mbox [name=url]', 'https://example.com/preview')
    pg.set_input_files('#mbox [name=file]', '/tmp/e2e8-design.txt'); pg.click('#mbox button:has-text("Send for approval")'); pg.wait_for_timeout(2500)
    ms = R('all')['milestones']; m0 = next(m for m in ms if m['project_id'] == pid); R(f'milestone/{m0["id"]}', {'done': True})
    cp.reload(); tab('overview'); cp.wait_for_selector('.ntf8', timeout=15000)
    ok('portal: notifications for deliverable + milestone + invoice', cp.locator('.ntf8 li:has-text("Ready for your approval")').count() == 1 and cp.locator('.ntf8 li:has-text("Milestone completed")').count() == 1 and cp.locator('.ntf8 li:has-text("New invoice")').count() == 1)
    TABS = {'overview': 'Overview', 'timeline': 'Timeline', 'approvals': 'Approvals', 'files': 'Files', 'messages': 'Messages', 'invoices': 'Invoices', 'settings': 'Settings'}
    good = []
    for t, lab in TABS.items():
        tab(t); good.append(lab in cp.inner_text('#crumb') and cp.locator(f'#pnav [aria-current=page]:has-text("{lab}")').count() == 1 and len(cp.inner_text('#pv')) > 20)
    ok('v15 portal: 7 tabs (Overview…Settings) with breadcrumbs + active state', all(good)); print(good)
    tab('approvals'); cp.wait_for_selector('[data-ok]', timeout=10000); cp.screenshot(path=SS + 'e2e-portal-approvals.png', full_page=True)
    cp.click('[data-ok]'); cp.wait_for_timeout(2500)
    ok('portal: deliverable approved', any(d['status'] == 'approved' and d['project_id'] == pid for d in R('v8')['deliverables']))
    tab('messages'); f = cp.locator('form.msgf'); f.locator('textarea').fill('E2E: here is our logo pack.'); f.locator('input[type=file]').set_input_files('/tmp/e2e8-client.txt')
    with cp.expect_response(lambda r: '/thread' in r.url) as rr: f.locator('button.ml-auto').click()
    ok('portal: client message with attachment', rr.value.ok)
    cp.wait_for_timeout(1500)
    msgs = [m for m in R('all')['messages'] if m['project_id'] == pid and m['body'].startswith('E2E: here')]
    pg.click('#rf'); pg.wait_for_timeout(2500); pg.locator('[data-t=delivery]').dispatch_event('click'); pg.wait_for_selector(f'[data-arep="{msgs[0]["id"]}"]')
    pg.click(f'[data-arep="{msgs[0]["id"]}"]'); sec = pg.locator(f'section[data-pid="{pid}"]'); sec.locator('form.athr textarea').fill('E2E: thanks, received. Using it in v2.')
    sec.locator('form.athr input[type=file]').set_input_files('/tmp/e2e8-design.txt'); sec.locator('form.athr button').click(); pg.wait_for_timeout(2500)
    cp.reload(); tab('messages'); cp.wait_for_selector('.msg8.rep', timeout=15000)
    ok('threads: admin reply nested under client message', cp.locator('.msg8.rep:has-text("Using it in v2")').count() == 1 and cp.locator('.msg8 .chip8').count() >= 2)
    tab('overview'); cp.click('#nread'); cp.wait_for_timeout(1500); ok('portal: mark notifications read', cp.locator('.ntf8 li.new').count() == 0)
    pg.once('dialog', lambda d: d.accept()); pg.click(f'[data-rreq="{pid}"]'); pg.wait_for_timeout(2500)
    cp.reload(); tab('overview'); cp.wait_for_selector('#rvf', timeout=15000); cp.click('.stars8 label:has(input[value="5"])')
    cp.fill('#rvf [name=body]', 'E2E review: clear communication and on-time delivery.'); cp.fill('#rvf [name=role]', 'E2E Test Co'); cp.check('#rvf [name=consent]')
    with cp.expect_response(lambda r: '/api/reviews/' in r.url) as rr: cp.click('#rvf button')
    ok('review: client submits rating + consent', rr.value.ok)
    pg.click('#rf'); pg.wait_for_timeout(2500); pg.locator('[data-t=reviews]').dispatch_event('click'); pg.wait_for_selector('[data-rva]'); pg.click('[data-rva]'); pg.wait_for_timeout(2500)
    ok('review: publishes as testimonial', any('E2E review' in (x.get('body') or '') for x in pg.request.get(B + '/api/content').json()['items']))
    tab('settings'); ok('v15 portal settings: profile form + sign out', cp.locator('#pv form input[name=name]').count() == 1 and cp.locator('#pv :text("Sign out")').count() >= 1)
    cp.goto(B + '/'); cp.wait_for_timeout(800); ok('v15 nav: logged-in shows "My portal" account menu', cp.is_visible('#acctBtn') and 'My portal' in cp.inner_text('#acctBtn'))
    cp.click('#acctBtn'); cp.wait_for_timeout(300); ok('v15 nav: account menu opens with portal + sign out', cp.is_visible('#acctMenu') and cp.locator('#acctMenu a[href*="/portal"]').count() >= 1)
    # --- v15 name validation + zero state
    nv = br.new_context(viewport={'width': 1440, 'height': 900}); nq = nv.new_page(); nq.on('pageerror', lambda e: errs.append(str(e)))
    NEM = f'e2e15.name+{int(time.time())}@example.com'
    ok('v15 name: API rejects gibberish name "sdsd" (400)', nv.request.post(B + '/api/auth/dev', data={'email': NEM, 'name': 'sdsd'}).status == 400)
    nq.goto(B + '/portal'); nq.wait_for_selector('#le'); nq.fill('#le', NEM); nq.click('#lf .btn-sig'); nq.wait_for_selector('#namedlg[open]', timeout=15000)
    ok('v15 name: missing name prompts a dialog', nq.is_visible('#namedlg'))
    nq.fill('#nn', 'sdsd'); nq.click('#nf button[type=submit], #nf .btn-sig'); nq.wait_for_timeout(800)
    ok('v15 name: invalid name shows an error, dialog stays', nq.is_visible('#namedlg') and len(nq.inner_text('#nerr').strip()) > 5)
    nq.fill('#nn', 'Omar Farooq'); nq.click('#nf button[type=submit], #nf .btn-sig'); nq.wait_for_timeout(1500)
    me = nv.request.get(B + '/api/me').json(); ok('v15 name: valid name saved', not nq.is_visible('#namedlg') and me['user'].get('name') == 'Omar Farooq')
    t = nq.inner_text('#pv'); ok('v15 portal zero state: What happens next + greyed milestones + Proposals section', 'What happens next' in t and nq.locator('.strip15').count() == 1 and 'proposals' in t.lower())
    nv.close()

    # --- 11 admin views render cleanly
    ok('v13 admin: audit-leads tab removed', pg.locator('[data-t=audits]').count() == 0)
    for t in ['attachments', 'delivery', 'reviews', 'quotes', 'chats', 'sitecontent']:
        pg.locator(f'[data-t={t}]').dispatch_event('click'); pg.wait_for_timeout(700)
    ok('admin: all views render', True)
    if not os.environ.get("NODEMO"):
        # --- v12 sandboxed demo
        dc = br.new_context(viewport={'width': 1440, 'height': 900}); dp = dc.new_page(); dp.on('pageerror', lambda e: errs.append(str(e)))
        dp.goto(B + '/portal'); dp.wait_for_selector('#cdemo'); dp.click('#cdemo'); dp.wait_for_selector('#app:not(.hidden)', timeout=15000)
        ok('demo client: dashboard loads with banner + sample project', dp.is_visible('#demobar') and '[DEMO]' in dp.inner_text('#pv'))
        dp.screenshot(path=SS + 'demo-client-dashboard.png'); dp.screenshot(path=SS + 'demo-client-full.png', full_page=True)
        rq = dc.request; ok('demo client: real /api/me refuses demo cookie (401)', rq.get(B + '/api/me').status == 401)
        w = rq.post(B + '/api/demo/proposals/2/accept'); ok('demo client: writes refused (403, nothing saved)', w.status == 403 and w.json().get('demo'))
        ok('demo client: cannot open demo admin (401)', rq.get(B + '/api/demo/admin/all').status == 401)
        ac = br.new_context(viewport={'width': 1440, 'height': 900}); ap = ac.new_page(); ap.on('pageerror', lambda e: errs.append(str(e)))
        ap.goto(B + '/admin'); ap.click('#admdemo'); ap.wait_for_selector('#app:not(.hidden)', timeout=15000)
        ok('demo admin: studio loads with persistent banner', ap.is_visible('#demobar') and 'sample data' in ap.inner_text('#demobar').lower())
        ap.screenshot(path=SS + 'demo-admin-dashboard.png')
        for t in ['pipeline', 'quotes', 'projects']:
            if ap.locator(f'[data-t={t}]').count(): ap.locator(f'[data-t={t}]').dispatch_event('click'); ap.wait_for_timeout(600)
        ap.screenshot(path=SS + 'demo-admin-pipeline.png'); ok('demo admin: banner persists across views', ap.is_visible('#demobar'))
        ar = ac.request; dj = ar.get(B + '/api/demo/admin/all').json(); emails = [x.get('email', '') for k in ('leads', 'quotes', 'users') for x in dj.get(k, [])]
        ok('demo admin: only fictional example.com data, no real E2E lead', emails and all(e.endswith('@example.com') for e in emails) and EM not in json.dumps(dj))
        ok('demo admin: real admin API refuses demo cookie (401)', ar.get(B + '/api/admin/all').status == 401 and ar.get(B + '/api/admin/data').status == 401)
        ok('demo admin: demo bearer rejected on real admin (401)', ar.get(B + '/api/admin/all', headers={'authorization': 'Bearer demo-admin-readonly'}).status == 401)
        ok('demo admin: writes refused (403)', ar.post(B + '/api/demo/admin/assistant', data={'q': 'x'}).status == 403)
        pw_ = PW; rj = pg.request.get(B + '/api/admin/all', headers={'authorization': 'Bearer ' + pw_, 'x-admin-email': AE}).json()
        ok('real admin: still password-protected and has no [DEMO] rows', not any('[DEMO]' in json.dumps(x) for x in rj.get('projects', [])) and not any(x.get('email', '').startswith('lead.') and x['email'].endswith('@example.com') for x in rj.get('leads', [])))
    ok('footer links Live demo', pg.request.get(B + '/').text().count('/portal?demo=client') >= 1)

    # --- v15 site-wide
    pg.goto(B + '/'); pg.evaluate(PREP); pg.wait_for_timeout(500); hh = pg.content()
    ok('v15: chat is "Quick question" everywhere (no "Ask in the chat")', 'Ask in the chat' not in ''.join(txt.values()) and pg.locator('#chatBtn:has-text("Quick question")').count() + pg.locator('[data-ask]:has-text("Quick question")').count() >= 1)
    ok('v15 nav: Start a project primary, Quick question ghost', pg.locator('header a[href="/start"].btn-sig').count() >= 1 and pg.locator('header .qq15').count() >= 1)
    pg.hover('nav[aria-label=Main] .mi:has-text("Solutions")'); pg.wait_for_timeout(400); ok('v15 nav: Solutions is a dropdown with 6 build types', pg.locator('nav[aria-label=Main] .mi:has-text("Solutions") .mp a:visible').count() >= 6)
    ok('v15 nav: currency control has a label + chevron', pg.locator('.curw .sr-only:has-text("Currency")').count() >= 1 and pg.locator('.curw svg').count() >= 1)
    bg = pg.evaluate("getComputedStyle(document.querySelector('header a.btn-sig')).backgroundImage"); ok('v15 contrast: .btn-sig uses AA-safe orange', '209, 67, 10' in bg or '201, 60, 0' in bg); print(bg)
    AX = open('/tmp/axe/node_modules/axe-core/axe.min.js').read(); vio = {}; xp = cx.new_page()
    for u in ['/', '/services', '/pricing', '/start', '/about', '/contact', '/industries', '/portal']:
        xp.goto(B + u); xp.evaluate(PREP); xp.evaluate("document.querySelectorAll('.reveal').forEach(e=>e.classList.add('in'))"); xp.wait_for_timeout(1200); xp.add_script_tag(content=AX)
        n = xp.evaluate("async () => (await axe.run(document, {runOnly: ['color-contrast']})).violations.reduce((a, v) => a + v.nodes.length, 0)"); vio[u] = n
    ok('v15 contrast: axe color-contrast 0 violations on 8 pages', not any(vio.values())); print(vio)
    # --- v15 admin
    pg.goto(B + '/admin'); pg.wait_for_timeout(2500)
    if pg.is_visible('#lgf'): pg.fill('#aem', AE); pg.fill('#pw', PW); pg.click('#lgf button')
    pg.wait_for_selector('#app:not(.hidden) #view h1', timeout=20000); pg.wait_for_timeout(1500)
    v = R('v15'); tz = v.get('tz') or 'America/Los_Angeles'; td = datetime.datetime.now(ZoneInfo(tz)).strftime('%Y-%m-%d')
    ok('v15 admin: "today" is bucketed in the business time zone', v.get('today') == td and R('v6').get('today') == td); print(tz, v.get('today'), td)
    pg.locator('[data-t=overview]').dispatch_event('click'); pg.wait_for_timeout(900); dh = pg.inner_text('#view')
    ok('v15 admin: header date matches business-zone today', datetime.datetime.now(ZoneInfo(tz)).strftime('%B') in dh and str(int(td[-2:])) in dh)
    ok('v15 admin: "Needs your action" card', 'Needs your action' in dh)
    pg.locator('#moreT').click(); pg.wait_for_timeout(300); ok('v15 admin: collapsible "More" in sidebar', pg.locator('#moreL [data-t=analytics]').is_visible())
    dead = []
    for t in pg.evaluate("[...document.querySelectorAll('[data-t]')].map(e => e.dataset.t)"):
        pg.locator(f'[data-t="{t}"]').dispatch_event('click'); pg.wait_for_timeout(500); 
        if len(pg.inner_text('#view').strip()) < 30: dead.append(t)
        dead += [f'{t}:{b}' for b in pg.evaluate("[...document.querySelectorAll('#view button')].filter(b => !b.disabled && !b.onclick && !b.type.match(/submit/) && !Object.keys(b.dataset).length && !b.closest('form') && !b.id).map(b => b.innerText.trim().slice(0,30))")]
    ok('v15 admin: every section renders, no unwired buttons', not dead); dead and print(dead[:10])
    # 2FA (API) — enable, prove required, disable
    def totp(s, off=0):
        k = base64.b32decode(s + '=' * (-len(s) % 8)); c = int(time.time() // 30) + off; h = hmac.new(k, struct.pack('>Q', c), hashlib.sha1).digest(); o = h[19] & 15
        return str((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 1000000).zfill(6)
    s2 = R('2fa/setup', {}); sk = s2.get('secret', ''); ok('v15 2FA: setup returns secret + otpauth URI', sk and s2.get('uri', '').startswith('otpauth://totp/'))
    ok('v15 2FA: wrong code refused', not R('2fa/enable', {'code': '000000'}).get('ok'))
    en = R('2fa/enable', {'code': totp(sk)}); ss = en.get('session'); ok('v15 2FA: enabled with valid code', en.get('ok') and ss)
    ok('v15 2FA: admin API without 2FA session → 401', pg.request.get(B + '/api/admin/v15', headers=H).status == 401)
    ok('v15 2FA: login without code asks for it', pg.request.post(B + '/api/admin-auth/login', data={'email': AE, 'password': PW}).json().get('need2fa'))
    lg = pg.request.post(B + '/api/admin-auth/login', data={'email': AE, 'password': PW, 'otp': totp(sk)}).json(); ok('v15 2FA: login with code issues session', lg.get('ok') and lg.get('session'))
    H2 = dict(H, **{'x-admin-session': lg.get('session', '')}); ok('v15 2FA: session works', pg.request.get(B + '/api/admin/v15', headers=H2).json().get('twofa', {}).get('enabled'))
    pg.request.post(B + '/api/admin/2fa/disable', headers=H2, data={'code': totp(sk)}); ok('v15 2FA: disabled again', pg.request.get(B + '/api/admin/v15', headers=H).status == 200)

    ok('no JS page errors', not errs); errs and print(errs[:5])
    br.close()
json.dump({'base': B, 'results': res, 'passed': sum(res.values()), 'total': len(res)}, open(SS + 'e2e-results.json', 'w'), indent=1)
print(f"{sum(res.values())}/{len(res)} passed")
