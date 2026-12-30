// "In a moment", counted in seconds of play: it rests while the game rests. The commander's clock drives it.
const L = [];
export const soon = (t, fn) => { L.push({ t, fn }); };
export function soonTick(dt) { for (let i = L.length - 1; i >= 0; i--) if ((L[i].t -= dt) <= 0) { const q = L.splice(i, 1)[0]; try { q.fn(); } catch (e) { console.error(e); } } }
