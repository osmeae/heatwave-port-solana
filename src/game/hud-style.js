// The look of everything drawn on top of the 3D picture. One unit (--u, set in hud.js from screen size and the text size setting) scales it all.
// Fonts: Anton for numbers and titles, Inter for reading. Dark plates under text keep it readable on sand and at night.
import { GLYPH_CSS } from './prompts.js';

const SAFE = `--sl:max(1.5em,env(safe-area-inset-left));--sr:max(1.5em,env(safe-area-inset-right));--st:max(1.3em,env(safe-area-inset-top));--sb:max(1.5em,env(safe-area-inset-bottom))`;
export const HUD_CSS = `
:root{--u:16px;--pink:#ff3e9a;--cyan:#29e6ff;--gold:#ffcf4a;--ok:#7fe3a1;--bad:#ff6a5a;--ink:#120e19;--card:rgba(16,11,25,.78);--line:rgba(255,255,255,.13);--neon:linear-gradient(90deg,#ff3e9a,#ff8a5c 52%,#ffcf4a)}
html,body{overscroll-behavior:none}
#hud{position:fixed;inset:0;pointer-events:none;font:600 var(--u)/1.35 Inter,system-ui,sans-serif;color:#fff;z-index:10;user-select:none;-webkit-user-select:none;${SAFE};text-shadow:0 0 .12em rgba(0,0,0,.95),0 .06em .3em rgba(0,0,0,.75)}
#hud *{box-sizing:border-box}
.off{opacity:0!important}
${GLYPH_CSS}
/* map and health */
.hud-mm{position:absolute;left:var(--sl);bottom:var(--sb);width:15.5em}
.hud-mm canvas{display:block;width:100%;height:10em;border-radius:.8em;box-shadow:0 0 0 .16em rgba(16,11,25,.8),0 0 0 .22em rgba(255,255,255,.16),0 .3em 1.2em rgba(0,0,0,.5)}
.hud-bars{display:flex;gap:.7em;height:1em;margin-top:.45em}
.hud-bar{flex:3;display:flex;align-items:center;gap:.35em;transition:opacity .5s}.hud-bar.ar{flex:2}
.hud-bar svg{width:.95em;height:.95em;flex:none;filter:drop-shadow(0 0 .1em #000)}
.hud-bar u{flex:1;height:.42em;border-radius:.3em;background:rgba(16,11,25,.72);overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.45);text-decoration:none}
.hud-bar i{display:block;height:100%;width:100%;transform-origin:0 50%;background:var(--ok);transition:transform .25s}
.hud-bar.ar i{background:#7db8ff}
.hud-bar.low i{background:var(--bad)}.hud-bar.low svg{color:var(--bad);animation:beat .8s ease-in-out infinite}
@keyframes beat{50%{transform:scale(1.28)}}
/* news above the map */
.hud-feed{position:absolute;left:var(--sl);bottom:calc(var(--sb) + 12.6em);width:min(22em,44vw);display:flex;flex-direction:column;gap:.35em;align-items:flex-start;justify-content:flex-end}
.hud-feed div{display:flex;align-items:center;gap:.55em;max-width:100%;padding:.42em .8em .42em .6em;border-radius:.5em;background:var(--card);font-size:.84em;line-height:1.32;text-shadow:none;opacity:0;transform:translateX(-1em);transition:opacity .28s,transform .28s}
.hud-feed div.in{opacity:1;transform:none}
.hud-feed svg{width:1.25em;height:1.25em;flex:none;color:var(--gold)}
.hud-feed b{font-weight:800;color:var(--gold)}.hud-feed b.c{color:var(--ok)}.hud-feed b.h{color:var(--bad)}
.hud-feed em{font-style:normal;opacity:.7;margin-left:.3em}
/* top left: what to do, then how */
.hud-tl{position:absolute;left:var(--sl);top:var(--st);width:min(27em,60vw);display:flex;flex-direction:column;gap:.6em;align-items:flex-start}
.hud-obj{display:none;align-items:center;gap:.7em;padding:.55em .95em .55em .7em;border-radius:.55em;background:var(--card);text-shadow:none;font-size:.95em;line-height:1.35;max-width:100%}
.hud-obj.on{display:flex}
.hud-obj>svg{width:1.15em;height:1.15em;flex:none;color:var(--gold)}
.hud-obj b{color:var(--gold);font-weight:800}
.hud-obj.new{animation:obnew .7s ease-out}
@keyframes obnew{0%{box-shadow:0 0 0 .2em var(--gold)}100%{box-shadow:0 0 0 .9em rgba(255,207,74,0)}}
.hud-timer{font:400 1.75em/1 Anton,Impact,sans-serif;letter-spacing:.03em;color:#fff;margin-left:.15em;padding-left:.45em;border-left:1px solid var(--line);display:none;font-variant-numeric:tabular-nums}
.hud-timer.low{color:var(--bad);animation:beat .5s ease-in-out infinite}
.hud-help{position:relative;max-width:100%;padding:.62em 1em .62em 1.05em;border-radius:.55em;background:var(--card);text-shadow:none;font-size:1em;line-height:1.55;opacity:0;transform:translateX(-.8em);transition:opacity .3s,transform .3s;visibility:hidden}
.hud-help:before{content:"";position:absolute;left:0;top:.5em;bottom:.5em;width:.2em;border-radius:.2em;background:var(--cyan)}
.hud-help.in{transform:none;visibility:visible}
.hud-help b{color:var(--gold);font-weight:800}
.hud-help.done:before{background:var(--ok)}
/* top right: police (their own part), money, time */
.hud-tr{position:absolute;right:var(--sr);top:var(--st);display:flex;flex-direction:column;align-items:flex-end;gap:.15em;text-align:right}
.hud-tr>.hwp-stars,.hud-tr>.hwp-st,.hud-tr>.hwp-feed{order:-1}
.hud-cash{display:flex;align-items:baseline;gap:.5em;transition:opacity .45s}
.hud-money{font:400 1.95em/1.1 Anton,Impact,sans-serif;letter-spacing:.02em;color:#c9ffd6}
.hud-plus{font:800 .95em Inter,sans-serif;color:var(--ok);transition:opacity .4s}.hud-plus.minus{color:var(--bad)}
.hud-clock{font-size:.82em;font-weight:700;opacity:.9;transition:opacity .45s}
/* bottom right: what is in your hands, or how fast you go */
.hud-br{position:absolute;right:var(--sr);bottom:var(--sb);display:flex;flex-direction:column;align-items:flex-end;text-align:right}
.hud-area{font:400 1.9em/1.1 Anton,Impact,sans-serif;letter-spacing:.03em;opacity:0;transition:opacity .6s}
.hud-veh{font:700 .95em Inter,sans-serif;letter-spacing:.02em;opacity:0;transition:opacity .6s;color:#d9ecff}
.hud-wpn{display:flex;align-items:center;gap:.8em;margin-top:.35em;transition:opacity .4s}
.hud-wpn .icon svg{display:block;width:4.6em;height:2.8em;filter:drop-shadow(0 .06em .18em rgba(0,0,0,.9))}
.hud-wpn .ammo{font:400 1.75em/1.05 Anton,Impact,sans-serif;letter-spacing:.02em;white-space:nowrap}
#hud .hud-wpn .ammo small.hww-n{display:block;font:700 .46em Inter,sans-serif;letter-spacing:.02em;opacity:.95;margin-bottom:.15em}
#hud .hud-wpn .ammo.hwc-low small{color:#fff}#hud .hud-wpn .hww-r{opacity:.72;font-size:.62em;font-weight:400}
.hud-speed{display:none;font:400 3.5em/1 Anton,Impact,sans-serif;letter-spacing:.01em;margin-top:.1em}
.hud-speed small{font:700 .24em Inter,sans-serif;margin-left:.5em;opacity:.9}
.hud-rev{display:none;align-items:center;gap:.55em;font:800 .82em Inter,sans-serif;margin-top:.3em}
.hud-rev u{width:8.6em;height:.36em;border-radius:.3em;background:rgba(16,11,25,.7);overflow:hidden;text-decoration:none}
.hud-rev i{display:block;height:100%;background:var(--neon);clip-path:inset(0 100% 0 0)}
.hud-dmg{display:none;width:9.4em;height:.36em;margin-top:.45em;border-radius:.3em;background:rgba(16,11,25,.7);overflow:hidden}
.hud-dmg i{display:block;height:100%;background:#ffb35c}
/* words in the middle of the lower edge */
.hud-sub{position:absolute;left:50%;bottom:calc(var(--sb) + .6em);transform:translateX(-50%);max-width:min(40em,calc(100vw - 38em));width:max-content;text-align:center;font-size:1.12em;line-height:1.42;padding:.42em 1.1em;border-radius:.5em;background:rgba(16,11,25,.62);text-shadow:0 1px 2px rgba(0,0,0,.8);opacity:0;transition:opacity .3s;text-wrap:balance}
.hud-sub b{color:var(--gold);font-weight:800}
.hud-radio{position:absolute;left:50%;top:var(--st);transform:translateX(-50%);display:flex;align-items:center;gap:.7em;padding:.35em 1em .35em .8em;border-radius:2em;background:var(--card);text-shadow:none;opacity:0;transition:opacity .35s}
.hud-radio svg{width:1.4em;height:1.4em;color:var(--pink)}
.hud-radio div{font:400 1.3em/1.1 Anton,Impact,sans-serif;letter-spacing:.04em}
.hud-radio small{font:600 .8em Inter,sans-serif;opacity:.85}
/* titles */
.hud-big{position:absolute;left:0;right:0;top:19%;display:flex;flex-direction:column;align-items:center;text-align:center;padding:1.1em 2em;opacity:0;transition:opacity .5s;background:radial-gradient(closest-side,rgba(16,11,25,.62),rgba(16,11,25,0))}
.hud-big div{font:400 clamp(2em,5.2vw,4.6em)/1.04 Anton,Impact,sans-serif;letter-spacing:.03em;color:#fff;text-shadow:none;filter:drop-shadow(0 .04em .02em rgba(18,14,25,.9)) drop-shadow(0 0 .22em rgba(0,0,0,.45))}
.hud-big small{font-size:1.1em;font-weight:700;margin-top:.35em}
.hud-big.pass div{background:linear-gradient(180deg,#fff 12%,#ffe3a1 46%,#ff8a5c 70%,#ff3e9a);-webkit-background-clip:text;background-clip:text;color:transparent}
.hud-big.fail div{color:#ff7d6e}
.hud-big.start{flex-direction:column-reverse}.hud-big.start small{margin:0 0 .3em;color:var(--gold)}
.hud-big.end{top:0;bottom:0;justify-content:center;background:linear-gradient(180deg,rgba(16,11,25,0) 30%,rgba(16,11,25,.62) 44%,rgba(16,11,25,.62) 58%,rgba(16,11,25,0) 72%)}
.hud-big.end div{font-size:clamp(2.6em,7vw,6.2em);letter-spacing:.08em;color:#ff8f7f}
/* hurt */
.hud-hurt{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 52%,rgba(150,10,10,.72));opacity:0;transition:opacity .2s;will-change:opacity}
.hud-hurt.low{animation:hurtlow 1.5s ease-in-out infinite}
@keyframes hurtlow{0%,100%{opacity:.32}50%{opacity:.6}}
.hud-hit{position:absolute;left:50%;top:50%;width:22em;height:22em;margin:-11em;opacity:0}
.hud-hit svg{width:100%;height:100%}.hud-hit path{fill:#ff5546;stroke:rgba(18,14,25,.7);stroke-width:.6}
.hud-xh,.hud-dot{display:none}
.hud-fps{position:absolute;right:max(.6em,env(safe-area-inset-right));top:max(.2em,env(safe-area-inset-top));font:600 11px ui-monospace,Menlo,monospace;opacity:.75;display:none}
/* prompts: above the touch layer so they can be tapped */
.hud-prompts{position:fixed;left:50%;bottom:calc(max(1.5em,env(safe-area-inset-bottom)) + 6.4em);transform:translateX(-50%);z-index:16;display:flex;flex-direction:column;gap:.5em;align-items:center;font:600 var(--u)/1.35 Inter,system-ui,sans-serif;color:#fff;pointer-events:none;max-width:calc(100vw - 2em)}
.hud-prompts>div{position:static!important;transform:none!important;flex:none}
.hud-prompt,body .hud-prompts .hwi-prompt,body .hud-prompts .hww-prompt,body .hud-prompts .hwl-chip{display:none;align-items:center;gap:.3em;padding:.5em 1.05em;border-radius:2em;border:1px solid rgba(255,255,255,.2);background:var(--card);color:#fff;font:700 .95em/1.35 Inter,system-ui,sans-serif;letter-spacing:0;pointer-events:auto;cursor:pointer;width:max-content;max-width:min(34em,calc(100vw - 2em));white-space:normal;text-align:center}
.hud-prompt b{color:#fff}.hud-prompt .gk,.hud-prompts .hwi-prompt .gk,.hud-prompts .hww-prompt .gk{margin:0 .25em 0 0}
body .hud-prompts .hwi-prompt[style*=block],body .hud-prompts .hww-prompt[style*=block],body .hud-prompts .hwl-chip[style*=block]{display:flex!important}body.inlist .hud-prompts{visibility:hidden}
body .hud-prompts .hwi-prompt b,body .hud-prompts .hww-prompt b{color:var(--gold);margin:0 .3em 0 0}
/* counters, shops, jobs, phone: the same card */
body .hwi-menu,body .hww-shop{font:600 calc(var(--u)*.92)/1.4 Inter,system-ui,sans-serif;width:min(27em,92vw);max-height:84vh;padding:1.1em 1.1em .9em;border:1px solid var(--line);border-top:.22em solid var(--pink);border-radius:.8em;background:rgba(16,11,25,.93);box-shadow:0 1em 4em rgba(0,0,0,.55);touch-action:pan-y;overscroll-behavior:contain}
body .hwi-menu h3,body .hww-shop h3{font:400 1.75em/1.1 Anton,Impact,sans-serif;letter-spacing:.03em;margin:0 0 .45em}
body .hwi-it{padding:.72em .8em;margin:.3em 0;border-radius:.5em;background:rgba(255,255,255,.07);gap:.7em;font-weight:600}
body .hwi-it em,body .hww-it em{color:#171022;background:#fff;border-radius:.3em;width:1.5em;height:1.5em;display:inline-flex;align-items:center;justify-content:center;font:800 .82em Inter,sans-serif;opacity:1}
body.touch .hwi-it em,body.touch .hww-it em,body[data-dev=pad] .hwi-it em,body[data-dev=pad] .hww-it em{display:none}
body .hwi-it b,body .hww-it b{color:var(--ok);font-weight:800}body .hwi-it.poor b,body .hww-it.poor b{color:var(--bad)}body .hwi-it.poor b:before,body .hww-it.poor b:before{content:"✕ "}body .hwi-it.crime span:before{content:"! ";color:var(--bad);font-weight:800}
body .hww-it{grid-template-columns:1.6em 4em 1fr auto;padding:.42em .6em;border:0;margin:.18em 0;border-radius:.5em;background:rgba(255,255,255,.05)}body.touch .hww-it,body[data-dev=pad] .hww-it{grid-template-columns:4em 1fr auto}
.hwi-it.sel,.hww-it.sel,.hwm-jobs .r.sel{box-shadow:inset 0 0 0 .14em var(--cyan);background:rgba(41,230,255,.16)!important}
body .hwi-menu p,body .hww-shop p{opacity:.85;font-size:.88em;margin:.7em 0 .2em}
body .hwi-x,body .hww-x{padding:.6em 1.1em;border-radius:.5em;background:rgba(255,255,255,.14);letter-spacing:.02em}
body .hwm-jobs{font:600 calc(var(--u)*.86)/1.35 Inter,system-ui,sans-serif;left:max(1.7em,env(safe-area-inset-left));width:min(35em,calc(100vw - 3em));max-height:min(90vh,52em);padding:1.1em 1.2em;border:1px solid var(--line);border-radius:.9em;background:rgba(16,11,25,.92);z-index:24;touch-action:pan-y;overscroll-behavior:contain;scrollbar-width:thin}
body .hwm-jobs h4{font:400 1.8em/1.1 Anton,Impact,sans-serif;color:#fff}body .hwm-jobs h5{font:800 .84em Inter,sans-serif;letter-spacing:.02em;color:var(--gold);margin:.8em 0 .25em}body.listing .hud-tl,body.listing .hud-feed{visibility:hidden}
body .hwm-jobs div.r{padding:.2em .4em;margin:0 -.4em;border-radius:.4em;border-bottom:0;cursor:pointer}body .hwm-jobs div.r:hover{background:rgba(255,255,255,.08)}
body .hwm-jobs i{min-width:1.8em;height:1.8em;border-radius:1em;font-size:.86em;color:#16101f}body .hwm-jobs em{color:#cfc8dc;font-size:.95em}body .hwm-jobs .ok{color:var(--ok)}body .hwm-jobs p{color:#cfc8dc;font-size:.92em}
body .hwl-ph{font-size:calc(var(--u)*.8);border-color:#3b3150;background:linear-gradient(165deg,#251c38,#100b19 62%);z-index:24;touch-action:pan-y;overscroll-behavior:contain;scrollbar-width:none;padding-bottom:1.4em}
body .hwl-ph h4{color:#fff}body .hwl-ph h4 small,body .hwl-ph .k{letter-spacing:.03em;font-size:.88em;color:#b9aecb}body .hwl-ph .big{color:#c9ffd6}body .hwl-ph .ln span,body .hwl-ph p{color:#cfc8dc}body .hwl-ph .g2 em{color:var(--gold)}
body .hwl-ph .big{font-size:2.1em}body .hwl-ph .bar i{background:var(--neon)!important}
/* weapon wheel */
body .hww-wheel{width:min(33em,86vmin);height:min(33em,86vmin);font:700 var(--u) Inter,sans-serif}
body .hww-ring{background:radial-gradient(circle,rgba(16,11,25,.86) 0 25%,rgba(16,11,25,.5) 25.4% 26.4%,rgba(16,11,25,.78) 26.8% 68%,rgba(255,62,154,.75) 68.3% 68.9%,rgba(0,0,0,0) 69.4%)}
body .hww-sl{width:6.4em;margin:-2.7em 0 0 -3.2em;opacity:.34;border-radius:.8em;padding:.35em 0}body .hww-sl i svg{width:4.2em;height:2.5em}body .hww-sl b{font:800 .78em Inter,sans-serif;letter-spacing:.02em}body .hww-sl small{font:700 .78em Inter,sans-serif;opacity:.9}
body .hww-sl em{left:.5em;top:.3em;font-size:.72em;opacity:.8}body .hww-sl.own{opacity:.95}
body .hww-sl.on{transform:scale(1.1);background:#fff;color:#171022}body .hww-sl.on i svg{filter:brightness(.12)}body .hww-sl.on b{color:#171022}
body .hww-name{font-size:1.5em}
/* other modules' signs: only moved so that nothing sits on anything else */
body .hwc-pop{top:31%;right:var(--hsr,26px)}body .hwc-pop b{text-shadow:none}body .hwc-meter{top:calc(31% - 44px);right:var(--hsr,26px)}
body #hwcs{top:48%}body .hwc-sc{top:calc(max(1.3em,env(safe-area-inset-top)) + 3.4em)}
@media (prefers-reduced-motion:reduce){#hud *,.hud-prompts *{animation:none!important}}
body.calm #hud *{animation:none!important}
/* phone */
.touch .hud-mm{top:max(.7em,env(safe-area-inset-top));bottom:auto;width:12.4em}.touch .hud-mm canvas{height:7.9em}
.touch .hud-feed{top:calc(max(.7em,env(safe-area-inset-top)) + 10.4em);bottom:auto;justify-content:flex-start;width:min(17em,40vw)}
.touch .hud-tl{left:50%;transform:translateX(-50%);top:calc(max(.6em,env(safe-area-inset-top)) + 0em);align-items:center;width:min(23em,38vw)}
.touch .hud-help,.touch .hud-obj{font-size:.92em}
.touch .hud-tr{top:calc(max(.6em,env(safe-area-inset-top)) + 3.7em)}
.touch .hud-money{font-size:1.5em}
.touch .hud-br{right:var(--sr);bottom:auto;top:calc(max(.6em,env(safe-area-inset-top)) + 6.6em)}
.touch .hud-area{font-size:1.4em}.touch .hud-speed{font-size:2.3em}.touch .hud-wpn .icon svg{width:3.4em;height:2em}.touch .hud-wpn .ammo{font-size:1.3em}
.touch .hud-sub{bottom:max(.7em,env(safe-area-inset-bottom));max-width:44vw;font-size:.95em}
.touch .hud-prompts{bottom:calc(max(.7em,env(safe-area-inset-bottom)) + 4.4em)}
.touch .hud-prompt,body.touch .hud-prompts .hwi-prompt,body.touch .hud-prompts .hww-prompt,body.touch .hud-prompts .hwl-chip{padding:.8em 1.4em;border:.14em solid var(--cyan);font-size:1em}
.touch .hud-radio{left:auto;right:var(--sr);transform:none;top:calc(max(.6em,env(safe-area-inset-top)) + 8.6em);font-size:.9em}.touch .hud-big{top:36%}.touch .hud-big.end{top:0}body.touch .hwc-sc{left:calc(max(1.5 * var(--u),env(safe-area-inset-left)) + 13.4 * var(--u));transform:none;top:calc(max(.6 * var(--u),env(safe-area-inset-top)) + 8.9 * var(--u));max-width:calc(30 * var(--u));font-size:calc(.86 * var(--u))}
.touch .hud-fps{top:auto;bottom:max(.2em,env(safe-area-inset-bottom));right:auto;left:var(--sl)}
.touch.hwflying .hud-mm{display:none}.touch.hwflying .hud-feed{top:calc(max(.7em,env(safe-area-inset-top)) + 9em)}
body.touch.hwflying .hud-br{bottom:auto}
@media (orientation:portrait){.touch .hud-tl{top:calc(max(.6em,env(safe-area-inset-top)) + 12.6em);left:var(--sl);transform:none;align-items:flex-start;width:min(23em,calc(100vw - 3em))}.touch .hud-feed{top:calc(max(.7em,env(safe-area-inset-top)) + 17.5em);width:calc(100vw - 6em)}.touch .hud-sub{bottom:calc(max(.7em,env(safe-area-inset-bottom)) + 21em);max-width:calc(100vw - 3em)}.touch .hud-prompts{bottom:calc(max(.7em,env(safe-area-inset-bottom)) + 17.5em)}.touch .hud-radio{top:calc(max(.6em,env(safe-area-inset-top)) + 12.6em)}}
@media (max-width:900px) and (orientation:portrait){.hud-sub{max-width:calc(100vw - 3em)}}
`;

export const MENU_CSS = `
.hud-pause,.ttl,.hud-map{font:600 var(--u)/1.4 Inter,system-ui,sans-serif;color:#fff;-webkit-user-select:none;user-select:none}
.hud-pause *,.ttl *,.hud-map *{box-sizing:border-box}
/* pause */
.hud-pause{position:fixed;inset:0;z-index:30;display:none;pointer-events:auto;overflow:auto;overscroll-behavior:contain;touch-action:pan-y;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent;background:linear-gradient(180deg,rgba(16,8,30,.93),rgba(38,10,48,.9) 55%,rgba(92,18,70,.86))}
.hud-pause .wrap{max-width:66em;min-height:100%;margin:0 auto;display:flex;flex-direction:column;padding:max(2.2em,env(safe-area-inset-top)) max(2em,env(safe-area-inset-right)) max(4.6em,env(safe-area-inset-bottom)) max(2em,env(safe-area-inset-left))}
.pm-head{display:flex;align-items:flex-end;justify-content:space-between;gap:1em;margin-bottom:1.1em}
.hud-pause h1{font:400 3.6em/.95 Anton,Impact,sans-serif;margin:0;letter-spacing:.02em;background:linear-gradient(180deg,#fff 30%,#ff9ccb 66%,#ff3e9a);-webkit-background-clip:text;background-clip:text;color:transparent}
.pm-now{text-align:right;font-size:.92em;line-height:1.5}.pm-now b{font:400 1.7em/1.1 Anton,Impact,sans-serif;color:#c9ffd6;letter-spacing:.02em}
.hud-tabs{display:flex;flex-wrap:wrap;gap:.2em 1.7em;margin:0 0 1.3em;border-bottom:1px solid rgba(255,255,255,.18)}
.hud-tabs button{font:800 1em Inter,sans-serif;letter-spacing:.02em;padding:.7em .1em .75em;border:0;background:none;color:#e4d9ee;cursor:pointer;min-height:2.9em;position:relative}
.hud-tabs button:hover{color:#fff}.hud-tabs button.on{color:#fff}.hud-tabs button.on:after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:.2em;border-radius:.2em;background:var(--neon)}
.hud-pause :focus-visible,.ttl :focus-visible,.hud-map :focus-visible{outline:.18em solid var(--cyan);outline-offset:.16em;border-radius:.3em}
.hud-pause :focus:not(:focus-visible),.ttl :focus:not(:focus-visible){outline:none}
.hud-panel{flex:1;font-weight:500;line-height:1.6}
.hud-panel h3{font:800 1em Inter,sans-serif;color:var(--gold);margin:1.4em 0 .45em}.hud-panel h3:first-child{margin-top:0}
.hud-panel a{color:#8fdcff}
.pm-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 2.6em;align-items:start}
.pm-g{margin-bottom:1.6em}.pm-g h3{margin:0 0 .3em}
.pm-r{display:grid;grid-template-columns:minmax(0,1fr) 14em;gap:1em;align-items:center;min-height:2.9em;border-bottom:1px solid rgba(255,255,255,.1);font-weight:600}
.pm-r:last-child{border:0}.pm-r .lb small{display:block;font-weight:500;font-size:.82em;line-height:1.3;color:#d5c8e2;padding-bottom:.35em}
.pm-r.sel{background:linear-gradient(90deg,rgba(41,230,255,.14),rgba(41,230,255,.04));box-shadow:-.6em 0 0 rgba(41,230,255,.14),.6em 0 0 rgba(41,230,255,.04)}
.pm-s{display:flex;align-items:center;gap:.7em}.pm-s output{min-width:3.1em;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}
.pm-s input{-webkit-appearance:none;appearance:none;flex:1;min-width:0;height:2.6em;margin:0;background:none;cursor:pointer;touch-action:none}
.pm-s input::-webkit-slider-runnable-track{height:.42em;border-radius:.3em;background:linear-gradient(90deg,#ff3e9a,#ffb35c) 0/var(--f,50%) 100% no-repeat,rgba(255,255,255,.2)}
.pm-s input::-moz-range-track{height:.42em;border-radius:.3em;background:linear-gradient(90deg,#ff3e9a,#ffb35c) 0/var(--f,50%) 100% no-repeat,rgba(255,255,255,.2)}
.pm-s input::-webkit-slider-thumb{-webkit-appearance:none;width:1.35em;height:1.35em;margin-top:-.47em;border-radius:50%;background:#fff;box-shadow:0 .1em .4em rgba(0,0,0,.5)}
.pm-s input::-moz-range-thumb{width:1.35em;height:1.35em;border:0;border-radius:50%;background:#fff}
.pm-o{display:flex;align-items:center;justify-content:space-between;height:2.5em;border-radius:.5em;background:rgba(255,255,255,.1)}
.pm-o button{width:2.5em;height:100%;border:0;background:none;color:#fff;font:800 1em Inter,sans-serif;cursor:pointer;opacity:.8}.pm-o button:hover{opacity:1}
.pm-o span{flex:1;text-align:center;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pm-b{font:700 1em Inter,sans-serif;color:#fff;background:rgba(255,255,255,.12);border:0;border-radius:.5em;padding:.65em 1.1em;min-height:2.6em;cursor:pointer;width:100%}.pm-b:hover{background:rgba(255,255,255,.2)}
.pm-dev{display:flex;gap:.5em;margin:0 0 1em}.pm-dev button{font:700 .95em Inter,sans-serif;color:#fff;border:1px solid rgba(255,255,255,.28);background:none;border-radius:2em;padding:.5em 1.1em;min-height:2.6em;cursor:pointer}.pm-dev button.on{background:#fff;color:#2b0b3a;border-color:#fff}
.pm-keys{columns:2;column-gap:2.6em}.pm-keys section{break-inside:avoid;margin-bottom:1.5em}
.pm-keys div{display:flex;justify-content:space-between;align-items:center;gap:1em;padding:.36em 0;border-bottom:1px solid rgba(255,255,255,.09);line-height:1.35}.pm-keys div:last-child{border:0}
.pm-keys div>span:last-child{flex:none;display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:.1em .3em;max-width:60%}.pm-keys .gk,.pm-foot .gk{margin:0}
.pm-foot{position:fixed;left:0;right:0;bottom:0;padding:.75em max(2em,env(safe-area-inset-right)) max(.75em,env(safe-area-inset-bottom)) max(2em,env(safe-area-inset-left));display:flex;justify-content:center;gap:1.8em;font-size:.92em;background:linear-gradient(0deg,rgba(16,8,30,.96) 40%,rgba(16,8,30,0));pointer-events:none}.pm-foot span{display:flex;align-items:center;gap:.35em}
.touch .pm-foot{display:none}
@media (max-width:820px),(max-aspect-ratio:1/1){.pm-cols{grid-template-columns:minmax(0,1fr)}.pm-keys{columns:1}.hud-tabs{gap:.1em 1.2em}.hud-pause h1{font-size:2.6em}}
@media (max-width:480px){.pm-r{grid-template-columns:minmax(0,1fr) 10em}.pm-now span{display:none}}
@media (max-height:480px){.hud-pause .wrap{padding-top:max(.8em,env(safe-area-inset-top))}.hud-pause h1{font-size:2.1em}.pm-head{margin-bottom:.3em}.pm-now{display:flex;gap:1em;align-items:baseline}.hud-tabs{margin-bottom:.8em}.pm-cols{grid-template-columns:repeat(2,minmax(0,1fr))}.pm-r{grid-template-columns:minmax(0,1fr) 10.5em}}
/* title */
.ttl{position:fixed;inset:0;z-index:28;display:flex;align-items:center;justify-content:center;pointer-events:auto;overflow:auto;background:radial-gradient(ellipse 72% 62% at 50% 46%,rgba(18,6,34,.62),rgba(18,6,34,.2) 72%),linear-gradient(180deg,rgba(18,6,34,.5),rgba(18,6,34,.05) 34%,rgba(18,6,34,.18) 60%,rgba(60,8,52,.72))}
.ttl .box{text-align:center;padding:1.2em 1.5em;margin:auto}
.ttl .logo{font:400 clamp(4em,13.5vw,11em)/.92 Anton,Impact,sans-serif;letter-spacing:.025em;background:linear-gradient(180deg,#fff 0%,#ffe9f4 38%,#ff5fb0 62%,#8a2be2 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 .025em 0 #2b0b3a) drop-shadow(0 0 .16em rgba(255,62,154,.5))}
.ttl .sub{display:flex;align-items:center;justify-content:center;gap:1.1em;font:400 clamp(1em,2vw,1.5em)/1 Anton,Impact,sans-serif;letter-spacing:.5em;margin:.5em 0 1.7em;text-indent:.5em;text-shadow:0 .1em .4em rgba(0,0,0,.8)}
.ttl .sub:before,.ttl .sub:after{content:"";height:.12em;width:min(6em,12vw);border-radius:.1em;background:linear-gradient(90deg,rgba(255,62,154,0),#ff3e9a)}.ttl .sub:after{background:linear-gradient(90deg,#ff3e9a,rgba(255,62,154,0))}
.ttl .chars{display:inline-flex;padding:.25em;border-radius:2em;background:rgba(16,8,30,.62);margin:0 0 1.1em}
.ttl .chars button{font:700 1em Inter,sans-serif;padding:.6em 1.5em;min-height:2.7em;border-radius:2em;border:0;background:none;color:#fff;cursor:pointer}
.ttl .chars button.on{background:#fff;color:#2b0b3a}
.ttl .play{display:block;margin:0 auto;font:800 1.25em Inter,sans-serif;letter-spacing:.06em;padding:.85em 3.1em;min-height:3.1em;border:0;border-radius:3em;background:var(--neon);color:#2b0b1f;cursor:pointer;box-shadow:0 .4em 2em rgba(255,62,154,.42);transition:transform .15s}
.ttl .play:hover{transform:scale(1.03)}
.ttl .lnk{display:flex;justify-content:center;gap:.3em 1.5em;margin-top:1.2em}
.ttl .lnk button{font:700 .98em Inter,sans-serif;color:#fff;background:none;border:0;padding:.55em .3em;min-height:2.7em;cursor:pointer;text-shadow:0 1px 3px rgba(0,0,0,.9)}.ttl .lnk button:hover{text-decoration:underline;text-underline-offset:.3em}
.ttl .hint{font-size:.9em;font-weight:600;margin-top:.5em;opacity:.95;text-shadow:0 1px 3px rgba(0,0,0,.9)}
@media (max-height:480px){.ttl .logo{font-size:min(13vw,24vh)}.ttl .sub{margin:.4em 0 .8em;font-size:1em}.ttl .chars{margin-bottom:.6em}.ttl .play{font-size:1.1em;padding:.6em 2.6em;min-height:2.6em}.ttl .lnk{margin-top:.4em}.ttl .hint{display:none}.ttl .box{padding:.5em 1.5em}}
/* big map */
.hud-map{position:fixed;inset:0;z-index:20;display:none;pointer-events:auto;background:#17496b}
.hud-map canvas{display:block}.hud-map>canvas{width:100%;height:100%;cursor:crosshair;touch-action:none}
.bm-top{position:absolute;left:0;right:0;top:0;padding:max(1em,env(safe-area-inset-top)) max(1.5em,env(safe-area-inset-right)) 2.2em max(1.5em,env(safe-area-inset-left));display:flex;align-items:baseline;gap:1.4em;background:linear-gradient(180deg,rgba(16,11,25,.82),rgba(16,11,25,0));pointer-events:none}
.bm-top b{font:400 1.8em/1 Anton,Impact,sans-serif;letter-spacing:.04em}
.bm-name{position:absolute;left:50%;top:max(3.6em,env(safe-area-inset-top));transform:translateX(-50%);padding:.45em 1.1em;border-radius:2em;background:rgba(16,11,25,.9);font-weight:700;opacity:0;transition:opacity .15s;pointer-events:none;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis}
.bm-cross{display:none;position:absolute;left:50%;top:50%;width:2em;height:2em;margin:-1em;border-radius:50%;box-shadow:0 0 0 .14em #fff,0 0 0 .3em rgba(16,11,25,.8);pointer-events:none}.hud-map.aim .bm-cross{display:block}
.bm-side{display:none;position:absolute;right:max(1.2em,env(safe-area-inset-right));top:max(4em,env(safe-area-inset-top));bottom:6.4em;overflow:auto;width:17.5em;padding:.9em 1em;border-radius:.8em;background:rgba(16,11,25,.86);touch-action:pan-y;scrollbar-width:thin;height:max-content;max-height:calc(100% - 10.5em)}.bm-side.on{display:block}
.bm-side h4{margin:0 0 .5em;font:800 .95em Inter,sans-serif;color:var(--gold)}.bm-side p{margin:.6em 0 0;font-size:.78em;opacity:.7}.bm-leg div{display:flex;align-items:center;gap:.5em;font-size:.9em;padding:.1em .1em .1em .2em;margin:0 -.2em;border-radius:.45em;cursor:pointer}.bm-leg div:hover{background:rgba(255,255,255,.12)}.bm-leg canvas{width:28px;height:28px;flex:none}.bm-leg span{flex:1}.bm-leg em{font-style:normal;font-weight:800;opacity:.75;font-size:.92em}.bm-leg button{background:none;border:0;color:#fff;padding:.35em;min-width:2.3em;min-height:2.1em;cursor:pointer;opacity:.85}.bm-leg button svg{width:1.35em;height:1.35em;display:block;margin:auto}.bm-leg .off span,.bm-leg .off canvas,.bm-leg .off em{opacity:.35}.bm-leg .off button{opacity:.35;color:#ff8a8a}.bm-leg .none{opacity:.45}.bm-here{font-weight:700;color:var(--gold)}
.bm-btns{position:absolute;right:max(1.2em,env(safe-area-inset-right));bottom:max(1.2em,env(safe-area-inset-bottom));display:flex;gap:.5em}
.bm-btns button{min-width:3em;height:3em;padding:0 1em;border:1px solid rgba(255,255,255,.22);border-radius:.7em;background:rgba(16,11,25,.88);color:#fff;font:800 .95em Inter,sans-serif;cursor:pointer}.bm-btns button:hover{background:rgba(60,46,84,.95)}
`;
