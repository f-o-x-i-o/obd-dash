import pathlib
d=pathlib.Path(__file__).parent
t=(d/'index.tpl.html').read_text()
core=(d/'core.js').read_text().replace("if (typeof module !== 'undefined') module.exports = OBD;","")
import datetime
ver=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3))).strftime('%d/%m %H:%M')
health=(d/'health.js').read_text().replace("if (typeof module !== 'undefined') module.exports = SALUD;","")
reg=(d/'reg.js').read_text().replace("if (typeof module !== 'undefined') module.exports = REG;","")
ia=(d/'ia.js').read_text().replace("if (typeof module !== 'undefined') module.exports = IA;","")
app=(d/'app.js').read_text().replace('/*HOME*/',(d/'home.js').read_text()).replace('/*NAT*/',(d/'nat.js').read_text()).replace('/*VER*/',ver)
t=t.replace('/*CORE*/',core).replace('/*HEALTH*/',health).replace('/*REG*/',reg).replace('/*IA*/',ia).replace('/*APP*/',app)
(d.parent/'index.html').write_text(t)
print(len(t))
