/*sprint: on-foot sprint feel (ground snag fix, wall stumble, touch sprint lock)*/
function hwCS() {
  try {
    let v = +globalThis.HWX.g.settings.camShake;
    return v === 0 || v === 2 ? v : 1;
  } catch (e) {
    return 1;
  }
}

export { hwCS };
