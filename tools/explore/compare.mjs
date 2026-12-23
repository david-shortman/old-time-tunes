/** Line up what was played with what was heard. Fewest differences wins. */
export function compare(played, heard) {
  const n = played.length,
    m = heard.length;
  const d = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j))
  );
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      d[i][j] = Math.min(
        d[i - 1][j - 1] + (played[i - 1] !== heard[j - 1]),
        d[i - 1][j] + 1,
        d[i][j - 1] + 1
      );
  const bad = new Set(); // which played notes a learner would trip on
  let wrong = 0,
    missed = 0,
    extra = 0,
    octave = 0,
    before = 0;
  let i = n,
    j = m;
  while (i || j) {
    if (
      i &&
      j &&
      d[i][j] === d[i - 1][j - 1] + (played[i - 1] !== heard[j - 1])
    ) {
      if (played[i - 1] !== heard[j - 1]) {
        wrong++;
        bad.add(i - 1);
        if ((played[i - 1] - heard[j - 1]) % 12 === 0) octave++;
      }
      i--;
      j--;
    } else if (j && d[i][j] === d[i][j - 1] + 1) {
      extra++;
      if (!i) before++;
      else bad.add(Math.min(i, n - 1));
      j--;
    } else {
      missed++;
      bad.add(i - 1);
      i--;
    }
  }
  let runs = 0,
    clean = 0;
  for (let a = 0; a < n; a += 8) {
    runs++;
    let ok = true;
    for (let k = a; k < Math.min(n, a + 8); k++) ok &&= !bad.has(k);
    clean += ok;
  }
  return {
    notes: n,
    heard: m,
    wrong,
    octave,
    missed,
    extra,
    before,
    runs,
    clean,
  };
}
