// Prefetch reference gene models from Ensembl REST + AlphaFold DB at build time.
// Everything written here is fetched from public APIs; nothing is hand-authored
// except the gene shortlist and the UniProt accessions, which are curated.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dirname, '..', 'src', 'data', 'genes')

const ENS = 'https://rest.ensembl.org'
const AF = 'https://alphafold.ebi.ac.uk/api/prediction'

/** Curated shortlist. UniProt accessions are the reviewed canonical entries. */
const GENES = [
  {
    symbol: 'HBB',
    uniprot: 'P68871',
    protein: 'Hemoglobin subunit beta',
    blurb:
      "Carries oxygen in red blood cells. One base change swaps a single amino acid and causes sickle cell disease, the first human illness ever traced to a specific molecular defect. Older papers call that change Glu6Val because they count from the mature protein; counted from the starting methionine, as here and in clinical reports, it is position 7.",
    topic: 'Genetic disorders',
  },
  {
    symbol: 'CFTR',
    uniprot: 'P13569',
    protein: 'Cystic fibrosis transmembrane conductance regulator',
    blurb:
      "A chloride channel in the cell membrane. Deleting three bases removes one phenylalanine without breaking the reading frame, and the protein still never folds correctly. It is the most common cause of cystic fibrosis.",
    topic: 'Genetic disorders',
  },
  {
    symbol: 'TP53',
    uniprot: 'P04637',
    protein: 'Cellular tumor antigen p53',
    blurb:
      "The tumour suppressor altered in roughly half of all human cancers. Most changes cluster in the region that grips DNA rather than destroying the whole protein, which is why so many of them are single amino acid swaps.",
    topic: 'Genomics',
  },
  {
    symbol: 'BRCA1',
    uniprot: 'P38398',
    protein: 'Breast cancer type 1 susceptibility protein',
    blurb:
      "Repairs double-strand breaks in DNA. Changes that shift the reading frame end the protein early and raise lifetime cancer risk, while many single amino acid swaps remain of uncertain significance.",
    topic: 'Genomics',
  },
  {
    symbol: 'PAH',
    uniprot: 'P00439',
    protein: 'Phenylalanine-4-hydroxylase',
    blurb:
      "Breaks down phenylalanine from food. Loss of this enzyme causes phenylketonuria, one of the first conditions ever added to newborn screening anywhere in the world.",
    topic: 'Heredity',
  },
  {
    symbol: 'G6PD',
    uniprot: 'P11413',
    protein: 'Glucose-6-phosphate 1-dehydrogenase',
    blurb:
      "Protects red blood cells from oxidative damage. Deficiency alleles stay common around the Mediterranean, across Africa and into Asia because carrying one also blunts malaria.",
    topic: 'Evolutionary genetics',
  },
]

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function get(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'MutationScope/1.0 (research prototype)',
        },
      })
      if (res.status === 429) {
        await sleep(2000 * (i + 1))
        continue
      }
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      return await res.json()
    } catch (err) {
      if (i === tries - 1) throw err
      await sleep(1200 * (i + 1))
    }
  }
}

/**
 * Walk the exons in transcription order and clip them to the coding region so
 * every exon gets a start/end in CDS coordinates. Those junctions are what the
 * nonsense-mediated decay rule is measured against.
 */
function cdsExonMap(exons, cdsStart, cdsEnd, strand) {
  const ordered = [...exons].sort((a, b) =>
    strand === 1 ? a.start - b.start : b.start - a.start,
  )
  const out = []
  let cursor = 0
  for (const [index, exon] of ordered.entries()) {
    const overlapStart = Math.max(exon.start, cdsStart)
    const overlapEnd = Math.min(exon.end, cdsEnd)
    const coding = overlapEnd - overlapStart + 1
    if (coding <= 0) {
      out.push({ exon: index + 1, cdsStart: null, cdsEnd: null, length: 0, coding: false })
      continue
    }
    out.push({
      exon: index + 1,
      cdsStart: cursor + 1,
      cdsEnd: cursor + coding,
      length: coding,
      coding: true,
    })
    cursor += coding
  }
  return out
}

async function buildGene(gene) {
  process.stdout.write(`  ${gene.symbol} … `)

  const lookup = await get(
    `${ENS}/lookup/symbol/homo_sapiens/${gene.symbol}?expand=1;content-type=application/json`,
  )

  // Prefer the MANE Select transcript, fall back to Ensembl canonical.
  let chosen =
    lookup.Transcript.find((t) => t.is_mane_select) ||
    lookup.Transcript.find((t) => t.is_canonical && t.biotype === 'protein_coding') ||
    lookup.Transcript.find((t) => t.biotype === 'protein_coding')

  const detail = await get(
    `${ENS}/lookup/id/${chosen.id}?expand=1;content-type=application/json`,
  )
  await sleep(250)

  const [cds, protein] = await Promise.all([
    get(`${ENS}/sequence/id/${chosen.id}?type=cds;content-type=application/json`),
    get(`${ENS}/sequence/id/${chosen.id}?type=protein;content-type=application/json`),
  ])
  await sleep(250)

  // ClinVar indexes variants against RefSeq transcripts, not Ensembl ones, so
  // the matching NM_ accession is needed to look anything up there.
  const xrefs = await get(
    `${ENS}/xrefs/id/${chosen.id}?external_db=RefSeq_mRNA;content-type=application/json`,
  )
  await sleep(250)
  const refseq =
    xrefs.find((x) => x.info_type === 'DIRECT')?.display_id ||
    xrefs[0]?.display_id ||
    null

  const af = await get(`${AF}/${gene.uniprot}`)

  const strand = detail.strand
  const exons = cdsExonMap(
    detail.Exon,
    detail.Translation.start,
    detail.Translation.end,
    strand,
  )

  const record = {
    symbol: gene.symbol,
    proteinName: gene.protein,
    blurb: gene.blurb,
    topic: gene.topic,
    description: lookup.description || '',
    geneId: lookup.id,
    transcriptId: chosen.id,
    transcriptLabel: chosen.is_mane_select ? 'MANE Select' : 'Ensembl canonical',
    refseq,
    assembly: lookup.assembly_name,
    chromosome: lookup.seq_region_name,
    geneStart: lookup.start,
    geneEnd: lookup.end,
    strand,
    cds: cds.seq,
    protein: protein.seq,
    exons,
    exonCount: detail.Exon.length,
    codingExonCount: exons.filter((e) => e.coding).length,
    uniprot: gene.uniprot,
    alphafold: {
      model: af[0].modelEntityId,
      version: af[0].latestVersion,
      meanPlddt: af[0].globalMetricValue,
      cifUrl: af[0].bcifUrl || af[0].cifUrl,
      pdbUrl: af[0].pdbUrl,
      sequence: af[0].sequence,
    },
    fetchedAt: new Date().toISOString(),
  }

  // Sanity: the Ensembl protein and the AlphaFold model must describe the same
  // molecule, otherwise highlighting a residue on the structure would be a lie.
  const ensProtein = record.protein.replace(/\*$/, '')
  record.structureMatchesTranscript = ensProtein === af[0].sequence
  record.proteinLength = ensProtein.length
  record.structureLength = af[0].sequence.length

  console.log(
    `${record.transcriptId} (${record.refseq}) ${record.cds.length} nt / ${record.proteinLength} aa` +
      ` · structure ${record.structureMatchesTranscript ? 'matches' : 'DIFFERS'}` +
      ` (${record.structureLength} aa)`,
  )
  return record
}

async function main() {
  await mkdir(OUT, { recursive: true })
  console.log('Fetching reference gene models from Ensembl + AlphaFold DB')
  const index = []
  for (const gene of GENES) {
    const record = await buildGene(gene)
    await writeFile(join(OUT, `${gene.symbol}.json`), JSON.stringify(record))
    index.push({
      symbol: record.symbol,
      proteinName: record.proteinName,
      blurb: record.blurb,
      topic: record.topic,
      transcriptId: record.transcriptId,
      transcriptLabel: record.transcriptLabel,
      refseq: record.refseq,
      chromosome: record.chromosome,
      strand: record.strand,
      proteinLength: record.proteinLength,
      codingExonCount: record.codingExonCount,
      uniprot: record.uniprot,
      structureMatchesTranscript: record.structureMatchesTranscript,
    })
    await sleep(400)
  }
  await writeFile(join(OUT, 'index.json'), JSON.stringify(index, null, 2))
  console.log(`\nWrote ${index.length} gene models to src/data/genes/`)
}

main().catch((err) => {
  console.error('\nPrefetch failed:', err)
  process.exit(1)
})
