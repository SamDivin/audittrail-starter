"use client";
import { useEffect, useState } from "react";
import { useStudio, Header, Login, Notice, Arrow } from "./ui";
const people = [
  { id: "sam", name: "Sam Divin", role: "ADMIN" },
  { id: "ines", name: "Inès Keza", role: "EDITOR" },
  { id: "leo", name: "Léo Mugisha", role: "AUDITOR" },
];
const pretty = (v: any) => JSON.stringify(v, null, 2);
export default function Page() {
  const s = useStudio("audittrail-starter"),
    [tab, setTab] = useState("Control room"),
    [data, setData] = useState<any>(null),
    [record, setRecord] = useState("settings:payments.daily_limit"),
    [value, setValue] = useState(""),
    [selected, setSelected] = useState<any>(null),
    [actor, setActor] = useState(""),
    [entity, setEntity] = useState(""),
    [batch, setBatch] = useState(false),
    [newId, setNewId] = useState(""),
    [label, setLabel] = useState("");
  async function load() {
    const w = await s.api("workspace");
    setData(w);
    if (selected) {
      setSelected(
        w.events.find((e: any) => String(e.seq) === String(selected.seq)) ??
          selected,
      );
    }
  }
  useEffect(() => {
    if (s.user) void s.action(load);
  }, [s.user]);
  const records = data
      ? [
          ...data.settings.map((v: any) => ({ ...v, kind: "settings" })),
          ...data.policies.map((v: any) => ({ ...v, kind: "access_policies" })),
        ]
      : [],
    active = records.find((r: any) => r.kind + ":" + r.id === record);
  useEffect(() => {
    if (active) setValue(pretty(active.value));
  }, [record, data]);
  const canWrite = s.user?.role === "ADMIN" || s.user?.role === "EDITOR",
    events = data?.events ?? [],
    shown = events.filter(
      (e: any) =>
        (!actor || e.actor_id === actor) &&
        (!entity || e.entity_id.toLowerCase().includes(entity.toLowerCase())),
    ),
    focusEvent = selected ?? shown[0],
    protectedCount = data
      ? ["can_insert", "can_update", "can_delete", "can_truncate"].filter(
          (k) => !data.security[k],
        ).length
      : 0;
  return (
    <main className="shell">
      <Header
        name="audit.trail"
        caption="Decisions deserve a memory"
        user={s.user}
        tabs={["Control room", "Evidence", "Controls"]}
        tab={tab}
        setTab={setTab}
        logout={s.logout}
      />
      <Notice message={s.message} dismiss={() => s.setMessage("")} />
      {!s.user ? (
        <Login
          title="Every change. A clear account."
          subtitle="An append-only audit starter, with actual database-role boundaries and a human-readable decision trail."
          people={people}
          onLogin={s.login}
          busy={s.busy}
        />
      ) : !data ? (
        <p>Checking the trust boundary…</p>
      ) : (
        <>
          <section className="hero">
            <div>
              <span className="eyebrow">
                GOVERNANCE WORKSPACE / CHANGE INTELLIGENCE
              </span>
              <h1>
                Nothing quietly
                <br />
                <em>rewrites the past.</em>
              </h1>
            </div>
            <div className="hero-copy">
              <span className="pill ok">● APPLICATION ROLE VERIFIED</span>
              <p style={{ marginTop: 16 }}>
                Hello, {s.user.name.split(" ")[0]}. See what changed, who
                changed it and what stood there before.
              </p>
              <small>{data.security.mode}</small>
            </div>
          </section>
          <section className="stats">
            <div className="stat">
              <span className="eyebrow">AUDIT EVENTS IN THIS WINDOW</span>
              <strong>
                {String(events.length).padStart(2, "0")}
                <span className="spark" aria-hidden="true">
                  ⌁
                </span>
              </strong>
              <small>Latest 40 committed changes, newest first.</small>
            </div>
            <div className="stat">
              <span className="eyebrow">PROTECTED WRITE OPERATIONS</span>
              <strong>
                {protectedCount}
                <span className="stat-unit"> / 4</span>
              </strong>
              <small>INSERT · UPDATE · DELETE · TRUNCATE denied.</small>
            </div>
            <div className="stat">
              <span className="eyebrow">MANAGED CONTROLS</span>
              <strong>{String(records.length).padStart(2, "0")}</strong>
              <small>Configuration and policy records under review.</small>
            </div>
          </section>
          <div
            className={
              "audit-layout " + (tab === "Evidence" ? "evidence-view" : "")
            }
          >
            <aside className="stack">
              <section className="card dark trust-card">
                <span className="watermark">24</span>
                <span className="eyebrow">THE DATABASE TRUST BOUNDARY</span>
                <div className="shield">
                  <svg viewBox="0 0 120 130" aria-hidden="true">
                    <path
                      d="M60 10L104 26v37q0 35-44 56Q16 98 16 63V26z"
                      fill="#ffffff08"
                      stroke="#ffffff77"
                    />
                    <path
                      d="M43 61l13 13 25-30"
                      fill="none"
                      stroke="#c5daf0"
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <h2>
                  History is for reading.
                  <br />
                  Not rewriting.
                </h2>
                <p className="muted">
                  The application role can change controls—but cannot forge,
                  modify, delete or truncate their audit trail.
                </p>
                <div className="privilege-list">
                  {[
                    ["INSERT", data.security.can_insert],
                    ["UPDATE", data.security.can_update],
                    ["DELETE", data.security.can_delete],
                    ["TRUNCATE", data.security.can_truncate],
                  ].map(([name, allowed]) => (
                    <div className="row" key={String(name)}>
                      <span>{name}</span>
                      <b>{allowed ? "⚠ ALLOWED" : "REVOKED ↗"}</b>
                    </div>
                  ))}
                </div>
                <small className="role-name">ROLE / {data.security.role}</small>
              </section>
              <section className="card">
                <span className="eyebrow">EVIDENCE YOU CAN TAKE WITH YOU</span>
                <h2>A portable paper trail.</h2>
                <p className="muted">
                  CSV contains before/after snapshots, structured diffs and
                  request metadata. Formula-like text is neutralized.
                </p>
                <a
                  className="cta"
                  aria-disabled={!["ADMIN", "AUDITOR"].includes(s.user.role)}
                  href={
                    ["ADMIN", "AUDITOR"].includes(s.user.role)
                      ? "/apps/audittrail-starter/api/export.csv" +
                        (actor ? "?actor=" + encodeURIComponent(actor) : "")
                      : undefined
                  }
                >
                  Download evidence CSV
                  <Arrow />
                </a>
                <p className="disclaimer">
                  Admins and auditors can export the latest 40 filtered events.
                  Use the cursor API for earlier evidence.
                </p>
              </section>
            </aside>
            <section className="stack">
              <article className="card event-card">
                <div className="card-head">
                  <div>
                    <span className="eyebrow">THE CHANGE REGISTER</span>
                    <h2>A clear account of every step.</h2>
                  </div>
                  <button
                    className="chip"
                    disabled={s.busy}
                    onClick={() => void s.action(load)}
                  >
                    Refresh ↻
                  </button>
                </div>
                <div className="event-filters">
                  <label className="field">
                    Actor
                    <select
                      value={actor}
                      onChange={(e) => {
                        setActor(e.target.value);
                        setSelected(null);
                      }}
                    >
                      <option value="">Everyone</option>
                      {Array.from(
                        new Set<string>(
                          events.map((v: any) => String(v.actor_id)),
                        ),
                      ).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Find an entity
                    <input
                      placeholder="payments.daily_limit…"
                      value={entity}
                      onChange={(e) => {
                        setEntity(e.target.value);
                        setSelected(null);
                      }}
                    />
                  </label>
                </div>
                <div className="event-stream">
                  {shown.map((e: any) => (
                    <button
                      className={
                        "event-row " +
                        (String(focusEvent?.seq) === String(e.seq)
                          ? "chosen"
                          : "")
                      }
                      key={String(e.seq)}
                      onClick={() => setSelected(e)}
                    >
                      <span
                        className={"event-icon " + e.operation.toLowerCase()}
                      >
                        {e.operation === "INSERT"
                          ? "+"
                          : e.operation === "DELETE"
                            ? "−"
                            : "↗"}
                      </span>
                      <span className="event-content">
                        <span className="row">
                          <b>{e.entity_id}</b>
                          <small>#{e.seq}</small>
                        </span>
                        <span>
                          {e.actor_id} <i>·</i> {e.operation.toLowerCase()}{" "}
                          <i>·</i>{" "}
                          {new Date(e.occurred_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </span>
                        <code>{e.correlation_id.slice(0, 18)}…</code>
                      </span>
                      <span className="event-chevron">↗</span>
                    </button>
                  ))}
                </div>
                {!shown.length && (
                  <div className="empty">
                    No matching events in the current window.
                  </div>
                )}
                <div className="row">
                  <small className="muted">
                    Committed events only. Rolled-back changes leave no false
                    history.
                  </small>
                  {events.length > 0 && (
                    <button
                      className="chip"
                      disabled={s.busy}
                      onClick={() =>
                        void s.action(async () => {
                          const r = await s.api(
                            "events?before=" + events[events.length - 1].seq,
                          );
                          setData({ ...data, events: r.events });
                          setSelected(null);
                        })
                      }
                    >
                      Earlier events ←
                    </button>
                  )}
                </div>
              </article>
              {focusEvent && (
                <article className="card diff-card">
                  <div className="card-head">
                    <div>
                      <span className="eyebrow">
                        EVIDENCE INSPECTOR / #{focusEvent.seq}
                      </span>
                      <h2>Before. After. No guesswork.</h2>
                    </div>
                    <span className="pill">{focusEvent.operation}</span>
                  </div>
                  <div className="diff-grid">
                    <div className="before">
                      <span className="eyebrow">− BEFORE</span>
                      <pre>{pretty(focusEvent.before_data?.value ?? null)}</pre>
                    </div>
                    <div className="after">
                      <span className="eyebrow">+ AFTER</span>
                      <pre>{pretty(focusEvent.after_data?.value ?? null)}</pre>
                    </div>
                  </div>
                  <details className="structured-diff">
                    <summary>Structured JSON diff</summary>
                    <pre>{pretty(focusEvent.diff)}</pre>
                  </details>
                  <div className="request-facts">
                    <div>
                      <span>ACTOR / DB LOGIN</span>
                      <b>{focusEvent.actor_id}</b>
                      <code>{focusEvent.db_principal}</code>
                    </div>
                    <div>
                      <span>REQUEST ADDRESS</span>
                      <b>{focusEvent.ip}</b>
                      <small>{focusEvent.user_agent}</small>
                    </div>
                    <div>
                      <span>CORRELATION ID</span>
                      <code>{focusEvent.correlation_id}</code>
                      <small>
                        {new Date(focusEvent.occurred_at).toISOString()}
                      </small>
                    </div>
                  </div>
                </article>
              )}
            </section>
            <aside className="stack">
              <section className="card">
                <span className="eyebrow">
                  {canWrite ? "THE CONTROL DESK" : "READ-ONLY AUDITOR SESSION"}
                </span>
                <h2>Make a considered change.</h2>
                <label className="field">
                  Managed record
                  <select
                    value={record}
                    onChange={(e) => setRecord(e.target.value)}
                  >
                    {records.map((r: any) => (
                      <option
                        key={r.kind + ":" + r.id}
                        value={r.kind + ":" + r.id}
                      >
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
                {active ? (
                  <>
                    <div className="row">
                      <span className="pill">v{active.version}</span>
                      <span className="muted">
                        {active.kind === "settings"
                          ? "Configuration"
                          : "Access policy"}
                      </span>
                    </div>
                    <label className="field">
                      New value · JSON
                      <textarea
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        rows={7}
                        spellCheck={false}
                      />
                    </label>
                    {active.id !== "feature.instant_payouts" && (
                      <label className="checkline">
                        <input
                          type="checkbox"
                          checked={batch}
                          disabled={!canWrite}
                          onChange={(e) => setBatch(e.target.checked)}
                        />
                        <span>
                          Include an instant-payout toggle in the same
                          changeset.
                        </span>
                      </label>
                    )}
                    <button
                      className="cta"
                      disabled={
                        s.busy ||
                        !canWrite ||
                        (active.kind === "access_policies" &&
                          s.user.role !== "ADMIN")
                      }
                      onClick={() =>
                        void s.action(async () => {
                          const operations = [
                            {
                              kind: active.kind,
                              id: active.id,
                              value: JSON.parse(value),
                              expectedVersion: active.version,
                            },
                          ];
                          if (
                            batch &&
                            active.id !== "feature.instant_payouts"
                          ) {
                            const flag = data.settings.find(
                              (r: any) => r.id === "feature.instant_payouts",
                            );
                            if (flag)
                              operations.push({
                                kind: "settings",
                                id: flag.id,
                                value: { enabled: !flag.value.enabled },
                                expectedVersion: flag.version,
                              });
                          }
                          const r = await s.api("changesets", { operations });
                          await load();
                          setSelected(null);
                          s.setMessage(
                            "Change committed with correlation " +
                              r.correlationId +
                              ". The database captured its audit evidence.",
                          );
                        })
                      }
                    >
                      Commit audited change
                      <Arrow />
                    </button>
                    {s.user.role === "ADMIN" && (
                      <button
                        className="text-action"
                        disabled={s.busy}
                        onClick={() =>
                          void s.action(async () => {
                            await s.api(
                              "records/" +
                                active.kind +
                                "/" +
                                encodeURIComponent(active.id),
                              { expectedVersion: active.version },
                              "DELETE",
                            );
                            setRecord("settings:payments.daily_limit");
                            await load();
                            setSelected(null);
                            s.setMessage(
                              "Control removed. Its before-state remains in the audit register.",
                            );
                          })
                        }
                      >
                        Remove this control · audited
                      </button>
                    )}
                  </>
                ) : (
                  <div className="empty">
                    Choose an existing control or create one below.
                  </div>
                )}
                <p className="disclaimer">
                  Authenticated actor and generated correlation ID are attached
                  by the server—not accepted from this JSON editor. Policies
                  here are illustrative controls, not the demo login roles.
                </p>
              </section>
              {tab === "Controls" && s.user.role === "ADMIN" && (
                <section className="card">
                  <span className="eyebrow">
                    CREATE A CONFIGURATION CONTROL
                  </span>
                  <label className="field">
                    Record key
                    <input
                      value={newId}
                      onChange={(e) => setNewId(e.target.value)}
                      placeholder="feature.review_mode"
                    />
                  </label>
                  <label className="field">
                    Human-readable label
                    <input
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                    />
                  </label>
                  <button
                    className="cta"
                    disabled={s.busy || !newId || !label}
                    onClick={() =>
                      void s.action(async () => {
                        await s.api("records", {
                          kind: "settings",
                          id: newId,
                          label,
                          value: { enabled: false },
                        });
                        setRecord("settings:" + newId);
                        setNewId("");
                        setLabel("");
                        await load();
                        setSelected(null);
                        s.setMessage(
                          "New control created with an INSERT audit event.",
                        );
                      })
                    }
                  >
                    Create & record
                    <Arrow />
                  </button>
                </section>
              )}
              <section className="card red-flag-card">
                <span className="eyebrow">AN IMPORTANT TRUST BOUNDARY</span>
                <h2>
                  Append-only.
                  <br />
                  Not owner-proof.
                </h2>
                <p>
                  A database owner or superuser can alter protections. This
                  guarantee applies to the restricted application role, not a
                  hostile database administrator.
                </p>
                <span className="safety-mark">↳</span>
              </section>
            </aside>
          </div>
          <footer className="foot">
            <span>AUDIT.TRAIL / DECISIONS DESERVE A MEMORY</span>
            <span>24 / 48 · NESTJS + POSTGRESQL TRIGGERS + GRANTS</span>
            <span>DEMO GOVERNANCE · REVIEW BEFORE DEPLOYMENT</span>
          </footer>
        </>
      )}
    </main>
  );
}
