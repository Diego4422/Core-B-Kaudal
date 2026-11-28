#!/usr/bin/env python3
"""Pruebas de reconciliación, transporte y accesibilidad en Chromium."""
import json
from pathlib import Path
from runpy import run_path

base = run_path(str(Path(__file__).resolve().parent.parent / 'webdriver.py'))
Browser, args, save = base['Browser'], base['args'], base['save']
check_width, content, raw, until = (base[name] for name in ('check_width', 'content', 'raw', 'until'))
press_text, write_value, console = (base[name] for name in ('press_text', 'write_value', 'console'))


def open_form(browser):
    browser.click('.new-entry')
    until(lambda: browser.js("return document.querySelector('dialog')?.open"))
    assert browser.js("return document.activeElement.id === 'entry-amount'")


def prepare(browser, label):
    write_value(browser, '#entry-amount', '12.34')
    write_value(browser, '#entry-category', 'sales')
    write_value(browser, '#entry-description', label)


def submit(browser):
    browser.click('dialog[open] [type=submit]')


def inject_response_faults(browser):
    # La escritura corre en MSW antes de reemplazar su respuesta del lado del navegador.
    browser.js("""const fetchReal = window.fetch;
      window.audit = { mode: 'normal', posts: 0, gets: 0, delivered: [] };
      window.fetch = async (request, ...rest) => {
        if (!(request instanceof Request) || new URL(request.url).pathname !== '/api/transactions') {
          return fetchReal(request, ...rest);
        }
        if (request.method === 'POST') {
          audit.posts++;
          const response = await fetchReal(request, ...rest);
          audit.delivered.push(response.status);
          if (audit.mode === 'invalid') return Response.json({ ok: true, data: [] }, { status: 201 });
          if (audit.mode === 'uncertain') throw new TypeError('Respuesta perdida en la prueba');
          return response;
        }
        audit.gets++;
        if (audit.mode === 'uncertain') return new Response(null, { status: 500 });
        if (audit.mode === 'html') {
          return new Response('<html><title>Entrada estática</title></html>',
            { headers: { 'Content-Type': 'text/html' } });
        }
        return fetchReal(request, ...rest);
      };""")


def control_loss(browser):
    browser.js("""const container = navigator.serviceWorker;
      if (!container.controller) throw new Error('La prueba requiere el controlador real.');
      Object.defineProperty(container, 'controller', { configurable: true, get: () => null });
      container.dispatchEvent(new Event('controllerchange'));""")


def reload_control(browser):
    browser.js("""delete navigator.serviceWorker.controller;
      navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));""")


def console_check(browser):
    messages = console(browser)
    expected = [m for m in messages if ('/mockServiceWorker.js' in m and 'Failed to load' in m)
                or ('/api/transactions' in m and '503' in m)]
    assert messages == expected, messages
    return expected


def functional():
    report = {}
    with Browser() as browser:
        report['chromium'] = browser.version
        report['responsive'] = []
        for width in (320, 375, 390, 430, 768, 1024, 1280, 1440):
            browser.viewport(width, 960)
            browser.go()
            assert browser.js("""const worker=navigator.serviceWorker.controller;
              return worker?.state==='activated' && new URL(worker.scriptURL).pathname==='/mockServiceWorker.js';""")
            assert 'Recarga la página' in content(browser, '#consultation-scope')
            report['responsive'].append(check_width(browser, width))
        browser.viewport(320, 960)
        browser.go()
        report['texto_200'] = check_width(browser, 320, 200)

        browser.viewport(390, 960)
        browser.go()
        browser.cdp('Emulation.setEmulatedMedia',
                    {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
        assert browser.js("return getComputedStyle(document.querySelector('.new-entry')).transitionDuration === '0s'")
        browser.key(base['TAB'])
        assert browser.js("return document.activeElement.matches('.skip:focus-visible')")
        browser.key(base['ENTER'])
        assert browser.js("return document.activeElement.id === 'contenido'")
        browser.focus('.new-entry')
        browser.key(base['ENTER'])
        until(lambda: browser.js("return document.activeElement.id === 'entry-amount'"))
        browser.key(base['ESC'])
        until(lambda: browser.js("return document.activeElement.matches('.new-entry')"))
        report['foco_teclado_y_movimiento_reducido'] = True

        inject_response_faults(browser)
        browser.js("audit.mode = 'invalid'")
        open_form(browser)
        prepare(browser, 'Alta reconciliada')
        submit(browser)
        until(lambda: 'Historial verificado. Movimiento guardado.' in content(browser, '.feedback'))
        assert content(browser, '[data-testid=balance]') == '$4,832.84'
        assert 'Alta reconciliada' in raw(browser)
        browser.screenshot('alta-reconciliada', viewport=True)
        report['201_incompatible'] = {'balance': '$4,832.84', 'post_confirmado': True}

        browser.js("audit.mode = 'uncertain'")
        open_form(browser)
        prepare(browser, 'Alta con respuesta perdida')
        submit(browser)
        until(lambda: browser.js("return document.querySelector('dialog[open] [role=alert]')?.textContent.includes('sin confirmar')"))
        assert content(browser, '[data-testid=balance]') == '$4,832.84'
        persisted = raw(browser)
        assert 'Alta con respuesta perdida' in persisted
        assert browser.js("return document.querySelector('dialog [type=submit]').disabled")
        assert browser.js("return document.querySelector('#entry-description').value") == 'Alta con respuesta perdida'
        browser.screenshot('resultado-incierto-formulario', viewport=True)
        press_text(browser, 'dialog button', 'Revisar historial')
        until(lambda: browser.js("return !document.querySelector('dialog[open]') && document.activeElement.id==='page-title'"))
        assert browser.js("return document.querySelector('.new-entry').disabled")
        browser.screenshot('historial-sin-confirmar', viewport=True)

        browser.js("audit.mode = 'normal'")
        press_text(browser, 'main button', 'Consultar historial para recuperar')
        until(lambda: 'Historial verificado' in content(browser, '.api-status'))
        assert browser.js("return document.querySelector('.new-entry').disabled")
        assert 'Alta con respuesta perdida' in content(browser, '.transaction-table')
        browser.screenshot('historial-recuperado', viewport=True)
        press_text(browser, 'main button', 'Ya revisé el historial')
        browser.click('.new-entry')
        until(lambda: browser.js("return document.querySelector('dialog[open]') !== null"))
        assert browser.js("return document.querySelector('#entry-description').value") == 'Alta con respuesta perdida'
        browser.key(base['ESC'])
        browser.click('.navigation button:first-child')
        assert content(browser, '[data-testid=balance]') == '$4,845.18'
        assert persisted == raw(browser)
        assert browser.js('return audit.posts === 2 && audit.delivered.every(status => status === 201)')
        report['respuesta_perdida_y_recuperacion'] = {'posts': 2, 'balance': '$4,845.18', 'sin_reenvio': True}

        browser.js("audit.mode = 'html'")
        browser.click('.api-state button')
        until(lambda: browser.js("return document.querySelector('.query-error')?.textContent.includes('devolvió una página')"))
        assert browser.js("return document.querySelector('.new-entry').disabled")
        browser.js("audit.mode = 'normal'")
        press_text(browser, 'main button', 'Reintentar consulta')
        until(lambda: browser.js("return document.querySelector('.new-entry').disabled === false"))
        report['html_inesperado_recuperado'] = True

        browser.js("document.querySelector('.mobile-tools .simulation').open = true")
        write_value(browser, '.mobile-tools .simulation select', 'network')
        browser.js('window.scrollTo(0,0)')
        open_form(browser)
        prepare(browser, 'Fallo antes de la escritura')
        submit(browser)
        until(lambda: browser.js("return document.querySelector('dialog[open] [role=alert]')?.textContent.includes('Se revirtió la vista provisional')"))
        assert raw(browser) == persisted
        assert 'sin confirmar' not in content(browser, '.api-status')
        browser.key(base['ESC'])
        write_value(browser, '.mobile-tools .simulation select', 'normal')
        report['fallo_simulado_antes_de_escribir'] = True

        # Se pierde el control con una escritura realmente enviada, antes de entregar su respuesta.
        browser.js("""const prior = window.fetch;
          window.fetch = async (request, ...rest) => {
            if (request instanceof Request && request.method === 'POST') {
              const response = await prior(request, ...rest);
              window.releaseAudit = null;
              await new Promise(resolve => { window.releaseAudit = resolve; });
              return response;
            }
            return prior(request, ...rest);
          };""")
        open_form(browser)
        prepare(browser, 'Alta durante pérdida de control')
        submit(browser)
        until(lambda: browser.js('return typeof window.releaseAudit === "function"'))
        control_loss(browser)
        until(lambda: browser.js("return document.querySelector('dialog[open] [role=alert]')?.textContent.includes('sin confirmar')"))
        browser.js('releaseAudit()')
        press_text(browser, 'dialog[open] button', 'Revisar historial')
        assert 'Transporte local interrumpido' in content(browser, '.api-status')
        assert browser.js("return document.querySelector('.new-entry').disabled")
        assert 'Alta durante pérdida de control' in raw(browser)
        assert not browser.js("return Array.from(document.querySelectorAll('main button')).some(b => b.textContent.includes('Consultar historial para recuperar'))")
        browser.screenshot('transporte-interrumpido', viewport=True)
        reload_control(browser)
        browser.go()
        browser.click('.navigation button:first-child')
        assert 'Alta durante pérdida de control' in raw(browser)
        assert content(browser, '[data-testid=balance]') == '$4,857.52'
        report['perdida_control_en_escritura'] = {
            'inyeccion': 'Se retira el controlador visible y se emite controllerchange con el worker real activo.',
            'repositorio_persistido': True, 'sin_cambio_a_memoria': True, 'recarga_recupera': True,
        }
        report['consola_deliberada'] = console_check(browser)

    with Browser() as browser:
        original = json.dumps({'schemaVersion': 1, 'transactions': []})
        browser.cdp('Page.addScriptToEvaluateOnNewDocument', {'source': """
          navigator.serviceWorker.register = async () => {
            await new Promise(resolve => setTimeout(resolve, 900));
            throw new DOMException('Registro rechazado en la prueba', 'SecurityError');
          };
          localStorage.setItem('kaudal_v3_data', %s);""" % json.dumps(original)})
        browser.viewport(390, 960)
        browser.post('/url', {'url': args.url})
        until(lambda: browser.js("return document.querySelector('.transport-note')?.textContent.includes('funciona en memoria')"))
        assert raw(browser) == original
        assert content(browser, '[data-testid=balance]') == '$0.00'
        assert not browser.js('return Boolean(navigator.serviceWorker.controller)')
        browser.screenshot('fallback-sin-controlador', viewport=True)
        assert not console_check(browser)
        report['fallback_inicio_fallido'] = {'inicio_demorado_y_rechazado': True, 'original_intacto': True}
    save('chromium.json', report)
    print('Chromium: reconciliación, fallo de lectura, borrador, HTML, pérdida de control y fallback verificados.')


def axe():
    assert args.axe and args.axe.exists()
    engine = args.axe.read_text()
    report = []
    with Browser() as browser:
        browser.viewport(390, 960)
        browser.go()

        def scan(state):
            browser.js(engine)
            result = browser.post('/execute/async', {'script': """const done=arguments[0];
              axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})
                 .then(done);""", 'args': []})
            report.append({'estado': state, 'axe': result['testEngine']['version'],
                           'infracciones': result['violations'], 'revision_manual': result['incomplete']})
            save('axe.json', report)
            assert not result['violations'], [(v['id'], v['nodes']) for v in result['violations']]

        scan('resumen y alcance de la consulta')
        inject_response_faults(browser)
        browser.js("audit.mode = 'uncertain'")
        open_form(browser)
        prepare(browser, 'Axe sin confirmar')
        submit(browser)
        until(lambda: browser.js("return document.querySelector('dialog[open] [role=alert]')?.textContent.includes('sin confirmar')"))
        scan('borrador conservado con envío bloqueado')
        press_text(browser, 'dialog[open] button', 'Revisar historial')
        scan('historial sin confirmar')
        browser.js("audit.mode = 'normal'")
        press_text(browser, 'main button', 'Consultar historial para recuperar')
        until(lambda: 'Historial verificado' in content(browser, '.api-status'))
        scan('historial recuperado pendiente de revisión')
        control_loss(browser)
        scan('transporte interrumpido')
    print(f'Axe: cero infracciones en {len(report)} estados.')


if args.suite == 'funcional':
    functional()
else:
    axe()
