import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent, type ReactNode } from "react";
import { PageShell } from "@/components/nav";

type EngineResult = Record<string, unknown>;

export const Route = createFileRoute("/solve")({ component: SolvePage });

function SolvePage() {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [objectives, setObjectives] = useState("");
  const [constraints, setConstraints] = useState("");
  const [unknowns, setUnknowns] = useState("");
  const [desiredOutcomes, setDesiredOutcomes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<EngineResult | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/solvex/problems", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          description,
          objectives: objectives.split("\n").map((item) => item.trim()).filter(Boolean),
          constraints: constraints.split("\n").map((item) => item.trim()).filter(Boolean),
          unknowns: unknowns.split("\n").map((item) => item.trim()).filter(Boolean),
          desiredOutcomes: desiredOutcomes.split("\n").map((item) => item.trim()).filter(Boolean),
        }),
      });
      const body = await response.json() as EngineResult;
      if (!response.ok) {
        setError(typeof body.error === "string" ? body.error : "SOLVEX could not accept this submission.");
        return;
      }
      setResult(body);
    } catch {
      setError("The problem could not be submitted. No successful engine run is being claimed.");
    } finally {
      setBusy(false);
    }
  }

  const release = result?.release && typeof result.release === "object"
    ? result.release as Record<string, unknown>
    : null;
  const status = typeof result?.status === "string" ? result.status : "RESULT_RETURNED";
  const problemId = typeof result?.problemId === "string" ? result.problemId : null;
  const jobId = typeof result?.jobId === "string" ? result.jobId : null;

  return (
    <PageShell>
      <main className="mx-auto max-w-5xl px-4 py-10">
        <Link to="/" className="text-xs uppercase tracking-kicker text-muted hover:text-fg">← UAREFAKE.COM</Link>
        <header className="mt-7 border-b border-line pb-7">
          <p className="font-mono text-2xs uppercase tracking-mark text-muted">SOLVEX · Infinite Space Solution Engine</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-extrabold tracking-tight md:text-5xl">Bring us the real problem.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted">Describe an enterprise problem. SOLVEX routes it through the existing paradox-resolution and Kinetic pipeline and returns the actual engine response, execution record, and verification boundary.</p>
        </header>

        <div className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
          <p className="text-sm font-semibold">Early-access intake boundary</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">Do not submit passwords, API keys, personal data, regulated records, or confidential customer documents. Each submission receives an isolated, temporary intake namespace; this form does not create a customer account or provide durable customer history. Engine results are candidates, not authorization to change customer systems. Facts remain unverified and release remains blocked unless the engine reports otherwise with valid evidence.</p>
        </div>

        <form onSubmit={submit} className="mt-7 grid gap-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Problem title" required>
              <input required maxLength={300} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Reduce hotel operating friction across departments" className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-stamp" />
            </Field>
            <Field label="Industry / category">
              <input maxLength={80} value={category} onChange={(event) => setCategory(event.target.value)} placeholder="e.g. Hospitality, manufacturing, logistics" className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-stamp" />
            </Field>
          </div>
          <Field label="Describe the actual problem" required>
            <textarea required maxLength={12000} rows={7} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is happening today? Which processes are affected? What do you know, and what is still unknown?" className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm leading-relaxed outline-none focus:border-stamp" />
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Objectives (one per line)">
              <textarea rows={3} value={objectives} onChange={(event) => setObjectives(event.target.value)} placeholder={"Coordinate teams\nReduce avoidable delays"} className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-stamp" />
            </Field>
            <Field label="Constraints (one per line)">
              <textarea rows={3} value={constraints} onChange={(event) => setConstraints(event.target.value)} placeholder={"No customer-system changes without approval\nNo invented savings"} className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-stamp" />
            </Field>
            <Field label="Known unknowns (one per line)">
              <textarea rows={3} value={unknowns} onChange={(event) => setUnknowns(event.target.value)} placeholder={"Actual baseline costs\nCurrent system capabilities"} className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-stamp" />
            </Field>
            <Field label="Desired outcomes (one per line)">
              <textarea rows={3} value={desiredOutcomes} onChange={(event) => setDesiredOutcomes(event.target.value)} placeholder={"Evidence-backed solution\nJIT software specification"} className="w-full rounded-lg border border-line bg-surface px-3 py-3 text-sm outline-none focus:border-stamp" />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={busy || !title.trim() || !description.trim()} className="rounded-lg bg-stamp px-5 py-3 font-mono text-xs font-semibold uppercase tracking-kicker text-stamp-fg disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Submitting to SOLVEX…" : "Submit problem to SOLVEX"}</button>
            <p className="text-xs text-muted">Submission starts problem analysis and the existing paradox/node execution path. It does not authorize external customer-system actions.</p>
          </div>
        </form>

        {error ? <div role="alert" className="mt-6 rounded-lg border border-red-500/40 bg-red-500/5 p-4 text-sm">{error}</div> : null}

        {result ? (
          <section aria-live="polite" className="mt-8 rounded-xl border border-line bg-surface p-5">
            <p className="font-mono text-2xs uppercase tracking-kicker text-muted">Engine response</p>
            <h2 className="mt-2 font-display text-2xl font-bold">{status.replaceAll("_", " ")}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Metric label="Problem receipt" value={problemId ?? "Not returned"} />
              <Metric label="Job receipt" value={jobId ?? "Not returned"} />
              <Metric label="Factual verification" value={String(result.verification && typeof result.verification === "object" ? (result.verification as Record<string, unknown>).status ?? "See full record" : "Not reported")} />
              <Metric label="Release authorization" value={String(release?.status ?? result.authorization ?? "Not reported")} />
            </div>
            <p className="mt-4 text-xs leading-relaxed text-muted">A generated candidate is not a verified business fact or production authorization. Review the complete engine record below.</p>
            <details className="mt-4">
              <summary className="cursor-pointer font-mono text-xs uppercase tracking-kicker">Open complete engine receipt and execution trace</summary>
              <pre className="mt-3 max-h-[36rem] overflow-auto rounded-lg bg-bg p-4 text-2xs leading-relaxed text-muted">{JSON.stringify(result, null, 2)}</pre>
            </details>
          </section>
        ) : null}
      </main>
    </PageShell>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <label className="grid gap-2 text-xs font-medium text-muted"><span>{label}{required ? " *" : ""}</span>{children}</label>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-lg border border-line p-3"><p className="font-mono text-3xs uppercase tracking-kicker text-muted">{label}</p><p className="mt-1 break-all text-xs">{value}</p></div>;
}
