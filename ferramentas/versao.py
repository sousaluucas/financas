"""Atualiza o mapa de versões no index.html para o navegador baixar os arquivos novos depois de cada mudança.
Rodar antes de cada commit: python3 ferramentas/versao.py"""
import hashlib, json, pathlib, re
raiz = pathlib.Path(__file__).resolve().parent.parent
arquivos = sorted([p for p in (raiz / 'js').rglob('*.js')] + [raiz / 'config.js'])
mapa = {}
for p in arquivos:
    rel = './' + p.relative_to(raiz).as_posix()
    h = hashlib.sha1(p.read_bytes()).hexdigest()[:8]
    mapa[rel] = f'{rel}?v={h}'
css = raiz / 'styles.css'
vcss = hashlib.sha1(css.read_bytes()).hexdigest()[:8]
bloco = '<script type="importmap" id="versoes">' + json.dumps({'imports': mapa}, ensure_ascii=False) + '</script>'
html = (raiz / 'index.html').read_text()
html = re.sub(r'<script type="importmap" id="versoes">.*?</script>\n?', '', html, flags=re.S)
html = re.sub(r'href="styles\.css[^"]*"', 'href="styles.css?v=' + vcss + '"', html)
html = re.sub(r'<script type="module" src="[^"]*"></script>', bloco + '\n<script type="module" src="' + mapa['./js/app.js'] + '"></script>', html)
(raiz / 'index.html').write_text(html)
print('versões atualizadas:', len(mapa), 'arquivos')
