// Zero-copy columnar store for data/catalog.bin (CPN3: all 28.7k formations, lossless, zero lazy load).
import { initRules, careerForTitle, reqLangInfo, languageForParts, buildDocByAgency, selectionForPair } from './analysis.js?v=8';

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const BAL_NAMES = ['tight', 'medium', 'wide'];
const CAREER_CODE = { implementer: 0, skilled: 1, middle: 2, principal: 3 };
const LANG_CODE = { none: 0, optional: 1, post: 2, admin: 3 };
const SEL_CODE = { unknown: 0, cat: 1, extra: 2 };
const COLLATOR = new Intl.Collator('id');
const EMPTY_I32 = new Int32Array(0);

async function inflateRaw(bytes) {
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}

export async function loadCatalogBin(url = 'data/catalog.bin?v=8') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} · ${url}`);
  return decodeCatalogBin(await res.arrayBuffer());
}

export async function decodeCatalogBin(buf) {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < 12) throw new Error('Format catalog.bin tidak dikenal');
  const head = new DataView(buf);
  if (head.getUint32(0, false) !== 0x43504E33) throw new Error('Format catalog.bin tidak dikenal');
  const N = head.getUint32(4, true);
  const compLen = head.getUint32(8, true);
  const uuidMainLen = N * 14, uuidExtraLen = (N * 10 + 7) >>> 3;
  if (12 + uuidMainLen + uuidExtraLen + compLen > buf.byteLength) throw new Error('Data catalog.bin terpotong');
  const uuidMain = new Uint8Array(buf, 12, uuidMainLen);
  const uuidExtra = new Uint8Array(buf, 12 + uuidMainLen, uuidExtraLen);
  const bodyBuf = await inflateRaw(new Uint8Array(buf, 12 + uuidMainLen + uuidExtraLen, compLen));
  if (bodyBuf.byteLength < 64) throw new Error('Header catalog.bin rusak');

  const h = new Uint32Array(bodyBuf, 0, 16);
  const [, nPL, nFlat, nSal, nUsia, nMask, nReg, nLok, lokOff, lokLen, pendOff, pendLenB, jdOff, jdLenB, metaOff, metaLen] = h;
  let off = 64;
  const take = (Ctor, len) => {
    const arr = new Ctor(bodyBuf, off, len);
    off = (off + arr.byteLength + 3) & ~3;
    return arr;
  };
  const takeSplitU16 = (len, delta = false) => {
    const lo = new Uint8Array(bodyBuf, off, len), hi = new Uint8Array(bodyBuf, off + len, len);
    off = (off + len * 2 + 3) & ~3;
    const out = new Uint16Array(len);
    if (delta) {
      let acc = 0;
      for (let i = 0; i < len; i++) out[i] = (acc = (acc + (lo[i] | (hi[i] << 8))) & 0xFFFF);
    } else {
      for (let i = 0; i < len; i++) out[i] = lo[i] | (hi[i] << 8);
    }
    return out;
  };

  const salMin = take(Int32Array, nSal), salMax = take(Int32Array, nSal);
  const maskLo = take(Uint32Array, nMask);
  const plFlat = take(Uint16Array, nFlat);
  const jab = take(Uint16Array, N), reg = take(Uint16Array, N), jobdesc = take(Uint16Array, N);
  const salIdx = take(Uint16Array, N), reqList = take(Uint16Array, N);
  const pendLen = takeSplitU16(nPL);
  const jumlah = takeSplitU16(N), pendList = takeSplitU16(N), lokasi = takeSplitU16(N, true);
  const inst = take(Uint8Array, N), jenis = take(Uint8Array, N), usiaIdx = take(Uint8Array, N), flags = take(Uint8Array, N);
  const usiaMin = take(Uint8Array, nUsia), usiaMax = take(Uint8Array, nUsia);
  const maskHi = take(Uint8Array, nMask), maskIsl = take(Uint8Array, nMask);
  const lokPref = take(Uint8Array, nLok), lokMask = take(Uint8Array, nLok), regMask = take(Uint8Array, nReg);

  const dec = new TextDecoder();
  const splitOff = raw => {
    const arr = raw.split('\x00'), offsets = new Int32Array(arr.length + 1);
    for (let i = 0, pos = 0; i < arr.length; i++) { offsets[i] = pos; pos += arr[i].length + 1; }
    offsets[arr.length] = raw.length + 1;
    return [arr, offsets];
  };
  const lokSufRaw = dec.decode(new Uint8Array(bodyBuf, lokOff, lokLen));
  const [lokArr, lokOffsets] = splitOff(lokSufRaw);
  for (let i = 1; i < nLok; i++) if (lokPref[i]) lokArr[i] = lokArr[i - 1].slice(0, lokPref[i]) + lokArr[i];
  const pendRaw = dec.decode(new Uint8Array(bodyBuf, pendOff, pendLenB));
  const jdRaw = dec.decode(new Uint8Array(bodyBuf, jdOff, jdLenB));
  const meta = JSON.parse(dec.decode(new Uint8Array(bodyBuf, metaOff, metaLen)));
  meta.lokasi = lokArr;
  let pendOffsets, jdOffsets;
  [meta.pendidikan, pendOffsets] = splitOff(pendRaw);
  [meta.jobdescs, jdOffsets] = splitOff(jdRaw);
  meta.req_lists = meta.req_lists.map(ids => ids.map(k => meta.req_items[k]));
  delete meta.req_items;
  initRules(meta.jf_data, meta.skb_rules);

  // Flat-table enrichment (zero Map.get inside the 28.7k row loop!)
  const nJab = meta.jabatan.length, nInst = meta.instansi.length, nReq = meta.req_lists.length;
  const careerByJab = meta.jabatan.map(careerForTitle);
  const careerCodeByJab = Uint8Array.from(careerByJab, c => CAREER_CODE[c.type] ?? 0);
  const docByAgency = buildDocByAgency(meta.referensi.docs);
  const reqInfos = meta.req_lists.map(reqLangInfo);
  const maIdx = meta.instansi.indexOf('Mahkamah Agung RI');
  const binIdx = meta.instansi.indexOf('Badan Intelijen Negara');
  const lokBinLn = new Uint8Array(nLok);
  if (binIdx >= 0) for (let i = 0; i < nLok; i++) if (/intelijen luar negeri/i.test(lokArr[i])) lokBinLn[i] = 1;
  const jabMaSys = new Uint8Array(nJab);
  if (maIdx >= 0) for (let i = 0; i < nJab; i++) if (/penata kelola sistem/i.test(meta.jabatan[i])) jabMaSys[i] = 1;

  const selObjList = [], selPair = new Int16Array(nInst * nJab).fill(-1);
  const selObjIdx = new Uint16Array(N), selCode = new Uint8Array(N);
  const langObjList = [], langTbl = new Int16Array(nReq * 4).fill(-1);
  const langObjIdx = new Uint8Array(N), langCode = new Uint8Array(N), balCode = new Uint8Array(N);

  const provMap = new Map(), kotaMap = new Map(), provNames = [], kotaNames = [];
  const regProv = new Int16Array(nReg).fill(-1), regKota = new Int16Array(nReg).fill(-1);
  for (let i = 0; i < nReg; i++) {
    const r = meta.regions[i];
    if (r?.provinsi) {
      let pi = provMap.get(r.provinsi);
      if (pi === undefined) { provMap.set(r.provinsi, pi = provNames.length); provNames.push(r.provinsi); }
      regProv[i] = pi;
    }
    if (r?.kab_kota) {
      let ki = kotaMap.get(r.kab_kota);
      if (ki === undefined) { kotaMap.set(r.kab_kota, ki = kotaNames.length); kotaNames.push(r.kab_kota); }
      regKota[i] = ki;
    }
  }

  const provId = new Int16Array(N), kotaId = new Int16Array(N);
  const ilkomArr = [], ilkomRegions = new Uint8Array(nReg);
  const instStart = new Int32Array(nInst).fill(-1), instEnd = new Int32Array(nInst);
  let maxJumlah = 0, instContig = true, prevInst = -1;
  for (let i = 0; i < N; i++) {
    const ii = inst[i], ji = jab[i], pk = ii * nJab + ji;
    if (ii !== prevInst) {
      if (instStart[ii] !== -1) instContig = false;
      else instStart[ii] = i;
      prevInst = ii;
    }
    instEnd[ii] = i + 1;
    let si = selPair[pk];
    if (si < 0) {
      selPair[pk] = si = selObjList.length;
      selObjList.push(selectionForPair(meta.instansi[ii], meta.jabatan[ji], docByAgency));
    }
    selObjIdx[i] = si;
    selCode[i] = SEL_CODE[selObjList[si].type];

    const ri = reqList[i];
    const lk = (ri << 2) | (ii === maIdx && jabMaSys[ji] ? 1 : 0) | (ii === binIdx && lokBinLn[lokasi[i]] ? 2 : 0);
    let li = langTbl[lk];
    if (li < 0) {
      langTbl[lk] = li = langObjList.length;
      langObjList.push(languageForParts(reqInfos[ri], meta.instansi[ii], meta.jabatan[ji], lokArr[lokasi[i]]));
    }
    langObjIdx[i] = li;
    langCode[i] = LANG_CODE[langObjList[li].type];

    const jml = jumlah[i], plen = pendLen[pendList[i]];
    if (jml > maxJumlah) maxJumlah = jml;
    balCode[i] = jml >= plen ? 2 : jml * 2 >= plen ? 1 : 0;

    const rgi = reg[i];
    provId[i] = rgi === 0xFFFF ? -1 : regProv[rgi];
    kotaId[i] = rgi === 0xFFFF ? -1 : regKota[rgi];
    if (flags[i] & 4) { ilkomArr.push(i); if (rgi !== 0xFFFF) ilkomRegions[rgi] = 1; }
  }
  const ilkomIndices = Int32Array.from(ilkomArr);

  // Prefix-sum plOff & lazy CSR inverted index prodiId -> pendListIds (built on first prodi/search use)
  const plOff = new Uint32Array(nPL + 1);
  let maxPend = 0;
  for (let pl = 0; pl < nPL; pl++) {
    const ln = pendLen[pl];
    if (ln > maxPend) maxPend = ln;
    plOff[pl + 1] = plOff[pl] + ln;
  }
  const nProdi = meta.pendidikan.length;
  let _prodiOff = null, _prodiLists = null;
  function ensureProdiIndex() {
    if (_prodiOff) return;
    const prodiCounts = new Uint32Array(nProdi);
    for (let k = 0; k < nFlat; k++) prodiCounts[plFlat[k]]++;
    _prodiOff = new Uint32Array(nProdi + 1);
    for (let p = 0; p < nProdi; p++) _prodiOff[p + 1] = _prodiOff[p] + prodiCounts[p];
    _prodiLists = new Uint16Array(nFlat);
    const prodiCur = new Uint32Array(_prodiOff.subarray(0, nProdi));
    for (let pl = 0; pl < nPL; pl++) {
      for (let k = plOff[pl], end = plOff[pl + 1]; k < end; k++) _prodiLists[prodiCur[plFlat[k]]++] = pl;
    }
  }

  let prodiMap = null;
  const getProdiId = s => (prodiMap ??= new Map(meta.pendidikan.map((v, i) => [v, i]))).get(s);
  const instMap = new Map(meta.instansi.map((s, i) => [s, i]));
  const jenisMap = new Map(meta.jenis.map((s, i) => [s, i]));

  // O(N) stable counting sort orders (cached per scope & sort key)
  function countingOrder(src, maxKey, keyFn, desc = false) {
    const counts = new Uint32Array(maxKey + 1);
    for (let i = 0; i < src.length; i++) counts[keyFn(src[i])]++;
    let acc = 0;
    if (desc) for (let k = maxKey; k >= 0; k--) { const c = counts[k]; counts[k] = acc; acc += c; }
    else for (let k = 0; k <= maxKey; k++) { const c = counts[k]; counts[k] = acc; acc += c; }
    const out = new Int32Array(src.length);
    for (let i = 0; i < src.length; i++) out[counts[keyFn(src[i])]++] = src[i];
    return out;
  }

  const allSeq = new Int32Array(N);
  for (let i = 0; i < N; i++) allSeq[i] = i;
  const orderCache = { ilkom: {}, semua: {} };
  let titleRank = null, salRank = null, salMaxRank = 0;
  function getOrder(scope, sortKey) {
    const cache = orderCache[scope];
    if (cache[sortKey]) return cache[sortKey];
    const src = scope === 'ilkom' ? ilkomIndices : allSeq;
    let ord;
    if (sortKey === 'quota') ord = countingOrder(src, maxJumlah, i => jumlah[i], true);
    else if (sortKey === 'salary') {
      if (!salRank) {
        const salVals = [...new Set(Array.from(salMin, v => (v > 0 ? v : 0)))].sort((a, b) => a - b);
        const salValRank = new Map(salVals.map((v, i) => [v, i]));
        salRank = Uint16Array.from(salMin, v => salValRank.get(v > 0 ? v : 0));
        salMaxRank = salVals.length - 1;
      }
      ord = countingOrder(src, salMaxRank, i => salRank[salIdx[i]], true);
    } else if (sortKey === 'degrees') ord = countingOrder(src, maxPend, i => pendLen[pendList[i]], false);
    else if (sortKey === 'title') {
      if (!titleRank) {
        const jabOrder = Array.from({ length: nJab }, (_, i) => i).sort((a, b) => COLLATOR.compare(meta.jabatan[a], meta.jabatan[b]));
        titleRank = new Uint16Array(nJab);
        for (let r = 0, prev = -1; r < nJab; r++) {
          const id = jabOrder[r];
          titleRank[id] = r > 0 && COLLATOR.compare(meta.jabatan[jabOrder[r - 1]], meta.jabatan[id]) === 0 ? prev : (prev = r);
        }
      }
      ord = countingOrder(src, nJab - 1, i => titleRank[jab[i]], false);
    } else {
      const ratio = new Float64Array(N);
      for (let i = 0; i < src.length; i++) { const idx = src[i]; ratio[idx] = jumlah[idx] / pendLen[pendList[idx]]; }
      ord = Int32Array.from(src).sort((a, b) => ratio[b] - ratio[a] || a - b);
    }
    return (cache[sortKey] = ord);
  }

  function uuidAt(i) {
    const o = i * 14, bit = (i & 3) * 10, bo = (i >>> 2) * 5 + (bit >>> 3), sh = bit & 7;
    const v = ((uuidExtra[bo] | (uuidExtra[bo + 1] << 8) | ((uuidExtra[bo + 2] || 0) << 16)) >>> sh) & 0x3FF;
    return `${HEX[uuidMain[o]]}${HEX[uuidMain[o + 1]]}${HEX[uuidMain[o + 2]]}${HEX[uuidMain[o + 3]]}-${HEX[uuidMain[o + 4]]}${HEX[uuidMain[o + 5]]}-${HEX[0x40 | (v & 0xF)]}${HEX[uuidMain[o + 6]]}-${HEX[0x80 | (v >>> 4)]}${HEX[uuidMain[o + 7]]}-${HEX[uuidMain[o + 8]]}${HEX[uuidMain[o + 9]]}${HEX[uuidMain[o + 10]]}${HEX[uuidMain[o + 11]]}${HEX[uuidMain[o + 12]]}${HEX[uuidMain[o + 13]]}`;
  }

  function findIndicesByUuids(list) {
    const targets = new Map();
    for (const s of list || []) {
      const clean = String(s || '').toLowerCase();
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clean)) {
        const b0 = parseInt(clean.slice(0, 2), 16), b13 = parseInt(clean.slice(34, 36), 16);
        targets.set(clean, (b0 << 8) | b13);
      }
    }
    const out = [];
    if (!targets.size) return out;
    const keys = [...targets];
    for (let i = 0; i < N && out.length < keys.length; i++) {
      const sig = (uuidMain[i * 14] << 8) | uuidMain[i * 14 + 13];
      for (let t = 0; t < keys.length; t++) {
        if (keys[t] && keys[t][1] === sig && uuidAt(i) === keys[t][0]) { out.push(i); keys[t] = null; break; }
      }
    }
    return out;
  }

  const prodiGen = new Uint32Array(nPL), provMask = new Uint8Array(provNames.length), outBuf = new Int32Array(N);
  const pendListCache = new Array(nPL), recordCache = new Map();
  let curProdiGen = 0, lastProdiId = -2;

  function getPendList(pl) {
    let arr = pendListCache[pl];
    if (!arr) {
      const s = plOff[pl], e = plOff[pl + 1];
      arr = new Array(e - s);
      for (let k = s; k < e; k++) arr[k - s] = meta.pendidikan[plFlat[k]];
      pendListCache[pl] = arr;
    }
    return arr;
  }

  function getRecord(i) {
    let rec = recordCache.get(i);
    if (rec) return rec;
    const si = salIdx[i], ui = usiaIdx[i], rgi = reg[i], jdi = jobdesc[i], fl = flags[i];
    rec = {
      idx: i, id: uuidAt(i), jabatan_kode: meta.jabatan_kode[jab[i]], nama_jabatan: meta.jabatan[jab[i]],
      instansi: meta.instansi[inst[i]], jenis_formasi: meta.jenis[jenis[i]], jumlah: jumlah[i],
      pendidikan_list: getPendList(pendList[i]), lokasi_raw: lokArr[lokasi[i]],
      region: rgi === 0xFFFF ? null : meta.regions[rgi],
      penghasilan_min: salMin[si] < 0 ? null : salMin[si], penghasilan_max: salMax[si] < 0 ? null : salMax[si],
      usia_min: usiaMin[ui] || null, usia_max: usiaMax[ui] || null,
      is_butuh_str: Boolean(fl & 1), is_disabilitas: Boolean(fl & 2),
      jobdesc: jdi === 0xFFFF ? null : meta.jobdescs[jdi], persyaratan: meta.req_lists[reqList[i]],
      balance: BAL_NAMES[balCode[i]], career: careerByJab[jab[i]],
      language: langObjList[langObjIdx[i]], selection: selObjList[selObjIdx[i]],
    };
    if (recordCache.size > 2048) recordCache.clear();
    recordCache.set(i, rec);
    return rec;
  }

  function runFilter(raw, scope, sortKey, extraPass, collect, onMatch = null) {
    const prodiId = raw.prodi && scope === 'semua' ? (getProdiId(raw.prodi) ?? -2) : -1;
    const jalurId = raw.jalur ? (jenisMap.get(raw.jalur) ?? -2) : -1;
    const instId = raw.instansi ? (instMap.get(raw.instansi) ?? -2) : -1;
    const kotaIdVal = raw.kota ? (kotaMap.get(raw.kota) ?? -2) : -1;
    const bahasaReq = raw.bahasa ? (LANG_CODE[raw.bahasa] ?? -2) : -1;
    const skbReq = raw.skb ? (SEL_CODE[raw.skb] ?? -2) : -1;
    const karierMode = !raw.karier ? 0 : raw.karier === 'functional' ? 1 : 2;
    const karierReq = karierMode === 2 ? (CAREER_CODE[raw.karier] ?? -2) : -1;
    if ((prodiId | jalurId | instId | kotaIdVal | bahasaReq | skbReq | karierReq) === -2 ||
        prodiId === -2 || jalurId === -2 || instId === -2 || kotaIdVal === -2 || bahasaReq === -2 || skbReq === -2 || karierReq === -2) {
      return { indices: EMPTY_I32, count: 0, seats: 0 };
    }
    const provs = Array.isArray(raw.provinsi) ? raw.provinsi.filter(Boolean) : (raw.provinsi ? [String(raw.provinsi)] : []);
    let hasProv = false;
    if (provs.length) {
      provMask.fill(0);
      let any = false;
      for (let k = 0; k < provs.length; k++) { const pid = provMap.get(provs[k]); if (pid !== undefined) { provMask[pid] = 1; any = true; } }
      if (!any) return { indices: EMPTY_I32, count: 0, seats: 0 };
      hasProv = true;
    }
    if (prodiId >= 0 && prodiId !== lastProdiId) {
      ensureProdiIndex();
      lastProdiId = prodiId;
      if (++curProdiGen === 0xFFFFFFFF) { prodiGen.fill(0); curProdiGen = 1; }
      for (let k = _prodiOff[prodiId], end = _prodiOff[prodiId + 1]; k < end; k++) prodiGen[_prodiLists[k]] = curProdiGen;
    }
    const pGen = curProdiGen;
    const kuotaOne = raw.kuota === 'one', kuotaMin = kuotaOne ? 0 : +raw.kuota || 0;
    const gajiMin = +raw.gaji || 0, gajiMax = +raw.gajiMaks || 0, usia = +raw.usia || 0;
    const balReq = raw.balance ? BAL_NAMES.indexOf(raw.balance) : -1;
    const underTen = Boolean(raw.underTenDegrees), jurusanMax = +raw.jurusan || 0;
    const nonLang = Boolean(raw.nonLang), catOnly = Boolean(raw.catOnly), longOnly = Boolean(raw.long);

    let src = collect ? getOrder(scope, sortKey) : (scope === 'ilkom' ? ilkomIndices : allSeq);
    let kStart = 0, kEnd = src.length;
    if (!collect && scope === 'semua' && instId >= 0 && instContig && instStart[instId] >= 0) {
      kStart = instStart[instId]; kEnd = instEnd[instId];
    }
    const hasAdv = hasProv || kotaIdVal >= 0 || kuotaOne || kuotaMin || gajiMin || gajiMax || usia || balReq >= 0 || underTen || jurusanMax || bahasaReq >= 0 || nonLang || skbReq >= 0 || catOnly || longOnly || karierMode;
    let n = 0, seats = 0;
    if (!hasAdv) {
      for (let k = kStart; k < kEnd; k++) {
        const i = src[k];
        if (prodiId >= 0 && prodiGen[pendList[i]] !== pGen) continue;
        if (jalurId >= 0 && jenis[i] !== jalurId) continue;
        if (instId >= 0 && inst[i] !== instId) continue;
        if (extraPass && !extraPass(i)) continue;
        if (collect) { outBuf[n] = i; seats += jumlah[i]; } else if (onMatch) onMatch(i);
        n++;
      }
    } else {
      for (let k = kStart; k < kEnd; k++) {
        const i = src[k];
        if (prodiId >= 0 && prodiGen[pendList[i]] !== pGen) continue;
        if (jalurId >= 0 && jenis[i] !== jalurId) continue;
        if (instId >= 0 && inst[i] !== instId) continue;
        if (hasProv) { const pid = provId[i]; if (pid < 0 || !provMask[pid]) continue; }
        if (kotaIdVal >= 0 && kotaId[i] !== kotaIdVal) continue;
        if (kuotaOne && jumlah[i] !== 1) continue;
        if (kuotaMin && jumlah[i] < kuotaMin) continue;
        if (gajiMin && !(salMin[salIdx[i]] >= gajiMin)) continue;
        if (gajiMax) { const gm = salMax[salIdx[i]]; if (!(gm > 0 && gm <= gajiMax)) continue; }
        if (usia) { const ui = usiaIdx[i]; if (!(usiaMin[ui] <= usia && usiaMax[ui] >= usia)) continue; }
        if (balReq >= 0 && balCode[i] !== balReq) continue;
        if (underTen && pendLen[pendList[i]] >= 10) continue;
        if (jurusanMax && pendLen[pendList[i]] > jurusanMax) continue;
        if (bahasaReq >= 0 && langCode[i] !== bahasaReq) continue;
        if (nonLang && langCode[i] !== 0) continue;
        if (skbReq >= 0 && selCode[i] !== skbReq) continue;
        if (catOnly && selCode[i] !== 1) continue;
        if (longOnly || karierMode) {
          const cc = careerCodeByJab[jab[i]];
          if (longOnly && cc !== 3 && cc !== 2) continue;
          if (karierMode === 1 && cc === 0) continue;
          if (karierMode === 2 && cc !== karierReq) continue;
        }
        if (extraPass && !extraPass(i)) continue;
        if (collect) { outBuf[n] = i; seats += jumlah[i]; } else if (onMatch) onMatch(i);
        n++;
      }
    }
    return { indices: collect ? outBuf.slice(0, n) : EMPTY_I32, count: n, seats };
  }

  const filterIndices = (raw, scope, sortKey = 'quota', extraPass = null) => runFilter(raw, scope, sortKey, extraPass, true);
  const countMatches = (raw, scope, extraPass = null) => runFilter(raw, scope, 'quota', extraPass, false).count;
  const forEachMatch = (raw, scope, extraPass, fn) => runFilter(raw, scope, 'quota', extraPass, false, fn).count;

  const scopeValsCache = {};
  function scopeValues(scope) {
    if (scopeValsCache[scope]) return scopeValsCache[scope];
    const src = scope === 'ilkom' ? ilkomIndices : allSeq;
    const iM = new Uint8Array(nInst), jM = new Uint8Array(meta.jenis.length), pM = new Uint8Array(provNames.length);
    for (let k = 0; k < src.length; k++) { const i = src[k]; iM[inst[i]] = 1; jM[jenis[i]] = 1; if (provId[i] >= 0) pM[provId[i]] = 1; }
    const pick = (arr, m) => arr.filter((_, i) => m[i]).sort(COLLATOR.compare);
    return (scopeValsCache[scope] = { jalur: pick(meta.jenis, jM), instansi: pick(meta.instansi, iM), provinsi: pick(provNames, pM) });
  }

  const defaultCitiesCache = {};
  function citiesFor(scope, selectedProvs) {
    if (!selectedProvs.length && defaultCitiesCache[scope]) return defaultCitiesCache[scope];
    const pSet = selectedProvs.length ? new Set(selectedProvs) : null, out = new Set();
    for (let i = 0; i < nReg; i++) {
      if (scope === 'ilkom' && !ilkomRegions[i]) continue;
      const r = meta.regions[i];
      if (r?.kab_kota && (!pSet || pSet.has(r.provinsi))) out.add(r.kab_kota);
    }
    const sorted = [...out].sort(COLLATOR.compare);
    if (!selectedProvs.length) defaultCitiesCache[scope] = sorted;
    return sorted;
  }

  function regionCounts(scope) {
    const src = scope === 'ilkom' ? ilkomIndices : allSeq, map = new Map();
    for (let k = 0; k < src.length; k++) {
      const rgi = reg[src[k]];
      if (rgi === 0xFFFF) continue;
      const { provinsi, provinsi_id } = meta.regions[rgi];
      if (!provinsi) continue;
      const e = map.get(provinsi);
      if (e) e.count++; else map.set(provinsi, { id: provinsi_id, count: 1 });
    }
    return [...map].sort(([a], [b]) => COLLATOR.compare(a, b));
  }

  const umumSeats = new Map(), ilkomAgencies = new Set(), umumIdx = jenisMap.get('UMUM');
  for (let k = 0; k < ilkomIndices.length; k++) {
    const i = ilkomIndices[k], ag = meta.instansi[inst[i]];
    ilkomAgencies.add(ag);
    if (jenis[i] === umumIdx) umumSeats.set(ag, (umumSeats.get(ag) || 0) + jumlah[i]);
  }
  const snapshotMap0 = new Map((meta.snapshots[0]?.agencies || []).map(a => [a.instansi, a]));
  const agencyInfo = new Map(meta.instansi_info.filter(a => a.instansi).map(a => [a.instansi, a]));
  function agencyStats(instansi) {
    const snap = meta.snapshots[0], row = snapshotMap0.get(instansi), seats = meta.agency_capacity?.[instansi];
    return row && seats ? { ...row, seats, ratio: row.submit / seats, label: snap.as_of_label, source: snap.source_url } : null;
  }

  return {
    N, meta, jab, inst, jenis, jumlah, pendList, pendLen,
    get prodiOff() { ensureProdiIndex(); return _prodiOff; },
    get prodiLists() { ensureProdiIndex(); return _prodiLists; },
    lokasi, lokPref, lokSufRaw, lokOffsets, pendRaw, pendOffsets, jdRaw, jdOffsets, reg, jobdesc, salIdx, salMin, salMax, reqList, usiaIdx, usiaMin, usiaMax, flags,
    maskLo, maskHi, maskIsl, lokMask, regMask,
    careerByJab, selObjList, selObjIdx, langObjList, langObjIdx, langCode,
    ilkomIndices, allSeq, umumSeats, ilkomAgencies, agencyInfo,
    uuidAt, findIndicesByUuids, getRecord, filterIndices, countMatches, forEachMatch, scopeValues, citiesFor, regionCounts, agencyStats,
  };
}
