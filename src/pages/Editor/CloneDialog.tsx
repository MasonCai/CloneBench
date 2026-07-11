import "./CloneDialog.css";

import { Button, Dialog, TextArea } from "@blueprintjs/core";
import { type ReactNode, useState } from "react";

import * as Dseq from "@/features/cloning/dseq.js";
import { gibsonAssembly } from "@/features/cloning/gibsonAssembly.js";
import { goldenGate } from "@/features/cloning/goldenGate.js";
import { restrictionClone } from "@/features/cloning/restrictionClone.js";
import { ENZYMES } from "@/features/enzymes/restrictionEnzymes.js";
import { langFormat } from "@/lang";

import { PlasmidGlyph } from "../Library/PlasmidGlyph";

const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

type Method = "gibson" | "goldengate" | "restriction";
type Enzyme = { name: string; cutTop: number; length: number };

const ALL_ENZYMES = ENZYMES as unknown as Enzyme[];
// Type IIS enzymes cut downstream of their site (cutTop offset >= site length).
const TYPE_IIS: Enzyme[] = ALL_ENZYMES.filter((e) => e.cutTop >= e.length);
// Common restriction-cloning enzymes offered for a digest+ligate clone.
const COMMON_RE: Enzyme[] = [
  "EcoRI",
  "BamHI",
  "HindIII",
  "XhoI",
  "SalI",
  "XbaI",
  "SpeI",
  "NheI",
  "NotI",
  "NcoI",
  "NdeI",
  "KpnI",
  "SacI",
  "PstI",
]
  .map((n) => ALL_ENZYMES.find((e) => e.name === n))
  .filter((e): e is Enzyme => Boolean(e));

// Working, pre-loaded examples so each method demos a successful assembly.
// Gibson: two fragments sharing 20 bp homologies -> 72 bp circle.
// Golden Gate: two BsaI parts (GGTCTC...GAGACC) releasing 13 nt inserts that
// ligate into a 26 bp scarless circle.
const ggPart = (left: string, cargo: string, right: string) =>
  `GGTCTCA${left}${cargo}${right}TGAGACC`;
const EXAMPLES: Record<Method, string[]> = {
  gibson: [
    "ACGTACGTACGTACGTACGT" + "GCATGCATGCATGCAT" + "TTGGCCAATTGGCCAATTGG",
    "TTGGCCAATTGGCCAATTGG" + "TTAATTAATTAATTAA" + "ACGTACGTACGTACGTACGT",
  ],
  goldengate: [
    ggPart("AATG", "CCCAAATTT", "GCTT"),
    ggPart("GCTT", "GGGTTTAAA", "AATG"),
  ],
  // Restriction: a vector circle and an insert, both with EcoRI + BamHI sites,
  // for a directional double-digest clone (-> 43 bp circular product).
  restriction: [
    "GAATTCAA" + "GGATCC" + "TTTTCCCCAAAAGGGG",
    "GAATTC" + "ATGAAACCCGGGTTT" + "GGATCC",
  ],
};

const clean = (s: string) => s.toUpperCase().replace(/[^ACGTN]/g, "");

type Outcome =
  | { ok: true; length: number; circular: boolean; detail: string }
  | { ok: false; reason: string }
  | null;

const CloneDialog = ({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) => {
  const [method, setMethod] = useState<Method>("gibson");
  const [enzyme, setEnzyme] = useState("BsaI");
  const [reEnzymes, setReEnzymes] = useState<Set<string>>(
    new Set(["EcoRI", "BamHI"]),
  );
  const [fragments, setFragments] = useState<string[]>(EXAMPLES.gibson);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const toggleReEnzyme = (name: string) =>
    setReEnzymes((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  const switchMethod = (m: Method) => {
    setMethod(m);
    setFragments(EXAMPLES[m]);
    setOutcome(null);
  };

  const setFragment = (i: number, value: string) =>
    setFragments((prev) => prev.map((f, j) => (j === i ? value : f)));
  const addFragment = () => setFragments((prev) => [...prev, ""]);
  const removeFragment = (i: number) =>
    setFragments((prev) => prev.filter((_, j) => j !== i));

  const assemble = () => {
    const seqs = fragments.map(clean).filter((f) => f.length > 0);
    if (seqs.length < 2) {
      setOutcome({ ok: false, reason: langFormat("clone.needTwo") });
      return;
    }
    let product: { circular?: boolean } | null = null;
    let reason: string | undefined;
    let detail = "";
    if (method === "gibson") {
      const r = gibsonAssembly(
        seqs.map((f) => Dseq.fromBlunt(f)),
        { circular: true },
      ) as {
        product: { circular?: boolean } | null;
        overlaps?: { len: number }[];
        reason?: string;
      };
      product = r.product;
      reason = r.reason;
      detail = langFormat("clone.overlaps", {
        list: (r.overlaps ?? []).map((o) => `${o.len}`).join(", "),
      });
    } else if (method === "goldengate") {
      const enz = TYPE_IIS.find((e) => e.name === enzyme);
      const r = goldenGate(seqs, enz, { circular: true }) as {
        product: { circular?: boolean } | null;
        insertLengths?: number[];
        reason?: string;
      };
      product = r.product;
      reason = r.reason;
      detail = langFormat("clone.parts", {
        count: (r.insertLengths ?? []).length,
      });
    } else {
      const enzymes = COMMON_RE.filter((e) => reEnzymes.has(e.name));
      if (enzymes.length === 0) {
        setOutcome({ ok: false, reason: langFormat("clone.needEnzyme") });
        return;
      }
      const r = restrictionClone({
        vector: { sequence: seqs[0], circular: true },
        insert: { sequence: seqs[1], circular: false },
        enzymes,
      }) as {
        product: { circular?: boolean } | null;
        junctions?: unknown[];
        reason?: string;
      };
      product = r.product;
      reason = r.reason;
      detail = langFormat("clone.junctions", {
        count: (r.junctions ?? []).length,
      });
    }
    if (!product) {
      setOutcome({ ok: false, reason: reason || langFormat("clone.failed") });
      return;
    }
    setOutcome({
      ok: true,
      length: Dseq.length(product) as number,
      circular: Boolean(product.circular),
      detail,
    });
  };

  const fragLabel = (i: number) => {
    if (method === "restriction")
      return langFormat(i === 0 ? "clone.vector" : "clone.insert");
    return langFormat(method === "gibson" ? "clone.fragment" : "clone.part", {
      n: i + 1,
    });
  };

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("clone.title")}
      icon="data-connection"
      className="ibf-clone"
    >
      <div className="ibf-clone__body">
        <div className="ibf-clone__methods">
          <button
            type="button"
            className={`ibf-clone__method-btn${method === "gibson" ? " is-on" : ""}`}
            onClick={() => switchMethod("gibson")}
          >
            {langFormat("clone.method.gibson")}
          </button>
          <button
            type="button"
            className={`ibf-clone__method-btn${method === "goldengate" ? " is-on" : ""}`}
            onClick={() => switchMethod("goldengate")}
          >
            {langFormat("clone.method.goldengate")}
          </button>
          <button
            type="button"
            className={`ibf-clone__method-btn${method === "restriction" ? " is-on" : ""}`}
            onClick={() => switchMethod("restriction")}
          >
            {langFormat("clone.method.restriction")}
          </button>
        </div>

        {method === "goldengate" && (
          <label className="ibf-clone__enzyme">
            {langFormat("clone.enzyme")}
            <select value={enzyme} onChange={(e) => setEnzyme(e.target.value)}>
              {TYPE_IIS.map((e) => (
                <option key={e.name} value={e.name}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {method === "restriction" && (
          <div className="ibf-clone__re">
            <span className="ibf-clone__re-label">
              {langFormat("clone.enzyme")}
            </span>
            <div className="ibf-clone__re-chips">
              {COMMON_RE.map((e) => (
                <button
                  type="button"
                  key={e.name}
                  className={`ibf-clone__re-chip${reEnzymes.has(e.name) ? " is-on" : ""}`}
                  onClick={() => toggleReEnzyme(e.name)}
                >
                  {e.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="ibf-clone__frags">
          {fragments.map((f, i) => (
            <div className="ibf-clone__frag" key={i}>
              <div className="ibf-clone__frag-head">
                <span>{fragLabel(i)}</span>
                <span className="ibf-clone__frag-len">
                  {clean(f).length} bp
                </span>
                {method !== "restriction" && fragments.length > 2 && (
                  <Button
                    minimal
                    small
                    icon="cross"
                    onClick={() => removeFragment(i)}
                  />
                )}
              </div>
              <TextArea
                fill
                growVertically
                className="ibf-clone__textarea"
                value={f}
                onChange={(e) => setFragment(i, e.target.value)}
                placeholder="ACGT…"
              />
            </div>
          ))}
        </div>

        <div className="ibf-clone__actions">
          {method !== "restriction" && (
            <Button minimal icon="add" onClick={addFragment}>
              {langFormat("clone.addFragment")}
            </Button>
          )}
          <Button minimal icon="reset" onClick={() => switchMethod(method)}>
            {langFormat("clone.loadExample")}
          </Button>
          <span className="ibf-clone__spacer" />
          <Button intent="primary" icon="data-connection" onClick={assemble}>
            {langFormat("clone.assemble")}
          </Button>
        </div>

        {outcome &&
          (outcome.ok ? (
            <div className="ibf-clone__result is-ok">
              <PlasmidGlyph
                circular={outcome.circular}
                length={outcome.length}
              />
              <div className="ibf-clone__result-info">
                <div className="ibf-clone__result-title">
                  {langFormat("clone.product")}
                </div>
                <div className="ibf-clone__result-line">
                  {langFormat(
                    outcome.circular ? "clone.circular" : "clone.linear",
                  )}{" "}
                  · {outcome.length.toLocaleString()} bp
                </div>
                {outcome.detail && (
                  <div className="ibf-clone__result-line ibf-clone__muted">
                    {outcome.detail}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="ibf-clone__result is-fail">{outcome.reason}</div>
          ))}

        <div className="ibf-clone__footer">
          <Button onClick={onClose}>{langFormat("clone.close")}</Button>
        </div>
      </div>
    </DialogBox>
  );
};

export default CloneDialog;
