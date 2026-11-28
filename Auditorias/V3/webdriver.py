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
parser.add_argument('--url', default='http://127.0.0.1:8772/')
parser.add_argument('--driver', default='http://127.0.0.1:9522')
parser.add_argument('--chromium', default='/usr/bin/chromium')
parser.add_argument('--axe', type=Path)
parser.add_argument('--out', type=Path, default=Path(__file__).resolve().parent)
args = parser.parse_args()
out = args.out
out.mkdir(parents=True, exist_ok=True)
key = 'kaudal_v3_data'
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
        try:
            until(lambda: self.js("return document.querySelector('.new-entry')?.disabled === false"), 18)
        except AssertionError:
            raise AssertionError((self.js('return document.body.innerText'), console(self))) from None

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


def until(condition, timeout=5):
    deadline = time.monotonic() + timeout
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
