#!/usr/bin/env python3
"""Pictures of fixed viewpoints at fixed hours, for judging light. Built on tests/kit.py (same queue, same rules).

  python3 tests/light_views.py OUTDIR 'street@noon side@golden sea@night' [kit options: --q high --size 960x540 --crop x,z,r ...]
  views: street side downtown avenue beach hotels park sea alley air air800 car night-walk ...   hours: a name below or a number; add +rain or +wet
"""
import subprocess, sys, os
HOURS = dict(dawn=6.1, morning=8.4, noon=12.5, golden=17.5, sunset=18.2, dusk=19.2, evening=20.2, night=23)
DRIVE = "const p = g.player, P = p.renderPos.constructor; cam(null); p.teleport(new P(288.5, 0.17, 300), Math.PI); const v = g.vehicles.spawn('coupe', 288.5, 0.35, 296, Math.PI, {}); p.vehicle = v; v.driver = p; p.collider.setEnabled(false); p.seatIn(v); p.state = 'car'; g.onEnterVehicle(v); v.body.wakeUp(); g.cam.yaw = Math.PI; g.cam.pitch = 0.1; g.cam.inited = false; step(50, 1/30);"
SIREN = "cam(332, 1.7, 45, 312, 1.6, 37); step(4, 1/30); const v = g.vehicles.spawn('police', 318, 0.35, 38, 1.9, {}); v.siren = true; step(6, 1/30); g.world.props.updateSiren(g.engine.camera.position, 1);"
VIEWS = dict(  # a text is code that sets the scene up; camera x,y,z, target x,y,z; or player x,z, facing, camera pitch: then the game's own camera
    drive=DRIVE, siren=SIREN, car=(1,), start=(405.5, 26, -1.571, .12), diner=(-230.5, -98, 0, .1), beachme=(470, 30, -1.9, .06),
    street=(404, 1.75, 56, 383, 5.2, -10), side=(352, 1.7, 41.2, 300, 4.5, 38.5), walk=(362, 1.65, 47.6, 300, 3.4, 41), near=(403, 1.6, 30.5, 406.4, 0.95, 25.2), downtown=(-141, 1.8, -232, -141, 24, -330),
    avenue=(284, 2.2, 90, 286, 9, 0), beach=(505, 1.9, 40, 425, 7, -50), hotels=(431, 2.0, 20, 380, 7, -8), park=(38, 1.8, 172, 96, 3.0, 232),
    sea=(545, 2.2, 60, 660, 9, 78), moon=(540, 2.4, 0, 640, 22, 60), alley=(-100, 1.7, 41, -60, 3.5, 39), barrio=(-215, 1.8, 41, -290, 4, 39), air=(690, 420, 520, 150, 0, 40),
    air800=(900, 800, 900, 0, 0, 0), airlow=(480, 95, 260, 330, 10, 20), houses=(-40, 1.8, 521, -120, 3, 519), docks=(-745, 2.2, -100, -790, 8, -60))
SETUP = """window.V = async (c, h, more) => { const s = g.sky, r = HWX.rain, wet = more === 'rain' || more === 'wet'; if (r) { r.level = more === 'rain' ? 1 : 0; r.left = more === 'rain' ? 99 : 0; r.wet = wet ? 1 : 0; s.weather = r.level * 0.94; } s.hour = h; await s.ensureTex(s.keyIndex(h)); s.timeScale = 0; hour(h); if (typeof c === 'string') { await (new (Object.getPrototypeOf(async () => {}).constructor)('g', c))(g); } else if (c.length === 1) { cam(404, 1.75, 40, 383, 2, 10); step(20, 1/30); const e = new g.player.renderPos.constructor(396, 0, 26), v = g.vehicles.list.filter((q) => !q.stowed && !q.dead && q.type !== 'bike').sort((a, b) => a.group.position.distanceTo(e) - b.group.position.distanceTo(e))[0], q = v.group.position; c = [q.x + 3.4, 1.25, q.z + 4.4, q.x, 0.55, q.z]; cam(...c); } else if (c.length === 4) { const p = g.player; cam(null); p.teleport(new p.renderPos.constructor(c[0], 0.17, c[1]), c[2]); g.cam.yaw = c[2] + 0.35; g.cam.pitch = c[3]; g.cam.inited = false; g.cam.lastLook = 0; step(50, 1/30); } else cam(...c); step(2, 1/30); hour(h); g.engine.scene.traverse((o) => { if (o.isMesh && o.material.isShaderMaterial && o.material.blending === 2 && /Cylinder|Ring/.test(o.geometry.type)) o.visible = false; });
  if (g.world.light && g.world.light.finish) g.world.light.finish(); };"""
def main():
    out, shots, rest = sys.argv[1], sys.argv[2].split(), sys.argv[3:]
    os.makedirs(out, exist_ok=True); a = []
    for i, s in enumerate(shots):
        s, _, more = s.partition('+'); v, h = s.split('@'); hr = HOURS.get(h, None); hr = float(h) if hr is None else hr
        a += [f'{out}/{v}_{h}{"_" + more if more else ""}.jpg', (SETUP if i == 0 else '') + f'await V({repr(VIEWS[v]) if isinstance(VIEWS[v], str) else list(VIEWS[v])}, {hr}, {repr(more)});']
    here = os.path.dirname(os.path.abspath(__file__))
    sys.exit(subprocess.call([sys.executable, here + '/kit.py', 'shot', *a, *(rest or ['--q', 'high', '--size', '960x540'])]))
main()
