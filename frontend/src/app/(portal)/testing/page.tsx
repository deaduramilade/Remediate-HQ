"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Lock,
} from "lucide-react";
import { usePortalSession } from "@/components/auth/PortalSessionProvider";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { StatusPill } from "@/components/ui/StatusPill";
import {
  executeControlTest,
  fetchControls,
  fetchControlTests,
  fetchEvidenceItems,
  GrcApiError,
} from "@/lib/grc-client";
import type {
  ControlDetail,
  ControlTestRead,
  EvidenceItemRead,
  FindingSeverity,
} from "@/types/grc";

export default function TestingPage() {
  const { session } = usePortalSession();
  const [controls, setControls] = useState<ControlDetail[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItemRead[]>([]);
  const [tests, setTests] = useState<ControlTestRead[]>([]);
  const [selectedTest, setSelectedTest] = useState<ControlTestRead | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dedicated testing form state
  const [controlId, setControlId] = useState("CTL-02");
  const [evidenceId, setEvidenceId] = useState("");
  const [procedure, setProcedure] = useState("");
  const [sampleExamined, setSampleExamined] = useState("");
  const [expectedResult, setExpectedResult] = useState("");
  const [actualResult, setActualResult] = useState("");
  const [conclusion, setConclusion] = useState<"Effective" | "Ineffective">("Effective");
  const [autoFinding, setAutoFinding] = useState(true);
  const [findingTitle, setFindingTitle] = useState("");
  const [findingSeverity, setFindingSeverity] = useState<FindingSeverity>("High");

  const loadData = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const [ctlList, evList, testList] = await Promise.all([
        fetchControls(),
        fetchEvidenceItems(),
        fetchControlTests(),
      ]);
      setControls(ctlList);
      setEvidence(evList);
      setTests(testList);
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to load control testing workspace.");
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const selectedControl = controls.find((c) => c.id === controlId) ?? controls[0] ?? null;
  const linkedEvidence = evidence.filter((e) => e.control_id === controlId);
  const awaitingAssessment = controls.filter(
    (c) => c.evidence_status === "Accepted" && c.effectiveness_status === "Not Assessed"
  );
  const isOwnerSelfTest = Boolean(
    session && selectedControl && session.user.id === selectedControl.owner_id
  );
  const isAuditor = session?.user.role === "READ_ONLY_AUDITOR";

  async function handleExecuteTest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await executeControlTest({
        control_id: controlId,
        evidence_id: evidenceId || undefined,
        test_procedure: procedure,
        sample_examined: sampleExamined,
        expected_result: expectedResult,
        actual_result: actualResult,
        conclusion,
        auto_create_finding: conclusion === "Ineffective" && autoFinding,
        finding_title: findingTitle || undefined,
        finding_severity: findingSeverity,
      });
      setProcedure("");
      setSampleExamined("");
      setExpectedResult("");
      setActualResult("");
      setFindingTitle("");
      setFeedback(
        result.created_finding
          ? `Recorded ${result.test.id} (${result.test.conclusion}) and auto-raised linked CAPA ${result.created_finding.id}.`
          : `Recorded ${result.test.id} for ${result.test.control_id} with conclusion '${result.test.conclusion}'.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof GrcApiError ? err.message : "Failed to submit control test.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-obsidian-900">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
          <FlaskConical className="h-3.5 w-3.5" />
          Dedicated Operating Effectiveness Testing
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Independent Control Effectiveness Testing
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Strictly separated from evidence review. Accepting an upload never marks a control{" "}
          <span className="font-mono">Effective</span>; an independent reviewer must record
          procedure, sample, expected vs. actual results, and conclusion.
        </p>

        {awaitingAssessment.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <span className="font-semibold">Accepted Evidence Yet Not Assessed:</span>
            {awaitingAssessment.map((ctl) => (
              <button
                key={ctl.id}
                type="button"
                onClick={() => {
                  setControlId(ctl.id);
                  setEvidenceId("");
                }}
                className="rounded border border-amber-500/40 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold hover:bg-amber-50 dark:bg-obsidian-900"
              >
                {ctl.id} ({ctl.nist_csf_code})
              </button>
            ))}
          </div>
        )}
      </div>

      {feedback && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Structured Test Execution Form */}
        <section className="rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-5 lg:col-span-5 dark:border-slate-800 dark:bg-obsidian-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Execute Control Effectiveness Test
          </h2>

          {isAuditor ? (
            <p className="mt-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
              Read-only auditors can inspect executed effectiveness tests in the ledger on the
              right, but cannot alter control effectiveness conclusions.
            </p>
          ) : (
            <form onSubmit={handleExecuteTest} className="mt-4 space-y-3.5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Control</span>
                <select
                  value={controlId}
                  onChange={(e) => {
                    setControlId(e.target.value);
                    setEvidenceId("");
                  }}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                >
                  {controls.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id} — {c.title} [{c.effectiveness_status}]
                    </option>
                  ))}
                </select>
              </label>

              {selectedControl && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-slate-800 dark:bg-obsidian-950">
                  <span className="text-slate-600 dark:text-slate-400">
                    Owner: <strong className="text-slate-900 dark:text-slate-100">{selectedControl.owner_name}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusPill value={selectedControl.evidence_status} />
                    <StatusPill value={selectedControl.effectiveness_status} />
                  </div>
                </div>
              )}

              {isOwnerSelfTest && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-50 p-3 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    <strong>Segregation of Duties Guard:</strong> Control Owners cannot test their
                    own controls (HTTP 403). Sign in as an independent Reviewer or Admin.
                  </span>
                </div>
              )}

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Linked Evidence Artifact (optional)
                </span>
                <select
                  value={evidenceId}
                  onChange={(e) => setEvidenceId(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                >
                  <option value="">None selected</option>
                  {linkedEvidence.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.id} — {ev.title} ({ev.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Test Procedure</span>
                <textarea
                  required
                  minLength={10}
                  rows={2}
                  value={procedure}
                  onChange={(e) => setProcedure(e.target.value)}
                  placeholder="Describe independent verification steps..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Sample Examined</span>
                <input
                  required
                  minLength={5}
                  value={sampleExamined}
                  onChange={(e) => setSampleExamined(e.target.value)}
                  placeholder="e.g. 15/15 privileged payment switch accounts"
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Expected Result</span>
                <input
                  required
                  minLength={5}
                  value={expectedResult}
                  onChange={(e) => setExpectedResult(e.target.value)}
                  placeholder="e.g. 100% accounts reviewed with manager sign-off"
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Actual Result</span>
                <textarea
                  required
                  minLength={5}
                  rows={2}
                  value={actualResult}
                  onChange={(e) => setActualResult(e.target.value)}
                  placeholder="Observed test evidence and exceptions..."
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-slate-700 dark:bg-obsidian-950"
                />
              </label>

              <div className="space-y-2">
                <span className="block font-medium text-slate-700 dark:text-slate-300">
                  Reviewer Conclusion
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConclusion("Effective")}
                    className={`rounded-lg border py-2 font-semibold transition ${
                      conclusion === "Effective"
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "border-[#E5E7EB] text-slate-600 dark:border-slate-700 dark:text-slate-400"
                    }`}
                  >
                    Effective
                  </button>
                  <button
                    type="button"
                    onClick={() => setConclusion("Ineffective")}
                    className={`rounded-lg border py-2 font-semibold transition ${
                      conclusion === "Ineffective"
                        ? "border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        : "border-[#E5E7EB] text-slate-600 dark:border-slate-700 dark:text-slate-400"
                    }`}
                  >
                    Ineffective
                  </button>
                </div>
              </div>

              {conclusion === "Ineffective" && (
                <div className="space-y-2.5 rounded-lg border border-rose-500/30 bg-rose-50/70 p-3 dark:bg-rose-500/10">
                  <label className="flex items-center gap-2 font-medium text-rose-800 dark:text-rose-200">
                    <input
                      type="checkbox"
                      checked={autoFinding}
                      onChange={(e) => setAutoFinding(e.target.checked)}
                    />
                    Auto-raise linked CAPA Finding on Ineffective test
                  </label>
                  {autoFinding && (
                    <>
                      <input
                        type="text"
                        value={findingTitle}
                        onChange={(e) => setFindingTitle(e.target.value)}
                        placeholder="Finding title (optional, auto-generated if blank)"
                        className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 dark:border-rose-500/30 dark:bg-obsidian-950"
                      />
                      <select
                        value={findingSeverity}
                        onChange={(e) => setFindingSeverity(e.target.value as FindingSeverity)}
                        className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 dark:border-rose-500/30 dark:bg-obsidian-950"
                      >
                        <option value="Critical">Critical</option>
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                    </>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || isOwnerSelfTest}
                className="w-full rounded-lg bg-slate-900 py-2.5 font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-obsidian-950"
              >
                {submitting ? "Recording Test..." : "Submit Independent Test Result"}
              </button>
            </form>
          )}
        </section>

        {/* Executed Tests Ledger */}
        <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white lg:col-span-7 dark:border-slate-800 dark:bg-obsidian-900">
          <div className="border-b border-[#E5E7EB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Executed Effectiveness Tests Ledger ({tests.length})
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 p-6 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Loading test ledger...
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5E7EB] bg-[#FAFAFA] font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-obsidian-950 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-3 sm:px-4">Test ID</th>
                  <th className="px-3 py-3 sm:px-4">Control</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-4">Tested By</th>
                  <th className="hidden px-3 py-3 md:table-cell sm:px-4">Sample</th>
                  <th className="px-3 py-3 sm:px-4">Conclusion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800">
                {tests.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => setSelectedTest(t)}
                    className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-obsidian-850/70"
                  >
                    <td className="px-3 py-3 font-mono font-semibold text-emerald-700 sm:px-4 dark:text-emerald-400">
                      {t.id}
                    </td>
                    <td className="px-3 py-3 sm:px-4">
                      <div>
                        <span className="font-mono font-semibold">{t.control_id}</span>{" "}
                        <span className="text-slate-600 dark:text-slate-400">{t.nist_csf_code}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500 md:hidden dark:text-slate-400">
                        By {t.tested_by_name} · {t.sample_examined}
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 text-slate-700 md:table-cell sm:px-4 dark:text-slate-300">
                      {t.tested_by_name}
                    </td>
                    <td className="hidden px-3 py-3 text-slate-600 md:table-cell sm:px-4 dark:text-slate-400">
                      {t.sample_examined}
                    </td>
                    <td className="px-3 py-3 sm:px-4">
                      <StatusPill value={t.conclusion} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <SlideOverDrawer
        open={Boolean(selectedTest)}
        onClose={() => setSelectedTest(null)}
        title={selectedTest ? `${selectedTest.id} — ${selectedTest.control_id}` : ""}
        subtitle={selectedTest ? `Tested by ${selectedTest.tested_by_name}` : ""}
        badge={selectedTest && <StatusPill value={selectedTest.conclusion} />}
      >
        {selectedTest && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] p-3.5 dark:border-slate-800 dark:bg-obsidian-950">
              <p className="font-mono text-[10px] uppercase text-slate-500">Test Procedure</p>
              <p className="mt-1 leading-relaxed">{selectedTest.test_procedure}</p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] p-3.5 dark:border-slate-800">
              <p className="font-mono text-[10px] uppercase text-slate-500">Sample Examined</p>
              <p className="mt-1">{selectedTest.sample_examined}</p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] p-3.5 dark:border-slate-800">
              <p className="font-mono text-[10px] uppercase text-slate-500">Expected Result</p>
              <p className="mt-1">{selectedTest.expected_result}</p>
            </div>
            <div className="rounded-xl border border-[#E5E7EB] p-3.5 dark:border-slate-800">
              <p className="font-mono text-[10px] uppercase text-slate-500">Actual Result</p>
              <p className="mt-1">{selectedTest.actual_result}</p>
            </div>
          </div>
        )}
      </SlideOverDrawer>
    </div>
  );
}

