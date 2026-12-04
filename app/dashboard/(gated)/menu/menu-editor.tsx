"use client";

import { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, X, Image as ImageIcon, Upload, ArrowUp, ArrowDown } from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { useDashboardLang } from "@/lib/dashboard-lang-context";
import { uploadImage } from "@/lib/upload-image";
import ImageCropper, { isCropAspect, readImageSize } from "@/components/image-cropper";
import DashboardCard from "@/components/dashboard-card";
import MenuLinkRow from "@/components/menu-link-row";
import RowMenu from "@/components/row-menu";
import { usePublicUrl } from "@/lib/use-public-url";
import DialogA11y from "@/components/use-dialog-a11y";
import { useConfirm, useNotice } from "@/components/confirm-dialog";
import PageHeader from "@/components/page-header";
import { Button, FileButton, IconButton, focusRing, linkButtonClass } from "@/components/button";
import Field, { Checkbox, Input, Select, Textarea } from "@/components/field";

interface AddOn {
  id?: string;
  name: string;
  price: number;
}
interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  nameEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  price: number;
  variablePrice: boolean;
  status: "AVAILABLE" | "SOLD_OUT" | "SEASONAL";
  imageUrl: string | null;
  featured: boolean;
  sortOrder: number;
  addOns?: AddOn[];
}
interface Category {
  id: string;
  name: string;
  nameEn: string | null;
  sortOrder: number;
}

const statusStyles: Record<MenuItem["status"], { className: string }> = {
  AVAILABLE: { className: "bg-success-50 text-success-700" },
  SOLD_OUT: { className: "bg-danger-50 text-danger-700" },
  SEASONAL: { className: "bg-warning-50 text-warning-700" },
};

export default function MenuEditor({
  categories: initialCategories,
  initialItems,
  currency,
  slug,
  initialAction,
}: {
  categories: Category[];
  initialItems: MenuItem[];
  currency: string;
  slug: string;
  // Lo que pidió abrir un paso de Inicio (?nuevo=...).
  initialAction?: "categoria" | "plato" | "importar" | null;
}) {
  const { t } = useDashboardLang();
  const ask = useConfirm();
  const tell = useNotice();
  const [categories, setCategories] = useState(initialCategories);
  const [reorderError, setReorderError] = useState<string | null>(null);
  // Siempre ordenadas por sortOrder (sort estable: si hay valores repetidos
  // se respeta el orden en que llegaron del servidor).
  const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const [items, setItems] = useState(initialItems);
  const [saving, setSaving] = useState<string | null>(null);
  const [dishModal, setDishModal] = useState<{ mode: "create" | "edit"; item?: MenuItem; categoryId?: string } | null>(
    null
  );
  const [categoryModal, setCategoryModal] = useState<{ mode: "create" | "edit"; category?: Category } | null>(
    null
  );
  const [importModalOpen, setImportModalOpen] = useState(false);

  const publicUrl = usePublicUrl(`/menu/${slug}`);

  useEffect(() => {
    if (!initialAction) return;
    if (initialAction === "categoria") setCategoryModal({ mode: "create" });
    if (initialAction === "importar") setImportModalOpen(true);
    if (initialAction === "plato" && initialCategories.length > 0) setDishModal({ mode: "create" });
    // Se saca de la URL para que recargar la página no lo vuelva a abrir.
    window.history.replaceState(null, "", window.location.pathname);
    // Solo al entrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function cycleStatus(item: MenuItem) {
    const order: MenuItem["status"][] = ["AVAILABLE", "SOLD_OUT", "SEASONAL"];
    const next = order[(order.indexOf(item.status) + 1) % order.length];
    setSaving(item.id);
    const prevStatus = item.status;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: next } : i)));

    const res = await fetch(`/api/menu-items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    if (!res.ok) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: prevStatus } : i)));
    }
    setSaving(null);
  }

  async function deleteDish(item: MenuItem) {
    if (!(await ask({ title: t.menu.confirmDeleteDish(item.name), detail: t.dialog.irreversible, action: t.dialog.delete, danger: true }))) return;
    setSaving(item.id);
    const res = await fetch(`/api/menu-items/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    }
    setSaving(null);
  }

  // Reordena DENTRO de la misma categoría — subir/bajar un plato nunca
  // lo mueve a otra categoría, solo cambia su posición en la lista.
  async function moveDish(item: MenuItem, direction: -1 | 1) {
    const catItems = items.filter((i) => i.categoryId === item.categoryId).sort((a, b) => a.sortOrder - b.sortOrder);
    const idx = catItems.findIndex((i) => i.id === item.id);
    const swapWith = catItems[idx + direction];
    if (!swapWith) return;

    setSaving(item.id);
    const prev = items;
    setItems((list) =>
      list.map((i) => {
        if (i.id === item.id) return { ...i, sortOrder: swapWith.sortOrder };
        if (i.id === swapWith.id) return { ...i, sortOrder: item.sortOrder };
        return i;
      })
    );

    const [res1, res2] = await Promise.all([
      fetch(`/api/menu-items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: swapWith.sortOrder }),
      }),
      fetch(`/api/menu-items/${swapWith.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: item.sortOrder }),
      }),
    ]);
    if (!res1.ok || !res2.ok) setItems(prev);
    setSaving(null);
  }

  // Sube/baja una categoría. Se manda la lista completa en el orden nuevo
  // y el servidor reescribe 0..n-1 (corrige también valores repetidos).
  async function moveCategory(cat: Category, direction: -1 | 1) {
    const idx = sortedCategories.findIndex((c) => c.id === cat.id);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= sortedCategories.length) return;

    const reordered = [...sortedCategories];
    [reordered[idx], reordered[target]] = [reordered[target], reordered[idx]];

    const prev = categories;
    setReorderError(null);
    setCategories(reordered.map((c, i) => ({ ...c, sortOrder: i })));
    setSaving(cat.id);
    try {
      const res = await fetch("/api/menu-categories/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: reordered.map((c) => c.id) }),
      });
      if (!res.ok) throw new Error("reorder failed");
    } catch {
      setCategories(prev);
      setReorderError(t.menu.reorderCategoriesFailed);
    }
    setSaving(null);
  }

  async function deleteCategory(cat: Category) {
    const hasItems = items.some((i) => i.categoryId === cat.id);
    if (hasItems) {
      await tell({ title: t.dialog.cannotDeleteCategory, detail: t.menu.categoryHasDishes });
      return;
    }
    if (!(await ask({ title: t.menu.confirmDeleteCategory(cat.name), action: t.dialog.delete, danger: true }))) return;
    const res = await fetch(`/api/menu-categories/${cat.id}`, { method: "DELETE" });
    if (res.ok) {
      setCategories((prev) => prev.filter((c) => c.id !== cat.id));
    } else {
      const body = await res.json().catch(() => null);
      await tell({ title: t.menu.deleteCategoryFailed, detail: body?.error });
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* En celular: "Agregar plato" a todo el ancho y los otros dos
          debajo, en mitades. Desde sm vuelven a la fila de siempre. */}
      <PageHeader
        title={t.menu.title}
        subtitle={t.menu.subtitle}
        actions={
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Button variant="secondary" onClick={() => setImportModalOpen(true)} className="text-center leading-tight py-1.5">
              <Upload size={16} aria-hidden />
              {t.menu.importFromExcel}
            </Button>
            <Button variant="secondary" onClick={() => setCategoryModal({ mode: "create" })} className="text-center leading-tight py-1.5">
              <Plus size={16} aria-hidden />
              {t.menu.addCategory}
            </Button>
            <Button
              onClick={() => setDishModal({ mode: "create" })}
              disabled={categories.length === 0}
              className="order-first col-span-2 sm:order-none"
            >
              <Plus size={16} aria-hidden />
              {t.menu.addDish}
            </Button>
          </div>
        }
      />

      <DashboardCard className="flex flex-col gap-5">
        <MenuLinkRow url={publicUrl} />

        {reorderError && <p role="alert" className="text-danger-600 text-sm">{reorderError}</p>}

        {categories.length === 0 && (
          <div className="rounded-xl border-[1.5px] border-dashed border-brand/25 px-4 py-6 flex flex-col items-center gap-3 text-center">
            <p className="text-sm text-ink/70">{t.menu.noCategories}</p>
            <Button variant="secondary" onClick={() => setCategoryModal({ mode: "create" })}>
              <Plus size={16} aria-hidden />
              {t.menu.addCategory}
            </Button>
          </div>
        )}

        {sortedCategories.map((cat, catIdx) => {
          const catItems = items.filter((i) => i.categoryId === cat.id).sort((a, b) => a.sortOrder - b.sortOrder);
          return (
            <section key={cat.id} className="border border-brand/10 rounded-xl">
              <div className="flex items-center justify-between gap-2 pl-3.5 pr-2 py-1">
                <h2 className="text-base font-extrabold min-w-0 break-words">{cat.name}</h2>
                <RowMenu
                  label={t.menu.categoryOptions(cat.name)}
                  actions={[
                    { label: t.menu.moveUp, icon: ArrowUp, onClick: () => moveCategory(cat, -1), disabled: catIdx === 0 || saving === cat.id },
                    { label: t.menu.moveDown, icon: ArrowDown, onClick: () => moveCategory(cat, 1), disabled: catIdx === sortedCategories.length - 1 || saving === cat.id },
                    { label: t.menu.rename, icon: Pencil, onClick: () => setCategoryModal({ mode: "edit", category: cat }) },
                    { label: t.menu.remove, icon: Trash2, onClick: () => deleteCategory(cat), danger: true },
                  ]}
                />
              </div>

              {catItems.length === 0 ? (
                <div className="mx-3 mb-3 rounded-lg border-[1.5px] border-dashed border-brand/25 p-4 flex flex-col items-center gap-2.5">
                  <p className="text-[13px] text-ink/70">{t.menu.emptyCategory}</p>
                  <Button variant="secondary" onClick={() => setDishModal({ mode: "create", categoryId: cat.id })}>
                    <Plus size={16} aria-hidden />
                    {t.menu.addDish}
                  </Button>
                </div>
              ) : (
                <ul>
                  {catItems.map((item, idx) => {
                    const s = statusStyles[item.status];
                    return (
                      <li
                        key={item.id}
                        className="relative flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-brand/10 py-2.5 pl-3.5 pr-2"
                      >
                        {/* En celular el precio y el estado bajan a una
                            segunda línea y el "⋯" queda arriba a la derecha. */}
                        <div className="flex items-center gap-3 flex-1 min-w-0 basis-full pr-11 sm:basis-0 sm:pr-0">
                          {item.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.imageUrl} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-surface shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-sm flex items-center gap-1.5 flex-wrap">
                              {item.name}
                              {item.featured && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded-lg bg-warning-50 text-warning-800 font-medium">
                                  ★ {t.dishModal.featuredBadge}
                                </span>
                              )}
                            </p>
                            {item.description && (
                              <p className="text-xs leading-snug text-ink/70 mt-0.5">{item.description}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex w-full items-center justify-between gap-3.5 pl-[60px] sm:w-auto sm:pl-0">
                          <span className="text-sm font-bold">{formatCurrency(item.price, currency)}</span>
                          <button
                            onClick={() => cycleStatus(item)}
                            disabled={saving === item.id}
                            className={`text-xs px-3 min-h-11 rounded-lg font-semibold disabled:opacity-50 ${focusRing} ${s.className}`}
                          >
                            {t.dishModal.status[item.status]}
                          </button>
                        </div>
                        <div className="absolute right-2 top-2.5 sm:static">
                          <RowMenu
                            label={t.menu.moreOptions(item.name)}
                            actions={[
                              { label: t.menu.moveUp, icon: ArrowUp, onClick: () => moveDish(item, -1), disabled: idx === 0 || saving === item.id },
                              { label: t.menu.moveDown, icon: ArrowDown, onClick: () => moveDish(item, 1), disabled: idx === catItems.length - 1 || saving === item.id },
                              { label: t.menu.edit, icon: Pencil, onClick: () => setDishModal({ mode: "edit", item }) },
                              { label: t.menu.remove, icon: Trash2, onClick: () => deleteDish(item), disabled: saving === item.id, danger: true },
                            ]}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </DashboardCard>

      {dishModal && (
        <DishModal
          mode={dishModal.mode}
          item={dishModal.item}
          defaultCategoryId={dishModal.categoryId}
          categories={sortedCategories}
          onClose={() => setDishModal(null)}
          onCreated={(item) => setItems((prev) => [...prev, item])}
          onUpdated={(item) => setItems((prev) => prev.map((i) => (i.id === item.id ? item : i)))}
        />
      )}

      {categoryModal && (
        <CategoryModal
          mode={categoryModal.mode}
          category={categoryModal.category}
          onClose={() => setCategoryModal(null)}
          onCreated={(cat) => setCategories((prev) => [...prev, cat])}
          onUpdated={(cat) => setCategories((prev) => prev.map((c) => (c.id === cat.id ? cat : c)))}
        />
      )}

      {importModalOpen && <ImportModal onClose={() => setImportModalOpen(false)} />}
    </div>
  );
}

function DishModal({
  mode,
  item,
  defaultCategoryId,
  categories,
  onClose,
  onCreated,
  onUpdated,
}: {
  mode: "create" | "edit";
  item?: MenuItem;
  defaultCategoryId?: string;
  categories: Category[];
  onClose: () => void;
  onCreated: (item: MenuItem) => void;
  onUpdated: (item: MenuItem) => void;
}) {
  const { t } = useDashboardLang();
  const [form, setForm] = useState({
    // El inglés es el campo principal. Si el plato se guardó sin versión en
    // español, `name` repite el inglés (la columna es obligatoria): en ese
    // caso el campo de español se muestra vacío.
    name: item && item.nameEn && item.name === item.nameEn ? "" : item?.name ?? "",
    nameEn: item?.nameEn ?? "",
    description: item && item.descriptionEn && item.description === item.descriptionEn ? "" : item?.description ?? "",
    descriptionEn: item?.descriptionEn ?? "",
    price: item ? String(item.price) : "",
    variablePrice: item?.variablePrice ?? false,
    categoryId: item?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? "",
    imageUrl: (item?.imageUrl ?? null) as string | null,
    featured: item?.featured ?? false,
  });
  const [addOns, setAddOns] = useState<AddOn[]>(item?.addOns ?? []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);

  // Si la foto ya es 3:4 se sube directo; si no, se abre el editor de recorte.
  const [cropFile, setCropFile] = useState<File | null>(null);

  async function uploadFinal(file: File) {
    setProcessingImage(true);
    try {
      const publicUrl = await uploadImage(file, 1200);
      setForm((f) => ({ ...f, imageUrl: publicUrl }));
    } catch {
      setError(t.dishModal.imageUploadFailed);
    } finally {
      setProcessingImage(false);
    }
  }

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo
    if (!file) return;
    setError(null);
    try {
      const size = await readImageSize(file);
      if (isCropAspect(size)) {
        await uploadFinal(file);
      } else {
        setCropFile(file);
      }
    } catch {
      setError(t.dishModal.imageReadFailed);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const price = Number(form.price);
    if (!form.categoryId) {
      setError(t.menu.pickCategory);
      return;
    }
    if (!form.variablePrice && (!Number.isFinite(price) || price <= 0)) {
      setError(t.dishModal.invalidPrice);
      return;
    }

    setSaving(true);
    try {
      const url = mode === "create" ? "/api/menu-items" : `/api/menu-items/${item!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: form.categoryId,
          name: form.name.trim() || form.nameEn.trim(),
          nameEn: form.nameEn.trim() || null,
          description: form.description.trim() || (mode === "edit" ? "" : undefined),
          descriptionEn: form.descriptionEn.trim() || null,
          price: form.variablePrice ? 0 : price,
          variablePrice: form.variablePrice,
          imageUrl: form.imageUrl,
          featured: form.featured,
          addOns: addOns.filter((a) => a.name.trim()).map((a) => ({ name: a.name.trim(), price: a.price || 0 })),
          ...(mode === "create" ? { allergens: [] } : {}),
        }),
      });

      if (!res.ok) {
        let message = t.menu.saveDishFailed;
        try {
          const body = await res.json();
          if (typeof body.error === "string") message = body.error;
        } catch {}
        setError(message);
        setSaving(false);
        return;
      }

      const { item: saved } = await res.json();
      const normalized: MenuItem = { ...saved, price: Number(saved.price) };
      if (mode === "create") onCreated(normalized);
      else onUpdated(normalized);
      onClose();
    } catch {
      setError(t.menu.genericError);
      setSaving(false);
    }
  }

  return (
    <ModalShell title={mode === "create" ? t.dishModal.titleCreate : t.dishModal.titleEdit} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium text-ink">{t.dishModal.photo}</p>
          <div className="flex items-center gap-3">
            {form.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.imageUrl} alt="" className="w-[74px] h-14 rounded-lg object-cover shrink-0" />
            ) : (
              <div className="w-[74px] h-14 rounded-lg bg-surface flex items-center justify-center shrink-0 text-ink/40">
                <ImageIcon size={20} aria-hidden />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <FileButton accept="image/*" onChange={handleImageChange} disabled={processingImage}>
                {processingImage ? t.common.uploading : t.common.uploadPhoto}
              </FileButton>
              {form.imageUrl && (
                <Button variant="quietDanger" onClick={() => setForm((f) => ({ ...f, imageUrl: null }))} className="!px-3">
                  {t.common.removePhoto}
                </Button>
              )}
            </div>
          </div>
          <p className="text-xs text-ink/70">{t.dishModal.photoHint}</p>
        </div>

        <Field label={t.dishModal.nameEn}>
          <Input
            value={form.nameEn}
            onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
            required={!item || !form.name.trim()}
            placeholder="Classic bruschetta"
          />
        </Field>

        <Field label={t.dishModal.name}>
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={t.dishModal.namePlaceholder}
          />
        </Field>

        <Field label={t.dishModal.category}>
          <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label={t.dishModal.price}>
          <Input
            type="number"
            step="0.01"
            min="0"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
            required={!form.variablePrice}
            disabled={form.variablePrice}
            placeholder="6.50"
          />
        </Field>

        <div className="flex flex-col -mt-1">
          <Checkbox checked={form.variablePrice} onChange={(e) => setForm({ ...form, variablePrice: e.target.checked })}>
            {t.dishModal.variablePriceBefore} <strong>{t.dishModal.variablePriceShown}</strong>{" "}
            {t.dishModal.variablePriceAfter}
          </Checkbox>
          {form.variablePrice && (
            <p className="text-xs text-ink/70 mb-2">{t.dishModal.variablePriceNote}</p>
          )}
          <Checkbox checked={form.featured} onChange={(e) => setForm({ ...form, featured: e.target.checked })}>
            {t.dishModal.featured}
          </Checkbox>
        </div>

        <Field label={t.dishModal.descriptionEn}>
          <Textarea
            value={form.descriptionEn}
            onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })}
            rows={2}
            placeholder="Tomato, basil, garlic"
          />
        </Field>

        <Field label={t.dishModal.description}>
          <Textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={2}
            placeholder="Tomate, albahaca, ajo"
          />
        </Field>

        <div>
          <p className="text-sm font-medium text-ink mb-1.5">{t.dishModal.addOnsLabel}</p>
          <div className="flex flex-col gap-2">
            {addOns.map((addOn, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <Input
                    aria-label={t.dishModal.addOnNamePlaceholder}
                    value={addOn.name}
                    onChange={(e) =>
                      setAddOns((prev) => prev.map((a, j) => (j === i ? { ...a, name: e.target.value } : a)))
                    }
                    placeholder={t.dishModal.addOnNamePlaceholder}
                  />
                </div>
                <div className="w-20 shrink-0">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    aria-label={t.dishModal.price}
                    value={addOn.price || ""}
                    onChange={(e) =>
                      setAddOns((prev) =>
                        prev.map((a, j) => (j === i ? { ...a, price: Number(e.target.value) || 0 } : a))
                      )
                    }
                    placeholder="0"
                  />
                </div>
                <IconButton
                  onClick={() => setAddOns((prev) => prev.filter((_, j) => j !== i))}
                  label={t.dishModal.addOnRemove}
                  tone="danger"
                  className="-mr-2"
                >
                  <X size={18} aria-hidden />
                </IconButton>
              </div>
            ))}
          </div>
          <Button variant="secondary" onClick={() => setAddOns((prev) => [...prev, { name: "", price: 0 }])} className="mt-2">
            <Plus size={16} aria-hidden />
            {t.dishModal.addOnAdd}
          </Button>
        </div>

        {error && <p role="alert" className="text-danger-600 text-sm">{error}</p>}

        <ModalActions
          saving={saving || processingImage}
          onClose={onClose}
          submitLabel={mode === "create" ? t.common.add : t.common.save}
        />
      </form>
      {cropFile && (
        <ImageCropper
          file={cropFile}
          labels={t.dishModal.crop}
          onCancel={() => setCropFile(null)}
          onConfirm={async (blob) => {
            const file = new File([blob], "plato.jpg", { type: "image/jpeg" });
            setCropFile(null);
            await uploadFinal(file);
          }}
        />
      )}
    </ModalShell>
  );
}

function CategoryModal({
  mode,
  category,
  onClose,
  onCreated,
  onUpdated,
}: {
  mode: "create" | "edit";
  category?: Category;
  onClose: () => void;
  onCreated: (cat: Category) => void;
  onUpdated: (cat: Category) => void;
}) {
  const { t } = useDashboardLang();
  // Mismo criterio que los platos: el inglés es el principal y, si no hay
  // versión en español, `name` repite el inglés.
  const [name, setName] = useState(category && category.nameEn && category.name === category.nameEn ? "" : category?.name ?? "");
  const [nameEn, setNameEn] = useState(category?.nameEn ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    try {
      const url = mode === "create" ? "/api/menu-categories" : `/api/menu-categories/${category!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || nameEn.trim(), nameEn: nameEn.trim() || null }),
      });

      if (!res.ok) {
        let message = t.menu.saveCategoryFailed;
        try {
          const body = await res.json();
          if (typeof body.error === "string") message = body.error;
        } catch {}
        setError(message);
        setSaving(false);
        return;
      }

      const { category: saved } = await res.json();
      if (mode === "create") onCreated(saved);
      else onUpdated(saved);
      onClose();
    } catch {
      setError(t.menu.genericError);
      setSaving(false);
    }
  }

  return (
    <ModalShell title={mode === "create" ? t.categoryModal.titleCreate : t.categoryModal.titleEdit} onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Field label={t.categoryModal.nameEn}>
          <Input
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            required={!category || !name.trim()}
            placeholder="Desserts"
            autoFocus
          />
        </Field>
        <Field label={t.categoryModal.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Postres" />
        </Field>
        {error && <p role="alert" className="text-danger-600 text-sm">{error}</p>}
        <ModalActions saving={saving} onClose={onClose} submitLabel={mode === "create" ? t.common.create : t.common.save} />
      </form>
    </ModalShell>
  );
}

function ModalActions({
  saving,
  onClose,
  submitLabel,
}: {
  saving: boolean;
  onClose: () => void;
  submitLabel: string;
}) {
  const { t } = useDashboardLang();
  return (
    <div className="flex gap-2 mt-1">
      <Button variant="secondary" onClick={onClose} className="flex-auto">
        {t.common.cancel}
      </Button>
      <Button type="submit" disabled={saving} className="flex-auto">
        {saving ? t.common.saving : submitLabel}
      </Button>
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { t } = useDashboardLang();
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 px-4">
      <div className="bg-white border border-brand/10 rounded-xl w-full max-w-sm p-5 max-h-[90vh] overflow-y-auto">
        <DialogA11y onClose={onClose} label={title} />
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-base font-semibold">{title}</h2>
          <IconButton onClick={onClose} label={t.common.close} className="-mr-2">
            <X size={20} aria-hidden />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}

interface ImportRow {
  rowNumber: number;
  categoria: string;
  nombre: string;
  descripcion: string;
  descripcionEn: string;
  precio: number | null;
  variablePrice: boolean;
  destacado: boolean;
  // Códigos que manda el servidor; el texto sale de t.menu.importErrors.
  errors: string[];
}

function ImportModal({ onClose }: { onClose: () => void }) {
  const { t, lang } = useDashboardLang();
  const [step, setStep] = useState<"upload" | "preview" | "done">("upload");
  const [validRows, setValidRows] = useState<ImportRow[]>([]);
  const [invalidRows, setInvalidRows] = useState<ImportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ created: number; categoriesCreated: number } | null>(null);
  const errorText = (code: string) => t.menu.importErrors[code as keyof typeof t.menu.importErrors];

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/menu-items/import/preview", { method: "POST", body: formData });
      const body = await res.json();
      if (!res.ok) {
        setError(errorText(body.code) ?? t.menu.importReadFailed);
        setLoading(false);
        return;
      }
      setValidRows(body.validRows);
      setInvalidRows(body.invalidRows);
      setStep("preview");
    } catch {
      setError(t.menu.genericError);
    }
    setLoading(false);
    e.target.value = ""; // permite volver a subir el mismo archivo si hace falta reintentar
  }

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/menu-items/import/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: validRows.map((r) => ({
            categoria: r.categoria,
            nombre: r.nombre,
            descripcion: r.descripcion || undefined,
            descripcionEn: r.descripcionEn || undefined,
            precio: r.precio,
            variablePrice: r.variablePrice,
            destacado: r.destacado,
          })),
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(t.menu.importFailed);
        setLoading(false);
        return;
      }
      setResult(body);
      setStep("done");
    } catch {
      setError(t.menu.genericError);
    }
    setLoading(false);
  }

  return (
    <ModalShell title={t.menu.importModalTitle} onClose={onClose}>
      {step === "upload" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink/70">{t.menu.importIntro}</p>
          <a href={`/api/menu-items/template?lang=${lang}`} className={linkButtonClass("secondary")}>
            {t.menu.downloadTemplate}
          </a>
          <FileButton variant="primary" accept=".xlsx,.xls" onChange={handleFileChange} disabled={loading}>
            <Upload size={16} aria-hidden />
            {loading ? t.menu.reading : t.menu.uploadFilledFile}
          </FileButton>
          <p className="text-xs text-ink/70 text-center -mt-2">{t.menu.fileLimits}</p>
          {error && <p role="alert" className="text-danger-600 text-sm">{error}</p>}
        </div>
      )}

      {step === "preview" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink/70">
            {t.menu.readyToImport(validRows.length)}
            {invalidRows.length > 0 ? t.menu.importErrorsSummary(invalidRows.length) : ""}.
          </p>

          {validRows.length > 0 && (
            <div className="border border-brand/10 rounded-lg overflow-hidden divide-y divide-brand/10 max-h-52 overflow-y-auto">
              {validRows.map((r) => (
                <div key={r.rowNumber} className="px-3 py-2 text-sm">
                  <span className="font-medium">{r.nombre}</span>
                  <span className="text-ink/70">
                    {" "}
                    — {r.categoria} — {r.variablePrice ? t.menu.variablePriceLabel : `$${r.precio?.toFixed(2)}`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {invalidRows.length > 0 && (
            <div className="border border-danger-200 bg-danger-50 rounded-lg overflow-hidden divide-y divide-danger-200 max-h-40 overflow-y-auto">
              {invalidRows.map((r) => (
                <div key={r.rowNumber} className="px-3 py-2 text-sm">
                  <span className="font-medium">{t.menu.row(r.rowNumber)}</span>
                  <span className="text-danger-700"> — {r.errors.map((code) => errorText(code) ?? code).join(", ")}</span>
                </div>
              ))}
            </div>
          )}

          {error && <p role="alert" className="text-danger-600 text-sm">{error}</p>}

          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setStep("upload")} className="flex-auto">
              {t.menu.back}
            </Button>
            <Button onClick={handleConfirm} disabled={loading || validRows.length === 0} className="flex-auto">
              {loading ? t.menu.importing : t.menu.importConfirm(validRows.length)}
            </Button>
          </div>
        </div>
      )}

      {step === "done" && result && (
        <div className="flex flex-col gap-4 items-center text-center py-2">
          <p className="text-sm text-ink/80">
            {t.menu.importDonePrefix}
            <strong>{result.created}</strong>
            {t.menu.importDoneSuffix}
            {result.categoriesCreated > 0 ? t.menu.importCategoriesCreated(result.categoriesCreated) : ""}.
          </p>
          <Button onClick={() => window.location.reload()} className="w-full">
            {t.menu.viewUpdatedMenu}
          </Button>
        </div>
      )}
    </ModalShell>
  );
}
