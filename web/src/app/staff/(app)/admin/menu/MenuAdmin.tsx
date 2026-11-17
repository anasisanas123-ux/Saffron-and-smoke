"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Category, MediaType, MenuItem } from "@/lib/types";
import { pkr } from "@/lib/format";
import ItemMedia from "@/components/media/ItemMedia";

type Draft = Omit<MenuItem, "id"> & { id?: string };

const EMPTY: Draft = {
  category_id: null,
  name: "",
  description: "",
  price: 0,
  image_url: null,
  media_type: "image",
  spin_frames: [],
  model_url: null,
  model_ios_url: null,
  is_available: true,
  is_veg: false,
  spicy_level: 0,
  sort_order: 0,
};

const BUCKET = "menu-media";

export default function MenuAdmin() {
  const supabase = createClient();
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newCat, setNewCat] = useState("");

  const load = useCallback(async () => {
    const [c, i] = await Promise.all([
      supabase.from("categories").select("*").order("sort_order"),
      supabase.from("menu_items").select("*").order("sort_order").order("name"),
    ]);
    setCategories((c.data ?? []) as Category[]);
    setItems((i.data ?? []) as MenuItem[]);
  }, [supabase]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function upload(file: File, folder: string): Promise<string> {
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safe}`;
    const contentType =
      file.type || (safe.endsWith(".glb") ? "model/gltf-binary" : safe.endsWith(".usdz") ? "model/vnd.usdz+zip" : "application/octet-stream");
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType, upsert: false });
    if (error) throw error;
    return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function handleUpload(kind: "image" | "spin" | "model" | "ios", files: FileList | null) {
    if (!files?.length || !draft) return;
    setError(null);
    setBusy(kind === "spin" ? `Uploading ${files.length} frames…` : "Uploading…");
    try {
      if (kind === "spin") {
        // Frames are ordered by file name: name them 01.jpg, 02.jpg … in the order you shot them
        const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        const urls: string[] = [];
        for (const f of sorted) urls.push(await upload(f, "spin"));
        setDraft({ ...draft, spin_frames: urls, media_type: "spin" });
      } else if (kind === "image") {
        setDraft({ ...draft, image_url: await upload(files[0], "photos") });
      } else if (kind === "model") {
        setDraft({ ...draft, model_url: await upload(files[0], "models"), media_type: "model" });
      } else {
        setDraft({ ...draft, model_ios_url: await upload(files[0], "models") });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!draft) return;
    if (!draft.name.trim()) return setError("Name is required");
    setBusy("Saving…");
    setError(null);
    const { id, ...row } = draft;
    const res = id ? await supabase.from("menu_items").update(row).eq("id", id) : await supabase.from("menu_items").insert(row);
    setBusy(null);
    if (res.error) return setError(res.error.message);
    setDraft(null);
    load();
  }

  async function remove(item: MenuItem) {
    if (!confirm(`Delete "${item.name}"?`)) return;
    await supabase.from("menu_items").delete().eq("id", item.id);
    load();
  }

  async function toggleAvailable(item: MenuItem) {
    setItems((is) => is.map((i) => (i.id === item.id ? { ...i, is_available: !i.is_available } : i)));
    await supabase.from("menu_items").update({ is_available: !item.is_available }).eq("id", item.id);
  }

  async function addCategory() {
    if (!newCat.trim()) return;
    await supabase.from("categories").insert({ name: newCat.trim(), sort_order: categories.length + 1 });
    setNewCat("");
    load();
  }

  async function deleteCategory(c: Category) {
    if (!confirm(`Delete category "${c.name}"? Its items will move to "More".`)) return;
    await supabase.from("categories").delete().eq("id", c.id);
    load();
  }

  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name ?? "—";

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-stone-900">Menu</h1>
          <button onClick={() => setDraft({ ...EMPTY, category_id: categories[0]?.id ?? null })} className="rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white">
            + New item
          </button>
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="mb-2 font-semibold">Categories</h2>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <span key={c.id} className="flex items-center gap-1 rounded-full bg-stone-100 py-1 pl-3 pr-1 text-sm">
                {c.name}
                <button onClick={() => deleteCategory(c)} className="h-5 w-5 rounded-full text-stone-400 hover:bg-red-100 hover:text-red-700" aria-label={`Delete ${c.name}`}>
                  ×
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCategory();
              }}
              className="flex gap-1"
            >
              <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category" className="rounded-full border border-stone-200 px-3 py-1 text-sm" />
              <button className="rounded-full bg-stone-900 px-3 text-sm text-white">Add</button>
            </form>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-left text-stone-500">
              <tr>
                <th className="p-3">Item</th>
                <th className="hidden p-3 sm:table-cell">Category</th>
                <th className="p-3">Price</th>
                <th className="hidden p-3 sm:table-cell">Media</th>
                <th className="p-3">Available</th>
                <th className="p-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {items.map((i) => (
                <tr key={i.id}>
                  <td className="p-3 font-medium">{i.name}</td>
                  <td className="hidden p-3 sm:table-cell">{catName(i.category_id)}</td>
                  <td className="p-3">{pkr(i.price)}</td>
                  <td className="hidden p-3 sm:table-cell">
                    {[i.image_url && "📷", i.spin_frames.length > 1 && "360°", i.model_url && "3D"].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="p-3">
                    <button
                      onClick={() => toggleAvailable(i)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${i.is_available ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}
                    >
                      {i.is_available ? "In stock" : "Sold out"}
                    </button>
                  </td>
                  <td className="space-x-2 whitespace-nowrap p-3 text-right">
                    <button onClick={() => setDraft({ ...i })} className="font-medium text-amber-700">
                      Edit
                    </button>
                    <button onClick={() => remove(i)} className="text-stone-400 hover:text-red-700">
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-stone-500">
                    No items yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {draft && (
        <aside className="h-fit space-y-3 rounded-2xl bg-white p-4 shadow-sm lg:sticky lg:top-16">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">{draft.id ? "Edit item" : "New item"}</h2>
            <button onClick={() => setDraft(null)} className="text-stone-400">
              ✕
            </button>
          </div>

          <Field label="Name">
            <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="input" />
          </Field>
          <Field label="Description">
            <textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows={2} className="input" />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Price (Rs)">
              <input type="number" min={0} value={draft.price} onChange={(e) => setDraft({ ...draft, price: Math.max(0, Math.round(Number(e.target.value))) })} className="input" />
            </Field>
            <Field label="Category">
              <select value={draft.category_id ?? ""} onChange={(e) => setDraft({ ...draft, category_id: e.target.value || null })} className="input">
                <option value="">—</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Spice level">
              <select value={draft.spicy_level} onChange={(e) => setDraft({ ...draft, spicy_level: Number(e.target.value) })} className="input">
                {[0, 1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "Not spicy" : "🌶️".repeat(n)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Sort order">
              <input type="number" value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) })} className="input" />
            </Field>
          </div>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={draft.is_veg} onChange={(e) => setDraft({ ...draft, is_veg: e.target.checked })} /> Vegetarian
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={draft.is_available} onChange={(e) => setDraft({ ...draft, is_available: e.target.checked })} /> Available
            </label>
          </div>

          <div className="space-y-2 rounded-xl bg-stone-50 p-3">
            <p className="text-sm font-semibold">Media</p>
            <Upload label="Cover photo" accept="image/*" onFiles={(f) => handleUpload("image", f)} done={!!draft.image_url} />
            <Upload
              label={`360° spin frames ${draft.spin_frames.length ? `(${draft.spin_frames.length})` : ""}`}
              hint="Select all turntable photos at once (24–36 recommended, named in order)"
              accept="image/*"
              multiple
              onFiles={(f) => handleUpload("spin", f)}
              done={draft.spin_frames.length > 1}
            />
            <Upload label="3D model (.glb)" accept=".glb,model/gltf-binary" onFiles={(f) => handleUpload("model", f)} done={!!draft.model_url} />
            <Upload label="iPhone AR model (.usdz, optional)" accept=".usdz" onFiles={(f) => handleUpload("ios", f)} done={!!draft.model_ios_url} />
            <Field label="…or paste a .glb URL">
              <input value={draft.model_url ?? ""} onChange={(e) => setDraft({ ...draft, model_url: e.target.value || null })} className="input" placeholder="https://…/dish.glb" />
            </Field>
            <Field label="Show first">
              <select value={draft.media_type} onChange={(e) => setDraft({ ...draft, media_type: e.target.value as MediaType })} className="input">
                <option value="image">Photo</option>
                <option value="spin">360° spin</option>
                <option value="model">3D model</option>
              </select>
            </Field>
            {(draft.spin_frames.length > 0 || draft.model_url) && (
              <button
                onClick={() => setDraft({ ...draft, spin_frames: [], model_url: null, model_ios_url: null, media_type: "image" })}
                className="text-xs text-red-700 underline"
              >
                Remove 360°/3D media
              </button>
            )}
          </div>

          <div>
            <p className="mb-1 text-sm font-semibold">Preview</p>
            <div className="theme-dark rounded-2xl p-3">
            <ItemMedia key={`${draft.media_type}-${draft.spin_frames.length}-${draft.model_url}-${draft.image_url}`} item={{ id: draft.id ?? "preview", ...draft }} />
            </div>
          </div>

          {error && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          <button onClick={save} disabled={!!busy} className="w-full rounded-xl bg-amber-600 py-3 font-semibold text-white disabled:opacity-60">
            {busy ?? "Save item"}
          </button>
        </aside>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-stone-500">{label}</span>
      {children}
    </label>
  );
}

function Upload({
  label,
  hint,
  accept,
  multiple,
  onFiles,
  done,
}: {
  label: string;
  hint?: string;
  accept: string;
  multiple?: boolean;
  onFiles: (f: FileList | null) => void;
  done: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-stone-300 bg-white px-3 py-2 text-sm hover:border-amber-500">
      <span>
        {done ? "✅ " : "⬆️ "}
        {label}
        {hint && <span className="block text-xs text-stone-400">{hint}</span>}
      </span>
      <input type="file" accept={accept} multiple={multiple} className="hidden" onChange={(e) => onFiles(e.target.files)} />
    </label>
  );
}
