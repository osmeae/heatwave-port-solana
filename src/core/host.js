// A page that shows the game may offer more than a plain web server does: an online store for saves, and a Share button of its own. Such a page hands them over as
// `globalThis.hwHost` = { api, share } before the game starts. Everywhere else there is nothing, and the game does without.
const host = () => globalThis.hwHost || {};
export const hostApi = () => host().api || null;
export const shareButton = () => document.createElement(host().share || 'span');
