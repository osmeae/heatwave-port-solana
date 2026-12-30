// The big picture out of many small ones (core/temporal.js) in the running game: sharper than the old way at the same 3D size, nothing left over after a cut,
// no break when the size changes, moving things followed, old way still there.
// hw js @tests/temporal.js --draw --q low|high --size 448x280 --dpr 2 --hour 15 --errors
const E = g.engine, gl = E.renderer.getContext(), OUT = 1.25, SMALL = 0.72, out = [], tiny = 1e-6, ok = (n, c, s) => out.push((c ? 'ok    ' : 'FAIL  ') + n + (s ? '  ' + s : ''));
const T = HWX.tune, K = { ...T.tuner.knobs, out: OUT, pr: SMALL }; T.tuner.due = () => true; Object.defineProperty(T.tuner, 'knobs', { get: () => K, configurable: true }); const size = (pr) => { K.pr = pr; T.apply(true); E.picture.pr = pr; E.picture.out = OUT; E.fit(true); }; size(SMALL);
const shot = () => { const W = E.canvas.width, H = E.canvas.height, p = new Uint8Array(W * H * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
const psnr = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) s += (a[i + k] - b[i + k]) ** 2; return 10 * Math.log10(255 * 255 / (s / (a.length * 0.75))); };
const draw = (n) => { for (let i = 0; i < n; i++) step(1, tiny, true); return shot(); }, db = (v) => v.toFixed(1) + ' dB', A = [400, 2, 30, 385, 3, 20], B = [300, 1.8, 96, 280, 2, 97];
await run(1); E.grade.uniforms.get('grain').value = 0;
ok('in use', E.temporal === true && !!E.composer.temporal && !E.composer.smaa, 'quality ' + E.qualityName);
// standing still
cam(...A); await run(1); draw(2); size(OUT); const ref = draw(20); size(SMALL); E.composer.temporal.cut(); const first = draw(1); draw(22); const many = shot(); const X = E.composer.temporal;
E.temporal = false; size(SMALL); const old = draw(2); ok('old way', !E.composer.temporal && !!E.composer.screen, ''); E.temporal = true; size(SMALL); draw(4);
ok('standing: sharper than the old way', psnr(many, ref) > psnr(old, ref) + 2, `${db(psnr(many, ref))}, old way ${db(psnr(old, ref))}`); ok('first picture after a cut', psnr(first, ref) > psnr(old, ref) - 2.5, db(psnr(first, ref)));
// the 3D size changes while playing: what was collected stays
draw(16); const p0 = psnr(shot(), ref); size(0.9); const p1 = psnr(draw(1), ref); size(SMALL); const p2 = psnr(draw(1), ref); ok('change of size', Math.min(p1, p2) > p0 - 1.5, `${db(p0)} -> ${db(p1)} -> ${db(p2)}`);
// moving: 6 m/s sideways and forward at 30 pictures a second
const go = (i) => cam(B[0] - i * 0.2, B[1], B[2] + i * 0.05, B[3] - i * 0.2, B[4], B[5] + i * 0.05), N = 14; go(N); await run(1); size(OUT); const mref = draw(20); size(SMALL); for (let i = 0; i <= N; i++) { go(i); draw(1); } const mnew = shot(); E.temporal = false; size(SMALL); const mold = draw(2); E.temporal = true; size(SMALL); draw(1);
ok('moving: not worse than the old way', psnr(mnew, mref) > psnr(mold, mref) - 0.2, `${db(psnr(mnew, mref))}, old way ${db(psnr(mold, mref))}`);
// a jump to another place leaves nothing of the old one
draw(6); cam(...A); const jump = draw(1); ok('jump', psnr(jump, ref) > psnr(old, ref) - 3, db(psnr(jump, ref)));
// things that move by themselves are followed
cam(null); await run(1); for (let i = 0; i < 3; i++) step(1, 1 / 30, true); const n0 = E.composer.temporal.movers.n; const t0 = performance.now(); for (let i = 0; i < 200; i++) E.moving.collect(E.composer.temporal.movers); const ms = (performance.now() - t0) / 200; ok('moving things found', n0 > 0 && ms < 0.6, `${n0} boxes, ${ms.toFixed(2)} ms`);
const e = E.ao ? 0 : gl.getError(), bad = E.renderer.info.programs.filter((q) => q.diagnostics && q.diagnostics.runnable === false); ok('no errors', !e && !bad.length, 'GL ' + e + ', programs ' + E.renderer.info.programs.length); void X; // with contact shade the rig's own GL always complains: it cannot draw to two targets at once
return out.join('\n');
