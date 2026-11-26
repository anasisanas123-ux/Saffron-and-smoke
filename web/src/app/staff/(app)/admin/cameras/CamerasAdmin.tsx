"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { timeAgo } from "@/lib/format";
import type { Camera, CameraBrand, CameraZone, RestaurantTable, VisionSettings } from "@/lib/types";

interface Props {
  initialCameras: Camera[];
  tables: RestaurantTable[];
  initialSettings: VisionSettings | null;
  apiUrl: string;
  apiKey: string;
}

const ONLINE_MS = 60_000;
const ZONE_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#14b8a6", "#f97316", "#6366f1", "#84cc16"];

const BRANDS: { value: CameraBrand; label: string }[] = [
  { value: "hikvision", label: "Hikvision (and most Hik-based DVR/NVR)" },
  { value: "dahua", label: "Dahua (and CP Plus, Lorex…)" },
  { value: "other", label: "Other brand — paste RTSP URL" },
  { value: "webcam", label: "USB webcam on the camera PC" },
  { value: "file", label: "Video file (testing)" },
];

function maskSource(s: string) {
  return s.replace(/^(\w+:\/\/[^:/@]+:)([^@]+)@/, "$1••••@");
}

const isRecent = (iso: string | null, ms = ONLINE_MS) => !!iso && Date.now() - new Date(iso).getTime() < ms;

export default function CamerasAdmin({ initialCameras, tables, initialSettings, apiUrl, apiKey }: Props) {
  const supabase = createClient();
  const [cameras, setCameras] = useState(initialCameras);
  const [settings, setSettings] = useState(initialSettings);
  const [editing, setEditing] = useState<Camera | "new" | null>(initialCameras.length === 0 ? "new" : null);
  const [zoneCamId, setZoneCamId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);

  const reload = useCallback(async () => {
    const [c, s] = await Promise.all([
      supabase.from("cameras").select("*").order("created_at"),
      supabase.from("vision_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (c.data) setCameras(c.data as Camera[]);
    if (s.data) setSettings(s.data as VisionSettings);
  }, [supabase]);

  // statuses come from the camera PC, so refresh every few seconds
  useEffect(() => {
    const i = setInterval(() => {
      reload();
      tick((n) => n + 1);
    }, 4000);
    return () => clearInterval(i);
  }, [reload]);

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    setError(null);
    const { error } = await p;
    if (error) setError(error.message);
    await reload();
    return !error;
  }

  const agentOnline = isRecent(settings?.agent_last_seen ?? null);
  const zoneCam = cameras.find((c) => c.id === zoneCamId) ?? null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-stone-900">Cameras</h1>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <AgentCard online={agentOnline} settings={settings} apiUrl={apiUrl} apiKey={apiKey} />

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-stone-900">Your cameras</h2>
          {editing === null && (
            <button onClick={() => setEditing("new")} className="rounded-xl bg-stone-900 px-4 py-2 font-semibold text-white">
              + Add camera
            </button>
          )}
        </div>

        {editing && (
          <CameraForm
            key={editing === "new" ? "new" : editing.id}
            camera={editing === "new" ? null : editing}
            onCancel={() => setEditing(null)}
            onSave={async (row) => {
              const ok =
                editing === "new"
                  ? await run(supabase.from("cameras").insert(row))
                  : await run(supabase.from("cameras").update(row).eq("id", editing.id));
              if (ok) setEditing(null);
            }}
          />
        )}

        {cameras.length === 0 && editing === null && (
          <p className="rounded-2xl bg-white p-6 text-center text-stone-500 shadow-sm">No cameras yet.</p>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {cameras.map((c) => (
            <CameraCard
              key={c.id}
              camera={c}
              tables={tables}
              agentOnline={agentOnline}
              onEdit={() => setEditing(c)}
              onZones={() => setZoneCamId(c.id)}
              onToggle={() => run(supabase.from("cameras").update({ enabled: !c.enabled }).eq("id", c.id))}
              onDelete={() => {
                if (confirm(`Delete camera “${c.name}”? Its table zones will be lost.`)) run(supabase.from("cameras").delete().eq("id", c.id));
              }}
            />
          ))}
        </div>
      </section>

      {zoneCam && (
        <ZoneEditor
          key={zoneCam.id}
          camera={zoneCam}
          tables={tables}
          agentOnline={agentOnline}
          onClose={() => setZoneCamId(null)}
          onRequestSnapshot={() => run(supabase.from("cameras").update({ snapshot_requested_at: new Date().toISOString() }).eq("id", zoneCam.id))}
          onSave={(zones) => run(supabase.from("cameras").update({ zones }).eq("id", zoneCam.id))}
        />
      )}

      {settings && <SettingsCard settings={settings} onSave={(s) => run(supabase.from("vision_settings").update(s).eq("id", 1))} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Camera PC connection + setup instructions                           */
/* ------------------------------------------------------------------ */
function AgentCard({ online, settings, apiUrl, apiKey }: { online: boolean; settings: VisionSettings | null; apiUrl: string; apiKey: string }) {
  const [open, setOpen] = useState(!online);
  const [showKey, setShowKey] = useState(false);
  const copy = (t: string) => navigator.clipboard?.writeText(t);
  const setupCmd = `powershell -ExecutionPolicy Bypass -File setup_windows.ps1 -ApiUrl "${apiUrl}" -ApiKey "${apiKey || "<VISION_API_KEY>"}"`;

  return (
    <section className="rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`h-3 w-3 rounded-full ${online ? "bg-emerald-500" : "bg-stone-300"}`} />
        <div className="mr-auto">
          <p className="font-semibold text-stone-900">Camera PC: {online ? "connected" : "not connected"}</p>
          <p className="text-xs text-stone-500">
            {settings?.agent_last_seen ? `Last contact ${timeAgo(settings.agent_last_seen)}` : "Has never connected"}
            {settings?.agent_info ? ` · ${settings.agent_info}` : ""}
          </p>
        </div>
        <button onClick={() => setOpen(!open)} className="text-sm font-medium text-amber-700 hover:underline">
          {open ? "Hide setup steps" : "How to set up the camera PC"}
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-3 border-t border-stone-100 pt-4 text-sm text-stone-700">
          <p>
            A PC (Windows) in the restaurant, on the same network as the CCTV recorder, watches the cameras. Video never leaves the restaurant;
            only table status is sent here. One-time setup:
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Install <b>Python 3.11</b> from python.org (tick “Add python.exe to PATH”).
            </li>
            <li>
              Copy the <code>vision</code> folder from the project to the PC (e.g. <code>C:\restaurant\vision</code>).
            </li>
            <li>
              Open PowerShell <b>as Administrator</b> in that folder and run:
              <div className="mt-1 flex items-start gap-2">
                <code className="block flex-1 overflow-x-auto whitespace-pre rounded-lg bg-stone-900 p-2 text-xs text-stone-100">
                  {showKey ? setupCmd : setupCmd.replace(apiKey, "••••••••")}
                </code>
                <div className="flex flex-col gap-1">
                  <button onClick={() => setShowKey(!showKey)} className="rounded border px-2 py-1 text-xs">{showKey ? "Hide" : "Show"} key</button>
                  <button onClick={() => copy(setupCmd)} className="rounded border px-2 py-1 text-xs">Copy</button>
                </div>
              </div>
              <span className="text-xs text-stone-500">
                It installs everything, saves the connection and starts the camera service automatically every time the PC turns on.
              </span>
            </li>
            <li>When the dot above turns green, add your cameras below and draw the table zones.</li>
          </ol>
          {!apiKey && <p className="rounded bg-red-50 p-2 text-red-700">VISION_API_KEY is not set on the server (Vercel → Environment Variables).</p>}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Add / edit a camera                                                  */
/* ------------------------------------------------------------------ */
type CameraRow = Pick<Camera, "name" | "brand" | "source">;

function parseSource(brand: CameraBrand, source: string) {
  const m = source.match(/^rtsp:\/\/([^:@/]+):([^@]*)@([^:/]+):?(\d+)?\/(.*)$/);
  const out = { user: "admin", pass: "", ip: "", port: "554", channel: "1", sub: false };
  if (!m) return out;
  out.user = decodeURIComponent(m[1]);
  out.pass = decodeURIComponent(m[2]);
  out.ip = m[3];
  out.port = m[4] ?? "554";
  if (brand === "hikvision") {
    const h = m[5].match(/Channels\/(\d+)(0[12])/i);
    if (h) {
      out.channel = h[1];
      out.sub = h[2] === "02";
    }
  } else if (brand === "dahua") {
    out.channel = m[5].match(/channel=(\d+)/)?.[1] ?? "1";
    out.sub = m[5].includes("subtype=1");
  }
  return out;
}

function buildSource(brand: CameraBrand, f: ReturnType<typeof parseSource>) {
  const auth = `${encodeURIComponent(f.user)}:${encodeURIComponent(f.pass)}@${f.ip}:${f.port || "554"}`;
  if (brand === "hikvision") return `rtsp://${auth}/Streaming/Channels/${f.channel || 1}${f.sub ? "02" : "01"}`;
  return `rtsp://${auth}/cam/realmonitor?channel=${f.channel || 1}&subtype=${f.sub ? 1 : 0}`;
}

function CameraForm({ camera, onCancel, onSave }: { camera: Camera | null; onCancel: () => void; onSave: (row: CameraRow) => void }) {
  const [name, setName] = useState(camera?.name ?? "");
  const [brand, setBrand] = useState<CameraBrand>(camera?.brand ?? "hikvision");
  const [fields, setFields] = useState(() => parseSource(camera?.brand ?? "hikvision", camera?.source ?? ""));
  const [raw, setRaw] = useState(camera?.source ?? "");
  const [showPass, setShowPass] = useState(false);

  const builder = brand === "hikvision" || brand === "dahua";
  const source = builder ? (fields.ip ? buildSource(brand, fields) : "") : raw.trim();
  const set = (k: keyof typeof fields, v: string | boolean) => setFields((f) => ({ ...f, [k]: v }));

  function submit() {
    if (!name.trim()) return alert("Give the camera a name, e.g. “Main hall”.");
    if (!source) return alert(builder ? "Enter the recorder/camera IP address." : "Enter the stream address.");
    onSave({ name: name.trim(), brand, source });
  }

  return (
    <div className="space-y-4 rounded-2xl border-2 border-amber-200 bg-white p-4 shadow-sm">
      <h3 className="font-bold">{camera ? `Edit “${camera.name}”` : "Add a camera"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Name</span>
          <input className="input w-full" placeholder="Main hall" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Camera / recorder brand</span>
          <select
            className="input w-full"
            value={brand}
            onChange={(e) => {
              const b = e.target.value as CameraBrand;
              setBrand(b);
              if (b === "webcam" && !/^\d+$/.test(raw)) setRaw("0");
            }}
          >
            {BRANDS.map((b) => (
              <option key={b.value} value={b.value}>{b.label}</option>
            ))}
          </select>
        </label>
      </div>

      {builder && (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm sm:col-span-2">
            <span className="font-medium">IP address of the recorder (DVR/NVR) or camera</span>
            <input className="input w-full" placeholder="192.168.1.64" value={fields.ip} onChange={(e) => set("ip", e.target.value.trim())} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">RTSP port</span>
            <input className="input w-full" value={fields.port} onChange={(e) => set("port", e.target.value.trim())} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Username</span>
            <input className="input w-full" value={fields.user} onChange={(e) => set("user", e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Password</span>
            <div className="flex gap-1">
              <input className="input w-full" type={showPass ? "text" : "password"} value={fields.pass} onChange={(e) => set("pass", e.target.value)} />
              <button type="button" onClick={() => setShowPass(!showPass)} className="rounded border px-2 text-xs">{showPass ? "Hide" : "Show"}</button>
            </div>
          </label>
          <label className="space-y-1 text-sm">
            <span className="font-medium">Channel (camera number on the recorder)</span>
            <input className="input w-full" type="number" min={1} value={fields.channel} onChange={(e) => set("channel", e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" checked={fields.sub} onChange={(e) => set("sub", e.target.checked)} />
            Use the low-resolution sub-stream (lighter on the PC; fine for small rooms, use main stream for big halls)
          </label>
        </div>
      )}

      {!builder && (
        <label className="block space-y-1 text-sm">
          <span className="font-medium">
            {brand === "webcam" ? "Webcam number (0 = first webcam)" : brand === "file" ? "Video file path on the camera PC" : "RTSP stream address"}
          </span>
          <input
            className="input w-full font-mono"
            placeholder={brand === "file" ? "demo/restaurant_overhead.mp4" : brand === "webcam" ? "0" : "rtsp://user:password@192.168.1.10:554/stream1"}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
          />
          {brand === "other" && (
            <span className="text-xs text-stone-500">Find it in the camera manual or with the free “ONVIF Device Manager” app. Test it first in VLC → Media → Open Network Stream.</span>
          )}
        </label>
      )}

      {builder && source && (
        <p className="break-all rounded-lg bg-stone-50 p-2 font-mono text-xs text-stone-600">Stream: {showPass ? source : maskSource(source)}</p>
      )}

      <div className="flex gap-2">
        <button onClick={submit} className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white">{camera ? "Save" : "Add camera"}</button>
        <button onClick={onCancel} className="rounded-xl px-4 py-2 text-stone-600 hover:bg-stone-100">Cancel</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* One camera                                                           */
/* ------------------------------------------------------------------ */
function CameraCard({
  camera: c,
  tables,
  agentOnline,
  onEdit,
  onZones,
  onToggle,
  onDelete,
}: {
  camera: Camera;
  tables: RestaurantTable[];
  agentOnline: boolean;
  onEdit: () => void;
  onZones: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const live = c.status === "online" && isRecent(c.last_seen);
  const state = !c.enabled
    ? { dot: "bg-stone-300", text: "Turned off" }
    : !agentOnline
      ? { dot: "bg-stone-300", text: "Waiting for the camera PC" }
      : live
        ? { dot: "bg-emerald-500", text: "Online" }
        : c.status === "offline"
          ? { dot: "bg-red-500", text: "Not working" }
          : { dot: "bg-amber-400", text: "Connecting…" };
  const zoneCodes = c.zones.map((z) => tables.find((t) => t.id === z.table_id)?.code).filter(Boolean);

  return (
    <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        {c.snapshot_at ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/admin/camera-snapshot/${c.id}?v=${encodeURIComponent(c.snapshot_at)}`} alt="" className="h-16 w-28 shrink-0 rounded-lg bg-stone-200 object-cover" />
        ) : (
          <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-2xl">📷</div>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-stone-900">{c.name}</p>
          <p className="flex items-center gap-1.5 text-sm">
            <span className={`h-2.5 w-2.5 rounded-full ${state.dot}`} />
            {state.text}
            {c.last_seen && <span className="text-xs text-stone-400">· seen {timeAgo(c.last_seen)}</span>}
          </p>
          {c.enabled && c.status === "offline" && c.status_message && <p className="text-xs text-red-600">{c.status_message}</p>}
          <p className="truncate font-mono text-[11px] text-stone-400" title={maskSource(c.source)}>{maskSource(c.source)}</p>
        </div>
      </div>
      <p className="text-sm text-stone-600">
        {zoneCodes.length ? <>Watching tables: <b>{zoneCodes.join(", ")}</b></> : <span className="text-amber-700">No table zones yet — draw them so this camera can do its job.</span>}
      </p>
      <div className="flex flex-wrap gap-2 text-sm">
        <button onClick={onZones} className="rounded-lg bg-stone-900 px-3 py-1.5 font-semibold text-white">✏️ Table zones</button>
        <button onClick={onEdit} className="rounded-lg border px-3 py-1.5">Edit</button>
        <button onClick={onToggle} className="rounded-lg border px-3 py-1.5">{c.enabled ? "Turn off" : "Turn on"}</button>
        <button onClick={onDelete} className="ml-auto px-2 text-stone-400 hover:text-red-700">Delete</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Draw table zones on a snapshot                                       */
/* ------------------------------------------------------------------ */
function ZoneEditor({
  camera,
  tables,
  agentOnline,
  onClose,
  onRequestSnapshot,
  onSave,
}: {
  camera: Camera;
  tables: RestaurantTable[];
  agentOnline: boolean;
  onClose: () => void;
  onRequestSnapshot: () => void;
  onSave: (zones: CameraZone[]) => Promise<boolean>;
}) {
  const [zones, setZones] = useState<CameraZone[]>(camera.zones);
  const [dirty, setDirty] = useState(false);
  const [active, setActive] = useState<string>(() => tables.find((t) => !camera.zones.some((z) => z.table_id === t.id))?.id ?? tables[0]?.id ?? "");
  const [draft, setDraft] = useState<[number, number][]>([]);
  const color = useMemo(() => Object.fromEntries(tables.map((t, i) => [t.id, ZONE_COLORS[i % ZONE_COLORS.length]])), [tables]);
  const waiting = !!camera.snapshot_requested_at && (!camera.snapshot_at || camera.snapshot_requested_at > camera.snapshot_at);
  const activeTable = tables.find((t) => t.id === active);

  function addPoint(e: React.MouseEvent<SVGSVGElement>) {
    if (!active) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    setDraft((d) => [...d, [Number(x.toFixed(4)), Number(y.toFixed(4))]]);
  }

  function finishZone() {
    if (draft.length < 3) return alert("Click at least 3 corners around the table and its chairs.");
    setZones((zs) => [...zs.filter((z) => z.table_id !== active), { table_id: active, polygon: draft }]);
    setDraft([]);
    setDirty(true);
    const next = tables.find((t) => t.id !== active && !zones.some((z) => z.table_id === t.id));
    if (next) setActive(next.id);
  }

  function removeZone(id: string) {
    setZones((zs) => zs.filter((z) => z.table_id !== id));
    setDirty(true);
  }

  const pts = (p: [number, number][]) => p.map(([x, y]) => `${x},${y}`).join(" ");

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-bold text-stone-900">Table zones · {camera.name}</h2>
        <button onClick={onRequestSnapshot} disabled={waiting || !agentOnline} className="rounded-lg border px-3 py-1.5 text-sm disabled:opacity-50">
          {waiting ? "⏳ Getting picture…" : "📸 Refresh picture"}
        </button>
        <button
          onClick={async () => {
            if (draft.length) return alert("Finish or clear the zone you are drawing first.");
            if (await onSave(zones)) setDirty(false);
          }}
          disabled={!dirty}
          className="rounded-lg bg-amber-600 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          Save zones
        </button>
        <button onClick={() => (!dirty || confirm("Discard unsaved zones?")) && onClose()} className="rounded-lg px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-100">
          Close
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
        <div>
          {camera.snapshot_at ? (
            <div className="relative overflow-hidden rounded-xl bg-black" style={{ aspectRatio: `${camera.frame_width ?? 16} / ${camera.frame_height ?? 9}` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/admin/camera-snapshot/${camera.id}?v=${encodeURIComponent(camera.snapshot_at)}`} alt="Camera view" className="absolute inset-0 h-full w-full select-none" draggable={false} />
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full cursor-crosshair" onClick={addPoint}>
                {zones.map((z) => (
                  <polygon key={z.table_id} points={pts(z.polygon)} fill={color[z.table_id]} fillOpacity={0.25} stroke={color[z.table_id]} strokeWidth={0.004} />
                ))}
                {draft.length > 0 && (
                  <polygon points={pts(draft)} fill={color[active]} fillOpacity={0.15} stroke="white" strokeWidth={0.004} strokeDasharray="0.01 0.006" />
                )}
                {draft.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={0.008} fill="white" stroke={color[active]} strokeWidth={0.003} />
                ))}
              </svg>
              {zones.map((z) => {
                const t = tables.find((tt) => tt.id === z.table_id);
                const [x, y] = z.polygon.reduce(([ax, ay], [px, py]) => [ax + px / z.polygon.length, ay + py / z.polygon.length], [0, 0]);
                return (
                  <span key={z.table_id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded px-1.5 text-xs font-bold text-white" style={{ left: `${x * 100}%`, top: `${y * 100}%`, background: color[z.table_id] }}>
                    {t?.code ?? "?"}
                  </span>
                );
              })}
            </div>
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-xl bg-stone-100 p-6 text-center text-stone-500">
              <span className="text-3xl">📷</span>
              {agentOnline ? "Waiting for the first picture from this camera… (the camera PC sends one within ~20 s)" : "The camera PC is not connected yet, so there is no picture to draw on."}
            </div>
          )}
          <p className="mt-2 text-xs text-stone-500">
            Click around each table <b>and its chairs</b> (where seated guests appear), then press <b>Done</b>. Zones are saved as a % of the picture, so they keep working if the resolution changes.
          </p>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium">Drawing zone for</p>
            <select className="input w-full" value={active} onChange={(e) => (setActive(e.target.value), setDraft([]))}>
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.label} {zones.some((z) => z.table_id === t.id) ? "✓" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button onClick={finishZone} disabled={draft.length < 3} className="flex-1 rounded-lg bg-stone-900 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
              Done ({draft.length} pts)
            </button>
            <button onClick={() => setDraft((d) => d.slice(0, -1))} disabled={!draft.length} className="rounded-lg border px-3 text-sm disabled:opacity-40">Undo</button>
            <button onClick={() => setDraft([])} disabled={!draft.length} className="rounded-lg border px-3 text-sm disabled:opacity-40">Clear</button>
          </div>
          {activeTable && zones.some((z) => z.table_id === activeTable.id) && !draft.length && (
            <p className="text-xs text-stone-500">{activeTable.code} already has a zone. Drawing again replaces it.</p>
          )}
          <ul className="space-y-1 text-sm">
            {zones.map((z) => {
              const t = tables.find((tt) => tt.id === z.table_id);
              return (
                <li key={z.table_id} className="flex items-center gap-2 rounded-lg bg-stone-50 px-2 py-1">
                  <span className="h-3 w-3 rounded-sm" style={{ background: color[z.table_id] }} />
                  <span className="flex-1">{t ? `${t.code} — ${t.label}` : "Deleted table"}</span>
                  <button onClick={() => removeZone(z.table_id)} className="text-xs text-stone-400 hover:text-red-700">Remove</button>
                </li>
              );
            })}
          </ul>
          {dirty && <p className="text-xs font-medium text-amber-700">Unsaved changes — press Save zones.</p>}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Detection settings                                                   */
/* ------------------------------------------------------------------ */
function SettingsCard({ settings, onSave }: { settings: VisionSettings; onSave: (s: Partial<VisionSettings>) => void }) {
  const [s, setS] = useState(settings);
  const changed =
    s.free_after_seconds !== settings.free_after_seconds ||
    s.occupied_min_frames !== settings.occupied_min_frames ||
    s.confidence !== settings.confidence ||
    s.detect_leftovers !== settings.detect_leftovers;

  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-bold text-stone-900">Detection settings</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Mark a table free after nobody is seen for (seconds)</span>
          <input className="input w-full" type="number" min={5} max={1800} value={s.free_after_seconds} onChange={(e) => setS({ ...s, free_after_seconds: Number(e.target.value) })} />
          <span className="text-xs text-stone-500">90 s means a guest going to the washroom doesn’t free the table.</span>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Seen in at least … of the last 10 checks to count as occupied</span>
          <input className="input w-full" type="number" min={1} max={10} value={s.occupied_min_frames} onChange={(e) => setS({ ...s, occupied_min_frames: Number(e.target.value) })} />
          <span className="text-xs text-stone-500">Higher = ignores waiters and people walking past, but reacts slower.</span>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Detection confidence ({Math.round(s.confidence * 100)}%)</span>
          <input className="w-full" type="range" min={0.15} max={0.8} step={0.05} value={s.confidence} onChange={(e) => setS({ ...s, confidence: Number(e.target.value) })} />
          <span className="text-xs text-stone-500">Lower finds more people in dark/far corners but may mistake coats for people.</span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.detect_leftovers} onChange={(e) => setS({ ...s, detect_leftovers: e.target.checked })} />
          Mark “Needs cleaning” when cups/plates are left on an empty table
        </label>
      </div>
      <button
        onClick={() => onSave({ free_after_seconds: s.free_after_seconds, occupied_min_frames: s.occupied_min_frames, confidence: s.confidence, detect_leftovers: s.detect_leftovers })}
        disabled={!changed}
        className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white disabled:opacity-40"
      >
        Save settings
      </button>
      <p className="text-xs text-stone-500">The camera PC picks up changes within about 20 seconds.</p>
    </section>
  );
}
