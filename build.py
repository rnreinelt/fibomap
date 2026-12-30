import pathlib
d = pathlib.Path(__file__).parent
html = (d/'app.template.html').read_text()
html = html.replace('/*THEME*/', (d/'theme.css').read_text()).replace('/*ENGINE*/', (d/'engine.js').read_text()).replace('/*CHART*/', (d/'chart.js').read_text()).replace('/*MYFIBS*/', (d/'myfibs.js').read_text()).replace('/*APP*/', (d/'app.js').read_text())
(d/'fibomap.html').write_text(html)
