// Zero-copy columnar store for data/catalog.bin (all 28.7k formations, lossless, zero lazy load).
import { initRules, careerForTitle, reqLangInfo, languageForParts, buildDocByAgency, selectionForPair } from './analysis.js';

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const BAL_NAMES = ['tight', 'medium', 'wide'];
const CAREER_CODE = { implementer: 0, skilled: 1, middle: 2, principal: 3 };
const LANG_CODE = { none: 0, optional: 1, post: 2, admin: 3 };
const SEL_CODE = { unknown: 0, cat: 1, extra: 2 };
const COLLATOR = new Intl.Collator('id');
const EMPTY_I32 = new Int32Array(0);

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(bytes).then(() => writer.close());
  const buf = await new Response(ds.readable).arrayBuffer();
  await writePromise;
  return buf;
}

export async function loadCatalogBin(url = 'data/catalog.bin') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} · ${url}`);
  return decodeCatalogBin(await res.arrayBuffer());
}

export async function decodeCatalogBin(buf) {
  const head = new DataView(buf);
  if (head.getUint32(0, false) !== 0x43504E32) throw new Error('Format catalog.bin tidak dikenal');
  const N = head.getUint32(4, true);
  const compLen = head.getUint32(8, true);
  const uuids = new Uint8Array(buf, 12, N * 16);
  const bodyBuf = await inflateRaw(new Uint8Array(buf, 12 + N * 16, compLen));
  const h = new Uint32Array(bodyBuf, 0, 10);
  const [, nPL, nFlat, nSal, nUsia, metaOff, metaLen, nLok, lokSufOff, lokSufLen] = h;

  let off = 40;
  const take = (Ctor, len) => {
    const arr = new Ctor(bodyBuf, off, len);
    off += arr.byteLength;
    off = (off + 3) & ~3;
    return arr;
  };
  const salMin = take(Int32Array, nSal);
  const salMax = take(Int32Array, nSal);
  const plOff = take(Uint32Array, nPL + 1);
  const plFlat = take(Uint16Array, nFlat);
  const jab = take(Uint16Array, N);
  const jumlah = take(Uint16Array, N);
  const pendList = take(Uint16Array, N);
  const lokasi = take(Uint16Array, N);
  const reg = take(Uint16Array, N);
  const jobdesc = take(Uint16Array, N);
  const salIdx = take(Uint16Array, N);
  const reqList = take(Uint16Array, N);
  const inst = take(Uint8Array, N);
  const jenis = take(Uint8Array, N);
  const usiaIdx = take(Uint8Array, N);
  const flags = take(Uint8Array, N);
  const usiaMin = take(Uint8Array, nUsia);
  const usiaMax = take(Uint8Array, nUsia);
  const lokPref = take(Uint8Array, nLok);

  const decoder = new TextDecoder();
  const lokArr = decoder.decode(new Uint8Array(bodyBuf, lokSufOff, lokSufLen)).split('\x00');
  for (let i = 1; i < nLok; i++) {
    const p = lokPref[i];
    if (p) lokArr[i] = lokArr[i - 1].slice(0, p) + lokArr[i];
  }
  const meta = JSON.parse(decoder.decode(new Uint8Array(bodyBuf, metaOff, metaLen)));
  meta.lokasi = lokArr;
  initRules(meta.jf_data, meta.skb_rules);

  // Table-level enrichment: runs ONCE per unique table entry (~324 jobs, ~500 pairs, 75 req lists).
  const careerByJab = meta.jabatan.map(careerForTitle);
  const careerCodeByJab = Uint8Array.from(careerByJab, c => CAREER_CODE[c.type] ?? 0);

  const docByAgency = buildDocByAgency(meta.referensi.docs);
  const selObjList = [];
  const selPairMap = new Map();
  const selObjIdx = new Uint16Array(N);
  const selCode = new Uint8Array(N);

  const reqInfos = meta.req_lists.map(reqLangInfo);
  const maIdx = meta.instansi.indexOf('Mahkamah Agung RI');
  const binIdx = meta.instansi.indexOf('Badan Intelijen Negara');
  const lokBinLn = new Uint8Array(meta.lokasi.length);
  if (binIdx >= 0) {
    const reBin = /intelijen luar negeri/i;
    for (let i = 0; i < meta.lokasi.length; i++) if (reBin.test(meta.lokasi[i])) lokBinLn[i] = 1;
  }
  const jabMaSys = new Uint8Array(meta.jabatan.length);
  if (maIdx >= 0) {
    const reMa = /penata kelola sistem/i;
    for (let i = 0; i < meta.jabatan.length; i++) if (reMa.test(meta.jabatan[i])) jabMaSys[i] = 1;
  }

  const pendLen = new Uint16Array(nPL);
  for (let k = 0; k < nPL; k++) pendLen[k] = plOff[k + 1] - plOff[k];

  const langObjList = [];
  const langObjMap = new Map();
  const langObjIdx = new Uint8Array(N);
  const langCode = new Uint8Array(N);
  const balCode = new Uint8Array(N);

  const provMap = new Map(), kotaMap = new Map();
  const provNames = [], kotaNames = [];
  const regProv = new Int16Array(meta.regions.length).fill(-1);
  const regKota = new Int16Array(meta.regions.length).fill(-1);
  for (let i = 0; i < meta.regions.length; i++) {
    const r = meta.regions[i];
    if (r?.provinsi) {
      let pi = provMap.get(r.provinsi);
      if (pi === undefined) { pi = provNames.length; provMap.set(r.provinsi, pi); provNames.push(r.provinsi); }
      regProv[i] = pi;
    }
    if (r?.kab_kota) {
      let ki = kotaMap.get(r.kab_kota);
      if (ki === undefined) { ki = kotaNames.length; kotaMap.set(r.kab_kota, ki); kotaNames.push(r.kab_kota); }
      regKota[i] = ki;
    }
  }
  const provId = new Int16Array(N);
  const kotaId = new Int16Array(N);
  const ilkomArr = [];
  const ilkomRegions = new Uint8Array(meta.regions.length);

  for (let i = 0; i < N; i++) {
    const ii = inst[i], ji = jab[i];
    const pk = (ii << 12) | ji;
    let si = selPairMap.get(pk);
    if (si === undefined) {
      si = selObjList.length;
      selPairMap.set(pk, si);
      selObjList.push(selectionForPair(meta.instansi[ii], meta.jabatan[ji], docByAgency));
    }
    selObjIdx[i] = si;
    selCode[i] = SEL_CODE[selObjList[si].type];

    const ri = reqList[i];
    const lk = (ri << 2) | (ii === maIdx && jabMaSys[ji] ? 1 : 0) | (ii === binIdx && lokBinLn[lokasi[i]] ? 2 : 0);
    let li = langObjMap.get(lk);
    if (li === undefined) {
      const obj = languageForParts(reqInfos[ri], meta.instansi[ii], meta.jabatan[ji], meta.lokasi[lokasi[i]]);
      li = langObjList.length;
      langObjMap.set(lk, li);
      langObjList.push(obj);
    }
    langObjIdx[i] = li;
    langCode[i] = LANG_CODE[langObjList[li].type];

    const jml = jumlah[i], plen = pendLen[pendList[i]];
    balCode[i] = jml >= plen ? 2 : jml * 2 >= plen ? 1 : 0;

    const rgi = reg[i];
    provId[i] = rgi === 0xFFFF ? -1 : regProv[rgi];
    kotaId[i] = rgi === 0xFFFF ? -1 : regKota[rgi];
    if (flags[i] & 4) {
      ilkomArr.push(i);
      if (rgi !== 0xFFFF) ilkomRegions[rgi] = 1;
    }
  }
  const ilkomIndices = Int32Array.from(ilkomArr);

  // CSR inverted index: prodiId -> pendListIds (O(1) prodi filter lookup!)
  const nProdi = meta.pendidikan.length;
  const prodiCounts = new Uint32Array(nProdi);
  for (let k = 0; k < nFlat; k++) prodiCounts[plFlat[k]]++;
  const prodiOff = new Uint32Array(nProdi + 1);
  for (let p = 0; p < nProdi; p++) prodiOff[p + 1] = prodiOff[p] + prodiCounts[p];
  const prodiLists = new Uint16Array(nFlat);
  const prodiCur = new Uint32Array(prodiOff.subarray(0, nProdi));
  for (let pl = 0; pl < nPL; pl++) {
    for (let k = plOff[pl], end = plOff[pl + 1]; k < end; k++) {
      const p = plFlat[k];
      prodiLists[prodiCur[p]++] = pl;
    }
  }
  const prodiMap = new Map(meta.pendidikan.map((s, i) => [s, i]));
  const instMap = new Map(meta.instansi.map((s, i) => [s, i]));
  const jenisMap = new Map(meta.jenis.map((s, i) => [s, i]));

  // O(N) counting sort helper (stable, exact tie-breaking!)
  function countingOrder(src, maxKey, keyFn, desc = false) {
    const counts = new Uint32Array(maxKey + 1);
    for (let i = 0; i < src.length; i++) counts[keyFn(src[i])]++;
    let acc = 0;
    if (desc) {
      for (let k = maxKey; k >= 0; k--) { const c = counts[k]; counts[k] = acc; acc += c; }
    } else {
      for (let k = 0; k <= maxKey; k++) { const c = counts[k]; counts[k] = acc; acc += c; }
    }
    const out = new Int32Array(src.length);
    for (let i = 0; i < src.length; i++) {
      const idx = src[i];
      out[counts[keyFn(idx)]++] = idx;
    }
    return out;
  }

  // Precompute ranks for title (324 strings) and salary (105 pairs)
  const jabOrder = Array.from({ length: meta.jabatan.length }, (_, i) => i)
    .sort((a, b) => COLLATOR.compare(meta.jabatan[a], meta.jabatan[b]));
  const titleRank = new Uint16Array(meta.jabatan.length);
  for (let r = 0, prev = -1; r < jabOrder.length; r++) {
    const id = jabOrder[r];
    if (r > 0 && COLLATOR.compare(meta.jabatan[jabOrder[r - 1]], meta.jabatan[id]) === 0) titleRank[id] = prev;
    else titleRank[id] = prev = r;
  }
  const salVals = [...new Set(Array.from(salMin, v => (v > 0 ? v : 0)))].sort((a, b) => a - b);
  const salValRank = new Map(salVals.map((v, i) => [v, i]));
  const salRank = Uint16Array.from(salMin, v => salValRank.get(v > 0 ? v : 0));

  let maxJumlah = 0, maxPend = 0;
  for (let i = 0; i < N; i++) if (jumlah[i] > maxJumlah) maxJumlah = jumlah[i];
  for (let i = 0; i < nPL; i++) if (pendLen[i] > maxPend) maxPend = pendLen[i];

  const allSeq = new Int32Array(N);
  for (let i = 0; i < N; i++) allSeq[i] = i;
  const orderCache = { ilkom: {}, semua: {} };

  function getOrder(scope, sortKey) {
    const cache = orderCache[scope];
    if (cache[sortKey]) return cache[sortKey];
    const src = scope === 'ilkom' ? ilkomIndices : allSeq;
    let ord;
    if (sortKey === 'quota') ord = countingOrder(src, maxJumlah, i => jumlah[i], true);
    else if (sortKey === 'salary') ord = countingOrder(src, salVals.length - 1, i => salRank[salIdx[i]], true);
    else if (sortKey === 'degrees') ord = countingOrder(src, maxPend, i => pendLen[pendList[i]], false);
    else if (sortKey === 'title') ord = countingOrder(src, meta.jabatan.length - 1, i => titleRank[jab[i]], false);
    else {
      const ratio = new Float64Array(N);
      for (let i = 0; i < src.length; i++) { const idx = src[i]; ratio[idx] = jumlah[idx] / pendLen[pendList[idx]]; }
      ord = Int32Array.from(src).sort((a, b) => ratio[b] - ratio[a] || a - b);
    }
    return (cache[sortKey] = ord);
  }

  // Reusable prodi bitset (generation-stamped, zero clear cost) + filter output buffer
  const prodiGen = new Uint32Array(nPL);
  let curProdiGen = 0;
  let lastProdiId = -2;
  const provMask = new Uint8Array(provNames.length);
  const outBuf = new Int32Array(N);
  const pendListCache = new Array(nPL);
  const recordCache = new Map();

  function uuidAt(i) {
    const o = i * 16;
    let s = '';
    for (let k = 0; k < 16; k++) {
      if (k === 4 || k === 6 || k === 8 || k === 10) s += '-';
      s += HEX[uuids[o + k]];
    }
    return s;
  }

  function findIndicesByUuids(list) {
    const targets = [];
    for (const s of list || []) {
      const clean = String(s || '').replaceAll('-', '');
      if (clean.length !== 32) continue;
      const b = new Uint8Array(16);
      for (let k = 0; k < 16; k++) b[k] = parseInt(clean.slice(k * 2, k * 2 + 2), 16);
      targets.push(b);
    }
    const out = [];
    if (!targets.length) return out;
    for (let i = 0; i < N && out.length < targets.length; i++) {
      const o = i * 16;
      for (let t = 0; t < targets.length; t++) {
        const b = targets[t];
        if (!b || uuids[o] !== b[0] || uuids[o + 15] !== b[15]) continue;
        let eq = true;
        for (let k = 1; k < 15; k++) if (uuids[o + k] !== b[k]) { eq = false; break; }
        if (eq) { out.push(i); targets[t] = null; break; }
      }
    }
    return out;
  }

  function getPendList(pl) {
    let arr = pendListCache[pl];
    if (!arr) {
      const start = plOff[pl], end = plOff[pl + 1];
      arr = new Array(end - start);
      for (let k = start; k < end; k++) arr[k - start] = meta.pendidikan[plFlat[k]];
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
      pendidikan_list: getPendList(pendList[i]), lokasi_raw: meta.lokasi[lokasi[i]],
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

  function runFilter(raw, scope, sortKey, extraPass, collect) {
    const prodiId = raw.prodi && scope === 'semua' ? (prodiMap.get(raw.prodi) ?? -2) : -1;
    const jalurId = raw.jalur ? (jenisMap.get(raw.jalur) ?? -2) : -1;
    const instId = raw.instansi ? (instMap.get(raw.instansi) ?? -2) : -1;
    const kotaIdVal = raw.kota ? (kotaMap.get(raw.kota) ?? -2) : -1;
    const bahasaReq = raw.bahasa ? (LANG_CODE[raw.bahasa] ?? -2) : -1;
    const skbReq = raw.skb ? (SEL_CODE[raw.skb] ?? -2) : -1;
    const karierMode = !raw.karier ? 0 : raw.karier === 'functional' ? 1 : 2;
    const karierReq = karierMode === 2 ? (CAREER_CODE[raw.karier] ?? -2) : -1;
    if (prodiId === -2 || jalurId === -2 || instId === -2 || kotaIdVal === -2 || bahasaReq === -2 || skbReq === -2 || karierReq === -2) {
      return { indices: EMPTY_I32, count: 0, seats: 0 };
    }
    const provs = Array.isArray(raw.provinsi) ? raw.provinsi.filter(Boolean) : (raw.provinsi ? [String(raw.provinsi)] : []);
    let hasProv = false;
    if (provs.length) {
      provMask.fill(0);
      let any = false;
      for (let k = 0; k < provs.length; k++) {
        const pid = provMap.get(provs[k]);
        if (pid !== undefined) { provMask[pid] = 1; any = true; }
      }
      if (!any) return { indices: EMPTY_I32, count: 0, seats: 0 };
      hasProv = true;
    }
    if (prodiId >= 0 && prodiId !== lastProdiId) {
      lastProdiId = prodiId;
      if (++curProdiGen === 0xFFFFFFFF) { prodiGen.fill(0); curProdiGen = 1; }
      for (let k = prodiOff[prodiId], end = prodiOff[prodiId + 1]; k < end; k++) prodiGen[prodiLists[k]] = curProdiGen;
    }
    const pGen = curProdiGen;
    const kuotaOne = raw.kuota === 'one', kuotaMin = kuotaOne ? 0 : +raw.kuota || 0;
    const gajiMin = +raw.gaji || 0, gajiMax = +raw.gajiMaks || 0, usia = +raw.usia || 0;
    const balReq = raw.balance ? BAL_NAMES.indexOf(raw.balance) : -1;
    const underTen = Boolean(raw.underTenDegrees), jurusanMax = +raw.jurusan || 0;
    const nonLang = Boolean(raw.nonLang), catOnly = Boolean(raw.catOnly), longOnly = Boolean(raw.long);

    const src = collect ? getOrder(scope, sortKey) : (scope === 'ilkom' ? ilkomIndices : allSeq);
    let n = 0, seats = 0;
    for (let k = 0, len = src.length; k < len; k++) {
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
      const cc = careerCodeByJab[jab[i]];
      if (longOnly && cc !== 3 && cc !== 2) continue;
      if (karierMode === 1 && cc === 0) continue;
      if (karierMode === 2 && cc !== karierReq) continue;
      if (extraPass && !extraPass(i)) continue;
      if (collect) { outBuf[n] = i; seats += jumlah[i]; }
      n++;
    }
    return { indices: collect ? outBuf.slice(0, n) : EMPTY_I32, count: n, seats };
  }

  const filterIndices = (raw, scope, sortKey = 'quota', extraPass = null) => runFilter(raw, scope, sortKey, extraPass, true);
  const countMatches = (raw, scope, extraPass = null) => runFilter(raw, scope, 'quota', extraPass, false).count;

  function scopeValues(scope) {
    const src = scope === 'ilkom' ? ilkomIndices : allSeq;
    const instSet = new Uint8Array(meta.instansi.length);
    const jenisSet = new Uint8Array(meta.jenis.length);
    const provSet = new Uint8Array(provNames.length);
    for (let k = 0; k < src.length; k++) {
      const i = src[k];
      instSet[inst[i]] = 1;
      jenisSet[jenis[i]] = 1;
      if (provId[i] >= 0) provSet[provId[i]] = 1;
    }
    const pick = (arr, mask) => arr.filter((_, i) => mask[i]).sort(COLLATOR.compare);
    return {
      jalur: pick(meta.jenis, jenisSet),
      instansi: pick(meta.instansi, instSet),
      provinsi: pick(provNames, provSet),
    };
  }

  function citiesFor(scope, selectedProvs) {
    const pSet = selectedProvs.length ? new Set(selectedProvs) : null;
    const out = new Set();
    for (let i = 0; i < meta.regions.length; i++) {
      if (scope === 'ilkom' && !ilkomRegions[i]) continue;
      const r = meta.regions[i];
      if (r?.kab_kota && (!pSet || pSet.has(r.provinsi))) out.add(r.kab_kota);
    }
    return [...out].sort(COLLATOR.compare);
  }

  function regionCounts(scope) {
    const src = scope === 'ilkom' ? ilkomIndices : allSeq;
    const map = new Map();
    for (let k = 0; k < src.length; k++) {
      const rgi = reg[src[k]];
      if (rgi === 0xFFFF) continue;
      const { provinsi, provinsi_id } = meta.regions[rgi];
      if (!provinsi) continue;
      const entry = map.get(provinsi);
      if (entry) entry.count++;
      else map.set(provinsi, { id: provinsi_id, count: 1 });
    }
    return [...map].sort(([a], [b]) => COLLATOR.compare(a, b));
  }

  // Precompute Ilkom UMUM seats per agency for applicant statistics
  const umumSeats = new Map();
  const ilkomAgencies = new Set();
  const umumIdx = jenisMap.get('UMUM');
  for (let k = 0; k < ilkomIndices.length; k++) {
    const i = ilkomIndices[k];
    const ag = meta.instansi[inst[i]];
    ilkomAgencies.add(ag);
    if (jenis[i] === umumIdx) umumSeats.set(ag, (umumSeats.get(ag) || 0) + jumlah[i]);
  }

  const snapshotMaps = meta.snapshots.map(s => new Map(s.agencies.map(a => [a.instansi, a])));
  const agencyInfo = new Map(meta.instansi_info.filter(a => a.instansi).map(a => [a.instansi, a]));

  function agencyStats(instansi) {
    const snap = meta.snapshots[0];
    const row = snapshotMaps[0]?.get(instansi);
    const seats = meta.agency_capacity?.[instansi];
    if (!row || !seats) return null;
    return { ...row, seats, ratio: row.submit / seats, label: snap.as_of_label, source: snap.source_url };
  }

  return {
    N, meta, jab, inst, jenis, jumlah, pendList, pendLen, prodiOff, prodiLists,
    lokasi, reg, jobdesc, salIdx, salMin, salMax, reqList, usiaIdx, usiaMin, usiaMax, flags,
    careerByJab, selObjList, selObjIdx, langObjList, langObjIdx, langCode,
    ilkomIndices, allSeq, umumSeats, ilkomAgencies, agencyInfo,
    uuidAt, findIndicesByUuids, getRecord, filterIndices, countMatches, scopeValues, citiesFor, regionCounts, agencyStats,
  };
}
