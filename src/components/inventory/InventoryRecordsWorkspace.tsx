'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowRight,
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Download,
  History,
  Paperclip,
  Plus,
  Printer,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  downloadCsv,
  formatInvDate,
  inventoryBadgeClass,
  type DamagedMissingRecord,
  type InventoryAllocationRecord,
  type InventoryDashboardPayload,
} from './inventory-ui-types';
import { getStatusLabel, pluralise } from '@/lib/ui-badges';

export type InventoryTabKey =
  | 'OVERVIEW'
  | 'LOCKERS'
  | 'ASSIGNMENTS'
  | 'STUDENT_PROFILE'
  | 'CATEGORIES'
  | 'ISSUE'
  | 'RETURNS'
  | 'DAMAGED_MISSING'
  | 'INSPECTIONS'
  | 'HISTORY'
  | 'REPORTS'
  | 'SETTINGS';

interface InventoryRecordsWorkspaceProps {
  activeTab: InventoryTabKey;
  data: InventoryDashboardPayload;
  onRefresh: () => Promise<void>;
  onBanner: (type: 'success' | 'error', msg: string) => void;
}

export function InventoryRecordsWorkspace({
  activeTab,
  data,
  onRefresh,
  onBanner,
}: InventoryRecordsWorkspaceProps) {
  const perms = data.permissions;
  const [busy, setBusy] = useState(false);

  // Category state
  const [catName, setCatName] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catMode, setCatMode] = useState<'CONSUMABLE' | 'SERIALIZED_ASSET'>('CONSUMABLE');
  const [catDesc, setCatDesc] = useState('');

  // Item registration state
  const [itemCatId, setItemCatId] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemTrackMode, setItemTrackMode] = useState<'CONSUMABLE' | 'SERIALIZED_ASSET'>('CONSUMABLE');
  const [itemAssetRef, setItemAssetRef] = useState('');
  const [itemQty, setItemQty] = useState('10');
  const [itemMinAlert, setItemMinAlert] = useState('2');
  const [itemLocation, setItemLocation] = useState('');
  const [itemHouseId, setItemHouseId] = useState('');

  // Issue workflow state
  const [issueStudentId, setIssueStudentId] = useState('');
  const [issueItemId, setIssueItemId] = useState('');
  const [issueQty, setIssueQty] = useState('1');
  const [issueCond, setIssueCond] = useState('GOOD');
  const [issueExpectedReturn, setIssueExpectedReturn] = useState('');
  const [issueAck, setIssueAck] = useState(true);
  const [issueAckName, setIssueAckName] = useState('');
  const [issueNotes, setIssueNotes] = useState('');
  const [receiptAlloc, setReceiptAlloc] = useState<InventoryAllocationRecord | null>(null);

  // Return workflow state
  const [returnSearch, setReturnSearch] = useState('');
  const [returnModalAlloc, setReturnModalAlloc] = useState<InventoryAllocationRecord | null>(null);
  const [retQty, setRetQty] = useState('1');
  const [retStatus, setRetStatus] = useState('FULLY_RETURNED');
  const [retCond, setRetCond] = useState('GOOD');
  const [retNotes, setRetNotes] = useState('');

  // Damaged / missing report state
  const [dmgType, setDmgType] = useState<'DAMAGED' | 'MISSING'>('DAMAGED');
  const [dmgStudentId, setDmgStudentId] = useState('');
  const [dmgItemId, setDmgItemId] = useState('');
  const [dmgQty, setDmgQty] = useState('1');
  const [dmgCond, setDmgCond] = useState('DAMAGED');
  const [dmgDesc, setDmgDesc] = useState('');
  const [resolvingDmg, setResolvingDmg] = useState<DamagedMissingRecord | null>(null);
  const [resDmgStatus, setResDmgStatus] = useState('RESOLVED');
  const [resDmgResolution, setResDmgResolution] = useState('');
  const [resDmgDetails, setResDmgDetails] = useState('');

  // Locker inspection state
  const [inspLockerId, setInspLockerId] = useState('');
  const [inspCond, setInspCond] = useState('GOOD');
  const [inspFindings, setInspFindings] = useState('');
  const [inspMaintReq, setInspMaintReq] = useState(false);
  const [inspMaintDetails, setInspMaintDetails] = useState('');
  const [inspFollowUp, setInspFollowUp] = useState('');
  const [inspPolicyAck, setInspPolicyAck] = useState(true);

  // History filter
  const [txTypeFilter, setTxTypeFilter] = useState('ALL');
  const [txDateFilter, setTxDateFilter] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState(data.settings);

  async function apiJson(url: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onBanner('error', json.error || `Request failed (${res.status})`);
        return null;
      }
      await onRefresh();
      return json;
    } finally {
      setBusy(false);
    }
  }

  async function uploadEvidenceFile(
    scope: 'DAMAGED_MISSING' | 'LOCKER_INSPECTION',
    targetId: string,
    file: File
  ) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('scope', scope);
      if (scope === 'DAMAGED_MISSING') fd.append('damageReportId', targetId);
      else fd.append('inspectionId', targetId);
      fd.append('file', file);

      const res = await fetch('/api/inventory/attachments', { method: 'POST', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        onBanner('error', json.error || 'Failed to upload evidence file.');
        return;
      }
      onBanner('success', `Uploaded ${file.name}.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  // ---------------- TAB: CATEGORIES ----------------
  if (activeTab === 'CATEGORIES') {
    return (
      <div className="space-y-5">
        {(perms.canIssueInventory || perms.canManageSettings) && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Boxes className="h-4 w-4 text-emerald-700" />
                Manage Student Inventory Categories
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const r = await apiJson('/api/inventory/categories', 'POST', {
                    action: 'LOAD_DEFAULTS',
                  });
                  if (r) onBanner('success', `Loaded ${r.createdCount ?? 0} standard school categories.`);
                }}
                className="px-3 py-1.5 rounded-lg border border-emerald-700 text-emerald-700 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                Load Standard School Categories
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await apiJson('/api/inventory/categories', 'POST', {
                  name: catName,
                  code: catCode || undefined,
                  defaultTrackingMode: catMode,
                  description: catDesc || undefined,
                });
                if (r) {
                  setCatName('');
                  setCatCode('');
                  setCatDesc('');
                  onBanner('success', `Created category "${catName}".`);
                }
              }}
              className="grid grid-cols-1 md:grid-cols-4 gap-3"
            >
              <input
                aria-label="Category name"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category name *"
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <input
                aria-label="Category code"
                value={catCode}
                onChange={(e) => setCatCode(e.target.value)}
                placeholder="Code (e.g. LAB)"
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
              <select
                aria-label="Tracking mode"
                value={catMode}
                onChange={(e) => setCatMode(e.target.value as 'CONSUMABLE' | 'SERIALIZED_ASSET')}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="CONSUMABLE">Consumable / quantity tracked</option>
                <option value="SERIALIZED_ASSET">Individually tracked asset</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add category
              </button>
              <input
                aria-label="Category description"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Description (optional)"
                className="md:col-span-4 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
            </form>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.categories.map((cat) => (
            <div key={cat.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">{cat.name}</span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {cat.code || 'CAT'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Mode: {cat.defaultTrackingMode.replace(/_/g, ' ')} • Items: {cat._count.items}
              </p>
              {cat.description && <p className="text-xs text-slate-600 dark:text-slate-300">{cat.description}</p>}
            </div>
          ))}
          {data.categories.length === 0 && (
            <p className="col-span-full text-center text-xs text-slate-500 py-6">
              No inventory categories created yet.
            </p>
          )}
        </div>
      </div>
    );
  }

  // ---------------- TAB: ISSUE ITEMS (REGISTER ASSET/STOCK + ISSUE TO STUDENT) ----------------
  if (activeTab === 'ISSUE') {
    const selectedIssueItem = data.items.find((i) => i.id === issueItemId) ?? null;

    return (
      <div className="space-y-6">
        {perms.canIssueInventory && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Register Inventory Item */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await apiJson('/api/inventory/items', 'POST', {
                  categoryId: itemCatId,
                  name: itemName,
                  trackingType: itemTrackMode,
                  assetReference: itemTrackMode === 'SERIALIZED_ASSET' ? itemAssetRef : itemAssetRef || undefined,
                  totalQuantity: itemTrackMode === 'SERIALIZED_ASSET' ? 1 : Number(itemQty) || 1,
                  minimumAlertQuantity: Number(itemMinAlert) || 0,
                  location: itemLocation || undefined,
                  hostelHouseId: itemHouseId || undefined,
                });
                if (r) {
                  setItemName('');
                  setItemAssetRef('');
                  onBanner('success', `Registered inventory item "${r.item?.name ?? itemName}".`);
                }
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <h3 className="text-sm font-bold">Register School Inventory Item / Asset</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="Item category"
                  required
                  value={itemCatId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setItemCatId(id);
                    const found = data.categories.find((c) => c.id === id);
                    if (found) setItemTrackMode(found.defaultTrackingMode as 'CONSUMABLE' | 'SERIALIZED_ASSET');
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Select category *</option>
                  {data.categories.filter((c) => c.active).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <select
                  aria-label="Item tracking mode"
                  value={itemTrackMode}
                  onChange={(e) => setItemTrackMode(e.target.value as 'CONSUMABLE' | 'SERIALIZED_ASSET')}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="CONSUMABLE">Consumable / bulk stock</option>
                  <option value="SERIALIZED_ASSET">Individually tracked asset</option>
                </select>
                <input
                  aria-label="Item name"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Item name *"
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <input
                  aria-label="Serial or batch reference"
                  required={itemTrackMode === 'SERIALIZED_ASSET'}
                  value={itemAssetRef}
                  onChange={(e) => setItemAssetRef(e.target.value)}
                  placeholder={itemTrackMode === 'SERIALIZED_ASSET' ? 'Unique serial / asset ref *' : 'Optional batch ref'}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                {itemTrackMode === 'CONSUMABLE' ? (
                  <input
                    aria-label="Initial quantity"
                    type="number"
                    min={1}
                    value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    placeholder="Initial qty *"
                    className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                ) : (
                  <input
                    aria-label="Fixed quantity for serialised asset"
                    disabled
                    value="Fixed qty: 1 (serialised)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-500"
                  />
                )}
                <input
                  aria-label="Storage location"
                  value={itemLocation}
                  onChange={(e) => setItemLocation(e.target.value)}
                  placeholder="Storage location (e.g. Science Store)"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <select
                  aria-label="Assigned boarding house"
                  value={itemHouseId}
                  onChange={(e) => setItemHouseId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">General campus (not house-specific)</option>
                  {data.referenceData.hostelHouses.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
                {itemTrackMode === 'CONSUMABLE' && (
                  <input
                    aria-label="Low-stock alert threshold"
                    type="number"
                    min={0}
                    value={itemMinAlert}
                    onChange={(e) => setItemMinAlert(e.target.value)}
                    placeholder="Low-stock alert threshold"
                    className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-emerald-700 text-white text-xs font-semibold"
                >
                  Save item to register
                </button>
              </div>
            </form>

            {/* Issue Item Workflow */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await apiJson('/api/inventory/allocations', 'POST', {
                  studentId: issueStudentId,
                  itemId: issueItemId,
                  quantity: selectedIssueItem?.trackingType === 'SERIALIZED_ASSET' ? 1 : Number(issueQty) || 1,
                  issueCondition: issueCond,
                  expectedReturnDate: issueExpectedReturn || undefined,
                  recipientAcknowledged: issueAck,
                  acknowledgedByName: issueAckName || undefined,
                  issueNotes: issueNotes || undefined,
                });
                if (r) {
                  setIssueQty('1');
                  setIssueNotes('');
                  setReceiptAlloc(r.allocation);
                  onBanner('success', `Issued item (Receipt ${r.allocation?.receiptNumber ?? ''}).`);
                }
              }}
              className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <h3 className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                Issue Property / Item to Student
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="Select student to issue item"
                  required
                  value={issueStudentId}
                  onChange={(e) => setIssueStudentId(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Search or select student *</option>
                  {data.referenceData.students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.lastName} {st.firstName} ({st.regNumber} • {st.classArm.label})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Select available item to issue"
                  required
                  value={issueItemId}
                  onChange={(e) => setIssueItemId(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Select available item or asset *</option>
                  {data.items
                    .filter((i) => i.status === 'AVAILABLE' && i.availableQuantity > 0)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.category.name}) — Avail: {i.availableQuantity}
                        {i.assetReference ? ` [${i.assetReference}]` : ''}
                      </option>
                    ))}
                </select>
                <input
                  aria-label="Quantity to issue"
                  type="number"
                  min={1}
                  max={selectedIssueItem?.trackingType === 'SERIALIZED_ASSET' ? 1 : selectedIssueItem?.availableQuantity ?? 999}
                  disabled={selectedIssueItem?.trackingType === 'SERIALIZED_ASSET'}
                  value={selectedIssueItem?.trackingType === 'SERIALIZED_ASSET' ? '1' : issueQty}
                  onChange={(e) => setIssueQty(e.target.value)}
                  placeholder="Qty"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <select
                  aria-label="Item condition at issue"
                  value={issueCond}
                  onChange={(e) => setIssueCond(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="NEW">Condition: New</option>
                  <option value="GOOD">Condition: Good</option>
                  <option value="FAIR">Condition: Fair</option>
                  <option value="WORN">Condition: Worn</option>
                </select>
                <div className="sm:col-span-2">
                  <label htmlFor="inv-issue-expected-return" className="block text-[11px] font-medium mb-1">
                    Expected return date (if returnable)
                  </label>
                  <input
                    id="inv-issue-expected-return"
                    type="date"
                    value={issueExpectedReturn}
                    onChange={(e) => setIssueExpectedReturn(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                </div>
                <input
                  aria-label="Issuance notes"
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  placeholder="Issuance notes (optional)"
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-2 border-t border-slate-200 dark:border-slate-700 pt-2 text-xs">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={issueAck}
                    onChange={(e) => setIssueAck(e.target.checked)}
                  />
                  Student or authorised recipient acknowledgement confirmed
                </label>
                {issueAck && (
                  <input
                    aria-label="Recipient name or signature"
                    value={issueAckName}
                    onChange={(e) => setIssueAckName(e.target.value)}
                    placeholder="Recipient signature/name (optional, defaults to student name)"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                )}
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Confirm and issue receipt
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Current Catalog Table */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h4 className="text-sm font-bold">School property and stock register ({data.items.length})</h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="text-left p-3">Item</th>
                  <th className="text-left p-3">Category</th>
                  <th className="text-left p-3">Type / Ref</th>
                  <th className="text-left p-3">Available / Total</th>
                  <th className="text-left p-3">Condition</th>
                  <th className="text-left p-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="p-3 font-semibold">{item.name}</td>
                    <td className="p-3">{item.category.name}</td>
                    <td className="p-3 font-mono text-[11px]">
                      {item.trackingType === 'SERIALIZED_ASSET'
                        ? item.assetReference || 'Asset'
                        : 'Consumable'}
                    </td>
                    <td className="p-3 font-bold">
                      {item.availableQuantity} / {item.totalQuantity}
                    </td>
                    <td className="p-3">{getStatusLabel(item.condition)}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${inventoryBadgeClass(item.status)}`}>
                        {getStatusLabel(item.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Printable Receipt Modal */}
        {receiptAlloc && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="inv-receipt-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between border-b pb-2">
                <h4 id="inv-receipt-title" className="text-sm font-bold">Property issuance receipt</h4>
                <span className="font-mono text-xs">{receiptAlloc.receiptNumber}</span>
              </div>
              <div className="text-xs space-y-1">
                <p><strong>School:</strong> {data.school.name}</p>
                <p><strong>Student:</strong> {receiptAlloc.student.firstName} {receiptAlloc.student.lastName} ({receiptAlloc.student.regNumber})</p>
                <p><strong>Item:</strong> {receiptAlloc.item.name} × {receiptAlloc.quantityIssued}</p>
                <p><strong>Condition:</strong> {getStatusLabel(receiptAlloc.issueCondition)}</p>
                <p><strong>Issued by:</strong> {receiptAlloc.issuedByName}</p>
                <p><strong>Acknowledged:</strong> {receiptAlloc.recipientAcknowledged ? `Yes (${receiptAlloc.acknowledgedByName})` : 'Pending'}</p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-semibold"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print receipt
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptAlloc(null)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: RETURNS ----------------
  if (activeTab === 'RETURNS') {
    const returnable = data.allocations.filter((a) => {
      const q = returnSearch.trim().toLowerCase();
      if (q) {
        const hay = `${a.student.firstName} ${a.student.lastName} ${a.student.regNumber} ${a.item.name} ${a.receiptNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return a.remainingQty > 0 || a.status === 'PENDING_INSPECTION';
    });

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ArchiveRestore className="h-4 w-4 text-emerald-700" />
              Student Property Returns ({returnable.length} Outstanding)
            </h3>
            <p className="text-xs text-slate-500">
              Original issue records and issuance conditions are preserved permanently across partial, full, damaged, or missing returns.
            </p>
          </div>
          <input
            aria-label="Filter returnable items"
            value={returnSearch}
            onChange={(e) => setReturnSearch(e.target.value)}
            placeholder="Filter by student, reg no, receipt, or item..."
            className="min-w-[220px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
        </div>

        <div className="space-y-2">
          {returnable.map((al) => (
            <div key={al.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{al.receiptNumber}</span>
                  <span className="font-bold text-sm">{al.item.name}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(al.isOverdue ? 'OVERDUE' : al.status)}`}>
                    {getStatusLabel(al.isOverdue ? 'OVERDUE' : al.status)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Student: <strong>{al.student.firstName} {al.student.lastName}</strong> ({al.student.regNumber} • {al.student.classArm.label})
                </p>
                <p className="text-[11px] text-slate-500">
                  Issued: {al.quantityIssued} • Returned: {al.quantityReturned} • Damaged: {al.quantityDamaged} • Missing: {al.quantityMissing} • Remaining: <strong>{al.remainingQty}</strong> • Due: {formatInvDate(al.expectedReturnDate)}
                </p>
              </div>

              {perms.canReturnInventory && (
                <button
                  type="button"
                  onClick={() => {
                    setReturnModalAlloc(al);
                    setRetQty(String(Math.max(1, al.remainingQty)));
                    setRetStatus('FULLY_RETURNED');
                    setRetCond('GOOD');
                    setRetNotes('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  Process Return
                </button>
              )}
            </div>
          ))}
          {returnable.length === 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500">
              No outstanding issued items match your search.
            </div>
          )}
        </div>

        {returnModalAlloc && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="inv-return-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700">
              <h4 id="inv-return-title" className="text-sm font-bold">
                Return item: {returnModalAlloc.item.name} ({returnModalAlloc.receiptNumber})
              </h4>
              <p className="text-xs text-slate-500 tabular-nums">
                Student: {returnModalAlloc.student.firstName} {returnModalAlloc.student.lastName} • Outstanding: {pluralise(returnModalAlloc.remainingQty, 'unit')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label htmlFor="inv-ret-outcome" className="block text-xs font-medium mb-1">
                    Return outcome
                  </label>
                  <select
                    id="inv-ret-outcome"
                    value={retStatus}
                    onChange={(e) => setRetStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  >
                    <option value="FULLY_RETURNED">Usable / full return</option>
                    <option value="PARTIALLY_RETURNED">Usable / partial return</option>
                    <option value="PENDING_INSPECTION">Pending inspection</option>
                    <option value="DAMAGED">Returned damaged</option>
                    <option value="MISSING">Reported missing</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="inv-ret-qty" className="block text-xs font-medium mb-1">
                    Quantity
                  </label>
                  <input
                    id="inv-ret-qty"
                    type="number"
                    min={1}
                    max={returnModalAlloc.remainingQty}
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="inv-ret-cond" className="block text-xs font-medium mb-1">
                  Condition assessed
                </label>
                <select
                  id="inv-ret-cond"
                  value={retCond}
                  onChange={(e) => setRetCond(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                >
                  <option value="NEW">New</option>
                  <option value="GOOD">Good</option>
                  <option value="FAIR">Fair</option>
                  <option value="WORN">Worn</option>
                  <option value="DAMAGED">Damaged</option>
                  <option value="MISSING">Missing</option>
                </select>
              </div>
              <textarea
                aria-label="Return assessment notes"
                rows={2}
                value={retNotes}
                onChange={(e) => setRetNotes(e.target.value)}
                placeholder="Return assessment notes..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReturnModalAlloc(null)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const r = await apiJson('/api/inventory/allocations', 'PATCH', {
                      allocationId: returnModalAlloc.id,
                      quantity: Number(retQty) || 1,
                      returnStatus: retStatus,
                      returnedCondition: retCond,
                      notes: retNotes || undefined,
                    });
                    if (r) {
                      setReturnModalAlloc(null);
                      onBanner('success', `Return processed (${r.allocation?.status ?? retStatus}).`);
                    }
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  Confirm Return
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: DAMAGED & MISSING ITEMS ----------------
  if (activeTab === 'DAMAGED_MISSING') {
    const canLog = perms.canRecordDamage || perms.canRecordMissing;

    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
          Governance Safeguard: Recording damaged or missing property logs condition, investigation, and repair/replacement status only. No automatic fee invoices or financial charges are created.
        </div>

        {canLog && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await apiJson('/api/inventory/damage-missing', 'POST', {
                reportType: dmgType,
                studentId: dmgStudentId,
                itemId: dmgItemId,
                quantityAffected: Number(dmgQty) || 1,
                reportedCondition: dmgCond,
                description: dmgDesc,
              });
              if (r) {
                setDmgDesc('');
                onBanner('success', `Logged ${dmgType} report ${r.report?.reportCode ?? ''}.`);
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Log Damaged or Missing School Property
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
              <select
                aria-label="Report type"
                value={dmgType}
                onChange={(e) => setDmgType(e.target.value as 'DAMAGED' | 'MISSING')}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {perms.canRecordDamage && <option value="DAMAGED">Damaged item</option>}
                {perms.canRecordMissing && <option value="MISSING">Missing item</option>}
              </select>
              <select
                aria-label="Select student"
                required
                value={dmgStudentId}
                onChange={(e) => setDmgStudentId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Select student *</option>
                {data.referenceData.students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.lastName} {st.firstName} ({st.regNumber})
                  </option>
                ))}
              </select>
              <select
                aria-label="Select item"
                required
                value={dmgItemId}
                onChange={(e) => setDmgItemId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Select item *</option>
                {data.items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} {i.assetReference ? `(${i.assetReference})` : ''}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  aria-label="Quantity affected"
                  type="number"
                  min={1}
                  value={dmgQty}
                  onChange={(e) => setDmgQty(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2 py-2 text-xs"
                />
                <input
                  aria-label="Reported condition"
                  value={dmgCond}
                  onChange={(e) => setDmgCond(e.target.value)}
                  placeholder="Condition"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <textarea
              aria-label="Description of damage or loss"
              required
              rows={2}
              value={dmgDesc}
              onChange={(e) => setDmgDesc(e.target.value)}
              placeholder="Describe exact damage or circumstances of loss *"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
              >
                Record damage or loss
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {data.damageReports.map((rep) => (
            <div key={rep.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800">{rep.reportCode}</span>
                  <span className="font-bold text-sm">{rep.item.name}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(rep.reportType)}`}>
                    {rep.reportType}
                  </span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(rep.investigationStatus)}`}>
                    {rep.investigationStatus}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {((rep.reportType === 'DAMAGED' && perms.canRecordDamage) ||
                    (rep.reportType === 'MISSING' && perms.canRecordMissing)) && (
                    <>
                      <label className="inline-flex items-center gap-1 text-xs font-semibold border border-slate-300 dark:border-slate-600 px-2.5 py-1 rounded-lg cursor-pointer">
                        <Upload className="h-3 w-3" /> Attach Photo
                        <input
                          type="file"
                          className="hidden"
                          accept=".pdf,.png,.jpg,.jpeg,.webp"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void uploadEvidenceFile('DAMAGED_MISSING', rep.id, f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setResolvingDmg(rep);
                          setResDmgStatus(rep.investigationStatus);
                          setResDmgResolution(rep.resolution ?? '');
                          setResDmgDetails(rep.repairOrReplacementDetails ?? '');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Update Investigation
                      </button>
                    </>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Student: <strong>{rep.student.firstName} {rep.student.lastName}</strong> ({rep.student.regNumber} • {rep.student.classArm.label}) • Reported: {formatInvDate(rep.reportedDate)} by {rep.reportedByName}
              </p>
              <p className="text-xs">{rep.description}</p>
              {rep.resolution && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Resolution: {rep.resolution} {rep.repairOrReplacementDetails ? `(${rep.repairOrReplacementDetails})` : ''}
                </p>
              )}
              {rep.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {rep.attachments.map((att) => (
                    <a key={att.id} href={att.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 underline">
                      <Paperclip className="h-3 w-3" /> {att.originalName}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {resolvingDmg && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="resolve-damage-modal-title"
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-slate-900 rounded-xl max-w-md w-full p-5 space-y-3 border border-slate-200 dark:border-slate-700">
              <h4 id="resolve-damage-modal-title" className="text-sm font-bold">
                Update investigation: {resolvingDmg.reportCode}
              </h4>
              <div>
                <label htmlFor="resolve-dmg-status" className="block text-xs font-medium mb-1">
                  Investigation status
                </label>
                <select
                  id="resolve-dmg-status"
                  value={resDmgStatus}
                  onChange={(e) => setResDmgStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="REPORTED">Reported</option>
                  <option value="UNDER_REVIEW">Under review</option>
                  <option value="CONFIRMED_DAMAGED">Confirmed damaged</option>
                  <option value="CONFIRMED_MISSING">Confirmed missing</option>
                  <option value="REPAIRED">Repaired (restores item availability)</option>
                  <option value="REPLACED">Replaced (restores item availability)</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
              </div>
              <div>
                <label htmlFor="resolve-dmg-summary" className="block text-xs font-medium mb-1">
                  Resolution summary
                </label>
                <textarea
                  id="resolve-dmg-summary"
                  rows={2}
                  value={resDmgResolution}
                  onChange={(e) => setResDmgResolution(e.target.value)}
                  placeholder="Investigation findings and resolution summary"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="resolve-dmg-details" className="block text-xs font-medium mb-1">
                  Repair or replacement details
                </label>
                <textarea
                  id="resolve-dmg-details"
                  rows={2}
                  value={resDmgDetails}
                  onChange={(e) => setResDmgDetails(e.target.value)}
                  placeholder="Repair or replacement notes"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResolvingDmg(null)}
                  className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const r = await apiJson('/api/inventory/damage-missing', 'PATCH', {
                      id: resolvingDmg.id,
                      investigationStatus: resDmgStatus,
                      resolution: resDmgResolution,
                      repairOrReplacementDetails: resDmgDetails,
                    });
                    if (r) {
                      setResolvingDmg(null);
                      onBanner('success', `Updated ${resolvingDmg.reportCode}.`);
                    }
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  Save Investigation
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------- TAB: LOCKER INSPECTIONS ----------------
  if (activeTab === 'INSPECTIONS') {
    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-3 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{data.settings.inspectionPolicyNote}</span>
        </div>

        {perms.canConductInspections && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await apiJson('/api/inventory/inspections', 'POST', {
                lockerId: inspLockerId,
                conditionObserved: inspCond,
                findings: inspFindings,
                maintenanceRequired: inspMaintReq,
                maintenanceDetails: inspMaintDetails || undefined,
                followUpAction: inspFollowUp || undefined,
                policyAcknowledged: inspPolicyAck,
              });
              if (r) {
                setInspFindings('');
                setInspMaintDetails('');
                setInspFollowUp('');
                onBanner('success', 'Recorded structural locker inspection.');
              }
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3"
          >
            <h3 className="text-sm font-bold flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-emerald-700" />
              Record Locker Physical &amp; Maintenance Inspection
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <select
                aria-label="Select locker to inspect"
                required
                value={inspLockerId}
                onChange={(e) => setInspLockerId(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Select locker to inspect *</option>
                {data.lockers.map((lk) => (
                  <option key={lk.id} value={lk.id}>
                    {lk.lockerNumber} — {lk.building} ({getStatusLabel(lk.status)})
                  </option>
                ))}
              </select>
              <select
                aria-label="Observed locker condition"
                value={inspCond}
                onChange={(e) => setInspCond(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="EXCELLENT">Excellent</option>
                <option value="GOOD">Good</option>
                <option value="FAIR">Fair</option>
                <option value="NEEDS_REPAIR">Needs repair</option>
                <option value="DAMAGED">Damaged</option>
              </select>
            </div>
            <textarea
              aria-label="Structural condition and maintenance findings"
              required
              rows={2}
              value={inspFindings}
              onChange={(e) => setInspFindings(e.target.value)}
              placeholder="Structural condition and maintenance findings *"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                aria-label="Maintenance requirement details"
                value={inspMaintDetails}
                onChange={(e) => setInspMaintDetails(e.target.value)}
                placeholder="Maintenance requirement details (hinge, lock cylinder, paint)"
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
              <input
                aria-label="Recommended follow-up action"
                value={inspFollowUp}
                onChange={(e) => setInspFollowUp(e.target.value)}
                placeholder="Recommended follow-up action"
                className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={inspMaintReq} onChange={(e) => setInspMaintReq(e.target.checked)} />
                  Flag Maintenance Required
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={inspPolicyAck} onChange={(e) => setInspPolicyAck(e.target.checked)} />
                  Conducted strictly under approved school structural-inspection policy
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
              >
                Save inspection
              </button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {data.inspections.map((ins) => (
            <div key={ins.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm">
                    Locker {ins.locker.lockerNumber} ({ins.locker.building})
                  </span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(ins.conditionObserved)}`}>
                    {getStatusLabel(ins.conditionObserved)}
                  </span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${inventoryBadgeClass(ins.status)}`}>
                    {getStatusLabel(ins.status)}
                  </span>
                </div>
                {perms.canConductInspections && (
                  <label className="inline-flex items-center gap-1 text-xs font-semibold border border-slate-300 dark:border-slate-600 px-2.5 py-1 rounded-lg cursor-pointer">
                    <Upload className="h-3 w-3" /> Upload Photo
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadEvidenceFile('LOCKER_INSPECTION', ins.id, f);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{ins.findings}</p>
              <p className="text-[11px] text-slate-500">
                Date: {formatInvDate(ins.inspectionDate)} • Inspector: {ins.inspectorName}
                {ins.student ? ` • Assigned Student: ${ins.student.firstName} ${ins.student.lastName}` : ' • Unassigned'}
              </p>
              {ins.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {ins.attachments.map((att) => (
                    <a key={att.id} href={att.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 underline">
                      <Paperclip className="h-3 w-3" /> {att.originalName}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------------- TAB: HISTORY ----------------
  if (activeTab === 'HISTORY') {
    const filteredTx = data.transactions.filter((tx) => {
      if (txTypeFilter !== 'ALL' && tx.transactionType !== txTypeFilter) return false;
      if (txDateFilter && !tx.transactionDate.startsWith(txDateFilter)) return false;
      return true;
    });

    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-bold flex items-center gap-2 mr-auto">
            <History className="h-4 w-4 text-emerald-700" />
            Immutable Inventory Transaction Ledger ({filteredTx.length})
          </h3>
          <select
            aria-label="Filter transactions by type"
            value={txTypeFilter}
            onChange={(e) => setTxTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="ALL">All transaction types</option>
            <option value="ISSUE">Issue</option>
            <option value="FULL_RETURN">Full return</option>
            <option value="PARTIAL_RETURN">Partial return</option>
            <option value="RETURN_DAMAGED">Returned damaged</option>
            <option value="RETURN_MISSING">Reported missing</option>
            <option value="STOCK_ADJUSTMENT">Stock adjustment</option>
            <option value="STATUS_CHANGE">Status change</option>
          </select>
          <input
            aria-label="Filter transactions by date"
            type="date"
            value={txDateFilter}
            onChange={(e) => setTxDateFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="text-left p-3">Date</th>
                <th className="text-left p-3">Type</th>
                <th className="text-left p-3">Item</th>
                <th className="text-left p-3">Student</th>
                <th className="text-left p-3">Qty</th>
                <th className="text-left p-3">Performed by</th>
                <th className="text-left p-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredTx.map((tx) => (
                <tr key={tx.id}>
                  <td className="p-3">{formatInvDate(tx.transactionDate)}</td>
                  <td className="p-3 text-[11px] font-medium">{getStatusLabel(tx.transactionType)}</td>
                  <td className="p-3 font-semibold">{tx.item.name}</td>
                  <td className="p-3">
                    {tx.student ? `${tx.student.firstName} ${tx.student.lastName} (${tx.student.regNumber})` : '—'}
                  </td>
                  <td className="p-3">{tx.quantity}</td>
                  <td className="p-3">{tx.performedByName}</td>
                  <td className="p-3 text-slate-500">{tx.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ---------------- TAB: REPORTS & REMINDERS ----------------
  if (activeTab === 'REPORTS') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-700" />
            Locker &amp; Student Inventory Operational Reports
          </h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const r = await apiJson('/api/inventory/reminders', 'POST', { channel: 'IN_APP' });
                if (r) {
                  onBanner(
                    'success',
                    `Dispatched in-app reminders: ${r.sentCount ?? 0} sent, ${r.skippedDuplicateCount ?? 0} already sent today.`
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
            >
              <Bell className="h-3.5 w-3.5" />
              Send Due &amp; Maintenance Reminders
            </button>
            {perms.canExportRecords && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'vsw-lockers-report.csv',
                      ['Locker Number', 'Building', 'Hostel House', 'Type', 'Condition', 'Status', 'Active Student'],
                      data.lockers.map((l) => [
                        l.lockerNumber,
                        l.building,
                        l.hostelHouse?.name ?? 'Day / Campus',
                        l.lockerType,
                        l.physicalCondition,
                        l.status,
                        l.assignments.map((a) => `${a.student.firstName} ${a.student.lastName} (${a.classArmLabel})`).join('; '),
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Lockers CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      'vsw-student-inventory-allocations.csv',
                      ['Receipt', 'Student', 'Reg Number', 'Class', 'Item', 'Issued', 'Returned', 'Damaged', 'Missing', 'Remaining', 'Status', 'Due Date'],
                      data.allocations.map((a) => [
                        a.receiptNumber,
                        `${a.student.firstName} ${a.student.lastName}`,
                        a.student.regNumber,
                        a.student.classArm.label,
                        a.item.name,
                        a.quantityIssued,
                        a.quantityReturned,
                        a.quantityDamaged,
                        a.quantityMissing,
                        a.remainingQty,
                        a.isOverdue ? 'OVERDUE' : a.status,
                        a.expectedReturnDate?.slice(0, 10) ?? '',
                      ])
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Student Inventory CSV
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Locker Allocation by Class Arm
            </h4>
            {(data.reports?.lockersByClass ?? []).map((row) => (
              <div key={row.classArmLabel} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="font-semibold">{row.classArmLabel}</span>
                <span className="tabular-nums">{pluralise(row.count, 'active locker')}</span>
              </div>
            ))}
            {(data.reports?.lockersByClass ?? []).length === 0 && (
              <p className="text-xs text-slate-500">No active class locker allocations yet.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Locker Utilization by Boarding House / Location
            </h4>
            {(data.reports?.lockersByHostelHouse ?? []).map((row) => (
              <div key={row.houseName} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="font-semibold">{row.houseName}</span>
                <span>
                  {row.total} total • {row.assigned} assigned • {row.available} available
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Reminder Notifications History */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Dispatched Reminders History ({data.reminders.length})
          </h4>
          {data.reminders.slice(0, 15).map((r) => (
            <div key={r.id} className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/40 px-3 py-1.5 rounded">
              <span className="inline-flex flex-wrap items-center gap-1">
                <strong>{getStatusLabel(r.reminderType)}</strong>
                <ArrowRight className="h-3 w-3 inline text-slate-400" aria-hidden="true" />
                <span>{r.recipientName} ({getStatusLabel(r.recipientType)}) via {getStatusLabel(r.channel)}</span>
              </span>
              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${inventoryBadgeClass(r.deliveryStatus)}`}>
                {getStatusLabel(r.deliveryStatus)}
              </span>
            </div>
          ))}
          {data.reminders.length === 0 && <p className="text-xs text-slate-500">No reminders dispatched yet.</p>}
        </div>
      </div>
    );
  }

  // ---------------- TAB: SETTINGS ----------------
  if (activeTab === 'SETTINGS') {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Settings className="h-4 w-4 text-emerald-700" />
          Locker &amp; Inventory Governance Policies
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {[
            ['allowSharedLockers', 'Allow one locker to be shared by multiple students concurrently (uncheck for exclusive lockers)'],
            ['allowMultipleLockersPerStudent', 'Allow one student to hold more than one active locker concurrently'],
            ['requireRecipientAcknowledgement', 'Require student/recipient acknowledgement confirmation before issuing items'],
            ['allowTeacherViewClassInventory', 'Allow Teachers to view read-only locker & property allocations for assigned classes'],
            ['allowParentViewWardInventory', 'Allow parents to view their children’s assigned locker and issued property in Parent Portal'],
          ].map(([field, label]) => (
            <label key={field} className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3">
              <input
                type="checkbox"
                checked={Boolean(settingsForm[field as keyof typeof settingsForm])}
                onChange={(e) =>
                  setSettingsForm((prev) => ({ ...prev, [field]: e.target.checked }))
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label htmlFor="inv-settings-reminder-days" className="block font-semibold mb-1">
              Return reminder lead days
            </label>
            <input
              id="inv-settings-reminder-days"
              type="number"
              min={0}
              max={30}
              value={settingsForm.returnReminderDaysBefore}
              onChange={(e) =>
                setSettingsForm((prev) => ({
                  ...prev,
                  returnReminderDaysBefore: Number(e.target.value) || 0,
                }))
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="inv-settings-inspection-note" className="block font-semibold mb-1">
              Locker inspection policy notice
            </label>
            <input
              id="inv-settings-inspection-note"
              value={settingsForm.inspectionPolicyNote}
              onChange={(e) =>
                setSettingsForm((prev) => ({ ...prev, inspectionPolicyNote: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {perms.canManageSettings && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const r = await apiJson('/api/inventory/settings', 'PUT', settingsForm);
                if (r) onBanner('success', 'Saved locker & inventory policies.');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Save Policy Settings
            </button>
          </div>
        )}
      </div>
    );
  }

  return null;
}
