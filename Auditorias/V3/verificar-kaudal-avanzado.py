#!/usr/bin/env python3
"""Chromium, Axe y React Profiler de Kaudal Advanced."""
from pathlib import Path
import json
from runpy import run_path

# Dentro del ZIP se incluye una copia del mismo arnés de ChromeDriver.
base = run_path(str(Path(__file__).resolve().parent / 'webdriver.py'))
Browser, args, save = base['Browser'], base['args'], base['save']
content, write_value, check_width = base['content'], base['write_value'], base['check_width']
until, console = base['until'], base['console']
key = 'kaudal_v3_data'


def raw(browser):
    return browser.js('return localStorage.getItem(arguments[0])', key)


def go(browser):
    browser.go()
    browser.post('/execute/async', {'script': 'document.fonts.ready.then(arguments[0])', 'args': []})


def settings(browser, mode='normal', latency=None):
    panel = '.mobile-tools .simulation' if browser.js('return innerWidth') <= 640 else '.sidebar .simulation'
    browser.js("""const panel=document.querySelector(arguments[0]);
      panel.open=true;
      panel.scrollIntoView({block:'center'});""", panel)
    write_value(browser, panel+' select', mode)
    if latency is not None and browser.js('return document.querySelector(arguments[0]).checked', panel+' input') != latency:
        browser.click(panel+' .simulation-check')
    return panel


def open_entry(browser):
    browser.js('window.scrollTo(0,0)')
    browser.click('.new-entry')
    until(lambda: browser.js("return document.querySelector('dialog')?.open"))


def fill_entry(browser, amount='12.34', description='Movimiento de auditoría'):
    write_value(browser, '#entry-amount', amount)
    write_value(browser, '#entry-category', 'sales')
    write_value(browser, '#entry-description', description)


def set_unavailable_worker(browser):
    return browser.cdp('Page.addScriptToEvaluateOnNewDocument', {'source': """
      Object.defineProperty(window,'isSecureContext',{value:false});
    """})['identifier']


def classify_console(browser):
    expected, unexpected = [], []
    for msg in console(browser):
        if '/api/transactions' in msg and ('500' in msg or 'ERR_FAILED' in msg or 'ERR_INTERNET_DISCONNECTED' in msg):
            expected.append(msg)
        else:
            unexpected.append(msg)
    return expected, unexpected


def functional():
    report = {'url':args.url, 'responsive':[], 'ampliacion':[]}
    with Browser() as browser:
        report['chromium'] = browser.version
        for width in (320,375,390,430,768,1024,1280,1440):
            browser.viewport(width,960)
            go(browser)
            until(lambda: browser.js("return !!navigator.serviceWorker.controller"))
            assert content(browser,'.api-status')=='API local de demostración'
            report['responsive'].append(check_width(browser,width))
            if width in (390,768,1280,1440):
                browser.screenshot(f'kaudal-v3-{width}',viewport=width==390)

        for width in (320,390,1440):
            browser.viewport(width,940)
            go(browser)
            for size in (150,200):
                report['ampliacion'].append({**check_width(browser,width,size),'vista':'resumen'})
            browser.click('.navigation button:nth-child(2)')
            for size in (150,200):
                report['ampliacion'].append({**check_width(browser,width,size),'vista':'movimientos'})
            browser.js("document.documentElement.style.fontSize=''")
            browser.click('.navigation button:first-child')

        browser.viewport(390,950)
        browser.cdp('Emulation.setEmulatedMedia',{'features':[{'name':'prefers-reduced-motion','value':'reduce'}]})
        go(browser)
        assert browser.js("return getComputedStyle(document.querySelector('.new-entry')).transitionDuration==='0s'")
        browser.key(base['TAB'])
        assert browser.js("return document.activeElement.matches('.skip:focus-visible')")
        browser.key(base['ENTER'])
        assert browser.js("return document.activeElement.id==='contenido'")
        browser.focus('.new-entry')
        browser.key(base['ENTER'])
        until(lambda: browser.js("return document.activeElement.id==='entry-amount' && document.querySelector('dialog')?.open"))
        browser.screenshot('kaudal-v3-registro',viewport=True)
        browser.click('dialog [type=submit]')
        until(lambda: browser.js("return document.activeElement.id==='entry-amount' && !!document.querySelector('#entry-amount-error')"))
        browser.key(base['ESC'])
        until(lambda: browser.js("return !document.querySelector('dialog')&&document.activeElement.matches('.new-entry')"))
        report['teclado_foco_y_movimiento_reducido']=True

        browser.viewport(1440,960)
        settings(browser,'http',True)
        browser.screenshot('kaudal-v3-simulacion',viewport=True)
        original=raw(browser)
        open_entry(browser)
        fill_entry(browser)
        browser.click('dialog [type=submit]')
        until(lambda: '$4,832.84' in content(browser,'[data-testid=balance]'))
        assert raw(browser)==original
        assert 'Vista provisional' in content(browser,'.api-status')
        browser.screenshot('kaudal-v3-mutacion-pendiente',viewport=True)
        until(lambda: 'vista provisional' in content(browser,'dialog [role=alert]') if browser.js("return !!document.querySelector('dialog [role=alert]')") else False)
        assert '$4,820.50'==content(browser,'[data-testid=balance]')
        assert raw(browser)==original
        assert browser.js("return document.querySelector('#entry-description').value")== 'Movimiento de auditoría'
        browser.screenshot('kaudal-v3-rollback',viewport=True)
        browser.key(base['ESC'])

        settings(browser,'network',False)
        open_entry(browser)
        fill_entry(browser)
        browser.click('dialog [type=submit]')
        until(lambda: browser.js("return document.querySelector('dialog [role=alert]')?.textContent.includes('interrumpió')"))
        assert raw(browser)==original
        assert content(browser,'[data-testid=balance]')=='$4,820.50'
        browser.key(base['ESC'])
        settings(browser,'http')
        browser.js('window.scrollTo(0,0)')
        browser.click('.api-state button')
        until(lambda: browser.js("return !!document.querySelector('.query-error')"))
        assert 'HTTP 500' in content(browser,'.query-error')
        browser.screenshot('kaudal-v3-error-consulta',viewport=True)
        settings(browser)
        browser.js('window.scrollTo(0,0)')
        browser.click('.query-error button')
        until(lambda: browser.js("return !document.querySelector('.query-error')"))
        open_entry(browser)
        fill_entry(browser)
        browser.click('dialog [type=submit]')
        until(lambda: browser.js("return !document.querySelector('dialog')"))
        assert 'Movimiento guardado.' in content(browser,'.feedback')
        saved=raw(browser)
        transactions=json.loads(saved)['transactions']
        assert len(transactions)==9 and len({item['id'] for item in transactions})==9
        assert not any(item['id'].startswith('pending:') for item in transactions)
        assert content(browser,'[data-testid=balance]')=='$4,832.84'
        assert original!=saved
        expected,unexpected=classify_console(browser)
        assert not unexpected,unexpected
        report.update(worker_msw=True,rollback_http_y_red=True,uuid_reconciliado=True,
            reintento_consulta=True,borrador_conservado=True,errores_deliberados=expected,errores_inesperados=unexpected)

        browser.js("""localStorage.setItem('kaudal_v1_data','v1 intacta');
          localStorage.setItem('kaudal_v2_data','v2 intacta');""")
        go(browser)
        assert raw(browser)==saved and content(browser,'[data-testid=balance]')=='$4,832.84'
        report['persistencia_tras_recarga']=True
        token=set_unavailable_worker(browser)
        go(browser)
        assert 'funciona en memoria' in content(browser,'.transport-note')
        assert content(browser,'[data-testid=balance]')=='$0.00' and raw(browser)==saved
        browser.click('.warning-actions button:first-child')
        until(lambda: browser.js("return document.querySelector('dialog')?.open"))
        assert 'Solo se sustituirá el historial temporal' in content(browser,'dialog')
        browser.click('dialog .dialog-actions button:last-child')
        until(lambda: browser.js("return !document.querySelector('dialog')"))
        assert 'solo en memoria' in content(browser,'.feedback')
        assert content(browser,'[data-testid=balance]')=='$4,820.50' and raw(browser)==saved
        assert browser.js("return [localStorage.getItem('kaudal_v1_data'),localStorage.getItem('kaudal_v2_data')]")==['v1 intacta','v2 intacta']
        browser.screenshot('kaudal-v3-transporte-temporal',viewport=True)
        report.update(fallback_probado=True,r01_en_fallback=True,claves_anteriores_intactas=True)
        browser.cdp('Page.removeScriptToEvaluateOnNewDocument',{'identifier':token})

    with Browser() as browser:
        browser.viewport(390,960)
        browser.cdp('Page.addScriptToEvaluateOnNewDocument',{'source':"""
          const nativeFetch=window.fetch;
          window.fetch=(input,...options)=>{
            if(input instanceof Request && input.method==='GET' && new URL(input.url).pathname==='/api/transactions'){
              return new Promise((resolve,reject)=>setTimeout(()=>nativeFetch(input,...options).then(resolve,reject),1800));
            }
            return nativeFetch(input,...options);
          };
        """})
        browser.post('/url',{'url':args.url})
        until(lambda: browser.js("return !!document.querySelector('.skeleton')"))
        assert 'Consultando historial' in content(browser,'.api-status')
        browser.screenshot('kaudal-v3-carga',viewport=True)
        until(lambda: browser.js("return !!document.querySelector('[data-testid=balance]')"))
        assert content(browser,'[data-testid=balance]')=='$4,820.50'
        report['skeleton_carga_inicial']=True

    save('funcional.json',report)
    print('Chromium: Service Worker, modo temporal, dos rollbacks, formulario, teclado y ocho anchos verificados.')


def accessibility():
    assert args.axe and args.axe.is_file()
    script=args.axe.read_text()
    checks=[]
    with Browser() as browser:
        def scan(width,state):
            browser.js(script)
            raw=browser.post('/execute/async',{'script':"""const done=arguments[0];
              axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(done);
            """,'args':[]})
            checks.append({'ancho':width,'estado':state,'axe':raw['testEngine']['version'],
                'infracciones':raw['violations'],'revision_manual':raw['incomplete']})
            save('axe.json',checks)
            assert not raw['violations'],[(v['id'],[node['target'] for node in v['nodes']]) for v in raw['violations']]

        for width in (390,1440):
            browser.viewport(width,960)
            go(browser)
            scan(width,'resumen')
            settings(browser)
            scan(width,'panel de simulación abierto')
            open_entry(browser)
            browser.click('dialog [type=submit]')
            until(lambda: browser.js("return !!document.querySelector('#entry-amount-error')"))
            scan(width,'formulario con errores')
            browser.key(base['ESC'])
            browser.click('.navigation button:nth-child(2)')
            scan(width,'movimientos')
            browser.click('.navigation button:first-child')
        token=set_unavailable_worker(browser)
        go(browser)
        scan(1440,'transporte temporal')
        browser.cdp('Page.removeScriptToEvaluateOnNewDocument',{'identifier':token})
    print(f'Axe: cero infracciones en {len(checks)} estados.')


def profile():
    with Browser() as browser:
        browser.viewport(1440,960)
        go(browser)
        browser.click('.navigation button:nth-child(2)')
        browser.click('.navigation button:first-child')
        open_entry(browser)
        fill_entry(browser)
        browser.click('dialog [type=submit]')
        until(lambda: browser.js("return !document.querySelector('dialog')"))
        data=browser.js("""return performance.getEntriesByName('Kaudal/Dashboard').map(
          ({startTime,duration,detail}) => ({startTime,duration,...detail}));""")
        assert data and any(item['phase']=='mount' for item in data)
        assert any(item['phase']=='update' for item in data)
        save('react-profiler.json',{'modo':'Vite dev · React Profiler','chromium':browser.version,
            'acciones':['carga','navegación ida y vuelta','modal','alta confirmada'],'commits':data})
        print(f'React Profiler: {len(data)} commits registrados.')


if '?perfil' in args.url:
    profile()
elif args.suite == 'funcional':
    functional()
else:
    accessibility()
