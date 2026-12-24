// Math.hypot is slow in V8 for 2-3 arguments and this game calls it thousands of times a frame.
const native = Math.hypot;
if (native && !native.fast) {
  const fast = function (a, b, c) {
    const n = arguments.length;
    return n === 2 ? Math.sqrt(a * a + b * b) : n === 3 ? Math.sqrt(a * a + b * b + c * c) : native.apply(Math, arguments);
  };
  fast.fast = true;
  fast.hw = 1;
  Math.hypot = fast;
}
