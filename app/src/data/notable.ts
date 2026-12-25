/**
 * Starting points, not conclusions.
 *
 * Each entry names a variant that appears repeatedly in the genetics
 * literature. The short note describes why it is historically interesting; it
 * never states a clinical classification. The classification shown in the app
 * always comes from ClinVar at the moment of lookup, so this file cannot put a
 * stale or wrong verdict on screen.
 *
 * Every entry below was checked against ClinVar and Ensembl VEP with
 * scripts/verify-notable.mjs before it was added.
 */

export interface NotableVariant {
  gene: string
  hgvs: string
  /** The name the literature uses, where there is a well-known one. */
  alias?: string
  note: string
}

export const NOTABLE: NotableVariant[] = [
  {
    gene: 'HBB',
    hgvs: 'c.20A>T',
    alias: 'HbS',
    note: 'The change behind sickle cell disease, and the first human disease traced to one amino acid.',
  },
  {
    gene: 'HBB',
    hgvs: 'c.118C>T',
    note: 'A stop codon early in the second exon. Watch what the decay rule does with it.',
  },
  {
    gene: 'HBB',
    hgvs: 'c.79G>A',
    alias: 'HbE',
    note: 'One of the most common haemoglobin variants worldwide, concentrated in Southeast Asia.',
  },
  {
    gene: 'CFTR',
    hgvs: 'c.1521_1523del',
    alias: 'F508del',
    note: 'Three bases vanish, the frame survives, and the protein still fails to fold.',
  },
  {
    gene: 'CFTR',
    hgvs: 'c.1624G>T',
    alias: 'G542X',
    note: 'A nonsense change far from the end of the transcript.',
  },
  {
    gene: 'CFTR',
    hgvs: 'c.350G>A',
    alias: 'R117H',
    note: 'A missense change whose effect depends on what sits beside it on the same chromosome.',
  },
  {
    gene: 'TP53',
    hgvs: 'c.818G>A',
    alias: 'R273H',
    note: 'A hotspot that sits exactly where p53 grips DNA.',
  },
  {
    gene: 'TP53',
    hgvs: 'c.743G>A',
    alias: 'R248Q',
    note: 'Another DNA-contact hotspot, a few turns away from 273.',
  },
  {
    gene: 'TP53',
    hgvs: 'c.637C>T',
    alias: 'R213X',
    note: 'A premature stop in the middle of the DNA-binding domain.',
  },
  {
    gene: 'BRCA1',
    hgvs: 'c.68_69del',
    alias: '185delAG',
    note: 'Two bases removed near the start. The frameshift ends the protein within twenty codons.',
  },
  {
    gene: 'BRCA1',
    hgvs: 'c.5266dup',
    alias: '5382insC',
    note: 'A duplicated base late in the gene. Compare its decay verdict with 185delAG.',
  },
  {
    gene: 'BRCA1',
    hgvs: 'c.181T>G',
    alias: 'C61G',
    note: 'A missense change inside the zinc-binding RING domain.',
  },
  {
    gene: 'PAH',
    hgvs: 'c.1222C>T',
    alias: 'R408W',
    note: 'The most frequently reported phenylketonuria variant in Europe.',
  },
  {
    gene: 'PAH',
    hgvs: 'c.782G>A',
    alias: 'R261Q',
    note: 'A missense change that leaves partial enzyme activity.',
  },
  {
    gene: 'G6PD',
    hgvs: 'c.202G>A',
    alias: 'G6PD A-',
    note: 'Common across sub-Saharan Africa. Check how its frequency varies between groups.',
  },
  {
    gene: 'G6PD',
    hgvs: 'c.563C>T',
    alias: 'G6PD Mediterranean',
    note: 'Reaches high frequency around the Mediterranean and into South Asia.',
  },
]

export const notableFor = (gene: string) => NOTABLE.filter((v) => v.gene === gene)
