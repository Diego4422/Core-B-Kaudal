#!/usr/bin/env python3
"""Auditoría funcional y accesibilidad de la compilación HTTP local de Kaudal."""
import argparse
import base64
import json
from pathlib import Path
import time
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser()
parser.add_argument('suite', choices=['funcional', 'axe', 'persistencia', 'axe-cierre'])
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
        assert 'No se pudo leer' in content(browser, '#storage-message')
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


def storage_raw(browser):
    return browser.js('return localStorage.getItem(arguments[0])', key)


def document_override(browser, source):
    return browser.cdp('Page.addScriptToEvaluateOnNewDocument', {'source': source})['identifier']


def notice_layout(browser, state, widths):
    results = []
    for width in widths:
        browser.viewport(width, 900)
        for scale in ([100, 200] if width == 320 else [100]):
            browser.js('document.documentElement.style.fontSize = arguments[0]', f'{scale}%')
            sizes = browser.js("""const limit=document.documentElement.clientWidth;
                const warning=document.querySelector('#storage-panel');
                const outside=[warning,...warning.querySelectorAll('h2,p,button')].filter(node => {
                    const box=node.getBoundingClientRect();
                    return box.width && (box.left < -1 || box.right > limit+1 || node.scrollWidth>node.clientWidth+1);
                }).map(node=>node.id || node.tagName);
                return [limit,document.documentElement.scrollWidth,outside,!warning.hidden];""")
            assert sizes[0] == sizes[1] and not sizes[2] and sizes[3], (state, width, scale, sizes)
            results.append({'estado':state, 'ancho':width, 'texto_pct':scale, 'sin_desbordamiento':True})
    browser.js("document.documentElement.style.fontSize = ''")
    return results


def open_shared_tab(browser):
    return browser.post('/window/new', {'type':'tab'})['handle']


def switch(browser, handle):
    browser.post('/window', {'handle':handle})


def protect_unreadable(browser, original):
    browser.js('localStorage.setItem(arguments[0],arguments[1])', key, original)
    token = document_override(browser, """const get=Storage.prototype.getItem, put=Storage.prototype.setItem;
      window.testBlocked=true; window.testWrites=0; window.testQuota=false;
      Storage.prototype.getItem=function(k){
        if (k==='kaudal_v1_data' && window.testBlocked) throw new DOMException('Bloqueado','SecurityError');
        return get.call(this,k);
      };
      Storage.prototype.setItem=function(k,v){
        if (k==='kaudal_v1_data') {
          window.testWrites++;
          if(window.testQuota) throw new DOMException('Cuota','QuotaExceededError');
        }
        put.call(this,k,v);
      };""")
    browser.go()
    return token


def persistence_regressions():
    report = {'url':args.url, 'avisos_responsive':[]}
    with Browser() as browser:
        browser.viewport(390)
        browser.go()
        report['chromium'] = browser.version
        history = json.loads(storage_raw(browser))
        history['transactions'] = history['transactions'][:3]
        original = json.dumps(history, ensure_ascii=False)
        token = protect_unreadable(browser, original)
        assert 'No se pudo leer' in content(browser, '#storage-message')
        assert 'dañados' not in content(browser, '#storage-message')
        assert content(browser, '#balance')=='$0.00'
        browser.js('window.testBlocked=false')
        add(browser, description='Movimiento temporal de prueba')
        assert 'solo en memoria' in content(browser, '#form-status')
        assert content(browser, '#balance')=='$120.53'
        assert storage_raw(browser)==original
        assert browser.js('return window.testWrites')==0
        report['avisos_responsive'] += notice_layout(browser, 'lectura inicial fallida', [320,390,768,1440])
        browser.viewport(390)
        browser.js('window.scrollTo(0,0)')
        browser.screenshot('proteccion-lectura-390', viewport=True)

        browser.click('#recovery-actions [data-reset=empty]')
        browser.js('window.testQuota=true')
        browser.click('#confirm-apply')
        assert 'No se pudo guardar el reemplazo' in content(browser, '#storage-message')
        assert 'No se pudo leer' in content(browser, '#storage-message')
        assert storage_raw(browser)==original and content(browser, '#balance')=='$120.53'
        browser.js('window.testQuota=false')
        browser.click('#recovery-actions [data-reset=empty]')
        browser.click('#confirm-apply')
        assert json.loads(storage_raw(browser))['transactions']==[]
        browser.cdp('Page.removeScriptToEvaluateOnNewDocument', {'identifier':token})
        browser.go()
        assert content(browser, '#empty-title')=='Todavía no hay movimientos'

        future = history['transactions'][0]
        future_date = browser.js("""const d=new Date(); d.setDate(d.getDate()+1);
            return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');""")
        future['date'] = future_date
        browser.js('localStorage.setItem(arguments[0],arguments[1])', key, json.dumps({'schemaVersion':1,'transactions':[future]}))
        browser.go()
        assert browser.js("return document.querySelector('tbody time').dateTime")==future_date
        assert browser.js("return document.querySelector('#storage-panel').hidden")
        add(browser, description='Movimiento con fecha local')
        assert sorted(row['date'] for row in json.loads(storage_raw(browser))['transactions'])[-1]==future_date
        assert len(json.loads(storage_raw(browser))['transactions'])==2
        input_value(browser, '#date', future_date)
        add(browser, description='Intento con fecha futura')
        assert 'posterior' in content(browser, '#date-error')
        assert len(json.loads(storage_raw(browser))['transactions'])==2

        before = storage_raw(browser)
        browser.go()
        browser.js("Object.defineProperty(crypto,'randomUUID',{value:()=>{throw new TypeError('UUID no disponible')}})")
        add(browser, description='No se debe registrar')
        assert 'HTTPS' in content(browser, '#form-error')
        assert storage_raw(browser)==before
        assert not console(browser)
        report.update(historial_original_preservado=3, escrituras_automaticas_tras_lectura_fallida=0,
                      reemplazo_fallido_conserva_memoria=True, fecha_persistida_futura=future_date,
                      nueva_fecha_futura_rechazada=True, uuid_fallido_controlado=True)

    with Browser() as browser:
        browser.viewport(390)
        browser.go()
        browser.js('localStorage.setItem(arguments[0],arguments[1])', key, '{"schemaVersion":1,"transactions":[]}')
        browser.go()
        tab_a = call('GET', browser.path+'/window')
        tab_b = open_shared_tab(browser)
        switch(browser, tab_b)
        browser.viewport(390)
        browser.go()
        switch(browser, tab_a)
        add(browser, description='Guardado en pestaña A', amount='120.53')
        latest = storage_raw(browser)
        switch(browser, tab_b)
        add(browser, description='Borrador en pestaña B', amount='55.40')
        assert 'otra pestaña' in content(browser, '#storage-message')
        assert 'Recarga' in content(browser, '#form-error')
        assert browser.js("return ['amount','description','category','date'].map(id=>document.getElementById(id).value)")[:3] == [
            '55.40','Borrador en pestaña B','services']
        assert content(browser, '#balance')=='$0.00' and storage_raw(browser)==latest
        report['avisos_responsive'] += notice_layout(browser, 'conflicto de historial', [320,390,768,1440])
        browser.viewport(390)
        browser.js('window.scrollTo(0,0)')
        browser.screenshot('conflicto-registro-390', viewport=True)
        browser.viewport(1440, 950)
        browser.screenshot('conflicto-registro-1440', viewport=True)

        browser.viewport(390)
        browser.go()
        assert content(browser, '#balance')=='$120.53'
        add(browser, description='Guardado tras recargar B', amount='55.40')
        assert content(browser, '#balance')=='$175.93'
        browser.click('tbody tr:first-child button')
        assert browser.js("return document.querySelector('dialog').open")
        switch(browser, tab_a)
        browser.go()
        add(browser, description='Actualizado antes del borrado', amount='10.00')
        latest = storage_raw(browser)
        switch(browser, tab_b)
        browser.click('#confirm-apply')
        assert 'conflicto' in content(browser, '#storage-heading').lower()
        assert content(browser, '#balance')=='$175.93' and storage_raw(browser)==latest

        browser.go()
        assert content(browser, '#balance')=='$185.93'
        browser.click('#mobile-tools button')
        assert browser.js("return document.querySelector('dialog').open")
        switch(browser, tab_a)
        add(browser, description='Actualizado después de confirmar', amount='8.10')
        latest = storage_raw(browser)
        switch(browser, tab_b)
        browser.click('#confirm-apply')
        assert 'otra pestaña' in content(browser, '#storage-message')
        assert content(browser, '#balance')=='$185.93' and storage_raw(browser)==latest
        browser.go()
        assert content(browser, '#balance')=='$194.03'
        assert len(json.loads(storage_raw(browser))['transactions'])==4
        input_value(browser, '#search', 'después de confirmar')
        assert content(browser, '#history-result')=='Mostrando 1 movimiento · Neto filtrado: +$8.10'
        assert content(browser, '#balance')=='$194.03'
        assert not console(browser)
        report.update(pestanas_reales=2, registro_conflictivo_preserva_borrador=True,
            borrado_conflictivo_conserva_saldo='$175.93', reemplazo_conflictivo_conserva_saldo='$185.93',
            recarga_muestra_saldo='$194.03', neto_filtrado='+$8.10', balance_global='$194.03')
    save('persistencia.json',report)
    print('Persistencia, UUID, fecha local y conflictos en dos pestañas aprobados.')


def axe_close():
    assert args.axe and args.axe.is_file()
    source = args.axe.read_text()
    results = []
    with Browser() as browser:
        def scan(width, state):
            browser.js(source)
            raw = browser.post('/execute/async', {'script':"""const done=arguments[0];
                axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
                  .then(done);""", 'args':[]})
            results.append({'ancho':width, 'estado':state, 'version':raw['testEngine']['version'],
                'infracciones':raw['violations'], 'revision_manual':raw['incomplete']})
            save('axe-cierre.json',results)
            assert not raw['violations'], [(rule['id'], [node['target'] for node in rule['nodes']]) for rule in raw['violations']]

        for width in (320, 1440):
            browser.viewport(width)
            browser.go()
            token = protect_unreadable(browser, '{"schemaVersion":1,"transactions":[]}')
            scan(width, 'lectura inicial fallida')
            browser.cdp('Page.removeScriptToEvaluateOnNewDocument', {'identifier':token})
            browser.go()
            browser.js('localStorage.setItem(arguments[0],arguments[1])', key, '{original protegido')
            browser.go()
            browser.click('#recovery-actions [data-reset=empty]')
            scan(width, 'confirmación de reemplazo')
            browser.click('#confirm-cancel')
            browser.js('localStorage.setItem(arguments[0],arguments[1])', key, '{"schemaVersion":1,"transactions":[]}')
            browser.go()
            browser.js('localStorage.setItem(arguments[0], arguments[1])', key, '{cambio externo simulado')
            add(browser)
            assert 'otra pestaña' in content(browser, '#storage-message')
            scan(width, 'conflicto detectado')
    print('Axe de cierre sin infracciones en', len(results), 'estados.')


{'funcional':functional, 'axe':accessibility, 'persistencia':persistence_regressions, 'axe-cierre':axe_close}[args.suite]()
