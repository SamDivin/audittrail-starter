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
