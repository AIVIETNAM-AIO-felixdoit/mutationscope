<p align="center">
  <img src="docs/banner.png" alt="MutationScope: deleting two bases in BRCA1 shifts the reading frame and ends the protein at codon 39 of 1863" width="100%">
</p>

# MutationScope

**Change one base in a real human gene and follow it all the way to the fold: the codon, the protein, the decay rule that decides whether the protein is ever built, and the residue it lands on in the predicted structure.**

[![demo](https://img.shields.io/badge/demo-mutationscope-2e9e4f)](https://aivietnam-aio-felixdoit.github.io/mutationscope/)
[![demo video](https://img.shields.io/badge/demo%20video-2%20min-ff0000?logo=youtube&logoColor=white)](https://youtu.be/YyDyUSkZoKA)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![GenomeX](https://img.shields.io/badge/GenomeX-2026-d23b2e)](https://genomex.devpost.com/)
[![licence](https://img.shields.io/badge/licence-MIT-10211c)](LICENSE)

- **[Live demo](https://aivietnam-aio-felixdoit.github.io/mutationscope/)**: runs in the browser, no account, no install
- **[Demo video](https://youtu.be/YyDyUSkZoKA)** (2 min 02 s): the sickle cell base, a BRCA1 frameshift, and the evidence check
- **[Devpost submission](https://devpost.com/software/mutationscope)**: write-up, gallery and the materials archive
- Built from scratch during **[GenomeX 2026](https://genomex.devpost.com/)** (Devpost, submitted December 26, 2026)
- Six real human genes, read from Ensembl at build time, with structures from AlphaFold
- Themes: Genetics and Heredity, Genomics and Bioinformatics, Genetic Disorders

## The problem

In the beta globin gene, the twentieth base of the coding sequence is **A**. Change it to **T** and the seventh codon reads GTG instead of GAG. Valine replaces glutamic acid, and that one swap is sickle cell disease.

Change the base three positions later instead, and nothing happens at all. The codon still means the same amino acid.

Students meet this as three separate facts: a codon table to memorise, a diagram of transcription, and a list of named diseases. The step that actually matters, the one where a letter becomes a consequence, is the step nobody gets to watch. Genome browsers show the data but assume you already know what a frameshift does. Teaching animations show the mechanism but with invented sequences, so nothing can be looked up afterwards.

MutationScope closes that gap. The sequence is the real one, the structure is the real one, and the clinical record is whatever ClinVar actually holds, including nothing at all.

## What it does

You pick a gene, change a base, and the page works out what happens next. Nothing is pre-computed: the genetic code, the reading frame and the decay rule all run in the browser against the reference sequence.

| Coding sequence | Consequence | Evidence |
| --- | --- | --- |
| ![The coding sequence of HBB with codon 7 changed from GAG to GTG, and the amino acid row beneath reading Val instead of Glu](docs/screenshot-sequence.png) | ![A frameshift report showing p.Glu23Valfs*17 and a protein 38 residues long instead of 1863](docs/screenshot-consequence.png) | ![A ClinVar result reading Pathogenic with two review stars for NM_000518.5(HBB):c.118C>T](docs/screenshot-evidence.png) |

A session runs in six steps:

1. Choose one of six genes. Each opens on its real coding sequence and the predicted fold of the protein it makes.
2. Click any base to change it, or write the change in coding notation such as `c.1521_1523del`.
3. Read the codon row underneath. It shows what the ribosome reads after the change, with every altered codon marked.
4. Read the consequence: which kind of change it is, the protein notation, and how much of the protein still gets made.
5. When translation now stops early, read the decay verdict and the arithmetic behind it, measured against the last exon junction.
6. Check the evidence column: whether a laboratory has ever classified this exact variant, how often it occurs across human populations, and whether an independent predictor agrees.

Deletions, duplications, insertions and deletion-insertions are all supported, not just single-base swaps. A silent change is reported as silent. A change at the start codon is reported as a start loss. Intronic positions are refused with an explanation rather than guessed at, because the engine models the coding sequence only.

## How it works

The analysis is deterministic and local. The evidence is live and attributed.

```mermaid
flowchart LR
  A[Reference CDS<br/>from Ensembl] --> B[Apply the variant]
  B --> C[Translate with the<br/>standard genetic code]
  C --> D{Stops early?}
  D -- yes --> E[50-55 nt rule<br/>against last exon junction]
  D -- no --> F[Classify the<br/>amino acid change]
  E --> G[Consequence report]
  F --> G
  G --> H[Highlight the residue<br/>on the AlphaFold model]
  G --> I[Look up ClinVar,<br/>gnomAD and VEP]
```

The code is small enough to read in one sitting:

- [`app/src/lib/genetics.ts`](app/src/lib/genetics.ts): the genetic code, the HGVS parser, translation, and the nonsense-mediated decay rule
- [`app/src/lib/api.ts`](app/src/lib/api.ts): the live lookups, and the matching that decides whether a database record really describes this variant
- [`app/scripts/prefetch.mjs`](app/scripts/prefetch.mjs): builds the six gene models from Ensembl and AlphaFold, and checks that the two agree
- [`app/src/components/SequenceLane.tsx`](app/src/components/SequenceLane.tsx): the clickable codon view
- [`app/src/components/StructureView.tsx`](app/src/components/StructureView.tsx): the structure, coloured by model confidence
- [`app/src/data/references.ts`](app/src/data/references.ts): every rule and database cited, with what each one is used for

Matching a variant to a database record is the part that took the most care. A plain text search of a gene plus a coding change also returns haplotypes that merely contain the variant, and unrelated variants from the same gene. A dbSNP identifier pins down a position but not an allele: `rs11549407` covers `c.118C>T`, `c.118C>A` and `c.118C>G`, and they do not carry the same classification. A record is only accepted when the change in length matches and, for a substitution, the allele pair matches too, allowing for the strand the transcript sits on.

## What is real and what is simulated

| Part | Status |
| --- | --- |
| Coding sequences, exon structure, proteins | Real, from Ensembl, fetched at build time |
| Protein structures and per-residue confidence | Real, from the AlphaFold Protein Structure Database |
| Translation, reading frame, decay verdict | Computed in the browser from the reference sequence |
| Clinical classifications | Real, from ClinVar, fetched when you ask |
| Population frequencies | Real, from gnomAD v4, fetched when you ask |
| Second opinion on each variant | Real, from Ensembl VEP, fetched when you ask |
| Whether a variant causes disease | Never decided here. The tool reports what ClinVar holds and says so when ClinVar holds nothing |

The structure shown is a prediction of the normal protein, not a model of the mutant. Changing a base does not re-fold anything; it marks the residue the change lands on. A frameshift greys out the part that is never built. Predicting the mutant fold is a different and much harder problem, and pretending otherwise would be the most tempting mistake this tool could make.

## Run it locally

Node 20 or newer.

```bash
cd app
npm install
npm run dev          # http://localhost:5173
```

The six gene models are committed, so the app runs offline for everything except the evidence column. To rebuild them from Ensembl and AlphaFold:

```bash
node scripts/prefetch.mjs
```

There are no environment variables and no API keys. Every data source is public and unauthenticated.

## Checks

```bash
cd app
npx tsc --noEmit -p tsconfig.app.json   # types
node scripts/verify-engine.mjs          # the engine against known variants
node scripts/verify-notable.mjs         # every shipped variant against Ensembl VEP
node scripts/verify-clinvar.mjs         # the database matching, including negative controls
```

`verify-engine.mjs` runs six variants whose consequences are established in the literature, and first checks that translating the reference sequence reproduces the protein Ensembl published for it. It reproduces the published protein notation exactly in all six, including `p.Phe508del` for the common cystic fibrosis allele and `p.Glu23Valfs*17` for BRCA1 185delAG.

`verify-notable.mjs` runs all sixteen shipped variants through the local engine and through Ensembl VEP and compares them. The two agree on all sixteen, which matters because they are independent: one runs in this repository, the other on Ensembl's servers.

`verify-clinvar.mjs` runs the same sixteen plus two invented variants that should have no record anywhere. All sixteen resolve to the correct ClinVar record, and both invented variants correctly return nothing. The log also reports how many nearby records were rejected for each lookup, which is usually most of them: the HBB sickle cell search returns ten records and keeps one.

The deployed site was also tested from the outside by [ArgosX](https://getargosx.com/) on 26 December 2026, which drove it in a browser and scored it 100 out of 100 with no critical or high findings. That scan covers the public surface of the live app — security headers, exposed secrets, accessibility, page speed — and is an automated assessment, not an accredited audit. Accessibility is checked against WCAG 2 AA with axe-core across all six genes and every kind of variant.

## Bugs I fixed

The first version of the decay panel ran the 50-55 nucleotide rule on every variant, including those that change one amino acid and leave the stop codon where it was. It would cheerfully report that a healthy transcript "escapes destruction", which is true but meaningless, and it implied a premature stop existed when none did. The rule now only runs when translation genuinely ends earlier than it should.

The ClinVar lookup originally searched by gene and coding change and took the first hit. For the sickle cell variant that first hit was `c.380_396del`, an unrelated frameshift classified as pathogenic. The tool would have printed a real clinical classification belonging to a different variant. Switching to dbSNP identifiers fixed the gene-level noise but introduced a worse failure, because one identifier covers several alleles at a position: a query for `c.68_69del` in BRCA1 came back with the record for `c.68_69dup`, the opposite event. The fix compares the change in length and the allele pair, and is covered by the negative controls above.

Three of the six proteins are numbered differently by ClinVar than by the transcript this tool uses. G6PD is the clearest: the change written `c.563C>T` here is filed by ClinVar as `c.653C>T`, because the reference transcript it measures from is thirty codons longer. Rather than hide the mismatch, the evidence panel shows both notations and explains that they describe the same base of the same chromosome.

## Limitations

- **Only the coding sequence is modelled.** Intronic positions, splice sites and untranslated regions are refused with a message rather than analysed. Many real disease variants live there.
- **The mutant protein is not re-folded.** The structure is AlphaFold's model of the normal protein with the affected residue marked. For a missense change in a buried position, the real consequence to the fold is not visible here.
- **Six genes, not the genome.** Each one is committed as a prefetched model. Adding a gene means running the prefetch script, not typing a name into the app.
- **No ACMG classification.** The tool reports what ClinVar holds and does not attempt to classify anything itself. That work needs family and functional evidence this tool has no access to.
- **The evidence column needs the internet.** When ClinVar, gnomAD or Ensembl cannot be reached, the panel says so, and the analysis on the left still works because it never depended on them.
- **Not a clinical instrument.** It is built for learning how a change in DNA becomes a change in protein, and nothing in it should inform a decision about anyone's health.

## What's next

1. Support splice-site positions, at least well enough to say that a change at `c.123+1` destroys a donor site.
2. Let two variants be applied at once, so compound heterozygotes and the haplotypes ClinVar files can be examined properly.
3. Pull per-residue conservation across species and show it beside the model confidence, so a change at a conserved position reads differently from one at a variable one.
4. Add a comparison view that lines up every shipped variant in a gene against its frequency and classification.

## Built with

Vite, React, TypeScript and Tailwind for the application. [3Dmol.js](https://3dmol.csb.pitt.edu/) renders the structures.

Data and methods: [Ensembl](https://rest.ensembl.org/) and the [Variant Effect Predictor](https://www.ensembl.org/info/docs/tools/vep/index.html); [ClinVar](https://www.ncbi.nlm.nih.gov/clinvar/) and [dbSNP](https://www.ncbi.nlm.nih.gov/snp/) at NCBI; [gnomAD v4](https://gnomad.broadinstitute.org/); the [AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk/). The full citation list, including the papers behind the decay rule and the HGVS notation, is in the Sources panel of the app and in [`app/src/data/references.ts`](app/src/data/references.ts).

Released under the [MIT licence](LICENSE).
