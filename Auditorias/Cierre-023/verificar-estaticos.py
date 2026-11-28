#!/usr/bin/env python3
"""Valida las tres carpetas de publicación en HTTPS local, sin un servidor de API."""
import argparse
from functools import partial
from hashlib import sha256
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import base64
import json
import ssl
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
import time
from urllib.error import HTTPError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

parser = argparse.ArgumentParser()
parser.add_argument('builds', type=Path)
parser.add_argument('--driver', default='http://127.0.0.1:9522')
parser.add_argument('--out', type=Path, default=Path(__file__).with_name('estaticos.json'))
args = parser.parse_args()


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.resources = []
        self.metadata = set()
        self.has_title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.metadata.add(attrs.get('name', 'charset' if 'charset' in attrs else ''))
        if tag == 'title':
            self.has_title = True
        path = attrs.get('src') if tag == 'script' else attrs.get('href') if tag == 'link' else None
        if path:
            self.resources.append(path)


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def drive(path, data=None, *, method='POST'):
    request = Request(args.driver + path, data=json.dumps(data).encode() if data is not None else None,
                      method=method, headers={'Content-Type': 'application/json'})
    with urlopen(request, timeout=30) as reply:
        return json.load(reply)['value']


def browser_check(origin, pin, file_name, storage_key):
    session = drive('/session', {
        'capabilities': {'alwaysMatch': {'browserName': 'chrome', 'goog:chromeOptions': {
            'binary': '/usr/bin/chromium',
            'args': ['--headless', '--no-sandbox', '--disable-dev-shm-usage',
                     '--disable-background-networking', '--ignore-certificate-errors-spki-list=' + pin],
        }, 'goog:loggingPrefs': {'browser': 'ALL'}}},
    })
    scope = '/session/' + session['sessionId']

    def js(script, values=(), *, async_=False):
        return drive(scope + ('/execute/async' if async_ else '/execute/sync'),
                     {'script': script, 'args': values})
    try:
        drive(scope + '/url', {'url': origin})
        deadline = time.monotonic() + 13
        required = """const balance = document.querySelector('#balance,[data-testid=balance]');
          const state = JSON.parse(localStorage.getItem(arguments[0]));
          return isSecureContext && balance?.textContent.includes('4,820.50') &&
            state?.transactions?.length === 8 &&
            (arguments[0] !== 'kaudal_v3_data' ||
              navigator.serviceWorker.controller?.scriptURL === location.origin + '/mockServiceWorker.js');"""
        while time.monotonic() < deadline and not js(required, [storage_key]):
            time.sleep(0.1)
        assert js(required, [storage_key]), file_name
        assert js("""return Object.keys(localStorage).filter(k => /^kaudal_v[123]_data$/.test(k));""") == [storage_key]
        assert js("""return document.fonts.ready.then(() => arguments[0](
           Array.from(document.fonts).some(font => font.family.includes('Inter') && font.status === 'loaded')
        ));""", async_=True)
        result = {
            'contexto_seguro': True,
            'navegador': session['capabilities']['browserVersion'],
            'clave_financiera': storage_key,
            'fuente_local_activa': True,
        }
        if storage_key == 'kaudal_v3_data':
            outcome = js("""const done=arguments[0];
              (async () => {
                const headers = {'Content-Type':'application/json'};
                const list = async () => {
                  const res = await fetch('/api/transactions');
                  const body = await res.json();
                  if (!res.ok || !body.ok) throw new Error('GET');
                  return body.data.transactions;
                };
                const original = await list();
                const date = new Date();
                const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
                  .map(component => String(component).padStart(2, '0')).join('-');
                const add = await fetch('/api/transactions', {method:'POST', headers,
                  body:JSON.stringify({type:'income', amount:'12.34', category:'sales',
                    description:'Prueba de publicación local', date:day})});
                const newItem = await add.json();
                if (!add.ok || !newItem.ok || newItem.data.history.transactions.length !== original.length + 1)
                  throw new Error('POST');
                const remove = await fetch('/api/transactions/' + newItem.data.id, {method:'DELETE'});
                if (!remove.ok || JSON.stringify(await list()) !== JSON.stringify(original))
                  throw new Error('DELETE');
                done({get: 200, post: add.status, delete: remove.status, historial_restaurado: true});
              })().catch(error => done({error: String(error)}));""", async_=True)
            assert outcome == {'get': 200, 'post': 201, 'delete': 200, 'historial_restaurado': True}, outcome
            result.update(worker='/mockServiceWorker.js', api_simulada=outcome)

        messages = drive(scope + '/log', {'type': 'browser'})
        errors = [item['message'] for item in messages if item['level'] in ('SEVERE', 'WARNING')]
        assert not errors, errors
        result['errores_consola'] = errors
        return result
    finally:
        drive(scope, method='DELETE')


def verify(directory, storage_key, tls, pin):
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(StaticFiles, directory=str(directory)))
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    origin = f'https://127.0.0.1:{server.server_port}'
    trust = ssl._create_unverified_context()  # Exclusivo para el certificado efímero de esta prueba local.

    def read(path):
        with urlopen(urljoin(origin+'/', path), context=trust, timeout=10) as reply:
            assert reply.status == 200
            return reply.read()

    try:
        html = Assets()
        html.feed(read('/').decode())
        assert html.has_title and {'charset', 'viewport', 'description', 'theme-color'} <= html.metadata
        assert any(urlparse(urljoin(origin + '/', path)).path == '/favicon.svg' for path in html.resources)
        assert b'<svg' in read('favicon.svg')
        assert b'User-agent: *' in read('robots.txt')
        for path in html.resources:
            assert not urlparse(path).netloc and read(path), path
        files = [p for p in directory.rglob('*') if p.is_file()]
        for file in files:
            name = file.relative_to(directory).as_posix()
            assert sha256(read(name)).digest() == sha256(file.read_bytes()).digest(), name
        assert any(p.suffix == '.woff2' and p.read_bytes().startswith(b'wOF2') for p in files)
        worker = (directory/'mockServiceWorker.js').is_file()
        assert worker == (storage_key == 'kaudal_v3_data')
        try:
            read('/api/transactions')
            raise AssertionError('La ruta de API respondió desde el servidor de archivos')
        except HTTPError as failure:
            assert failure.code == 404
        return {
            'archivos_verificados_por_https': len(files),
            'metadatos': sorted(html.metadata),
            'favicon': True,
            'robots': True,
            'api_fuera_del_navegador': 404,
            **browser_check(origin, pin, directory.name, storage_key),
        }
    finally:
        server.shutdown()
        thread.join()
        server.server_close()


with TemporaryDirectory() as temp:
    cert, key = Path(temp)/'cert.pem', Path(temp)/'key.pem'
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                    '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1',
                    '-keyout', str(key), '-out', str(cert)], capture_output=True, check=True)
    public = subprocess.check_output(['openssl', 'x509', '-in', str(cert), '-pubkey', '-noout'])
    der = subprocess.check_output(['openssl', 'pkey', '-pubin', '-outform', 'DER'], input=public)
    pin = base64.b64encode(sha256(der).digest()).decode()
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    report = {}
    for number, name in enumerate(('Kaudal-Control-V1', 'Kaudal-Dashboard-V2', 'Kaudal-Advanced-V3'), start=1):
        report[name] = verify(args.builds/name, f'kaudal_v{number}_data', tls, pin)
        print(f'{name}: sitio estático, contexto seguro y recursos locales verificados.')
    args.out.write_text(json.dumps(report, indent=2, ensure_ascii=False)+'\n')
