/**
 * Minimal pure-JS QR Code SVG generator (Byte mode, ECC Level L, Versions 1..6)
 * Produces genuinely scannable QR codes for Wi-Fi credentials offline.
 */
(function (global) {
  'use strict';

  // GF(256) log/exp tables for primitive poly 0x11d
  const EXP = new Array(512);
  const LOG = new Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    const gen = rsGenerator(ecCount);
    const res = new Array(data.length + ecCount).fill(0);
    for (let i = 0; i < data.length; i++) res[i] = data[i];
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version table for ECC Level L (single block versions 1..5, 2 blocks v6)
  // [version, size, totalDataBytes, ecBytesPerBlock, numBlocks, alignCenters]
  const VERSIONS = [
    [1, 21, 19, 7, 1, []],
    [2, 25, 34, 10, 1, [6, 18]],
    [3, 29, 55, 15, 1, [6, 22]],
    [4, 33, 80, 20, 1, [6, 26]],
    [5, 37, 108, 26, 1, [6, 30]],
    [6, 41, 136, 18, 2, [6, 34]]
  ];

  // Precomputed BCH format info strings for ECC L (01) and masks 0..7
  const FORMAT_L = [
    0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976
  ];

  function toUtf8Bytes(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c < 0xd800 || c >= 0xe000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function makeCodewords(bytes, spec) {
    const totalData = spec[2];
    const ecPerBlock = spec[3];
    const numBlocks = spec[4];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8); // char count (8 bits for v1..9)
    for (const b of bytes) pushBits(b, 8);
    const maxBits = totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      data.push(v);
    }
    let padToggle = 0;
    while (data.length < totalData) {
      data.push(padToggle ? 0x11 : 0xec);
      padToggle ^= 1;
    }

    const blockSize = Math.floor(totalData / numBlocks);
    const dataBlocks = [];
    const ecBlocks = [];
    for (let b = 0; b < numBlocks; b++) {
      const slice = data.slice(b * blockSize, (b + 1) * blockSize);
      dataBlocks.push(slice);
      ecBlocks.push(rsEncode(slice, ecPerBlock));
    }

    const finalBytes = [];
    for (let i = 0; i < blockSize; i++) {
      for (let b = 0; b < numBlocks; b++) finalBytes.push(dataBlocks[b][i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < numBlocks; b++) finalBytes.push(ecBlocks[b][i]);
    }
    return finalBytes;
  }

  function createMatrix(size, align) {
    const m = Array.from({ length: size }, () => new Array(size).fill(null));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

    const set = (r, c, v) => {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        m[r][c] = v ? 1 : 0;
        isFunc[r][c] = true;
      }
    };

    const drawFinder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
          const border = inOuter && (r === 0 || r === 6 || c === 0 || c === 6);
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          set(r0 + r, c0 + c, border || center ? 1 : 0);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      if (!isFunc[6][i]) set(6, i, i % 2 === 0 ? 1 : 0);
      if (!isFunc[i][6]) set(i, 6, i % 2 === 0 ? 1 : 0);
    }

    // Alignment patterns
    for (const r of align) {
      for (const c of align) {
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.max(Math.abs(dr), Math.abs(dc)) === 2 || (dr === 0 && dc === 0);
            set(r + dr, c + dc, on ? 1 : 0);
          }
        }
      }
    }

    // Reserve format areas + dark module
    for (let i = 0; i < 9; i++) {
      if (!isFunc[8][i]) set(8, i, 0);
      if (!isFunc[i][8]) set(i, 8, 0);
    }
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) set(8, size - 1 - i, 0);
      if (!isFunc[size - 1 - i][8]) set(size - 1 - i, 8, 0);
    }
    set(size - 8, 8, 1);

    return { m, isFunc };
  }

  function applyFormat(m, size, mask) {
    const bits = FORMAT_L[mask];
    const bit = (i) => (bits >>> i) & 1;
    // Around top-left
    const coordsA = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) m[coordsA[i][0]][coordsA[i][1]] = bit(14 - i);

    // Split top-right & bottom-left
    for (let i = 0; i < 7; i++) m[size - 1 - i][8] = bit(14 - i);
    for (let i = 0; i < 8; i++) m[8][size - 8 + i] = bit(7 - i);
  }

  function generateMatrix(text) {
    const bytes = toUtf8Bytes(text);
    const spec = VERSIONS.find((v) => bytes.length <= v[2] - 2);
    if (!spec) return null;
    const size = spec[1];
    const codewords = makeCodewords(bytes, spec);
    const bits = [];
    for (const cw of codewords) {
      for (let i = 7; i >= 0; i--) bits.push((cw >>> i) & 1);
    }

    const { m, isFunc } = createMatrix(size, spec[5]);
    // Zigzag placement
    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let i = 0; i < size; i++) {
        const r = upward ? size - 1 - i : i;
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (!isFunc[r][c]) {
            m[r][c] = bitIdx < bits.length ? bits[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }

    // Apply mask 0 (r+c)%2==0 or best simple penalty among 0,2,4
    let best = null;
    let bestScore = Infinity;
    const masks = [
      (r, c) => (r + c) % 2 === 0,
      (r, c) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0
    ];
    for (let k = 0; k < masks.length; k++) {
      const fn = masks[k];
      const copy = m.map((row) => row.slice());
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && fn(r, c)) copy[r][c] ^= 1;
        }
      }
      applyFormat(copy, size, k);
      let score = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (copy[r][c] === copy[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (copy[r][c] === copy[r - 1][c]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      if (score < bestScore) {
        bestScore = score;
        best = copy;
      }
    }
    return best;
  }

  function toSvg(text, pxSize) {
    const matrix = generateMatrix(text);
    const sz = pxSize || 176;
    if (!matrix) {
      return '<div style="padding:16px;color:#0f172a;font-size:12px;">النص طويل جداً للرمز</div>';
    }
    const n = matrix.length;
    const quiet = 3;
    const total = n + quiet * 2;
    let rects = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1"/>`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${sz}" height="${sz}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#070d19">${rects}</g></svg>`;
  }

  global.SimpleQR = { generateMatrix, toSvg };
})(window);
