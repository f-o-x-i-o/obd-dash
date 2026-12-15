import pathlib
d=pathlib.Path(__file__).parent
t=(d/'index.tpl.html').read_text()
core=(d/'core.js').read_text().replace("if (typeof module !== 'undefined') module.exports = OBD;","")
import datetime
ver=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3))).strftime('%d/%m %H:%M')
health=(d/'health.js').read_text().replace("if (typeof module !== 'undefined') module.exports = SALUD;","")
t=t.replace('/*CORE*/',core).replace('/*HEALTH*/',health).replace('/*APP*/',(d/'app.js').read_text().replace('/*VER*/',ver))
(d.parent/'index.html').write_text(t)
print(len(t))
