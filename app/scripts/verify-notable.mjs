// Cross-check every curated variant against the local engine, Ensembl VEP and
// ClinVar. Anything that does not resolve cleanly should be removed from the
// shortlist rather than shipped with a confident-sounding label.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'

const __dirname = dirname(fileURLToPath(import.meta.url))
const G = join(__dirname, '..', 'src', 'data', 'genes')
const UA = { 'User-Agent': 'MutationScope/1.0 (research prototype)', Accept: 'application/json' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const out = join(tmpdir(), `ms-verify-${Date.now()}.mjs`)
await build({
  entryPoints: [join(__dirname, '..', 'src', 'lib', 'genetics.ts')],
  outfile: out,
  format: 'esm',
  bundle: true,
  logLevel: 'error',
})
const { parseHgvs, analyse, checkReference } = await import(pathToFileURL(out).href)

const notableOut = join(tmpdir(), `ms-notable-${Date.now()}.mjs`)
await build({
  entryPoints: [join(__dirname, '..', 'src', 'data', 'notable.ts')],
  outfile: notableOut,
  format: 'esm',
  bundle: true,
  logLevel: 'error',
})
const { NOTABLE } = await import(pathToFileURL(notableOut).href)

async function json(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: UA })
      if (r.status === 429) {
        await sleep(2500 * (i + 1))
        continue
      }
      if (!r.ok) throw new Error(String(r.status))
      return await r.json()
    } catch (e) {
      if (i === tries - 1) return { __error: String(e.message || e) }
      await sleep(1500 * (i + 1))
    }
  }
}

const genes = new Map()
for (const g of new Set(NOTABLE.map((n) => n.gene))) {
  genes.set(g, JSON.parse(await readFile(join(G, `${g}.json`), 'utf8')))
}

console.log('Checking curated variants against VEP and ClinVar\n')
let problems = 0

for (const n of NOTABLE) {
  const gene = genes.get(n.gene)
  let line = `${n.gene} ${n.hgvs}`.padEnd(26)

  let local
  try {
    const v = parseHgvs(n.hgvs, gene.cds.length)
    const chk = checkReference(gene.cds, v)
    if (!chk.ok) {
      console.log(`${line} REF MISMATCH: sequence has ${chk.found}, notation says ${chk.expected}`)
      problems++
      continue
    }
    local = analyse(gene, v)
  } catch (e) {
    console.log(`${line} PARSE FAILED: ${e.message}`)
    problems++
    continue
  }

  const vep = await json(
    `https://rest.ensembl.org/vep/human/hgvs/${encodeURIComponent(
      `${gene.transcriptId}:${n.hgvs}`,
    )}?content-type=application/json&sift=1&polyphen=1`,
  )
  await sleep(350)

  const hit = Array.isArray(vep) ? vep[0] : null
  const tc = hit?.transcript_consequences?.find((c) => c.transcript_id === gene.transcriptId)
  const vepTerm = tc?.consequence_terms?.[0] ?? hit?.most_severe_consequence ?? 'n/a'
  const agree = vepTerm === local.term

  const cv = await json(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=clinvar&retmode=json&retmax=3&term=${encodeURIComponent(
      `${gene.transcriptId}:${n.hgvs}`,
    )}`,
  )
  await sleep(350)
  const ids = cv?.esearchresult?.idlist ?? []
  let clin = 'no ClinVar record'
  if (ids.length) {
    const sum = await json(
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=clinvar&retmode=json&id=${ids.join(',')}`,
    )
    await sleep(350)
    const rec = sum?.result?.[ids[0]]
    clin =
      rec?.germline_classification?.description ??
      rec?.clinical_significance?.description ??
      'record found, unclassified'
  }

  if (!agree) problems++
  console.log(
    `${line} ${local.hgvsProtein.padEnd(22)} local=${local.term.padEnd(19)} vep=${String(
      vepTerm,
    ).padEnd(19)} ${agree ? 'agree' : 'DISAGREE'}  clinvar="${clin}"`,
  )
}

console.log(
  problems === 0
    ? '\nEvery curated variant parsed, matched the reference base and agreed with VEP.'
    : `\n${problems} entr(ies) need attention.`,
)
