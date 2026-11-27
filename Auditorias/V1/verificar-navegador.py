#!/usr/bin/env python3
"""Auditoría funcional y accesibilidad de la compilación HTTP local de Kaudal."""
import argparse
import base64
import json
from pathlib import Path
import time
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser()
parser.add_argument('suite', choices=['funcional', 'axe'])
parser.add_argument('--url', default='http://127.0.0.1:8770/')
parser.add_argument('--driver', default='http://127.0.0.1:9520')
parser.add_argument('--chromium', default='/usr/bin/chromium')
parser.add_argument('--axe', type=Path)
parser.add_argument('--out', type=Path, default=Path(__file__).resolve().parent)
args = parser.parse_args()
out = args.out
out.mkdir(parents=True, exist_ok=True)
key = 'kaudal_v1_data'
ENTER, ESC, TAB = '\ue007', '\ue00c', '\ue004'


def call(method, path, payload=None):
    body = json.dumps(payload).encode() if payload is not None else None
    request = Request(args.driver + path, data=body, method=method, headers={'Content-Type': 'application/json'})
    with urlopen(request, timeout=30) as response:
        return json.load(response)['value']


class Browser:
    def __enter__(self):
        caps = {'browserName': 'chrome', 'goog:chromeOptions': {
            'binary': args.chromium,
            'args': ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--disable-background-networking'],
        }, 'goog:loggingPrefs': {'browser': 'ALL', 'performance': 'ALL'}}
        session = call('POST', '/session', {'capabilities': {'alwaysMatch': caps}})
        self.path = '/session/' + session['sessionId']
        self.version = session['capabilities']['browserVersion']
        return self

    def __exit__(self, *_):
        call('DELETE', self.path)

    def post(self, path, payload):
        return call('POST', self.path + path, payload)

    def cdp(self, command, params=None):
        return self.post('/goog/cdp/execute', {'cmd': command, 'params': params or {}})

    def js(self, script, *values):
        return self.post('/execute/sync', {'script': script, 'args': list(values)})

    def click(self, selector):
        found = self.post('/element', {'using': 'css selector', 'value': selector})
        ref = found['element-6066-11e4-a52e-4f735466cecf']
        self.post(f'/element/{ref}/click', {})

    def key(self, char):
        self.post('/actions', {'actions': [{'id': 'keyboard', 'type': 'key', 'actions': [
            {'type': 'keyDown', 'value': char}, {'type': 'keyUp', 'value': char},
        ]}]})

    def focus(self, selector):
        self.js('document.querySelector(arguments[0]).focus()', selector)

    def viewport(self, width, height=940):
        self.cdp('Emulation.setDeviceMetricsOverride', {
            'width': width, 'height': height, 'deviceScaleFactor': 1, 'mobile': width < 600,
        })
        self.cdp('Emulation.setScrollbarsHidden', {'hidden': True})

    def logs(self, kind):
        return self.post('/log', {'type': kind})

    def go(self):
        self.post('/url', {'url': args.url})
        until(lambda: self.js("return !document.querySelector('#entry-fields').disabled"))

    def screenshot(self, name, selector=None, viewport=False):
        self.post('/execute/async', {'script': 'document.fonts.ready.then(arguments[0])', 'args': []})
        options = {'format': 'png'}
        if not viewport:
            width, height = self.js('return [innerWidth, document.documentElement.scrollHeight]')
            y = 0
            if selector:
                y, height = self.js("""const box=document.querySelector(arguments[0]).getBoundingClientRect();
                    return [Math.max(0, Math.floor(box.top+scrollY)-10), Math.ceil(box.height)+20];""", selector)
            options.update(captureBeyondViewport=True, clip={'x':0,'y':y,'width':width,'height':height,'scale':1})
        png = self.cdp('Page.captureScreenshot', options)
        (out / f'{name}.png').write_bytes(base64.b64decode(png['data']))


def until(condition):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.075)
    raise AssertionError('No se alcanzó el estado esperado.')


def content(browser, selector):
    return browser.js('return document.querySelector(arguments[0]).textContent.trim()', selector)


def input_value(browser, selector, value):
    browser.js("""const field=document.querySelector(arguments[0]); field.value=arguments[1];
        field.dispatchEvent(new Event(field instanceof HTMLSelectElement?'change':'input',{bubbles:true}));""", selector, value)


def add(browser, description='Trabajo editorial', amount='120.53', category='services'):
    input_value(browser, '#amount', amount)
    input_value(browser, '#description', description)
    input_value(browser, '#category', category)
    browser.click('.submit')


def requests(browser):
    events = (json.loads(event['message'])['message'] for event in browser.logs('performance'))
    return [event['params']['request']['url'] for event in events if event['method']=='Network.requestWillBeSent']


def console(browser):
    return [event['message'] for event in browser.logs('browser') if event['level'] in ('SEVERE', 'WARNING')]


def layout(browser):
    shape = browser.js("""const limit=document.documentElement.clientWidth;
        const outside=[...document.querySelectorAll('main :is(h1,h2,p,input,select,button,td),header :is(button,a,.identity)')]
          .filter(el=> { const r=el.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > limit+1); })
          .map(el=>el.id || el.className || el.tagName);
        return {width:innerWidth,client:limit,scroll:document.documentElement.scrollWidth,outside,
          rowDisplay:getComputedStyle(document.querySelector('tbody tr')).display, cards:document.querySelectorAll('tbody tr').length,
          font:getComputedStyle(document.documentElement).fontSize};""")
    assert shape['scroll'] <= shape['client'] and not shape['outside'], shape
    assert shape['cards'] == 8, shape
    return shape


def save(name, data):
    (out / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')


def responsive(browser, report):
    report['responsive'] = []
    for width in (320, 375, 390, 430, 768, 1024, 1280, 1440):
        browser.viewport(width, 980)
        browser.go()
        shape = layout(browser)
        assert shape['width']==width, shape
        assert shape['rowDisplay']==('grid' if width < 672 else 'table-row'), shape
        assert browser.js("""return [...document.querySelectorAll('button,a.new-link,input:not([type=radio]),select')]
          .filter(n=>n.getClientRects().length && !n.closest('dialog')).every(n=>n.getBoundingClientRect().height>=43.9)""")
        report['responsive'].append(shape)
        assert ['row', 'table'] == sorted(set(node['role']['value'] for node in browser.cdp('Accessibility.getFullAXTree')['nodes']
                    if node.get('role', {}).get('value') in ('row','table')))
        if width in (390,768,1280,1440):
            browser.screenshot(f'kaudal-{width}')
    for width in (320, 390, 1280):
        browser.viewport(width)
        browser.go()
        for size in (150, 200):
            browser.js('document.documentElement.style.fontSize = arguments[0]', f'{size}%')
            shape = layout(browser)
            assert shape['font'] == ('24px' if size == 150 else '32px'), shape
            report.setdefault('ampliacion', []).append({**shape, 'zoom':size})
    browser.viewport(390)
    browser.go()


def functional():
    report = {'url': args.url}
    with Browser() as browser:
        report['chromium'] = browser.version
        responsive(browser, report)
        assert content(browser, '#balance') == '$4,820.50'
        assert content(browser, '#income-total') == '+$7,450.00'
        assert content(browser, '#expense-total') == '-$2,629.50'
        assert browser.js("return JSON.parse(localStorage.getItem(arguments[0])).transactions.length", key)==8
        assert browser.js("return !![...document.fonts].find(f=>f.family==='Inter'&&f.status==='loaded')")

        browser.key(TAB)
        assert browser.js("return document.activeElement.matches('.skip:focus-visible')")
        browser.key(ENTER)
        assert browser.js("return document.activeElement.id === 'contenido'")
        browser.focus('.new-link')
        browser.key(ENTER)
        assert browser.js("return document.activeElement.id==='amount'")
        browser.screenshot('kaudal-formulario', selector='#registrar')
        browser.click('.submit')
        assert browser.js("return document.activeElement.id==='amount' && !!document.querySelector('#amount-error').textContent")
        assert browser.js("return [...document.querySelectorAll('#entry-form [aria-invalid=true]')].map(x=>x.id)") == ['amount','category','description']
        browser.screenshot('kaudal-error', selector='#registrar')
        input_value(browser, '#amount', '1e5')
        input_value(browser, '#description', '   ')
        input_value(browser, '#date', '9999-12-31')
        browser.click('.submit')
        assert 'posterior' in content(browser, '#date-error')
        assert 'caracteres' in content(browser, '#description-error')
        assert 'decimales' in content(browser, '#amount-error')
        assert browser.js("return JSON.parse(localStorage.getItem(arguments[0])).transactions.length",key)==8
        browser.go()

        browser.click('.segments label:nth-child(2)')
        assert browser.js("return [...document.querySelector('#category').options].map(x=>x.value)") == [
           '', 'operations', 'software', 'marketing', 'payroll', 'taxes', 'other']
        assert browser.js("return document.getElementById('date').max===document.getElementById('date').value")
        browser.click('.segments label:nth-child(1)')
        requests(browser)
        add(browser, description='<b>Texto de prueba</b>')
        assert content(browser, '#form-status')=='Movimiento guardado.'
        assert content(browser, '#balance')=='$4,941.03'
        assert browser.js("return document.querySelector('.description').textContent==='<b>Texto de prueba</b>' && !document.querySelector('.description b')")
        assert requests(browser)==[]
        browser.go()
        assert content(browser, '#balance')=='$4,941.03'

        input_value(browser, '#search', '  CONSULTORIA  ')
        input_value(browser, '#filter-type', 'income')
        input_value(browser, '#filter-category', 'services')
        assert content(browser, '#history-result')=='Mostrando 1 movimiento · Neto filtrado: +$1,800.00'
        assert content(browser, '#balance')=='$4,941.03'
        input_value(browser, '#filter-category', 'software')
        assert content(browser, '#empty-title')=='Sin coincidencias'
        browser.click('#clear-filters')
        assert browser.js("return document.activeElement.id==='search' && document.querySelectorAll('tbody tr').length===9")

        browser.focus('tbody tr:first-child button')
        browser.key(ENTER)
        assert browser.js("return document.querySelector('dialog').open && document.activeElement.id==='confirm-cancel'")
        browser.key(ESC)
        until(lambda: browser.js("return !document.querySelector('dialog').open && document.activeElement.matches('tbody tr:first-child button')"))
        assert content(browser, '#balance')=='$4,941.03'
        browser.key(ENTER)
        browser.key(TAB)
        assert browser.js("return document.activeElement.id==='confirm-apply'")
        browser.key(ENTER)
        until(lambda: browser.js("return document.activeElement.id==='history-title'"))
        assert content(browser, '#balance')=='$4,820.50'
        assert content(browser, '#history-status')=='Movimiento eliminado.'

        browser.js("localStorage.setItem(arguments[0],'!dato dañado')", key)
        browser.go()
        assert content(browser, '#balance')=='$0.00' and not browser.js("return document.querySelector('#storage-panel').hidden")
        browser.screenshot('kaudal-almacenamiento-danado', viewport=True)
        add(browser)
        assert 'solo en memoria' in content(browser, '#form-status')
        assert browser.js("return localStorage.getItem(arguments[0])",key)=='!dato dañado'
        browser.click('button[data-reset=empty]')
        browser.click('#confirm-cancel')
        assert browser.js("return localStorage.getItem(arguments[0])",key)=='!dato dañado'
        browser.click('button[data-reset=empty]')
        browser.click('#confirm-apply')
        browser.go()
        assert content(browser, '#empty-title')=='Todavía no hay movimientos'
        assert browser.js("return JSON.parse(localStorage.getItem(arguments[0])).transactions.length",key)==0
        browser.click('#mobile-tools button')
        browser.screenshot('kaudal-confirmacion', viewport=True)
        browser.key(ESC)
        assert content(browser, '#balance')=='$0.00'
        browser.click('#mobile-tools button')
        browser.click('#confirm-apply')
        assert content(browser, '#balance')=='$4,820.50'

        browser.js("""Storage.prototype.setItem=function(){throw new DOMException('Cuota','QuotaExceededError')};""")
        add(browser)
        assert 'solo en memoria' in content(browser, '#form-status')
        assert 'no disponible' in content(browser, '#storage-message')
        assert browser.js("return JSON.parse(localStorage.getItem(arguments[0])).transactions.length",key)==8
        assert content(browser, '#balance')=='$4,941.03'
        browser.go()
        assert content(browser, '#balance')=='$4,820.50'

        browser.cdp('Page.addScriptToEvaluateOnNewDocument', {'source': """
          Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Bloqueado','SecurityError')}});
        """})
        browser.go()
        assert 'no disponible' in content(browser, '#storage-message')
        add(browser)
        assert 'solo en memoria' in content(browser, '#form-status')
        assert content(browser, '#balance')=='$120.53'
        foreign = [url for url in requests(browser) if not url.startswith((args.url, 'data:'))]
        assert not foreign, foreign
        report.update(teclado_foco=True, validar_campos=True, registro_y_recarga=True, borrado_confirmado=True,
            filtro_y_neto_separado=True, texto_seguro=True, corrupto_conservado=True, inicio_vacio_confirmado=True,
            restaurar_confirmado=True, cuota=True, bloqueo_lectura=True, inter_local=True, peticiones_externas=foreign,
            errores_consola=console(browser))
        assert not report['errores_consola'], report['errores_consola']
    save('funcional.json',report)
    print('8 anchos, 6 ampliaciones, flujos financieros y recuperación aprobados.')


def accessibility():
    assert args.axe and args.axe.is_file()
    script = args.axe.read_text()
    reports = []
    with Browser() as browser:
        for width in (390, 1440):
            browser.viewport(width)
            browser.go()
            browser.js('localStorage.removeItem(arguments[0])',key)
            browser.go()
            for state in ('inicio', 'error', 'confirmación', 'almacenamiento dañado'):
                if state == 'error':
                    browser.click('.submit')
                if state == 'confirmación':
                    browser.click('tbody tr:first-child button')
                if state == 'almacenamiento dañado':
                    browser.click('#confirm-cancel')
                    browser.js("localStorage.setItem(arguments[0],'json inválido')",key)
                    browser.go()
                browser.js(script)
                raw = browser.post('/execute/async', {'script':"""const done=arguments[0];
                    axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
                      .then(done);""", 'args':[]})
                result={'ancho':width,'estado':state,'version':raw['testEngine']['version'],
                    'aprobadas':len(raw['passes']),'infracciones':raw['violations'],'revision_manual':raw['incomplete']}
                reports.append(result)
                save('axe.json',reports)
                assert not result['infracciones'], [(v['id'],[n['target'] for n in v['nodes']]) for v in result['infracciones']]
    print('Axe sin infracciones en', len(reports), 'estados.')


{'funcional':functional,'axe':accessibility}[args.suite]()
