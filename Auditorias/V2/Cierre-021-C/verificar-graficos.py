#!/usr/bin/env python3
"""Regresión dirigida de los gráficos y avisos de periodo de la Orden 021-C."""
from pathlib import Path
import json
from runpy import run_path

common = run_path(str(Path(__file__).resolve().parent.parent / 'verificar-navegador.py'))
Browser = common['Browser']
args = common['args']
content = common['content']
write_value = common['write_value']
check_width = common['check_width']
console = common['console']
save = common['save']
key = common['key']

widths = (320, 390, 768, 1440)
notice = '1 movimiento con fecha posterior a hoy no incluido en este periodo.'


def freeze_local_day(browser):
    browser.cdp('Page.addScriptToEvaluateOnNewDocument', {'source': """
      const NativeDate = Date;
      const localMidday = new NativeDate(2026, 10, 27, 12).getTime();
      window.Date = class extends NativeDate {
        constructor(...values) { super(...(values.length ? values : [localMidday])); }
        static now() { return localMidday; }
      };
    """})


def labels_fit(browser):
    boxes = browser.js("""const svg = document.querySelector('.flow-svg');
      return {viewHeight: svg.viewBox.baseVal.height, viewWidth: svg.viewBox.baseVal.width,
        labels:[...svg.querySelectorAll('.flow-interval')].map(node => {
          const {x,y,width,height}=node.getBBox();
          return {x,y,width,height,text:[...node.children].map(line=>line.textContent)};
        })};""")
    labels = boxes['labels']
    assert 1 <= len(labels) <= 6
    for index, box in enumerate(labels):
        assert box['x'] >= 0 and box['x'] + box['width'] <= boxes['viewWidth'], box
        assert box['y'] + box['height'] <= boxes['viewHeight'] + .5, box
        if index:
            previous = labels[index-1]
            assert previous['x'] + previous['width'] <= box['x'] + .5, (previous, box)
    return [box['text'] for box in labels]


def records(browser, kind):
    current = json.loads(browser.js('return localStorage.getItem(arguments[0])', key))
    seed = current['transactions'][0]
    if kind == 'multi':
        current['transactions'] = [
            {**seed, 'date': '2023-12-31', 'amountCents': 111},
            {**seed, 'id': 'e551007c-ff48-4a45-bc66-7631b5093fba', 'date': '2026-01-04',
             'type': 'expense', 'category': 'other', 'amountCents': 777},
        ]
    else:
        current['transactions'].append({
            **seed, 'id': 'e551007c-ff48-4a45-bc66-7631b5093fba', 'date': '2026-11-28',
            'amountCents': 100, 'description': 'Movimiento futuro de la auditoría',
        })
    original = json.dumps(current, ensure_ascii=False)
    browser.js('localStorage.setItem(arguments[0],arguments[1])', key, original)
    browser.go()
    return original


def check_guide_examples(browser):
    groups = browser.js("""return [...document.querySelectorAll('.chart-table tbody tr')]
      .map(row => [...row.cells].map(cell=>cell.textContent));""")
    assert groups == [
        ['15 nov 2026 – 17 nov 2026', '$450.00', '$480.00'],
        ['18 nov 2026 – 20 nov 2026', '$0.00', '$1,540.00'],
        ['21 nov 2026 – 23 nov 2026', '$2,750.00', '$420.00'],
        ['24 nov 2026 – 26 nov 2026', '$1,800.00', '$189.50'],
        ['27 nov 2026 · Parcial (1 día)', '$2,450.00', '$0.00'],
    ], groups
    proportions = browser.js("""return [...document.querySelectorAll('.spend-list li')].map(row=>[
      row.querySelector('strong').textContent, Number(row.querySelector('.spend-value').getAttribute('width')),
      row.querySelector('.spend-line > span').textContent]);""")
    amounts = [154000, 48000, 42000, 18950]
    rendered = [('$1,540.00', '58.57 %'), ('$480.00', '18.25 %'), ('$420.00', '15.97 %'), ('$189.50', '7.21 %')]
    for (amount, width, percentage), cents, (text_amount, text_percent) in zip(proportions, amounts, rendered, strict=True):
        assert (amount, percentage) == (text_amount, text_percent)
        assert abs(width - cents / 262950 * 100) < 1e-10
    return groups, proportions


def functional():
    report = {'url': args.url, 'etiquetas': [], 'etiquetas_multianuales': []}
    with Browser() as browser:
        freeze_local_day(browser)
        report['chromium'] = browser.version
        for width in widths:
            browser.viewport(width, 1550 if width == 390 else 980)
            browser.go()
            browser.post('/execute/async', {'script': 'document.fonts.ready.then(arguments[0])', 'args': []})
            dimensions = check_width(browser, width)
            labels = labels_fit(browser)
            assert labels == [['15–17', 'nov'], ['18–20', 'nov'], ['21–23', 'nov'],
                              ['24–26', 'nov'], ['27', 'nov', '1 día']], labels
            report['etiquetas'].append({'ancho': width, 'sin_desbordamiento': dimensions['document'] == width, 'rangos': labels})
            if width in (390, 1440):
                browser.screenshot(f'kaudal-v2-graficos-{width}', selector='.charts')
        report['importes_intervalos'], report['proporciones_svg'] = check_guide_examples(browser)
        assert 'Totales por intervalo' in content(browser, '.flow-caption')
        browser.focus('.chart-data summary')
        browser.key(common['ENTER'])
        assert browser.js("return document.querySelector('details.chart-data').open")
        assert 'Parcial (1 día)' in content(browser, '.chart-table')
        assert not console(browser)

        records(browser, 'multi')
        for width in widths:
            browser.viewport(width, 950)
            check_width(browser, width)
            labels = labels_fit(browser)
            assert labels[0] == ['31 dic','2023','–1 may','2024']
            assert labels[-1] == ['6 sep','2025','–4 ene','2026','Parcial']
            report['etiquetas_multianuales'].append({'ancho':width, 'rangos': labels})
        assert not console(browser)

    with Browser() as browser:
        freeze_local_day(browser)
        browser.viewport(390, 950)
        browser.go()
        original = records(browser, 'future')
        assert not browser.js("return !!document.querySelector('.period-note')")
        assert content(browser, '[data-testid=balance]') == '$4,821.50'
        write_value(browser, '.summary-heading select', '7')
        assert content(browser, '.period-note') == notice
        assert content(browser, '[data-testid=balance]') == '$6,390.50'
        browser.click('.navigation button:nth-child(2)')
        write_value(browser, '.filters label:nth-of-type(4) select', '90')
        assert content(browser, '.period-note') == notice
        assert 'Movimiento futuro de la auditoría' not in content(browser, '.history')
        browser.click('.text-button')
        assert not browser.js("return !!document.querySelector('.period-note')")
        assert 'Movimiento futuro de la auditoría' in content(browser, '.history')
        assert browser.js('return localStorage.getItem(arguments[0])', key) == original
        assert not console(browser)
        report['aviso_futuros'] = {'resumen_e_historial': True, 'todo_el_historial_conservado': True, 'original_intacto': True}
    report['errores_consola'] = []
    save('graficos-responsive.json', report)
    print('Chromium: proporciones exactas, etiquetas sin solapamiento en cuatro anchos, detalle accesible y aviso en ambas vistas.')


def axe():
    assert args.axe and args.axe.is_file()
    source = args.axe.read_text()
    result = []
    with Browser() as browser:
        freeze_local_day(browser)

        def scan(width, state):
            browser.js(source)
            raw = browser.post('/execute/async', {'script': """const done=arguments[0];
              axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(done);""",
              'args': []})
            result.append({'ancho': width, 'estado': state, 'axe': raw['testEngine']['version'],
                'infracciones': raw['violations'], 'revision_manual': raw['incomplete']})
            save('axe-cierre.json', result)
            assert not raw['violations'], [(rule['id'], [node['target'] for node in rule['nodes']]) for rule in raw['violations']]

        for width in (390, 1440):
            browser.viewport(width, 960)
            browser.go()
            browser.js('localStorage.removeItem(arguments[0])', key)
            browser.go()
            scan(width, 'gráficos')
            browser.focus('.chart-data summary')
            browser.key(common['ENTER'])
            assert browser.js("return document.querySelector('details.chart-data').open")
            scan(width, 'detalle de intervalos')
            records(browser, 'future')
            write_value(browser, '.summary-heading select', '7')
            scan(width, 'aviso de futuras en resumen')
            browser.click('.navigation button:nth-child(2)')
            write_value(browser, '.filters label:nth-of-type(4) select', '90')
            scan(width, 'aviso de futuras en historial')
    print(f'Axe: cero infracciones en {len(result)} estados modificados.')


{'funcional': functional, 'axe': axe}[args.suite]()
