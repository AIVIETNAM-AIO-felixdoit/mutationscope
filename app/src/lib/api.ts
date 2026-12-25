/**
 * Live lookups against public resources.
 *
 * Nothing here is cached in the repository: every number shown in the evidence
 * panel is fetched from the source at the moment you ask for it, and the panel
 * says plainly when a source has no record of a variant rather than filling the
 * gap with a guess.
 */

export interface VepConsequence {
  consequenceTerms: string[]
  impact?: string
  siftScore?: number
  siftPrediction?: string
  polyphenScore?: number
  polyphenPrediction?: string
  aminoAcids?: string
  codons?: string
  proteinStart?: number
  transcriptId?: string
}

export interface VepResult {
  /** chrom-pos-ref-alt, the identifier gnomAD uses. */
  variantId: string | null
  chromosome?: string
  position?: number
  endPosition?: number
  /** Reference allele on the genome, empty string for an insertion. */
  refAllele?: string
  /** Alternate allele on the genome, empty string for a deletion. */
  altAllele?: string
  alleleString?: string
  mostSevere?: string
  picked?: VepConsequence
  colocatedIds: string[]
}

const NCBI = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils'
const ALPHAFOLD = 'https://alphafold.ebi.ac.uk'

const timeout = (ms: number) => {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  return { signal: c.signal, done: () => clearTimeout(t) }
}

async function getJson<T>(url: string, ms = 20000): Promise<T> {
  const t = timeout(ms)
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: t.signal,
    })
    if (!res.ok) throw new Error(`${res.status}`)
    return (await res.json()) as T
  } finally {
    t.done()
  }
}

/* ------------------------------------------------------------------ */
/* Ensembl VEP                                                         */
/* ------------------------------------------------------------------ */

/**
 * Ask Ensembl's Variant Effect Predictor to independently annotate the same
 * variant the local engine just worked out. Agreement between the two is shown
 * in the interface; disagreement is shown too.
 */
export async function fetchVep(
  transcriptId: string,
  hgvsC: string,
): Promise<VepResult> {
  const expr = encodeURIComponent(`${transcriptId}:${hgvsC}`)
  const url = `https://rest.ensembl.org/vep/human/hgvs/${expr}?content-type=application/json&canonical=1&sift=1&polyphen=1&numbers=1`
  const data = await getJson<any[]>(url, 25000)
  const hit = data?.[0]
  if (!hit) return { variantId: null, colocatedIds: [] }

  const tc: any =
    hit.transcript_consequences?.find((c: any) => c.transcript_id === transcriptId) ??
    hit.transcript_consequences?.[0]

  // allele_string looks like "A/T", or "AG/-" for a deletion. A dash means the
  // allele is absent, which is an empty string everywhere else in this file.
  const [rawRef, rawAlt] = String(hit.allele_string ?? '').split('/')
  const refAllele = rawRef === '-' ? '' : (rawRef ?? '')
  const altAllele = rawAlt === '-' ? '' : (rawAlt ?? '')

  let variantId: string | null = null
  if (hit.seq_region_name && hit.start && refAllele && altAllele) {
    variantId = `${hit.seq_region_name}-${hit.start}-${refAllele}-${altAllele}`
  }

  return {
    variantId,
    chromosome: hit.seq_region_name,
    position: hit.start,
    endPosition: hit.end,
    refAllele,
    altAllele,
    alleleString: hit.allele_string,
    mostSevere: hit.most_severe_consequence,
    colocatedIds: (hit.colocated_variants ?? [])
      .map((c: any) => c.id)
      .filter((id: string) => typeof id === 'string'),
    picked: tc
      ? {
          consequenceTerms: tc.consequence_terms ?? [],
          impact: tc.impact,
          siftScore: tc.sift_score,
          siftPrediction: tc.sift_prediction,
          polyphenScore: tc.polyphen_score,
          polyphenPrediction: tc.polyphen_prediction,
          aminoAcids: tc.amino_acids,
          codons: tc.codons,
          proteinStart: tc.protein_start,
          transcriptId: tc.transcript_id,
        }
      : undefined,
  }
}

/* ------------------------------------------------------------------ */
/* ClinVar                                                             */
/* ------------------------------------------------------------------ */

export interface ClinVarRecord {
  accession: string
  title: string
  classification: string
  reviewStatus: string
  conditions: string[]
  lastEvaluated?: string
  uid: string
}

export interface ClinVarLookup {
  /** Records whose variant is exactly the one asked about. */
  exact: ClinVarRecord[]
  /** How many records the search returned before filtering. */
  searched: number
  /** Records thrown away because they describe something else. */
  rejected: number
  /** Which key found the record, so the interface can explain itself. */
  matchedBy: 'rsid' | 'hgvs' | null
  /** The dbSNP identifier used, when one was available. */
  rsid?: string
}

/**
 * Normalise a coding HGVS string for comparison.
 *
 * ClinVar writes deletions and duplications both with and without the deleted
 * bases (c.68_69delAG and c.68_69del are the same event), so those trailing
 * bases are dropped. Insertions keep their bases, because there the bases are
 * the event.
 */
function normaliseC(text: string): string | null {
  const m = text.match(/c\.[^\s)(;[\]]+/i)
  if (!m) return null
  let c = m[0].replace(/\s/g, '')
  c = c.replace(/(del|dup)[ACGT]+$/i, '$1')
  return c.toLowerCase()
}

/**
 * Look a variant up in ClinVar and keep only records that describe that exact
 * variant.
 *
 * This filtering is the whole point. A plain text search of a gene plus a
 * coding change also returns haplotypes that merely contain the variant, and
 * unrelated variants from the same gene. Showing the first hit would put
 * another variant's clinical classification on screen under this variant's
 * name. When nothing matches exactly, that is reported as no record rather
 * than filled in with a near miss.
 */
export interface ClinVarQuery {
  hgvsC: string
  geneSymbol: string
  rsid?: string | null
  /** Genomic allele pair from VEP, used to tell variants apart at one position. */
  refAllele?: string
  altAllele?: string
  /** Reference and alternate amino acid letters, when the change is coding. */
  refAminoAcid?: string
  altAminoAcid?: string
}

const COMPLEMENT: Record<string, string> = { A: 'T', T: 'A', G: 'C', C: 'G', N: 'N' }

const revComp = (seq: string) =>
  seq
    .toUpperCase()
    .split('')
    .reverse()
    .map((b) => COMPLEMENT[b] ?? b)
    .join('')

/** Split "NC_000011.10:5226773:G:A" into its parts. */
function parseSpdi(spdi: string): { pos: number; del: string; ins: string } | null {
  const parts = String(spdi).split(':')
  if (parts.length < 4) return null
  const pos = Number(parts[1])
  if (!Number.isFinite(pos)) return null
  const del = /^\d+$/.test(parts[2]) ? 'N'.repeat(Number(parts[2])) : parts[2].toUpperCase()
  const ins = /^\d+$/.test(parts[3]) ? 'N'.repeat(Number(parts[3])) : parts[3].toUpperCase()
  return { pos, del, ins }
}

/**
 * Decide whether a ClinVar record describes the same molecular event.
 *
 * A dbSNP identifier pins down a position but not an allele: rs11549407 covers
 * c.118C>T, c.118C>A and c.118C>G, which carry different classifications. A
 * repeat region makes it worse, because ClinVar files c.68_69del and c.68_69dup
 * under one identifier too.
 *
 * Two things settle it. The change in length separates a deletion from a
 * duplication, and the allele pair separates substitutions at one position.
 * Strand is allowed for, since the tool works in transcript orientation while
 * ClinVar writes alleles on the forward strand.
 */
function sameEvent(spdiText: string, q: ClinVarQuery): boolean {
  const spdi = parseSpdi(spdiText)
  if (!spdi) return false

  const ref = (q.refAllele ?? '').toUpperCase()
  const alt = (q.altAllele ?? '').toUpperCase()
  if (!ref && !alt) return false

  // Trim the anchor bases SPDI carries so both sides describe the same span.
  let { del, ins } = spdi
  while (del.length && ins.length && del[0] === ins[0]) {
    del = del.slice(1)
    ins = ins.slice(1)
  }
  while (del.length && ins.length && del.at(-1) === ins.at(-1)) {
    del = del.slice(0, -1)
    ins = ins.slice(0, -1)
  }

  if (ins.length - del.length !== alt.length - ref.length) return false

  // For a substitution the bases themselves must agree, either as written or
  // on the opposite strand.
  if (ref.length === 1 && alt.length === 1 && del.length === 1 && ins.length === 1) {
    const direct = del === ref && ins === alt
    const flipped = del === revComp(ref) && ins === revComp(alt)
    return direct || flipped
  }

  return true
}

/** Pull the amino acid letters out of a title such as "(p.Gln40Ter)". */
const THREE_TO_ONE: Record<string, string> = {
  Ala: 'A', Arg: 'R', Asn: 'N', Asp: 'D', Cys: 'C', Glu: 'E', Gln: 'Q', Gly: 'G',
  His: 'H', Ile: 'I', Leu: 'L', Lys: 'K', Met: 'M', Phe: 'F', Pro: 'P', Ser: 'S',
  Thr: 'T', Trp: 'W', Tyr: 'Y', Val: 'V', Ter: '*',
}

function proteinLettersFromTitle(title: string): { ref?: string; alt?: string } {
  const m = title.match(/p\.([A-Z][a-z]{2})(\d+)([A-Z][a-z]{2})?/)
  if (!m) return {}
  return { ref: THREE_TO_ONE[m[1]], alt: m[3] ? THREE_TO_ONE[m[3]] : undefined }
}

/**
 * Look a variant up in ClinVar and keep only records for that exact event.
 *
 * When nothing matches, that is reported as no record rather than filled in
 * with a near miss. Most changes that can be written down have never been seen
 * in a patient, so an empty result is the ordinary case, not a failure.
 */
export async function fetchClinVar(q: ClinVarQuery): Promise<ClinVarLookup> {
  // Try the identifier first, because a gene plus a coding change only matches
  // when this tool and ClinVar happen to number the transcript the same way.
  // G6PD is the case where they do not: the change written c.563C>T here is
  // filed by ClinVar as c.653C>T on a longer transcript.
  if (q.rsid) {
    const found = await clinvarSearch(q.rsid, null, q)
    if (found.exact.length) return { ...found, matchedBy: 'rsid', rsid: q.rsid }
  }

  const found = await clinvarSearch(
    `${q.geneSymbol}[gene] AND "${q.hgvsC}"`,
    normaliseC(q.hgvsC),
    q,
  )
  return {
    ...found,
    matchedBy: found.exact.length ? 'hgvs' : null,
    rsid: q.rsid ?? undefined,
  }
}

/**
 * @param wantedC when set, the record must carry this exact coding change.
 *   When null, the allele comparison in sameEvent does the work instead.
 */
async function clinvarSearch(
  term: string,
  wantedC: string | null,
  q: ClinVarQuery,
): Promise<{ exact: ClinVarRecord[]; searched: number; rejected: number }> {
  const search = await getJson<any>(
    `${NCBI}/esearch.fcgi?db=clinvar&retmode=json&retmax=50&term=${encodeURIComponent(term)}`,
    20000,
  )
  const ids: string[] = search?.esearchresult?.idlist ?? []
  if (!ids.length) return { exact: [], searched: 0, rejected: 0 }

  const summary = await getJson<any>(
    `${NCBI}/esummary.fcgi?db=clinvar&retmode=json&id=${ids.slice(0, 50).join(',')}`,
    25000,
  )
  const result = summary?.result
  if (!result) return { exact: [], searched: ids.length, rejected: ids.length }

  const exact: ClinVarRecord[] = []
  const seen = new Set<string>()
  let rejected = 0

  for (const uid of ids) {
    const r = result[uid]
    if (!r) continue

    const variations: any[] = r.variation_set ?? []
    const title = String(r.title ?? '')

    // A haplotype or genotype record bundles several variants together, so its
    // classification belongs to the bundle and not to this variant alone.
    if (
      variations.length > 1 ||
      /haplotype|compound|genotype|phase/i.test(String(r.obj_type ?? '')) ||
      /c\.\[/.test(title)
    ) {
      rejected++
      continue
    }

    const matched = variations.some((v) => {
      if (wantedC !== null) {
        const names = [v.cdna_change, v.variation_name, title].filter(Boolean)
        if (!names.some((c: string) => normaliseC(c) === wantedC)) return false
      }
      if (v.canonical_spdi && !sameEvent(v.canonical_spdi, q)) return false
      return true
    })

    if (!matched) {
      rejected++
      continue
    }

    // Last check: where both sides name a single amino acid, it has to be the
    // same one. Positions may differ between transcripts, identities may not.
    //
    // This only applies to substitutions. For an indel the predictor reports a
    // span such as "IF/I", and for a frameshift "-/X", neither of which lines
    // up with the single residue a ClinVar title names, so comparing them would
    // throw away correct records.
    const single = (v?: string) => (v && /^[A-Z*]$/.test(v) ? v : undefined)
    const letters = proteinLettersFromTitle(title)
    const wantRef = single(q.refAminoAcid)
    const wantAlt = single(q.altAminoAcid)
    if (wantRef && letters.ref && letters.ref !== wantRef) {
      rejected++
      continue
    }
    if (wantAlt && letters.alt && letters.alt !== wantAlt) {
      rejected++
      continue
    }

    const germline = r.germline_classification ?? r.clinical_significance ?? {}
    const key = `${title}|${germline.description ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)

    exact.push({
      uid: r.uid ?? uid,
      accession: r.accession ?? '',
      title,
      classification: germline.description ?? 'Not classified',
      reviewStatus: germline.review_status ?? '',
      lastEvaluated: germline.last_evaluated,
      conditions: Array.from(
        new Set((r.trait_set ?? []).map((t: any) => t.trait_name).filter(Boolean)),
      ) as string[],
    })
  }

  return { exact, searched: ids.length, rejected }
}

/** Star rating ClinVar assigns to a review status. */
export function reviewStars(status: string): number {
  const s = status.toLowerCase()
  if (s.includes('practice guideline')) return 4
  if (s.includes('reviewed by expert panel')) return 3
  if (s.includes('multiple submitters') && s.includes('no conflicts')) return 2
  if (s.includes('conflicting')) return 1
  if (s.includes('criteria provided')) return 1
  return 0
}

/* ------------------------------------------------------------------ */
/* gnomAD                                                              */
/* ------------------------------------------------------------------ */

export interface PopulationFrequency {
  id: string
  label: string
  ac: number
  an: number
  af: number
}

export interface GnomadResult {
  variantId: string
  ac: number
  an: number
  af: number
  homozygotes: number | null
  populations: PopulationFrequency[]
}

/** gnomAD v4 ancestry group labels, spelled out as the browser spells them. */
const POP_LABELS: Record<string, string> = {
  afr: 'African / African American',
  amr: 'Admixed American',
  asj: 'Ashkenazi Jewish',
  eas: 'East Asian',
  fin: 'European (Finnish)',
  nfe: 'European (non-Finnish)',
  mid: 'Middle Eastern',
  sas: 'South Asian',
  ami: 'Amish',
  remaining: 'Remaining',
}

export async function fetchGnomad(variantId: string): Promise<GnomadResult | null> {
  const query = `{
    variant(variantId: "${variantId}", dataset: gnomad_r4) {
      variant_id
      joint { ac an homozygote_count populations { id ac an } }
    }
  }`
  const t = timeout(25000)
  try {
    const res = await fetch('https://gnomad.broadinstitute.org/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal: t.signal,
    })
    if (!res.ok) throw new Error(`${res.status}`)
    const json = await res.json()
    const v = json?.data?.variant
    if (!v?.joint) return null

    const populations: PopulationFrequency[] = (v.joint.populations ?? [])
      // The API also returns per-sex breakdowns such as afr_XX; keep the groups.
      .filter((p: any) => !p.id.includes('_') && POP_LABELS[p.id])
      .map((p: any) => ({
        id: p.id,
        label: POP_LABELS[p.id] ?? p.id,
        ac: p.ac,
        an: p.an,
        af: p.an > 0 ? p.ac / p.an : 0,
      }))
      .sort((a: PopulationFrequency, b: PopulationFrequency) => b.af - a.af)

    return {
      variantId: v.variant_id,
      ac: v.joint.ac,
      an: v.joint.an,
      af: v.joint.an > 0 ? v.joint.ac / v.joint.an : 0,
      homozygotes: v.joint.homozygote_count ?? null,
      populations,
    }
  } finally {
    t.done()
  }
}

/* ------------------------------------------------------------------ */
/* AlphaFold structure                                                 */
/* ------------------------------------------------------------------ */

const structureCache = new Map<string, string>()

export async function fetchStructure(model: string, version: number): Promise<string> {
  const key = `${model}-v${version}`
  const cached = structureCache.get(key)
  if (cached) return cached

  const t = timeout(45000)
  try {
    const res = await fetch(`${ALPHAFOLD}/files/${model}-model_v${version}.pdb`, {
      signal: t.signal,
    })
    if (!res.ok) throw new Error(`Structure unavailable (${res.status})`)
    const text = await res.text()
    structureCache.set(key, text)
    return text
  } finally {
    t.done()
  }
}

/** Per-residue pLDDT, read out of the B-factor column of the AlphaFold model. */
export function plddtByResidue(pdb: string): Map<number, number> {
  const out = new Map<number, number>()
  for (const line of pdb.split('\n')) {
    if (!line.startsWith('ATOM')) continue
    const resSeq = Number(line.slice(22, 26).trim())
    const b = Number(line.slice(60, 66).trim())
    if (Number.isFinite(resSeq) && Number.isFinite(b) && !out.has(resSeq)) {
      out.set(resSeq, b)
    }
  }
  return out
}

export function plddtBand(score: number): { label: string; note: string } {
  if (score >= 90)
    return { label: 'Very high', note: 'The backbone here is modelled with high confidence.' }
  if (score >= 70)
    return { label: 'Confident', note: 'The backbone here is probably right.' }
  if (score >= 50)
    return { label: 'Low', note: 'Treat this region cautiously.' }
  return {
    label: 'Very low',
    note: 'Often a sign the region is disordered rather than badly modelled.',
  }
}
