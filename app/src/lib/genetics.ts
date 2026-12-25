/**
 * The molecular engine.
 *
 * Everything in this file is computed locally from the reference sequence —
 * no API decides what a variant does. The standard genetic code, the reading
 * frame, and the 50–55 nucleotide nonsense-mediated decay rule are implemented
 * here so the consequence can be derived and shown step by step rather than
 * asserted.
 *
 * References for the rules implemented below are listed in src/data/references.ts
 */

/** The standard genetic code (NCBI translation table 1). */
export const CODON_TABLE: Record<string, string> = {
  TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L',
  CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L',
  ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M',
  GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V',
  TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S',
  CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P',
  ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T',
  GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A',
  TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*',
  CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q',
  AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K',
  GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E',
  TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W',
  CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R',
  AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R',
  GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G',
}

export type AminoClass = 'hydrophobic' | 'polar' | 'acidic' | 'basic' | 'special' | 'stop'

export interface AminoAcid {
  code: string
  three: string
  name: string
  cls: AminoClass
}

/** Side-chain groupings as taught in standard biochemistry texts. */
export const AMINO_ACIDS: Record<string, AminoAcid> = {
  A: { code: 'A', three: 'Ala', name: 'Alanine', cls: 'hydrophobic' },
  R: { code: 'R', three: 'Arg', name: 'Arginine', cls: 'basic' },
  N: { code: 'N', three: 'Asn', name: 'Asparagine', cls: 'polar' },
  D: { code: 'D', three: 'Asp', name: 'Aspartic acid', cls: 'acidic' },
  C: { code: 'C', three: 'Cys', name: 'Cysteine', cls: 'special' },
  E: { code: 'E', three: 'Glu', name: 'Glutamic acid', cls: 'acidic' },
  Q: { code: 'Q', three: 'Gln', name: 'Glutamine', cls: 'polar' },
  G: { code: 'G', three: 'Gly', name: 'Glycine', cls: 'special' },
  H: { code: 'H', three: 'His', name: 'Histidine', cls: 'basic' },
  I: { code: 'I', three: 'Ile', name: 'Isoleucine', cls: 'hydrophobic' },
  L: { code: 'L', three: 'Leu', name: 'Leucine', cls: 'hydrophobic' },
  K: { code: 'K', three: 'Lys', name: 'Lysine', cls: 'basic' },
  M: { code: 'M', three: 'Met', name: 'Methionine', cls: 'hydrophobic' },
  F: { code: 'F', three: 'Phe', name: 'Phenylalanine', cls: 'hydrophobic' },
  P: { code: 'P', three: 'Pro', name: 'Proline', cls: 'special' },
  S: { code: 'S', three: 'Ser', name: 'Serine', cls: 'polar' },
  T: { code: 'T', three: 'Thr', name: 'Threonine', cls: 'polar' },
  W: { code: 'W', three: 'Trp', name: 'Tryptophan', cls: 'hydrophobic' },
  Y: { code: 'Y', three: 'Tyr', name: 'Tyrosine', cls: 'polar' },
  V: { code: 'V', three: 'Val', name: 'Valine', cls: 'hydrophobic' },
  '*': { code: '*', three: 'Ter', name: 'Stop', cls: 'stop' },
}

export const aa = (code: string): AminoAcid =>
  AMINO_ACIDS[code] ?? { code, three: code, name: 'Unknown', cls: 'special' }

export interface ExonSegment {
  exon: number
  cdsStart: number | null
  cdsEnd: number | null
  length: number
  coding: boolean
}

export interface GeneModel {
  symbol: string
  proteinName: string
  blurb: string
  topic: string
  description: string
  geneId: string
  transcriptId: string
  transcriptLabel: string
  assembly: string
  chromosome: string
  geneStart: number
  geneEnd: number
  strand: number
  cds: string
  protein: string
  exons: ExonSegment[]
  exonCount: number
  codingExonCount: number
  uniprot: string
  proteinLength: number
  structureLength: number
  structureMatchesTranscript: boolean
  alphafold: {
    model: string
    version: number
    meanPlddt: number
    cifUrl: string
    pdbUrl: string
    sequence: string
  }
  fetchedAt: string
}

/* ------------------------------------------------------------------ */
/* Translation                                                         */
/* ------------------------------------------------------------------ */

export interface Translation {
  /** Peptide up to but not including the first stop codon. */
  peptide: string
  /** 1-based codon number of the first stop codon, or null if none is reached. */
  stopCodon: number | null
  /** True when the reading frame runs off the end without a stop. */
  runsOff: boolean
  /** Total codons read, including the stop. */
  codonsRead: number
}

export function translate(cds: string): Translation {
  let peptide = ''
  for (let i = 0; i + 3 <= cds.length; i += 3) {
    const codon = cds.slice(i, i + 3).toUpperCase()
    const residue = CODON_TABLE[codon]
    if (residue === undefined) break
    if (residue === '*') {
      return {
        peptide,
        stopCodon: i / 3 + 1,
        runsOff: false,
        codonsRead: i / 3 + 1,
      }
    }
    peptide += residue
  }
  return {
    peptide,
    stopCodon: null,
    runsOff: true,
    codonsRead: Math.floor(cds.length / 3),
  }
}

/* ------------------------------------------------------------------ */
/* HGVS coding-sequence notation                                       */
/* ------------------------------------------------------------------ */

export type VariantKind = 'substitution' | 'deletion' | 'insertion' | 'duplication' | 'delins'

export interface Variant {
  kind: VariantKind
  /** 1-based first affected CDS position. */
  start: number
  /** 1-based last affected CDS position. */
  end: number
  /** Reference bases, for substitutions and delins. */
  ref?: string
  /** Inserted bases, for insertions and delins. */
  alt?: string
  hgvs: string
}

export class HgvsError extends Error {}

/**
 * Parse HGVS coding DNA notation, restricted to positions inside the CDS.
 * Intronic offsets (c.123+1), 5' UTR (c.-12) and 3' UTR (c.*5) positions are
 * rejected rather than guessed at, because this engine only models the CDS.
 */
export function parseHgvs(input: string, cdsLength: number): Variant {
  let text = input.trim().replace(/\s+/g, '')
  if (!text) throw new HgvsError('Enter a variant, for example c.20A>T')

  // Allow a transcript prefix such as ENST00000335295.5:c.20A>T
  const colon = text.lastIndexOf(':')
  if (colon !== -1) text = text.slice(colon + 1)
  if (!text.toLowerCase().startsWith('c.')) {
    if (/^[0-9]/.test(text)) text = `c.${text}`
    else throw new HgvsError('Use coding notation that starts with c.')
  }
  const body = text.slice(2)

  if (/[+\-*]/.test(body)) {
    throw new HgvsError(
      'This tool models the coding sequence only. Intronic (c.123+1) and UTR (c.-20, c.*5) positions are outside it.',
    )
  }

  const inRange = (pos: number) => {
    if (!Number.isFinite(pos) || pos < 1 || pos > cdsLength) {
      throw new HgvsError(`Position ${pos} is outside the coding sequence (1–${cdsLength}).`)
    }
    return pos
  }

  let m: RegExpMatchArray | null

  // Substitution: 20A>T
  if ((m = body.match(/^(\d+)([ACGT])>([ACGT])$/i))) {
    const pos = inRange(Number(m[1]))
    return {
      kind: 'substitution',
      start: pos,
      end: pos,
      ref: m[2].toUpperCase(),
      alt: m[3].toUpperCase(),
      hgvs: `c.${pos}${m[2].toUpperCase()}>${m[3].toUpperCase()}`,
    }
  }

  // Deletion-insertion: 20delinsAGC or 20_22delinsAGC
  if ((m = body.match(/^(\d+)(?:_(\d+))?delins([ACGT]+)$/i))) {
    const start = inRange(Number(m[1]))
    const end = m[2] ? inRange(Number(m[2])) : start
    if (end < start) throw new HgvsError('The range end comes before its start.')
    const alt = m[3].toUpperCase()
    return {
      kind: 'delins',
      start,
      end,
      alt,
      hgvs: `c.${start}${end !== start ? `_${end}` : ''}delins${alt}`,
    }
  }

  // Deletion: 1521_1523del, 1521del, 1521_1523delTTC
  if ((m = body.match(/^(\d+)(?:_(\d+))?del([ACGT]*)$/i))) {
    const start = inRange(Number(m[1]))
    const end = m[2] ? inRange(Number(m[2])) : start
    if (end < start) throw new HgvsError('The range end comes before its start.')
    return {
      kind: 'deletion',
      start,
      end,
      hgvs: `c.${start}${end !== start ? `_${end}` : ''}del`,
    }
  }

  // Duplication: 123dup, 123_125dup
  if ((m = body.match(/^(\d+)(?:_(\d+))?dup([ACGT]*)$/i))) {
    const start = inRange(Number(m[1]))
    const end = m[2] ? inRange(Number(m[2])) : start
    if (end < start) throw new HgvsError('The range end comes before its start.')
    return {
      kind: 'duplication',
      start,
      end,
      hgvs: `c.${start}${end !== start ? `_${end}` : ''}dup`,
    }
  }

  // Insertion: 123_124insAGC
  if ((m = body.match(/^(\d+)_(\d+)ins([ACGT]+)$/i))) {
    const start = inRange(Number(m[1]))
    const end = inRange(Number(m[2]))
    if (end !== start + 1) {
      throw new HgvsError('An insertion must name two neighbouring positions, such as c.123_124insA.')
    }
    const alt = m[3].toUpperCase()
    return { kind: 'insertion', start, end, alt, hgvs: `c.${start}_${end}ins${alt}` }
  }

  throw new HgvsError(
    'Could not read that. Supported: c.20A>T, c.1521_1523del, c.123dup, c.123_124insAG, c.20delinsGG',
  )
}

/** Apply a parsed variant to the reference CDS. */
export function applyVariant(cds: string, variant: Variant): string {
  const { kind, start, end } = variant
  const before = cds.slice(0, start - 1)
  const span = cds.slice(start - 1, end)
  const after = cds.slice(end)

  switch (kind) {
    case 'substitution':
      return before + (variant.alt ?? '') + after
    case 'deletion':
      return before + after
    case 'delins':
      return before + (variant.alt ?? '') + after
    case 'duplication':
      return before + span + span + after
    case 'insertion':
      return cds.slice(0, start) + (variant.alt ?? '') + cds.slice(start)
  }
}

/** Check that the reference base named in an HGVS string is the real one. */
export function checkReference(
  cds: string,
  variant: Variant,
): { ok: true } | { ok: false; expected: string; found: string } {
  if (variant.kind !== 'substitution' || !variant.ref) return { ok: true }
  const found = cds[variant.start - 1]?.toUpperCase()
  if (found !== variant.ref) {
    return { ok: false, expected: variant.ref, found: found ?? '?' }
  }
  return { ok: true }
}

/* ------------------------------------------------------------------ */
/* Consequence                                                         */
/* ------------------------------------------------------------------ */

export type ConsequenceTerm =
  | 'synonymous_variant'
  | 'missense_variant'
  | 'stop_gained'
  | 'stop_lost'
  | 'start_lost'
  | 'frameshift_variant'
  | 'inframe_deletion'
  | 'inframe_insertion'

export interface NmdVerdict {
  /** Null when there is no premature stop to judge. */
  predicted: boolean | null
  reason: string
  /** CDS position of the last exon–exon junction, if the gene has one. */
  lastJunction: number | null
  /** Distance from the premature stop to that junction, in nucleotides. */
  distance: number | null
}

export interface Consequence {
  term: ConsequenceTerm
  /** Short sentence in plain language. */
  summary: string
  /** HGVS protein notation, e.g. p.Glu7Val. */
  hgvsProtein: string
  /** 1-based residue the change starts at. */
  residue: number
  /** Residues to highlight on the structure. */
  affectedResidues: number[]
  refAminoAcid?: string
  altAminoAcid?: string
  frameshift: boolean
  /** Length of the protein that is actually made. */
  mutantLength: number
  referenceLength: number
  lengthChange: number
  nmd: NmdVerdict
  mutantPeptide: string
  mutantCds: string
  /** Codons from the frameshift point to the new stop. */
  newTail?: string
}

/** CDS coordinate of the final exon–exon junction, or null for single-exon CDS. */
export function lastExonJunction(gene: GeneModel): number | null {
  const coding = gene.exons.filter((e) => e.coding && e.cdsEnd !== null)
  if (coding.length < 2) return null
  return coding[coding.length - 2].cdsEnd
}

/**
 * The 50–55 nucleotide rule: a premature termination codon more than ~50 nt
 * upstream of the final exon–exon junction leaves an exon junction complex
 * downstream of the stop, which marks the transcript for nonsense-mediated
 * decay. A stop in the last exon, or within ~50 nt of that junction, escapes.
 */
const NMD_WINDOW = 50

export function judgeNmd(gene: GeneModel, stopCodon: number | null): NmdVerdict {
  const junction = lastExonJunction(gene)
  if (stopCodon === null) {
    return {
      predicted: null,
      reason: 'No stop codon is reached inside the coding sequence.',
      lastJunction: junction,
      distance: null,
    }
  }
  const stopNt = (stopCodon - 1) * 3 + 1
  if (junction === null) {
    return {
      predicted: false,
      reason:
        'This transcript has a single coding exon, so there is no downstream exon junction to mark the transcript. Nonsense-mediated decay does not apply.',
      lastJunction: null,
      distance: null,
    }
  }
  const distance = junction - stopNt
  if (distance > NMD_WINDOW) {
    return {
      predicted: true,
      reason: `The new stop sits ${distance} nucleotides upstream of the last exon–exon junction, beyond the ~50 nt window, so the transcript is predicted to be degraded before much protein is made.`,
      lastJunction: junction,
      distance,
    }
  }
  return {
    predicted: false,
    reason:
      distance < 0
        ? `The new stop lies in the final exon, ${Math.abs(distance)} nucleotides past the last junction, so no exon junction complex remains downstream and the transcript escapes decay.`
        : `The new stop is only ${distance} nucleotides upstream of the last junction, inside the ~50 nt window, so the transcript escapes decay.`,
    lastJunction: junction,
    distance,
  }
}

const describeResidue = (code: string, pos: number) => `${aa(code).three}${pos}`

export function analyse(gene: GeneModel, variant: Variant): Consequence {
  const refCds = gene.cds
  const mutantCds = applyVariant(refCds, variant)
  const refTranslation = translate(refCds)
  const mutTranslation = translate(mutantCds)

  const refPeptide = refTranslation.peptide
  const mutPeptide = mutTranslation.peptide

  const lengthDelta = mutantCds.length - refCds.length
  const frameshift = lengthDelta % 3 !== 0

  // First residue where the two peptides diverge (1-based).
  let diverge = 0
  const limit = Math.min(refPeptide.length, mutPeptide.length)
  while (diverge < limit && refPeptide[diverge] === mutPeptide[diverge]) diverge++
  const residue = diverge + 1

  // Nonsense-mediated decay only has something to act on when translation now
  // stops earlier than it should. A missense or silent change still ends at the
  // normal stop codon, and judging that against the decay rule would describe
  // the healthy transcript as though something had gone wrong with it.
  const premature =
    mutTranslation.stopCodon !== null &&
    (refTranslation.stopCodon === null || mutTranslation.stopCodon < refTranslation.stopCodon)

  const nmd: NmdVerdict = premature
    ? judgeNmd(gene, mutTranslation.stopCodon)
    : {
        predicted: null,
        reason:
          'Translation still ends at the normal stop codon, so there is no premature stop for the cell to detect.',
        lastJunction: lastExonJunction(gene),
        distance: null,
      }
  const base = {
    referenceLength: refPeptide.length,
    mutantLength: mutPeptide.length,
    lengthChange: mutPeptide.length - refPeptide.length,
    nmd,
    mutantPeptide: mutPeptide,
    mutantCds,
    frameshift,
  }

  // Start codon lost
  if (variant.start <= 3 && mutantCds.slice(0, 3).toUpperCase() !== 'ATG') {
    return {
      ...base,
      term: 'start_lost',
      summary:
        'The start codon is destroyed. Ribosomes have no correct place to begin, so this protein is not made from this transcript.',
      hgvsProtein: 'p.Met1?',
      residue: 1,
      affectedResidues: [1],
      refAminoAcid: 'M',
    }
  }

  if (frameshift) {
    const newTail = mutPeptide.slice(diverge)
    const stopOffset = mutPeptide.length - diverge + 1
    const first = mutPeptide[diverge] ?? '*'
    return {
      ...base,
      term: 'frameshift_variant',
      summary: `The reading frame shifts from codon ${residue}. Every codon after this point is read differently, and translation stops ${
        mutTranslation.stopCodon === null
          ? 'only when the sequence runs out'
          : `at codon ${mutTranslation.stopCodon}`
      }.`,
      hgvsProtein: `p.${describeResidue(refPeptide[diverge] ?? 'X', residue)}${
        aa(first).three
      }fs*${stopOffset}`,
      residue,
      affectedResidues: rangeTo(residue, refPeptide.length),
      refAminoAcid: refPeptide[diverge],
      altAminoAcid: first,
      newTail,
    }
  }

  // In-frame changes
  if (variant.kind === 'substitution' || variant.kind === 'delins') {
    const refRes = refPeptide[diverge]
    const altRes = mutPeptide[diverge]

    if (diverge >= limit && refPeptide.length === mutPeptide.length) {
      return {
        ...base,
        term: 'synonymous_variant',
        summary:
          'The base changes but the codon still specifies the same amino acid. The protein sequence is unchanged.',
        hgvsProtein: `p.(=)`,
        residue: Math.ceil(variant.start / 3),
        affectedResidues: [Math.ceil(variant.start / 3)],
      }
    }

    // Stop gained: mutant translation terminates where reference continued
    if (mutTranslation.stopCodon !== null && mutPeptide.length < refPeptide.length) {
      return {
        ...base,
        term: 'stop_gained',
        summary: `A stop codon appears at codon ${mutTranslation.stopCodon}, cutting the protein ${
          refPeptide.length - mutPeptide.length
        } residues short of its normal ${refPeptide.length}.`,
        hgvsProtein: `p.${describeResidue(refRes ?? 'X', residue)}Ter`,
        residue,
        affectedResidues: rangeTo(residue, refPeptide.length),
        refAminoAcid: refRes,
        altAminoAcid: '*',
      }
    }

    // Stop lost: reference stopped, mutant reads through
    if (mutPeptide.length > refPeptide.length) {
      return {
        ...base,
        term: 'stop_lost',
        summary: `The normal stop codon is read as an amino acid, so translation continues for ${
          mutPeptide.length - refPeptide.length
        } extra residues.`,
        hgvsProtein: `p.Ter${refPeptide.length + 1}${aa(
          mutPeptide[refPeptide.length] ?? 'X',
        ).three}ext*?`,
        residue: refPeptide.length + 1,
        affectedResidues: [refPeptide.length],
        refAminoAcid: '*',
        altAminoAcid: mutPeptide[refPeptide.length],
      }
    }

    return {
      ...base,
      term: 'missense_variant',
      summary: `${aa(refRes).name} at position ${residue} is replaced by ${aa(altRes).name}. ${describeSwap(
        refRes,
        altRes,
      )}`,
      hgvsProtein: `p.${describeResidue(refRes, residue)}${aa(altRes).three}`,
      residue,
      affectedResidues: [residue],
      refAminoAcid: refRes,
      altAminoAcid: altRes,
    }
  }

  // In-frame indels
  const removed = refPeptide.length - mutPeptide.length
  if (removed > 0) {
    const last = residue + removed - 1
    return {
      ...base,
      term: 'inframe_deletion',
      summary: `${removed} amino acid${removed > 1 ? 's are' : ' is'} removed from the chain while the reading frame stays intact. The rest of the protein is unchanged.`,
      hgvsProtein:
        removed === 1
          ? `p.${describeResidue(refPeptide[diverge], residue)}del`
          : `p.${describeResidue(refPeptide[diverge], residue)}_${describeResidue(
              refPeptide[diverge + removed - 1],
              last,
            )}del`,
      residue,
      affectedResidues: rangeTo(residue, last),
      refAminoAcid: refPeptide[diverge],
    }
  }

  const added = mutPeptide.length - refPeptide.length
  return {
    ...base,
    term: 'inframe_insertion',
    summary: `${added} amino acid${added > 1 ? 's are' : ' is'} added to the chain without disturbing the reading frame.`,
    hgvsProtein: `p.${describeResidue(refPeptide[diverge - 1] ?? 'X', residue - 1)}_${describeResidue(
      refPeptide[diverge] ?? 'X',
      residue,
    )}ins${mutPeptide
      .slice(diverge, diverge + added)
      .split('')
      .map((c) => aa(c).three)
      .join('')}`,
    residue,
    affectedResidues: rangeTo(residue, residue + added - 1),
    altAminoAcid: mutPeptide[diverge],
  }
}

function rangeTo(start: number, end: number): number[] {
  const out: number[] = []
  for (let i = start; i <= end && out.length < 4000; i++) out.push(i)
  return out
}

function describeSwap(ref: string, alt: string): string {
  const a = aa(ref)
  const b = aa(alt)
  if (a.cls === b.cls) {
    return `Both are ${a.cls} residues, so the chemistry at that position changes little.`
  }
  if (a.cls === 'acidic' && b.cls === 'basic') return 'The side chain flips from negative to positive charge.'
  if (a.cls === 'basic' && b.cls === 'acidic') return 'The side chain flips from positive to negative charge.'
  if (b.cls === 'special' && alt === 'P')
    return 'Proline is introduced, which kinks the backbone and often breaks helices and sheets.'
  if (b.cls === 'special' && alt === 'G')
    return 'Glycine is introduced, which gives the backbone far more freedom to bend.'
  if (a.cls === 'hydrophobic' && (b.cls === 'acidic' || b.cls === 'basic'))
    return 'A water-avoiding residue becomes a charged one, which is poorly tolerated inside a folded core.'
  if ((a.cls === 'acidic' || a.cls === 'basic') && b.cls === 'hydrophobic')
    return 'A charged residue becomes water-avoiding, which can change how the surface interacts with its partners.'
  return `A ${a.cls} residue becomes a ${b.cls} one.`
}

/** Genomic coordinate of a CDS position, honouring transcript strand. */
export function describeTranscript(gene: GeneModel): string {
  return `${gene.transcriptId} · ${gene.transcriptLabel} · chromosome ${gene.chromosome} (${
    gene.strand === 1 ? 'forward' : 'reverse'
  } strand, ${gene.assembly})`
}

/** Which coding exon a CDS position falls in. */
export function exonAt(gene: GeneModel, cdsPos: number): ExonSegment | null {
  return (
    gene.exons.find(
      (e) => e.coding && e.cdsStart !== null && cdsPos >= e.cdsStart && cdsPos <= (e.cdsEnd ?? 0),
    ) ?? null
  )
}
