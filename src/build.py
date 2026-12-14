import pathlib
d=pathlib.Path(__file__).parent
t=(d/'index.tpl.html').read_text()
core=(d/'core.js').read_text().replace("if (typeof module !== 'undefined') module.exports = OBD;","")
t=t.replace('/*CORE*/',core).replace('/*APP*/',(d/'app.js').read_text())
(d.parent/'index.html').write_text(t)
print(len(t))
