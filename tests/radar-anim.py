# Radar sweep, animation (Phase 88). Usage: radar-anim.py /abs/path/index.html
# The sweep arm turns once per period and a loop makes it whole turns; generated
# contacts are reproducible, stay inside the scope and scale with Activity; Activity 0
# leaves only the sweep and the node contacts (they ring when the arm passes); alerts
# come and go; Activity is saved and loaded (50 for older files); playing changes the
# canvas, with Radar sweep off a still design stays still; it works on Layer 2 too;
# no page errors.
import sys, json
from playwright.sync_api import sync_playwright
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print('ok  ' if cond else 'FAIL', name, info)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1400, 'height': 900}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://' + sys.argv[1]); pg.wait_for_timeout(600)
    def ev(js, arg=None): return pg.evaluate(js, arg)
    def hash_():
        return ev("()=>{const c=document.querySelector('#canvas-container canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=0;for(let i=0;i<d.length;i+=4){h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)>>>0}return h}")
    ev("()=>{S.mode='radar';S.layer={mode:'none'};S.nodes=[{x:0,y:-100,size:1,w:1},{x:100,y:0,size:1,w:1},{x:-60,y:80,size:1,w:1}];S.boundary.shape='circle';S.boundary.size=300;S.page.preset='none';S.xf={scale:1,rot:0,x:0,y:0};syncControls();update()}")
    ops = "recordDL().main"
    def fr(t, act=50, P=None):
        return ev("([t,act,P])=>{S.radar.activity=act;const o=recordDL().main;const f=radarFrame(o,t,P||RADAR_PERIOD);return {A:f.A,n:f.n,blips:f.blips.map(b=>({i:b.i,x:b.x,y:b.y,b:b.b,id:b.id,t:b.tail.length,g:!!b.ghost})),pings:f.pings.length,sp:f.speckle.length,al:f.alerts.length,G:o.radar}}", [t, act, P])
    a = fr(3.3); a2 = fr(3.3)
    check('mark: scope, contacts, activity', a['G']['act'] == 50 and len(a['G']['nodes']) == 3 and abs(a['G']['R'] - 288) < 0.5, a['G'])
    check('same time, same frame (reproducible)', a == a2)
    check('Activity 50: 8 contacts', a['n'] == 8 and len(a['blips']) == 8, a['n'])
    check('Activity 100: 16 contacts', fr(3.3, 100)['n'] == 16)
    z = fr(3.3, 0)
    check('Activity 0: no traffic, no interference, no alerts', z['n'] == 0 and not z['blips'] and z['sp'] == 0 and z['al'] == 0, z)
    check('Activity 0: the nodes still ring', z['pings'] == 3)
    g = a['G']
    inside = all(((q['x'] - g['cx']) ** 2 + (q['y'] - g['cy']) ** 2) ** 0.5 <= g['R'] for t in (0, 7.7, 19.1, 33.3, 61.8) for q in fr(t, 100)['blips'])
    check('contacts stay inside the scope', inside)
    check('brightness between 0 and 1', all(0 <= q['b'] <= 1 for t in (1, 4.4, 9.9) for q in fr(t, 100)['blips']))
    check('older times differ: contacts move', fr(3.3)['blips'][0]['x'] != fr(40.3)['blips'][0]['x'] or fr(3.3)['blips'][0]['y'] != fr(40.3)['blips'][0]['y'])
    # the sweep
    sw = [fr(t)['A'] for t in (0, 1.5, 3, 4.5, 6, 7.5)]
    pi = 3.141592653589793
    check('sweep: a turn per 6 s, north first, clockwise', abs(sw[0]) < 1e-9 and abs(sw[1] - pi / 2) < 1e-9 and abs(sw[2] - pi) < 1e-9 and abs(sw[4]) < 1e-9 and abs(sw[5] - pi / 2) < 1e-9, sw)
    check('a loop period gives whole turns', all(abs(fr(s, 50, s / max(1, round(s / 6)))['A'] % (2 * pi)) < 1e-6 or abs(fr(s, 50, s / max(1, round(s / 6)))['A'] - 2 * pi) < 1e-6 for s in (5, 10, 15, 30, 60)))
    # the blip a contact shows is where the arm last passed: it is brightest right after the pass
    best = ev("""()=>{S.radar.activity=100;const o=recordDL().main;let hi=0;for(let t=0;t<12;t+=0.05){const f=radarFrame(o,t);f.blips.forEach(b=>{hi=Math.max(hi,b.b)})}return hi}""")
    check('a contact lights fully when the arm passes it', best > 0.9, best)
    # alerts come and go
    cnt = ev("()=>{S.radar.activity=50;const o=recordDL().main;let on=0,n=0;for(let t=0;t<120;t+=0.5){n++;if(radarFrame(o,t).alerts.length)on++}return [on,n]}")
    check('alerts: some of the time, not always', 0 < cnt[0] < cnt[1] * 0.8, cnt)
    ghosts = ev("()=>{S.radar.activity=100;const o=recordDL().main;let g=0;for(let t=0;t<60;t+=1){radarFrame(o,t).blips.forEach(b=>{if(b.ghost)g++})}return g}")
    check('busy scope: ghosts appear', ghosts > 0, ghosts)
    # the effect, drawn
    ev("()=>{ANIM.opts.draw=false;ANIM.opts.drift=false;ANIM.opts.radar=true;S.radar.activity=50;update()}")
    ev("()=>setPlaying(true)"); pg.wait_for_timeout(800); h1 = hash_(); pg.wait_for_timeout(700); h2 = hash_()
    check('playing: the canvas changes', h1 != h2)
    ev("()=>setPlaying(false)"); pg.wait_for_timeout(200)
    ev("()=>{ANIM.opts.radar=false}")
    ev("()=>setPlaying(true)"); pg.wait_for_timeout(800); h3 = hash_(); pg.wait_for_timeout(700); h4 = hash_()
    ev("()=>setPlaying(false)")
    check('Radar sweep off: nothing moves', h3 == h4)
    ev("()=>{ANIM.opts.radar=true}")
    # the checkbox and the panel
    check('checkbox shown for Radar', not ev("()=>document.getElementById('an-radar').closest('label').classList.contains('hidden')"))
    ev("()=>{S.mode='pcb';syncControls();syncAnimRelevance()}")
    check('checkbox hidden for other modes', ev("()=>document.getElementById('an-radar').closest('label').classList.contains('hidden')"))
    ev("()=>{S.mode='radar';syncControls();syncAnimRelevance()}")
    # save / load
    ev("()=>{S.radar.activity=75;syncControls()}")
    d = ev("()=>JSON.stringify(getDesign())")
    check('activity saved', json.loads(d)['radar']['activity'] == 75)
    ev("(d)=>{applyDesign(JSON.parse(d))}", d)
    check('activity loaded', ev("()=>S.radar.activity") == 75)
    old = json.loads(d); del old['radar']['activity']
    ev("(d)=>{applyDesign(JSON.parse(d))}", json.dumps(old))
    check('older file: activity 50', ev("()=>S.radar.activity") == 50)
    check('slider follows', ev("()=>document.getElementById('radar-activity').value") == '50')
    ev("()=>{const e=document.getElementById('radar-activity');e.value=30;e.dispatchEvent(new Event('input'))}")
    check('slider sets Activity', ev("()=>S.radar.activity") == 30 and ev("()=>document.getElementById('v-radar-activity').textContent") == '30')
    # Layer 2
    ev("()=>{S.mode='pcb';S.layer={mode:'radar',density:5,weight:0.8,strength:70};S.boundary.shape='circle';ANIM.opts.radar=true;update()}")
    ev("()=>setPlaying(true)"); pg.wait_for_timeout(700)
    l2 = ev("()=>[ANIM.frame && ANIM.frame.rd, ANIM.frame && ANIM.frame.l2 && ANIM.frame.l2.rd]")
    ev("()=>setPlaying(false)")
    check('Layer 2 radar plays, the main layer has none', l2[0] is None and l2[1] is not None, l2)
    check('no page errors', not errs, errs)
    b.close()
sys.exit(0 if ok else 1)
