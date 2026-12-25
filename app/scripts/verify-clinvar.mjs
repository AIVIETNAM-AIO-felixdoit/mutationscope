// Prove the ClinVar matcher only accepts records for the exact variant asked
// about. Run against every curated variant plus two invented ones that should
// have no record at all.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'

const __dirname = dirname(fileURLToPath(import.meta.url))
const G = join(__dirname, '..', 'src', 'data', 'genes')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// api.ts calls same-origin /ncbi paths, which only exist in the browser. Point
// them at NCBI directly for this check.
const realFetch = globalThis.fetch
globalThis.fetch = (url, opts) =>
  realFetch(
    typeof url === 'string' && url.startsWith('/ncbi')
      ? url.replace('/ncbi', 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils')
      : url,
    {
      ...opts,
      headers: {
        ...(opts?.headers ?? {}),
        'User-Agent': 'MutationScope/1.0 (research prototype)',
      },
    },
  )

const bundle = async (rel) => {
  const out = join(tmpdir(), `ms-${rel.replace(/\W/g, '')}-${Date.now()}.mjs`)
  await build({
    entryPoints: [join(__dirname, '..', rel)],
    outfile: out,
    format: 'esm',
    bundle: true,
    logLevel: 'error',
  })
  return import(pathToFileURL(out).href)
}

const { fetchClinVar, reviewStars, fetchVep } = await bundle('src/lib/api.ts')
const { NOTABLE } = await bundle('src/data/notable.ts')

const genes = new Map()
for (const s of new Set(NOTABLE.map((n) => n.gene))) {
  genes.set(s, JSON.parse(await readFile(join(G, `${s}.json`), 'utf8')))
}

const EXTRA = [
  { gene: 'HBB', hgvs: 'c.23T>G', note: 'invented — expect no exact record' },
  { gene: 'PAH', hgvs: 'c.7A>C', note: 'invented — expect no exact record' },
]

console.log('ClinVar exact-match filter\n')
for (const n of [...NOTABLE, ...EXTRA]) {
  const g = genes.get(n.gene) ?? JSON.parse(await readFile(join(G, `${n.gene}.json`), 'utf8'))
  let res
  try {
    const vep = await fetchVep(g.transcriptId, n.hgvs).catch(() => null)
    const rsid = vep?.colocatedIds?.find((x) => x.startsWith('rs')) ?? null
    const [refAA, altAA] = String(vep?.picked?.aminoAcids ?? '').split('/')
    await sleep(350)
    res = await fetchClinVar({
      hgvsC: n.hgvs,
      geneSymbol: n.gene,
      rsid,
      refAllele: vep?.refAllele,
      altAllele: vep?.altAllele,
      refAminoAcid: refAA || undefined,
      altAminoAcid: altAA || undefined,
    })
    res.__rsid = rsid
  } catch (e) {
    console.log(`${`${n.gene} ${n.hgvs}`.padEnd(24)} ERROR ${e.message}`)
    await sleep(600)
    continue
  }
  const top = res.exact[0]
  console.log(
    `${`${n.gene} ${n.hgvs}`.padEnd(22)} ${String(res.__rsid ?? '-').padEnd(12)} via=${String(
      res.matchedBy ?? '-',
    ).padEnd(5)} kept=${String(res.exact.length).padStart(2)} dropped=${String(res.rejected).padStart(2)}  ${
      top
        ? `${top.classification} (${reviewStars(top.reviewStatus)}★) · ${top.title}`
        : 'no exact record' + (n.note ? `  [${n.note}]` : '')
    }`,
  )
  if (top && top.conditions.length) {
    console.log(`${''.padEnd(24)} conditions: ${top.conditions.slice(0, 3).join('; ')}`)
  }
  await sleep(700)
}
