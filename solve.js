// Diff Speed — a faster drop-in for makefun-diff 1.0.0.
//
// run(input) returns exactly what makefun-diff 1.0.0's diffPatch({ old, new })
// returns: the same patch string, for every input. The semantics reproduced
// here, line for line, are the rule in the house baseline's vendor
// makefun-diff index.js header:
//
//   - A text is cut after every "\n" (the only separator; "\r" is part of its
//     line); a last line with no "\n" is a line too. Two lines are equal only
//     when they are the same code units, newline or its absence included.
//   - The common prefix of lines is kept, then the common suffix of the lines
//     left; between them Myers's greedy search from the first lines, which
//     keeps on each diagonal the path reaching furthest into the old text and,
//     when a deletion and an insertion reach the same point, the deletion's,
//     never moves past either text's end, prunes no edge diagonal, and follows
//     every run of lines equal in both as far as it goes; the first path to
//     reach both ends is the script.
//   - The patch: "makefun-diff/1 old=N new=M hunks=H deleted=D inserted=I",
//     then per hunk "@ os ol ns nl" and one line per line it covers ("=" kept,
//     "-" deleted, "+" inserted); each run of changes lists its deletions
//     before its insertions and shows up to 3 kept lines before and after it,
//     and two runs at most 6 kept lines apart share a hunk. A line that ends
//     its text with no newline is written with one and followed by a line "%".
//     Identical texts are the first line alone.
//
// How it is faster than the reference: the reference walks the search with a
// fresh path object and a fresh linked list of components per diagonal per
// edit distance. This module instead interns every distinct line to a small
// integer id (so line equality is one integer compare), runs the same greedy
// search over Int32Array rows of furthest-x values (one row per edit
// distance, kept for the backtrack), and backtracks arithmetically — no
// object is allocated per search cell. The search visits exactly the same
// cells, applies exactly the same tie-break and the same reachability gates,
// and extends exactly the same snakes, so the edit script it finds is the
// reference's, not merely an equally short one.
//
// Dependency-free, Node standard library only, no network, no clock, no
// randomness: the same input always returns the same string. Nothing is
// cached from one run() call to the next.

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/**
 * Split a text into its lines and their interned ids. Lines carry their
 * "\n" (the last one without, when the text does not end in one); ids intern
 * the line's content, so two lines are the same id exactly when they are the
 * same code units, newline or its absence included. Middle lines (all with
 * "\n") share one map; a bare last line takes its ids from a separate map
 * with a high base, so it can never collide with a middle line of the same
 * content — in either text.
 */
function tokenize(text, ids, bareIds) {
  const parts = text.split('\n');
  const last = parts.length - 1;
  const hasBare = parts[last] !== '';
  const count = last + (hasBare ? 1 : 0);
  const lines = new Array(count);
  const arr = new Int32Array(count);
  for (let i = 0; i < last; i++) {
    lines[i] = parts[i] + '\n';
    let id = ids.get(parts[i]);
    if (id === undefined) {
      id = ids.size;
      ids.set(parts[i], id);
    }
    arr[i] = id;
  }
  if (hasBare) {
    lines[last] = parts[last];
    let id = bareIds.get(parts[last]);
    if (id === undefined) {
      id = 1000000000 + bareIds.size;
      bareIds.set(parts[last], id);
    }
    arr[last] = id;
  }
  return { lines, arr };
}

/**
 * The edit script's runs over the middle region a[offA .. offA+na) into
 * b[offB .. offB+nb), as [{ kind, count }] in order, kinds KEEP/DELETE/INSERT.
 * This is the reference's editRuns, computed with integer rows instead of
 * path objects: one flat Int32Array holds every row (row d starts at offset
 * d*d, since rows 0..d-1 hold d*d cells together; a cell holds x+1, 0 when its
 * diagonal is unreachable at that distance), each cell the furthest x the
 * greedy search reaches on its diagonal after following its snake — the same
 * x the reference's path oldPos+1 holds. The backtrack replays the
 * reference's choice at every step (the deletion when both candidates reach
 * the same point, under the same reachability gates), so the runs are the
 * reference's runs.
 */
function myersRuns(a, b, offA, offB, na, nb) {
  if (na === 0) return nb === 0 ? [] : [{ kind: INSERT, count: nb }];
  if (nb === 0) return [{ kind: DELETE, count: na }];
  const A = a.subarray(offA, offA + na);
  const B = b.subarray(offB, offB + nb);

  let cap = 1 << 24;
  let flat = new Int32Array(cap);
  const ensure = (need) => {
    if (need <= cap) return;
    let ncap = cap;
    while (ncap < need) ncap *= 2;
    const grown = new Int32Array(ncap);
    grown.set(flat);
    flat = grown;
    cap = ncap;
  };

  // d = 0: the snake from (0, 0).
  let x = 0;
  let y = 0;
  while (x < na && y < nb && A[x] === B[y]) {
    x++;
    y++;
  }
  flat[0] = x + 1;
  if (x >= na && y >= nb) return [{ kind: KEEP, count: x }];

  let D = -1;
  let kEnd = 0;
  outer: for (let d = 1; d <= na + nb; d++) {
    ensure((d + 1) * (d + 1));
    const prevBase = (d - 1) * (d - 1);
    const curBase = d * d;
    // k = -d: only the insertion candidate (prev row's first cell).
    {
      const upPlus = flat[prevBase];
      if (upPlus > 0 && upPlus + d - 2 < nb) {
        let xx = upPlus - 1;
        let yy = xx + d;
        while (xx < na && yy < nb && A[xx] === B[yy]) {
          xx++;
          yy++;
        }
        flat[curBase] = xx + 1;
        if (xx >= na && yy >= nb) {
          D = d;
          kEnd = -d;
          break outer;
        }
      }
    }
    // Middle diagonals: both candidates in range, no bounds checks.
    // di/ui walk the previous row two cells at a time beside ci.
    for (let k = -d + 2, ci = 2, di = prevBase, ui = prevBase + 2; k <= d - 2; k += 2, ci += 2, di += 2, ui += 2) {
      const downPlus = flat[di]; // furthest x+1 on k-1 at d-1
      const upPlus = flat[ui]; // furthest x+1 on k+1 at d-1
      // The reference's gates: a deletion must stay inside the old text, an
      // insertion inside the new text (addPath.oldPos - k < newLen).
      const canDel = downPlus > 0 && downPlus - 1 < na;
      const canIns = upPlus > 0 && upPlus - 2 - k < nb;
      if (!canDel && !canIns) continue;
      // The reference's tie-break: the candidate further into the old text,
      // and the deletion when both reach the same point (downX+1 >= upX,
      // i.e. downPlus+1 >= upPlus in the +1 encoding).
      let xx;
      if (canDel && (!canIns || downPlus + 1 >= upPlus)) xx = downPlus;
      else xx = upPlus - 1;
      let yy = xx - k;
      while (xx < na && yy < nb && A[xx] === B[yy]) {
        xx++;
        yy++;
      }
      flat[curBase + ci] = xx + 1;
      if (xx >= na && yy >= nb) {
        D = d;
        kEnd = k;
        break outer;
      }
    }
    // k = d: only the deletion candidate (prev row's last cell).
    {
      const downPlus = flat[prevBase + 2 * d - 2];
      if (downPlus > 0 && downPlus - 1 < na) {
        let xx = downPlus;
        let yy = xx - d;
        while (xx < na && yy < nb && A[xx] === B[yy]) {
          xx++;
          yy++;
        }
        flat[curBase + 2 * d] = xx + 1;
        if (xx >= na && yy >= nb) {
          D = d;
          kEnd = d;
          break outer;
        }
      }
    }
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack from (D, kEnd): at each step the snake just walked is the kept
  // run (its length is the post-snake x minus the post-edit, pre-snake x),
  // then the one edit the reference's choice names at that step.
  const rev = [];
  let k = kEnd;
  x = flat[D * D + kEnd + D] - 1;
  for (let d = D; d >= 1; d--) {
    const prevBase = (d - 1) * (d - 1);
    const ci = k + d;
    const downPlus = ci >= 2 ? flat[prevBase + ci - 2] : 0;
    const upPlus = ci <= 2 * d - 2 ? flat[prevBase + ci] : 0;
    const canDel = downPlus > 0 && downPlus - 1 < na;
    const canIns = upPlus > 0 && upPlus - 2 - k < nb;
    const fromDown = canDel && (!canIns || downPlus + 1 >= upPlus);
    const xPre = fromDown ? downPlus : upPlus - 1;
    const keep = x - xPre;
    if (keep > 0) rev.push({ kind: KEEP, count: keep });
    rev.push({ kind: fromDown ? DELETE : INSERT, count: 1 });
    k = fromDown ? k - 1 : k + 1;
    x = fromDown ? downPlus - 1 : upPlus - 1;
  }
  if (x > 0) rev.push({ kind: KEEP, count: x });
  rev.reverse();
  // Merge adjacent runs of one kind, as the reference's components do.
  const runs = [];
  for (const r of rev) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === r.kind) last.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** make.fun's own patch of input.old into input.new, as makefun-diff 1.0.0 returns it. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  // The line strings themselves, for the patch output, and their ids.
  const ids = new Map();
  const bareIds = new Map();
  const { lines: aLines, arr: a } = tokenize(input.old, ids, bareIds);
  const { lines: bLines, arr: b } = tokenize(input.new, ids, bareIds);
  const n = a.length;
  const m = b.length;
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...myersRuns(a, b, prefix, prefix, n - prefix - suffix, m - prefix - suffix));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * 3 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * 3) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aLines[at]));
  }
  return out.join('');
}
