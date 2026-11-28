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
parser.add_argument('--url', default='http://127.0.0.1:8771/')
parser.add_argument('--driver', default='http://127.0.0.1:9521')
parser.add_argument('--chromium', default='/usr/bin/chromium')
parser.add_argument('--axe', type=Path)
parser.add_argument('--out', type=Path, default=Path(__file__).resolve().parent)
args = parser.parse_args()
out = args.out
out.mkdir(parents=True, exist_ok=True)
key = 'kaudal_v2_data'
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
        until(lambda: self.js("return !document.querySelector('.new-entry').disabled"))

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


def save(name, report):
    (out/name).write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')


def write_value(browser, selector, value):
    browser.js("""const input=document.querySelector(arguments[0]);
      const proto=input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(input,arguments[1]);
      input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input',{bubbles:true}));""",selector,value)


def press_text(browser, scope, label):
    for node in browser.post('/elements', {'using':'css selector','value':scope}):
        ref=node['element-6066-11e4-a52e-4f735466cecf']
        if call('GET',browser.path+f'/element/{ref}/text').strip()==label:
            browser.post(f'/element/{ref}/click',{})
            return
    raise AssertionError(f'Control ausente: {label}')


def entry(browser, name, amount, category, *, expense=False, open_dialog=True):
    if open_dialog:
        browser.click('.new-entry')
    if expense:
        browser.click('.segments label:nth-child(2)')
    write_value(browser,'#entry-amount',amount)
    write_value(browser,'#entry-description',name)
    write_value(browser,'#entry-category',category)
    browser.click('dialog [type=submit]')


def raw(browser):
    return browser.js('return localStorage.getItem(arguments[0])',key)


def request_errors(browser):
    failures=[]
    for response in browser.logs('performance'):
        event=json.loads(response['message'])['message']
        if event['method']=='Network.responseReceived' and event['params']['response']['status']>=400:
            failures.append(event['params']['response']['url'])
    return failures


def check_width(browser, width, scale=100):
    browser.js('document.documentElement.style.fontSize = arguments[0]',f'{scale}%')
    sizes=browser.js("""const root=document.documentElement, limit=root.clientWidth;
      const outside=[...document.querySelectorAll('main :is(h2,p,input,select,button,table,svg), header :is(h1,button), nav button')]
        .filter(n=>{const box=n.getBoundingClientRect();return box.width>1&&(box.left< -1||box.right>limit+1)})
        .map(n=>n.id||n.className||n.tagName);
      return {width:innerWidth,client:limit,document:root.scrollWidth,outside,font:getComputedStyle(root).fontSize};""")
    assert sizes['width']==width and sizes['client']==sizes['document'] and not sizes['outside'], sizes
    assert sizes['font']==f'{16*scale//100}px',sizes
    return {**sizes,'zoom':scale}


def functional():
    report={'url':args.url,'responsive':[],'ampliacion':[],'acciones':{}}
    with Browser() as browser:
        report['chromium']=browser.version
        for width in (320,375,390,430,768,1024,1280,1440):
            browser.viewport(width, 960)
            browser.go()
            report['responsive'].append(check_width(browser,width))
            until(lambda: browser.js("return !![...document.fonts].find(f=>f.family==='Inter'&&f.status==='loaded')"))
            assert browser.js("""return [...document.querySelectorAll('main button,main input,main select,.navigation button,.new-entry')]
                .filter(n=>n.getClientRects().length).every(n=>n.getBoundingClientRect().height>=43.9)""")
            if width in (390,768,1280,1440):
                browser.screenshot(f'kaudal-v2-{width}',viewport=width==390)
        browser.screenshot('kaudal-v2-graficos',selector='.charts')

        for width in (320,390,1440):
            browser.viewport(width, 940)
            browser.go()
            for scale in (150,200):
                report['ampliacion'].append({**check_width(browser,width,scale),'vista':'resumen'})
            browser.click('.navigation button:nth-child(2)')
            for scale in (150,200):
                report['ampliacion'].append({**check_width(browser,width,scale),'vista':'movimientos'})
            browser.js("document.documentElement.style.fontSize = ''")

        browser.viewport(390)
        browser.cdp('Emulation.setEmulatedMedia',{'features':[{'name':'prefers-reduced-motion','value':'reduce'}]})
        browser.go()
        assert browser.js("return getComputedStyle(document.querySelector('.new-entry')).transitionDuration==='0s'")
        browser.key(TAB)
        assert browser.js("return document.activeElement.matches('.skip:focus-visible')")
        browser.key(ENTER)
        assert browser.js("return document.activeElement.id==='contenido'")
        browser.focus('.new-entry')
        browser.key(ENTER)
        assert browser.js("return document.activeElement.id==='entry-amount' && document.querySelector('dialog').open")
        browser.key(ESC)
        until(lambda: browser.js("return !document.querySelector('dialog')&&document.activeElement.matches('.new-entry')"))
        browser.click('.new-entry')
        browser.screenshot('kaudal-v2-registro',viewport=True)
        browser.click('dialog [type=submit]')
        assert browser.js("return document.activeElement.id==='entry-amount' && document.activeElement.getAttribute('aria-invalid')==='true'")
        browser.screenshot('kaudal-v2-error',viewport=True)
        entry(browser,'Consultoría de prueba','80.20','services',open_dialog=False)
        assert content(browser,'[data-testid=balance]')=='$4,900.70'
        entry(browser,'Licencia de prueba','25.50','software',expense=True)
        assert content(browser,'[data-testid=balance]')=='$4,875.20'
        assert '$215.00' in content(browser,'.spend-list')
        assert len(json.loads(raw(browser))['transactions'])==10
        browser.go()
        assert content(browser,'[data-testid=balance]')=='$4,875.20'
        write_value(browser,'.summary-heading select','7')
        assert content(browser,'.balance h2')=='Balance neto del periodo'
        assert content(browser,'[data-testid=balance]')=='$6,445.20'
        browser.click('.navigation button:nth-child(2)')
        write_value(browser,'main input[type=search]','licencia de prueba')
        write_value(browser,'.filters select','expense')
        write_value(browser,'.filters label:nth-of-type(3) select','software')
        write_value(browser,'.filters label:nth-of-type(4) select','30')
        assert content(browser,'.history-meta p')=='Mostrando 1 movimiento · Neto filtrado: -$25.50'
        browser.screenshot('kaudal-v2-historial-390',viewport=True)
        browser.click('.history tbody button')
        browser.click('dialog .dialog-actions button:last-child')
        assert content(browser,'.empty strong')=='Sin coincidencias'
        assert len(json.loads(raw(browser))['transactions'])==9
        browser.click('.text-button')
        assert browser.js("return document.activeElement.matches('input[type=search]')")
        browser.viewport(1440,960)
        browser.js('window.scrollTo(0,0)')
        browser.screenshot('kaudal-v2-historial-1440')
        assert not console(browser)
        assert not request_errors(browser)
        report['acciones'].update(registro_ingreso_y_gasto=True,persistencia_recarga=True,
          saldo_acumulado='$4,875.20',saldo_periodo='$6,445.20',neto_filtrado='-$25.50',
          graficos_actualizados=True,borrado_confirmado=True,tab_escape_y_retorno=True,movimiento_reducido=True)

    with Browser() as browser:
        browser.viewport(390)
        browser.go()
        browser.js("""localStorage.setItem('kaudal_v1_data','marca protegida de V1');
            localStorage.setItem(arguments[0],'{historial incompatible');""",key)
        browser.go()
        assert 'original permanece protegido' in content(browser,'.warning')
        browser.screenshot('kaudal-v2-historial-protegido',viewport=True)
        press_text(browser,'.warning button','Iniciar historial vacío')
        press_text(browser,'dialog button','Confirmar reemplazo')
        assert raw(browser)=='{"schemaVersion":1,"transactions":[]}'
        tab_a=call('GET',browser.path+'/window')
        tab_b=browser.post('/window/new',{'type':'tab'})['handle']
        browser.post('/window',{'handle':tab_b})
        browser.viewport(390)
        browser.go()
        browser.js("document.querySelector('.mobile-tools button').scrollIntoView({block:'center'})")
        press_text(browser,'.mobile-tools button','Restaurar ejemplo')
        browser.post('/window',{'handle':tab_a})
        entry(browser,'Guardado en otra pestaña','60','sales')
        saved=raw(browser)
        browser.post('/window',{'handle':tab_b})
        press_text(browser,'dialog button','Confirmar reemplazo')
        assert 'otra pestaña' in content(browser,'dialog [role=alert]')
        assert content(browser,'[data-testid=balance]')=='$0.00'
        press_text(browser,'dialog button','Cancelar')
        browser.js('window.scrollTo(0,0)')
        browser.screenshot('kaudal-v2-conflicto',viewport=True)
        assert raw(browser)==saved
        browser.go()
        assert content(browser,'[data-testid=balance]')=='$60.00'
        browser.cdp('Page.addScriptToEvaluateOnNewDocument',{'source':"""
          const originalGet=Storage.prototype.getItem;
          window.auditStored=(k)=>originalGet.call(localStorage,k);
          Storage.prototype.getItem=function(){throw new DOMException('Bloqueado','SecurityError')};
          Storage.prototype.setItem=function(){throw new DOMException('Bloqueado','SecurityError')};
        """})
        browser.go()
        assert 'No se pudo leer' in content(browser,'.warning')
        press_text(browser,'.warning button','Restablecer con datos de ejemplo')
        assert 'Solo se sustituirá' in content(browser,'dialog')
        press_text(browser,'dialog button','Restablecer solo en memoria')
        assert content(browser,'[data-testid=balance]')=='$4,820.50'
        assert 'solo en memoria' in content(browser,'.feedback')
        assert browser.js('return window.auditStored(arguments[0])',key)==saved
        assert browser.js("return window.auditStored('kaudal_v1_data')")=='marca protegida de V1'
        assert not console(browser)
        report['acciones'].update(original_protegido=True,dos_pestanas=True,conflicto_reemplazo_antiguo=True,
          reemplazo_solo_memoria_R01=True,clave_v1_preservada=True,errores_consola=[])
    save('funcional.json',report)
    print('Los 8 anchos, 12 ampliaciones y los flujos de Chromium pasaron.')


def accessibility():
    assert args.axe and args.axe.is_file()
    code=args.axe.read_text()
    checks=[]
    with Browser() as browser:
        def scan(width,state):
            browser.js(code)
            data=browser.post('/execute/async',{'script':"""const done=arguments[0];
              axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
              .then(done);""",'args':[]})
            checks.append(dict(ancho=width,estado=state,version=data['testEngine']['version'],
                infracciones=data['violations'],revision_manual=data['incomplete'],reglas_aprobadas=len(data['passes'])))
            save('axe.json',checks)
            assert not data['violations'], [(r['id'],[node['target'] for node in r['nodes']]) for r in data['violations']]

        for width in (390,1440):
            browser.viewport(width)
            browser.go()
            browser.js('localStorage.removeItem(arguments[0])',key)
            browser.go()
            scan(width,'resumen')
            browser.click('.navigation button:nth-child(2)')
            scan(width,'historial')
            browser.click('.new-entry')
            browser.click('dialog [type=submit]')
            scan(width,'formulario inválido')
            browser.key(ESC)
            browser.js('localStorage.setItem(arguments[0],arguments[1])',key,'{datos incompatibles')
            browser.go()
            scan(width,'protección del historial')
    print('Axe sin infracciones en',len(checks),'estados.')


if __name__ == '__main__':
    {'funcional':functional,'axe':accessibility}[args.suite]()
