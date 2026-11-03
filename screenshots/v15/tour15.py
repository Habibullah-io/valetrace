import sys, io
from playwright.sync_api import sync_playwright
from PIL import Image
B = 'https://verishipped.pages.dev'; PW = open('.admin-password').read().strip(); fr = []
PREP = "localStorage.setItem('consent','no');localStorage.setItem('vs_exit8',String(Date.now()));document.getElementById('cc')?.remove()"
snap = lambda pg: fr.append(Image.open(io.BytesIO(pg.screenshot())).convert('RGB').resize((800, 500)))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); pg = b.new_page(viewport={'width': 1280, 'height': 800})
    pg.goto(B + '/'); pg.evaluate(PREP)
    for u in ['/', '/start', '/pricing']:
        pg.goto(B + u); pg.wait_for_timeout(900); h = pg.evaluate('document.body.scrollHeight'); n = 3 if u == '/' else 1
        for i in range(n): pg.evaluate(f'scrollTo(0,{int(i * min(h - 800, 4000) / max(n - 1, 1))})'); pg.wait_for_timeout(700); snap(pg)
    pg.goto(B + '/'); pg.hover('nav[aria-label=Main] .mi:has-text("Solutions")'); pg.wait_for_timeout(500); snap(pg)
    pg.goto(B + '/portal'); pg.wait_for_selector('#le'); pg.fill('#le', 'sara@example.com'); pg.click('#lf .btn-sig'); pg.wait_for_selector('#app:not(.hidden)'); pg.wait_for_timeout(900)
    for t in ['overview', 'timeline', 'approvals', 'messages', 'invoices']: pg.evaluate(f"location.hash='#/{t}'"); pg.wait_for_timeout(800); snap(pg)
    a = b.new_page(viewport={'width': 1280, 'height': 800}); a.goto(B + '/admin'); a.fill('#aem', 'admin@verishipped.dev'); a.fill('#pw', PW); a.click('#lgf .btn-sig'); a.wait_for_selector('#app:not(.hidden)'); a.wait_for_timeout(1500)
    for t in ['overview', 'clients', 'quotes', 'projects', 'care', 'settings']: a.evaluate(f"document.querySelector('[data-t=\"{t}\"]').click()"); a.wait_for_timeout(900); snap(a)
fr[0].save('verishipped/screenshots/v15/tour.gif', save_all=True, append_images=fr[1:], duration=1100, loop=0, optimize=True); print(len(fr), 'frames')
