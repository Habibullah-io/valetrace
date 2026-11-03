import sys, json
from playwright.sync_api import sync_playwright
B = sys.argv[1]; PW = sys.argv[2] if len(sys.argv) > 2 else ''
AX = open('/tmp/axe/node_modules/axe-core/axe.min.js').read()
PREP = "localStorage.setItem('consent','no');localStorage.setItem('vs_exit8',String(Date.now()));document.getElementById('cc')?.remove()"
pages = ['/', '/services', '/services/web-development', '/pricing', '/start', '/about', '/industries', '/process', '/contact', '/blog', '/engagement-models', '/resources', '/portal']
out = {}
def run(pg, name):
    pg.add_script_tag(content=AX); r = pg.evaluate("async () => (await axe.run(document, {runOnly: ['color-contrast']})).violations")
    nodes = [(n['target'][0], n['any'][0]['message'][:140]) for v in r for n in v['nodes']]; out[name] = nodes
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = br.new_page(viewport={'width': 1440, 'height': 900})
    for u in pages:
        pg.goto(B + u); pg.evaluate(PREP); pg.evaluate("document.querySelectorAll('.reveal').forEach(e=>e.classList.add('in'))"); pg.wait_for_timeout(1500); run(pg, u)
    pg.goto(B + '/portal'); pg.wait_for_selector('#le'); pg.wait_for_timeout(400); pg.fill('#le', 'sara@example.com'); pg.click('#lf .btn-sig'); pg.wait_for_selector('#app:not(.hidden)')
    for t in ['overview', 'invoices', 'settings']: pg.evaluate(f"location.hash='#/{t}'"); pg.wait_for_timeout(700); run(pg, 'portal#' + t)
    if PW:
        pg.goto(B + '/admin'); pg.fill('#aem', 'admin@verishipped.dev'); pg.fill('#pw', PW); pg.click('#lgf .btn-sig'); pg.wait_for_selector('#app:not(.hidden)'); pg.wait_for_timeout(1500)
        for t in ['overview', 'clients', 'quotes', 'care', 'settings']: pg.evaluate(f"(document.querySelector('[data-t=\"{t}\"]')).click()"); pg.wait_for_timeout(800); run(pg, 'admin#' + t)
tot = 0
for k, v in out.items():
    tot += len(v); print(k, len(v)); [print('   ', t, m) for t, m in v[:8]]
print('TOTAL', tot)
