import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Upload, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch, resolveAssetUrl } from '../services/api.js';
import { useToast } from '../context/ToastContext.jsx';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
  Textarea,
  VegBadge,
} from '../components/ui/index.jsx';
import { formatINR } from '../utils/format.js';

const EMPTY_FORM = {
  name: '',
  description: '',
  category: '',
  price: '',
  isVeg: true,
  prepTimeMinutes: 15,
  isPopular: false,
  isFeatured: false,
  imageUrl: '',
};

export function AdminMenuPage() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [itemModal, setItemModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [catName, setCatName] = useState('');
  const [uploading, setUploading] = useState(false);

  const menuQuery = useQuery({
    queryKey: ['menu', 'admin'],
    queryFn: () => apiFetch('/api/menu?sort=name'),
  });

  const saveItem = useMutation({
    mutationFn: (payload) =>
      editing
        ? apiFetch(`/api/menu/${editing._id}`, { method: 'PATCH', body: payload })
        : apiFetch('/api/menu', { method: 'POST', body: payload }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      queryClient.invalidateQueries({ queryKey: ['quick-controls'] });
      toast.success(editing ? 'Item updated (availability unchanged)' : 'Menu item added');
      setItemModal(false);
      setEditing(null);
      setForm(EMPTY_FORM);
    },
    onError: (err) => toast.error(err.message),
  });

  const archiveItem = useMutation({
    mutationFn: (id) => apiFetch(`/api/menu/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      toast.info('Item archived');
    },
    onError: (err) => toast.error(err.message),
  });

  const toggleAvail = useMutation({
    mutationFn: ({ id, availability }) =>
      apiFetch(`/api/menu/${id}/availability`, { method: 'PATCH', body: { availability } }),
    onSuccess: (d) => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      queryClient.invalidateQueries({ queryKey: ['quick-controls'] });
      toast.success(`${d.item.name}: ${d.item.availability}`);
    },
    onError: (err) => toast.error(err.message),
  });

  const createCategory = useMutation({
    mutationFn: (name) => apiFetch('/api/categories', { method: 'POST', body: { name } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      setCatName('');
      toast.success('Category created');
    },
    onError: (err) => toast.error(err.message),
  });

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch('/api/menu/upload-image', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setForm((f) => ({ ...f, imageUrl: res.imageUrl }));
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(err.message || 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      category: menuQuery.data?.categories?.[0]?._id || '',
    });
    setItemModal(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setForm({
      name: item.name,
      description: item.description || '',
      category: item.category?._id || item.category,
      price: item.price,
      isVeg: item.isVeg,
      prepTimeMinutes: item.prepTimeMinutes,
      isPopular: Boolean(item.isPopular),
      isFeatured: Boolean(item.isFeatured),
      imageUrl: item.imageUrl || '',
    });
    setItemModal(true);
  };

  const categories = menuQuery.data?.categories || [];
  const items = menuQuery.data?.items || [];

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-extrabold text-slate-900 sm:text-2xl">
            Menu Management
          </h1>
          <p className="text-xs text-slate-500">
            Menu edits and manual availability toggles are separate so changing prices never reopens a sold-out dish.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/quick-controls">
            <Button size="sm" variant="outline">
              <Zap className="h-4 w-4 text-brand-500" />
              Quick Controls
            </Button>
          </Link>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Item
          </Button>
        </div>
      </div>

      {/* Add Category Row */}
      <Card className="flex flex-wrap items-center gap-2 p-3">
        <span className="text-xs font-bold text-slate-600">Categories ({categories.length}):</span>
        <div className="flex flex-1 flex-wrap gap-1.5">
          {categories.map((c) => (
            <Badge key={c._id} tone="slate">{c.name}</Badge>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (catName.trim()) createCategory.mutate(catName.trim());
          }}
          className="flex gap-1.5"
        >
          <input
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="New category..."
            className="h-8 rounded-lg border border-slate-300 px-2.5 text-xs focus:border-brand-500 focus:outline-none"
          />
          <Button type="submit" size="sm" variant="secondary" loading={createCategory.isPending}>
            Add
          </Button>
        </form>
      </Card>

      {/* Items List */}
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((item) => {
          const available = item.availability === 'AVAILABLE';
          return (
            <Card key={item._id} className="flex items-start justify-between gap-3 p-3.5">
              <div className="flex min-w-0 gap-3">
                {item.imageUrl ? (
                  <img
                    src={resolveAssetUrl(item.imageUrl)}
                    alt={item.name}
                    className="h-16 w-16 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-400">
                    No Img
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <VegBadge isVeg={item.isVeg} />
                    <p className="truncate font-bold text-slate-900">{item.name}</p>
                  </div>
                  <p className="text-xs text-slate-500">
                    {item.category?.name} · {formatINR(item.price)} · {item.prepTimeMinutes}m
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge tone={available ? 'emerald' : 'rose'}>
                      {item.availability.replace('_', ' ')}
                    </Badge>
                    {item.isPopular && <Badge tone="amber">Popular</Badge>}
                    {item.isFeatured && <Badge tone="blue">Featured</Badge>}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    toggleAvail.mutate({
                      id: item._id,
                      availability: available ? 'SOLD_OUT' : 'AVAILABLE',
                    })
                  }
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    available
                      ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  {available ? 'Mark Sold Out' : 'Reopen'}
                </button>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    aria-label="Edit item"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Archive "${item.name}"? Past orders remain intact.`)) {
                        archiveItem.mutate(item._id);
                      }
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Archive item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Add / Edit Item Modal */}
      <Modal
        open={itemModal}
        onClose={() => setItemModal(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Menu Item'}
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveItem.mutate({
              ...form,
              price: Number(form.price),
              prepTimeMinutes: Number(form.prepTimeMinutes) || 15,
            });
          }}
          className="space-y-3"
        >
          <Input
            label="Item name"
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Textarea
            label="Description"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {categories.map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </Select>
            <Input
              label="Price (₹)"
              type="number"
              min={1}
              required
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Prep time (mins)"
              type="number"
              min={1}
              max={120}
              value={form.prepTimeMinutes}
              onChange={(e) => setForm({ ...form, prepTimeMinutes: e.target.value })}
            />
            <div className="flex flex-col justify-end pb-2">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isVeg}
                  onChange={(e) => setForm({ ...form, isVeg: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
                Vegetarian
              </label>
            </div>
          </div>

          <div className="flex gap-5 text-sm font-medium text-slate-700">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isPopular}
                onChange={(e) => setForm({ ...form, isPopular: e.target.checked })}
                className="h-4 w-4 accent-brand-500"
              />
              Popular
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                className="h-4 w-4 accent-sky-500"
              />
              Featured
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-700">Product image</label>
            <div className="flex items-center gap-2">
              <Input
                placeholder="Paste URL or upload..."
                className="flex-1"
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              />
              <label className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100">
                <Upload className="h-4 w-4" />
                {uploading ? '...' : 'Upload'}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageUpload} />
              </label>
            </div>
          </div>

          <Button type="submit" className="w-full" loading={saveItem.isPending}>
            {editing ? 'Save Changes' : 'Create Menu Item'}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
