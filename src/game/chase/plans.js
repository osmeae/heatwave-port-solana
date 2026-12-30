// What the commander can think of. A plan is { stars: [least, most], w(ctx) weight (0 = not here), won: what the player reads when he beat it,
//   begin(S, ctx) → true when it stands (S.line = what the radio says), tick(S, dt, D) → 'beat' | 'hit' | 'miss' | 'off' when it is over, S.end(res) tidies up }
// Rules of fair play: nothing appears where he can see it, every plan is called out before it reaches him, and every one has a way out.
// S.W = the road he was on when it began (ahead.js). S.mark = where the small map shows it. Cars of a plan are driven by u.order (sixty times a second).
import { blocks } from './blocks.js';
import { traps } from './traps.js';

export const PLANS = {};
Object.assign(PLANS, blocks, traps);
