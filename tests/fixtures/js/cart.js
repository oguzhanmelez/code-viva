export function shipping(total) {
  return total >= 500 ? 0 : 40;
}

export function countdown(from) {
  const steps = [];
  let n = from;
  while (n > 0) {
    steps.push(n);
    n -= 1;
    if (steps.length > 1e6) steps.length = 0;
  }
  return steps;
}
