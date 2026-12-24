// One broken number (not-a-number, infinity) handed to a sound parameter makes the browser throw, and everything after it in that frame
// would be skipped. Such values are ignored here instead; the first one is reported once so that the real cause can be found.
if (typeof AudioParam !== 'undefined') {
  let told = false;
  for (const name of ['setValueAtTime', 'setTargetAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) {
    const real = AudioParam.prototype[name];
    AudioParam.prototype[name] = function (value, ...rest) {
      if (Number.isFinite(value) && Number.isFinite(rest[0])) return real.call(this, value, ...rest);
      if (!told) { told = true; console.warn('[sound] ignored a broken value', new Error(name).stack); }
      return this;
    };
  }
}
