// Check the local translation engine against variants whose consequences are
// established in the literature. If any of these drift, the tool is wrong.
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const G = join(__dirname, '..', 'src', 'data', 'genes')
const gene = async (s) => JSON.parse(await readFile(join(G, `${s}.json`), 'utf8'))

// Compile the engine to plain JS so Node can import it directly.
const bundled = join(tmpdir(), `mutationscope-engine-${Date.now()}.mjs`)
await build({
  entryPoints: [join(__dirname, '..', 'src', 'lib', 'genetics.ts')],
  outfile: bundled,
  format: 'esm',
  bundle: true,
  logLevel: 'error',
})

const { parseHgvs, analyse, checkReference, translate } = await import(
  pathToFileURL(bundled).href
)

const CASES = [
  {
    gene: 'HBB',
    hgvs: 'c.20A>T',
    expect: { term: 'missense_variant', hgvsProtein: 'p.Glu7Val' },
    note: 'Sickle cell haemoglobin (HbS). Legacy literature calls it Glu6Val using mature-protein numbering.',
  },
  {
    gene: 'HBB',
    hgvs: 'c.118C>T',
    expect: { term: 'stop_gained', hgvsProtein: 'p.Gln40Ter' },
    note: 'Beta-zero thalassaemia nonsense allele.',
  },
  {
    gene: 'CFTR',
    hgvs: 'c.1521_1523del',
    expect: { term: 'inframe_deletion', hgvsProtein: 'p.Phe508del' },
    note: 'The commonest cystic fibrosis allele.',
  },
  {
    gene: 'BRCA1',
    hgvs: 'c.68_69del',
    expect: { term: 'frameshift_variant' },
    note: 'BRCA1 185delAG founder variant.',
  },
  {
    gene: 'TP53',
    hgvs: 'c.818G>A',
    expect: { term: 'missense_variant', hgvsProtein: 'p.Arg273His' },
    note: 'A p53 DNA-contact hotspot.',
  },
  {
    gene: 'HBB',
    hgvs: 'c.21G>A',
    expect: { term: 'synonymous_variant' },
    note: 'Third-base wobble, protein unchanged.',
  },
]

let failed = 0
console.log('Verifying the translation engine\n')

for (const c of CASES) {
  const g = await gene(c.gene)
  const ref = translate(g.cds)
  if (ref.peptide !== g.protein.replace(/\*$/, '')) {
    console.log(`  FAIL ${c.gene}: local translation does not reproduce the Ensembl protein`)
    failed++
    continue
  }
  const v = parseHgvs(c.hgvs, g.cds.length)
  const chk = checkReference(g.cds, v)
  if (!chk.ok) {
    console.log(`  FAIL ${c.gene} ${c.hgvs}: reference base is ${chk.found}, notation says ${chk.expected}`)
    failed++
    continue
  }
  const res = analyse(g, v)
  const okTerm = res.term === c.expect.term
  const okProt = !c.expect.hgvsProtein || res.hgvsProtein === c.expect.hgvsProtein
  const ok = okTerm && okProt
  if (!ok) failed++
  console.log(
    `  ${ok ? 'pass' : 'FAIL'}  ${c.gene} ${c.hgvs.padEnd(16)} ${res.term.padEnd(20)} ${res.hgvsProtein.padEnd(22)} NMD=${res.nmd.predicted}`,
  )
  if (!ok) console.log(`        expected ${c.expect.term} ${c.expect.hgvsProtein ?? ''}`)
  console.log(`        ${c.note}`)
}

console.log(failed === 0 ? '\nAll checks passed.' : `\n${failed} check(s) failed.`)
process.exit(failed === 0 ? 0 : 1)
