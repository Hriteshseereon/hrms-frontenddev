// Master Data → Assets: asset categories / types with serial rule, useful life, custodian department, the
// condition checklist verified on issue and return, default accessories and return period — and the company's
// individual assets (tag, serial, model), which Assign Asset picks from. One "Add asset" form has all the fields of
// both; an asset whose type code and name already exist goes under that type. The table has one row per asset (a type
// without any asset gets its own row).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, Plus, Pencil, Trash2, Download, Eye, IndianRupee } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ConfirmDeleteDialog } from "@/components/ui/confirm-delete-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { clickableRow } from "@/components/common/RecordDetail";
import { Field, KV } from "@/features/employees/components/CasePieces";
import { exportReportPdf } from "@/lib/export-utils";
import { useScreenGate } from "@/components/common/useScreenGate";
import { ASSET_KINDS, useAssets } from "@/features/assets/data/asset-data";
import { useActiveOrgId } from "@/features/organization/data/group-data";
import {
  createAssetTypeApi,
  loadAssetCategories,
  apiErrorMessage,
} from "@/features/assets/data/assetMasterAdapter";
import { HandoverButton } from "@/features/assets/components/AssignAssetFields";
import { useAssetIdentityCheck } from "@/features/assets/data/useAssetIdentityCheck";
import { assetRegisterApi } from "@/api/assetAssignmentApi";
import { useAssetRegister } from "@/features/assets/data/useAssetRegister";
import { useSessionStore } from "@/features/auth/data/session-store";
import {
  AssetBills,
  AssetCostDialog,
  AssetCostFields,
  billError,
  blankCost,
  costPayload,
  hasCost,
  money,
  costOf,
  useSavedBills,
} from "@/features/assets/components/AssetCost";

const blank = () => ({
  code: "",
  name: "",
  kind: "Hardware",
  description: "",
  requiresSerial: true,
  usefulLifeYears: 3,
  depreciationPct: 33.33,
  custodianDept: "IT & Systems",
  checklist: [],
  accessories: [],
  defaultReturnDays: 0,
  active: true,
});

export function AssetMasterTab({ screen } = {}) {
  // Master Data scopes this to "asset-master"; elsewhere (no scope) every button is shown.
  const gate = useScreenGate(screen);
  const orgId = useActiveOrgId();
  const api = useMemo(() => createAssetTypeApi(orgId), [orgId]);
  const [rows, setRows] = useState([]);
  const [kinds, setKinds] = useState(ASSET_KINDS);
  const assets = useAssets();
  const [edit, setEdit] = useState(null);
  const [editedAsset, setEditedAsset] = useState(null); // set when the edit was opened from an asset's row
  const closeEdit = () => {
    setEdit(null);
    setEditedAsset(null);
  };
  const [view, setView] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewAsset, setViewAsset] = useState(null);
  const [assetToDelete, setAssetToDelete] = useState(null);
  const [costAsset, setCostAsset] = useState(null);
  const signedIn = useSessionStore((s) => s.isAuthenticated);
  const register = useAssetRegister(signedIn, "");
  // The assets listed under the type, or the server's count (it also sees other branches) when that is higher.
  const countOf = (r) =>
    signedIn
      ? Math.max(r.inRegister ?? 0, register.assets.filter((a) => a.type === r.name).length)
      : (r.inRegister ?? assets.filter((a) => a.type === r.name).length);
  // Assets whose type was removed from the master are still listed, under the types.
  const untyped = register.assets.filter((a) => !rows.some((r) => r.name === a.type));

  // GET /assets/asset-types
  const reload = useCallback(async () => {
    try {
      setRows(await api.list());
    } catch (error) {
      console.error("Failed to load asset types:", error);
      toast.error(apiErrorMessage(error, "Unable to load asset types."));
    }
  }, [api]);

  useEffect(() => {
    reload();
  }, [reload]);

  // GET /assets/asset-types/categories (falls back to the built-in list)
  useEffect(() => {
    let alive = true;
    loadAssetCategories(orgId)
      .then((list) => {
        if (alive && list.length) setKinds(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [orgId]);

  // Saves the type (when new or changed; `existing` is the one it updates) and/or one asset of it: a new one
  // (`asset`), or the cost of one already there (`edited`).
  const handleSave = async ({ existing, typePayload, asset, edited, bills }) => {
    let created = false;
    try {
      let id = existing?.id;
      if (typePayload) {
        if (existing) await api.update(existing.id, typePayload);
        else {
          id = (await api.create(typePayload)).data.id;
          created = true;
        }
      }
      const saved = asset && (await assetRegisterApi.create({ ...asset, asset_type_id: id }));
      if (edited?.cost) await assetRegisterApi.update(edited.id, edited.cost);
      const done = edited ? `${edited.tag} updated` : existing ? "Asset type updated" : "Asset type added";
      toast.success(asset ? `${asset.tag} added` : done);
      // The asset is in even if its bill fails: it can be attached again from "Cost & bill".
      const billsOf = saved?.id ?? edited?.id;
      if (billsOf && bills?.length) {
        try {
          await assetRegisterApi.uploadBills(billsOf, bills);
        } catch (error) {
          toast.error(apiErrorMessage(error, "The asset was saved, but its bill was not attached."));
        }
      }
      await reload();
      register.reload();
      return true;
    } catch (error) {
      console.error("Failed to save:", error);
      toast.error(apiErrorMessage(error, "Unable to save."));
      // The type is in: the form now finds it by code and name, so the next Save only adds the asset.
      if (created) await reload();
      return false;
    }
  };

  // POST /assets/register/{id}/repaired — a damaged asset goes back to stock.
  const markRepaired = async (a) => {
    try {
      await assetRegisterApi.repaired(a.id);
      toast.success(`${a.tag} is back in stock`);
      register.reload();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Unable to update the asset."));
    }
  };

  // DELETE /assets/register/{id} — refused by the server while the asset is assigned.
  const confirmAssetDelete = async () => {
    const a = assetToDelete;
    setAssetToDelete(null);
    if (!a) return;
    try {
      await assetRegisterApi.remove(a.id);
      toast.success(`${a.tag} deleted`);
      register.reload();
      await reload();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Unable to delete the asset."));
    }
  };

  // PATCH /assets/asset-types/{id}
  const handleToggle = async (r, v) => {
    try {
      await api.setActive(r.id, v);
      await reload();
    } catch (error) {
      console.error("Failed to update status:", error);
      toast.error(apiErrorMessage(error, "Unable to update the status."));
    }
  };

  // DELETE /assets/asset-types/{id}
  const handleDelete = (r) => setDeleteTarget(r);

  const confirmDelete = async () => {
    const r = deleteTarget;
    setDeleteTarget(null);
    if (!r) return;
    try {
      await api.remove(r.id);
      toast.success("Asset type removed");
      await reload();
    } catch (error) {
      console.error("Failed to delete asset type:", error);
      toast.error(apiErrorMessage(error, "Unable to delete the asset type."));
    }
  };

  return (
    <Card className="shadow-card">
      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete asset type?"
        description={`Are you sure you want to delete "${deleteTarget?.name ?? ""}"? This action cannot be undone.`}
        onConfirm={confirmDelete}
      />
      <ConfirmDeleteDialog
        open={assetToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setAssetToDelete(null);
        }}
        title="Delete asset?"
        description={`Are you sure you want to delete "${assetToDelete?.tag ?? ""}"? This action cannot be undone.`}
        onConfirm={confirmAssetDelete}
      />
      <CardContent className="p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-emerald grid h-10 w-10 place-items-center rounded-xl text-white">
              <Boxes className="h-5 w-5" />
            </div>
            <div>
              <div className="font-semibold">Asset Master — categories, types & checklists</div>
              <div className="text-muted-foreground text-xs">
                Used by Asset Lifecycle: the register's type list, serial rule, useful life for book
                value, the checklist verified at issue and again at return, and default accessories.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {gate.canPrint() && <Button
              variant="outline"
              size="sm"
              onClick={() =>
                exportReportPdf({
                  title: "Asset Master",
                  subtitle: "Asset types with lifecycle rules",
                  columns: [
                    "Code",
                    "Type",
                    "Category",
                    "Serial",
                    "Life (yrs)",
                    "Dep. %",
                    "Custodian",
                    "Checklist items",
                    "Accessories",
                    "Active",
                  ],
                  rows: rows.map((r) => [
                    r.code,
                    r.name,
                    r.kind,
                    r.requiresSerial ? "Required" : "Optional",
                    r.usefulLifeYears,
                    r.depreciationPct,
                    r.custodianDept,
                    r.checklist.length,
                    r.accessories.join(", ") || "—",
                    r.active ? "Yes" : "No",
                  ]),
                })
              }
            >
              <Download className="h-4 w-4" /> PDF
            </Button>}
            {gate.can("Create") && <Button
              size="sm"
              className="bg-gradient-emerald shadow-premium text-white"
              onClick={() => setEdit("new")}
            >
              <Plus className="h-4 w-4" /> Add asset
            </Button>}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap">
            <thead>
              <tr className="border-border text-muted-foreground border-b text-left text-xs tracking-wider uppercase">
                {[
                  "Code",
                  "Type",
                  "Category",
                  "Description",
                  "Asset tag",
                  "Serial no.",
                  "Asset name",
                  "Model / variant",
                  "Specifications",
                  "Life / Dep.",
                  "Custodian",
                  "Return period",
                  "Checklist",
                  "Accessories",
                  "Notes",
                  "Cost",
                  "Bill",
                  "Holder",
                  "Status",
                  "",
                ].map((h) => (
                  <th key={h} className="py-2.5 pr-4 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const mine = register.assets.filter((a) => a.type === r.name);
                if (mine.length)
                  return (
                    <AssetRows
                      key={r.id}
                      assets={mine}
                      type={r}
                      onView={setViewAsset}
                      onRepaired={gate.can("Edit") ? markRepaired : undefined}
                      onEdit={
                        gate.can("Edit")
                          ? (a) => {
                              setEditedAsset(a);
                              setEdit(r);
                            }
                          : undefined
                      }
                      onDelete={gate.can("Delete") ? setAssetToDelete : undefined}
                      onCost={gate.can("Edit") ? setCostAsset : undefined}
                    />
                  );
                return (
                <tr
                  key={r.id}
                  className={`border-border/60 border-b ${clickableRow}`}
                  onClick={() => setView(r)}
                >
                  <td className="py-2.5 pr-3 font-mono text-xs">{r.code}</td>
                  <td className="py-2.5 pr-3 font-medium">{r.name}</td>
                  <td className="py-2.5 pr-3">
                    <Badge variant="outline">{r.kind}</Badge>
                  </td>
                  <Text value={r.description} />
                  {/* asset tag, serial, name, model, specifications */}
                  <Text />
                  <Text />
                  <Text />
                  <Text />
                  <Text />
                  <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                    {r.usefulLifeYears} yrs · {r.depreciationPct}%
                  </td>
                  <td className="py-2.5 pr-3 text-xs">{r.custodianDept}</td>
                  <td className="py-2.5 pr-3 text-xs">{r.defaultReturnDays ? `${r.defaultReturnDays} days` : "Until separation"}</td>
                  <td className="py-2.5 pr-3 text-xs">{r.checklist.length} items</td>
                  <td className="py-2.5 pr-3 text-xs">{r.accessories.join(", ") || "—"}</td>
                  {/* cost, bill, holder */}
                  <Text />
                  <Text />
                  <Text />
                  <td className="py-2.5 pr-3" onClick={(e) => e.stopPropagation()}>
                    <Switch checked={r.active} disabled={!gate.can("Edit")} onCheckedChange={(v) => handleToggle(r, v)} />
                  </td>
                  <td className="py-2.5 pr-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        title="View"
                        onClick={() => setView(r)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      {gate.can("Edit") && <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => setEdit(r)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>}
                      {gate.can("Delete") && <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive h-8 w-8"
                        disabled={countOf(r) > 0}
                        title={
                          countOf(r) > 0
                            ? "Assets exist under this type — deactivate instead"
                            : "Delete"
                        }
                        onClick={() => handleDelete(r)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>}
                    </div>
                  </td>
                </tr>
                );
              })}
              <AssetRows
                assets={untyped}
                onView={setViewAsset}
                onRepaired={gate.can("Edit") ? markRepaired : undefined}
                onDelete={gate.can("Delete") ? setAssetToDelete : undefined}
                onCost={gate.can("Edit") ? setCostAsset : undefined}
              />
            </tbody>
          </table>
        </div>
        {register.error && <p className="text-destructive mt-2 text-xs">{register.error}</p>}
      </CardContent>

      <Dialog open={!!edit} onOpenChange={(o) => !o && closeEdit()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          {edit && (
            <TypeForm
              existing={edit === "new" ? undefined : edit}
              all={rows}
              kinds={kinds}
              canAddAsset={signedIn}
              asset={editedAsset}
              onBillsChanged={register.reload}
              onSave={handleSave}
              onDone={closeEdit}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!viewAsset} onOpenChange={(o) => !o && setViewAsset(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {viewAsset && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {viewAsset.name}{" "}
                  <span className="text-muted-foreground font-mono text-sm">· {viewAsset.tag}</span>
                </DialogTitle>
                <DialogDescription>{viewAsset.specifications}</DialogDescription>
              </DialogHeader>
              <KV
                items={[
                  ["Asset type", viewAsset.type],
                  ["Category", viewAsset.kind],
                  ["Asset tag", viewAsset.tag],
                  ["Serial / IMEI / registration no.", viewAsset.serial],
                  ["Model / variant", viewAsset.model ?? "—"],
                  ["Status", statusOf(viewAsset)],
                  ["Holder", viewAsset.holderId ?? "—"],
                  ["Condition", viewAsset.condition],
                  ["Custodian department", viewAsset.custodianDept ?? "—"],
                  ["Accessories", viewAsset.accessories.join(", ") || "—"],
                  ["Notes", viewAsset.notes ?? "—"],
                  ["Cost", money(viewAsset.cost || viewAsset.estimatedCost)],
                  ["Purchase date", viewAsset.purchaseDate ?? "—"],
                  ["Vendor", viewAsset.vendor],
                  ["Invoice number", viewAsset.invoiceNo ?? "—"],
                ]}
              />
              <AssetBills asset={viewAsset} />
              {gate.can("Edit") && (
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setCostAsset(viewAsset);
                      setViewAsset(null);
                    }}
                  >
                    <IndianRupee className="h-4 w-4" /> Cost & bill
                  </Button>
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
      <AssetCostDialog
        asset={costAsset}
        onClose={() => setCostAsset(null)}
        onSaved={register.reload}
      />
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {view && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {view.name}{" "}
                  <span className="text-muted-foreground font-mono text-sm">· {view.code}</span>
                </DialogTitle>
                <DialogDescription>{view.description}</DialogDescription>
              </DialogHeader>
              <KV
                items={[
                  ["Category", view.kind],
                  ["Serial number", view.requiresSerial ? "Required" : "Optional"],
                  ["Useful life", `${view.usefulLifeYears} years`],
                  ["Depreciation", `${view.depreciationPct}% p.a.`],
                  ["Custodian department", view.custodianDept],
                  [
                    "Default return period",
                    view.defaultReturnDays ? `${view.defaultReturnDays} days` : "Until separation",
                  ],
                  ["Active", view.active ? "Yes" : "No"],
                  ["Assets in register", String(countOf(view))],
                ]}
              />
              <div className="space-y-1">
                <div className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                  Checklist (verified at issue & return)
                </div>
                <ol className="list-decimal space-y-0.5 pl-5 text-sm">
                  {view.checklist.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ol>
                {view.checklist.length === 0 && (
                  <div className="text-muted-foreground text-sm">None</div>
                )}
              </div>
              <div className="space-y-1">
                <div className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                  Default accessories
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {view.accessories.map((a) => (
                    <Badge key={a} variant="outline">
                      {a}
                    </Badge>
                  ))}
                  {view.accessories.length === 0 && (
                    <span className="text-muted-foreground text-sm">None</span>
                  )}
                </div>
              </div>
              <DialogFooter>
                {gate.can("Edit") && <Button
                  variant="outline"
                  onClick={() => {
                    setEdit(view);
                    setView(null);
                  }}
                >
                  <Pencil className="h-4 w-4" /> Edit
                </Button>}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

const statusOf = (a) => (a.assignment?.status === "Pending" ? "Waiting for approval" : a.status);

/** A plain cell; long text is cut off and shown in full on hover. */
function Text({ value }) {
  return (
    <td className="py-2.5 pr-4 text-xs">
      <div className="max-w-56 truncate" title={value || undefined}>
        {value || "—"}
      </div>
    </td>
  );
}

/** One row per asset. `onEdit` edits the asset's cost and bills, with the settings of its type. */
function AssetRows({ assets, type, onView, onEdit, onDelete, onRepaired, onCost }) {
  return assets.map((a) => (
    <tr
      key={a.id}
      className={`border-border/60 border-b text-xs ${clickableRow}`}
      onClick={() => onView(a)}
    >
      <td className="py-2.5 pr-3 font-mono">{type?.code ?? "—"}</td>
      <td className="py-2.5 pr-3 text-sm font-medium">{a.type}</td>
      <td className="py-2.5 pr-3">
        <Badge variant="outline">{a.kind}</Badge>
      </td>
      <Text value={type?.description} />
      <td className="py-2.5 pr-3 font-mono">{a.tag}</td>
      <td className="py-2.5 pr-3 font-mono">{a.serial}</td>
      <Text value={a.name} />
      <Text value={a.model} />
      <Text value={a.specifications} />
      <Text value={type && `${type.usefulLifeYears} yrs · ${type.depreciationPct}%`} />
      <Text value={a.custodianDept} />
      <Text
        value={
          type &&
          (type.defaultReturnDays ? `${type.defaultReturnDays} days` : "Until separation")
        }
      />
      <Text value={type && `${type.checklist.length} items`} />
      <Text value={a.accessories.join(", ")} />
      <Text value={a.notes} />
      <Text value={a.cost || a.estimatedCost ? money(a.cost || a.estimatedCost) : ""} />
      <td className="py-2.5 pr-4" onClick={(e) => e.stopPropagation()}>
        <AssetBills asset={a} compact />
      </td>
      <Text value={a.holderId} />
      <td className="py-2.5 pr-3">
        <Badge
          variant="outline"
          className={`whitespace-nowrap ${a.status === "Damaged" ? "border-destructive/30 text-destructive" : ""}`}
        >
          {statusOf(a)}
        </Badge>
      </td>
      <td className="py-2.5 pr-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex gap-1">
          {a.assignment?.status === "Approved" && (
            <HandoverButton requestId={a.assignment.id} tag={a.tag} />
          )}
          {onRepaired && a.status === "Damaged" && (
            <Button size="sm" variant="outline" className="h-8" onClick={() => onRepaired(a)}>
              Mark repaired
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-8 w-8" title="View" onClick={() => onView(a)}>
            <Eye className="h-4 w-4" />
          </Button>
          {onCost && (
            <Button size="icon" variant="ghost" className="h-8 w-8" title="Cost & bill" onClick={() => onCost(a)}>
              <IndianRupee className="h-4 w-4" />
            </Button>
          )}
          {onEdit && (
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              title="Edit asset"
              onClick={() => onEdit(a)}
            >
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {onDelete && (
            <Button
              size="icon"
              variant="ghost"
              className="text-destructive h-8 w-8"
              disabled={!!a.assignment}
              title={a.assignment ? "Assigned — record the return first" : "Delete asset"}
              onClick={() => onDelete(a)}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </td>
    </tr>
  ));
}

/** The fields of a type the form can change. */
const typeFields = (r) =>
  JSON.stringify([
    r.code, r.name, r.kind, r.description, r.requiresSerial, r.usefulLifeYears, r.depreciationPct,
    r.custodianDept, r.checklist, r.accessories, r.defaultReturnDays, r.active,
  ]);
const blankAsset = () => ({ tag: "", name: "", model: "", serial: "", specifications: "", notes: "" });

/**
 * Edits a type (with `asset`, also that asset's cost and bills); or, adding, takes the type and one asset of it in
 * the same form.
 */
function TypeForm({ existing, all, kinds, canAddAsset, asset, onBillsChanged, onSave, onDone }) {
  const assets = useAssets();
  const [f, setF] = useState(existing ? { ...existing } : blank());
  const [checklist, setChecklist] = useState(f.checklist.join("\n"));
  const [accessories, setAccessories] = useState(f.accessories.join(", "));
  const [saving, setSaving] = useState(false);
  const set = (p) => setF((v) => ({ ...v, ...p }));
  const [item, setItem] = useState(blankAsset);
  const setAsset = (p) => setItem((v) => ({ ...v, ...p }));
  const [cost, setCost] = useState(() => (asset ? costOf(asset) : blankCost()));
  const [savedBills, removeBill] = useSavedBills(asset, onBillsChanged);
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // Adding, with the code and name of a type that is already there: the asset goes under that type.
  const match = existing ? undefined : all.find((r) => same(r.code, f.code) && same(r.name, f.name));
  // Leaving the code or name field of a known type fills in the rest from it.
  const fillFrom = (key) => {
    if (existing || !f[key].trim()) return;
    const found = all.find((r) => same(r[key], f[key]));
    if (!found || found.id === match?.id) return;
    setF({ ...found });
    setChecklist(found.checklist.join("\n"));
    setAccessories(found.accessories.join(", "));
  };
  const showAsset = !existing && canAddAsset;
  const serialRequired = f.requiresSerial;
  // Left empty, only the type is added.
  const hasAsset = showAsset && (Object.values(item).some((v) => v.trim()) || hasCost(cost));
  const taken = useAssetIdentityCheck(showAsset, item.tag, item.serial);
  const assetValid =
    !hasAsset ||
    (item.tag.trim() &&
      item.name.trim() &&
      (!serialRequired || item.serial.trim()) &&
      !billError(cost.bills) &&
      !taken.tag &&
      !taken.serial);
  // Keep the current category selectable even if it is not in the dropdown list.
  const kindOptions = f.kind && !kinds.includes(f.kind) ? [f.kind, ...kinds] : kinds;
  const clash = all.find(
    (r) =>
      r.id !== (existing ?? match)?.id &&
      (r.code.toLowerCase() === f.code.trim().toLowerCase() ||
        r.name.toLowerCase() === f.name.trim().toLowerCase()),
  );
  // Assets reference their type by name — renaming a type in use orphaned every asset registered under it.
  const renameBlocked =
    !!existing &&
    existing.name !== f.name.trim() &&
    (assets.some((a) => a.type === existing.name) || (existing.inRegister ?? 0) > 0);
  const typeValid =
    f.code.trim() &&
    f.name.trim() &&
    !clash &&
    !renameBlocked &&
    f.usefulLifeYears >= 1 &&
    f.depreciationPct >= 0 &&
    f.depreciationPct <= 100;
  const valid =
    typeValid && assetValid && (!match || hasAsset || !showAsset) && !(asset && billError(cost.bills, savedBills.length));

  const submit = async () => {
    setSaving(true);
    const payload = {
      ...f,
      code: f.code.trim(),
      name: f.name.trim(),
      checklist: checklist
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      accessories: accessories
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    const current = existing ?? match;
    // against what is stored, so that saving turns an older estimate-only cost into the cost
    const stored = asset && { ...costPayload(costOf(asset)), cost: asset.cost || 0, estimated_cost: asset.estimatedCost || 0 };
    const costChanged = asset && JSON.stringify(costPayload(cost)) !== JSON.stringify(stored);
    const ok = await onSave({
      existing: current,
      typePayload: current && typeFields(current) === typeFields(payload) ? null : payload,
      edited: asset ? { id: asset.id, tag: asset.tag, cost: costChanged ? costPayload(cost) : null } : null,
      asset: hasAsset
        ? {
            tag: item.tag.trim(),
            name: item.name.trim(),
            serial_number: item.serial.trim() || null,
            model: item.model.trim() || null,
            specifications: item.specifications.trim() || null,
            notes: item.notes.trim() || null,
            category: payload.kind,
            custodian_department: payload.custodianDept || null,
            condition: "Excellent",
            accessories: payload.accessories,
            ...costPayload(cost),
          }
        : null,
      bills: hasAsset || asset ? cost.bills : [],
    });
    setSaving(false);
    if (ok) return onDone();
    taken.recheck();
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {asset ? `Edit ${asset.tag} · ${asset.name}` : existing ? `Edit ${existing.name}` : "Add asset"}
        </DialogTitle>
        <DialogDescription>
          {asset
            ? `The type settings apply to every ${existing.name}; Cost & bill, at the bottom, is for ${asset.tag} only.`
            : existing
            ? "Rules here drive the Asset Lifecycle screens — the register, issue form and return check."
            : "The asset type and the details of the asset, in one form."}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Code" required>
          <Input
            value={f.code}
            onChange={(e) => set({ code: e.target.value.toUpperCase() })}
            onBlur={() => fillFrom("code")}
            placeholder="LT"
          />
        </Field>
        <Field label="Type name" required className="sm:col-span-1 lg:col-span-2">
          <Input
            value={f.name}
            onChange={(e) => set({ name: e.target.value })}
            onBlur={() => fillFrom("name")}
            placeholder="Laptop"
          />
        </Field>
        <Field label="Category">
          <Select value={f.kind} onValueChange={(v) => set({ kind: v })}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {kindOptions.map((k) => (
                <SelectItem key={k} value={k}>
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Description" className="sm:col-span-2 lg:col-span-4">
          <Input value={f.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label="Useful life (years)">
          <Input
            type="number"
            min={1}
            value={f.usefulLifeYears}
            onChange={(e) =>
              set({
                usefulLifeYears: Number(e.target.value) || 1,
                depreciationPct: Math.round((100 / (Number(e.target.value) || 1)) * 100) / 100,
              })
            }
          />
        </Field>
        <Field label="Depreciation % p.a.">
          <Input
            type="number"
            min={0}
            step="0.01"
            value={f.depreciationPct}
            onChange={(e) => set({ depreciationPct: Number(e.target.value) || 0 })}
          />
        </Field>
        <Field label="Custodian department">
          <Input value={f.custodianDept} onChange={(e) => set({ custodianDept: e.target.value })} />
        </Field>
        <Field label="Default return period (days, 0 = until separation)">
          <Input
            type="number"
            min={0}
            value={f.defaultReturnDays}
            onChange={(e) => set({ defaultReturnDays: Number(e.target.value) || 0 })}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Switch checked={f.requiresSerial} onCheckedChange={(v) => set({ requiresSerial: v })} />{" "}
          Serial / IMEI / registration number is mandatory and verified at issue and return
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Switch checked={f.active} onCheckedChange={(v) => set({ active: v })} /> Active
          (available in the register and requests)
        </label>
        <Field
          label="Condition checklist — one item per line"
          className="sm:col-span-2"
          hint="Checked at issue and again at return"
        >
          <Textarea rows={6} value={checklist} onChange={(e) => setChecklist(e.target.value)} />
        </Field>
        <Field label="Default accessories — comma separated" className="sm:col-span-2">
          <Textarea rows={6} value={accessories} onChange={(e) => setAccessories(e.target.value)} />
        </Field>
      </div>
      {showAsset && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="border-border border-t pt-3 text-sm font-semibold sm:col-span-2">
            Identification
            <span className="text-muted-foreground text-xs font-normal">
              {" "}
              {match
                ? `— goes under ${match.name} (${match.code})`
                : "— leave empty to add only the type"}
            </span>
          </div>
          <Field label="Asset tag" required error={taken.tag || undefined}>
            <Input
              value={item.tag}
              onChange={(e) => setAsset({ tag: e.target.value.toUpperCase() })}
              placeholder="LPT-002"
            />
          </Field>
          <Field
            label={serialRequired ? "Serial / IMEI / registration no." : "Serial (optional)"}
            required={serialRequired}
            error={taken.serial || undefined}
          >
            <Input
              className="font-mono"
              value={item.serial}
              onChange={(e) => setAsset({ serial: e.target.value })}
              placeholder="Exactly as printed on the device"
            />
          </Field>
          <Field label="Asset name" required>
            <Input
              value={item.name}
              onChange={(e) => setAsset({ name: e.target.value })}
              placeholder="MacBook Air M3 13-inch"
            />
          </Field>
          <Field label="Model / variant">
            <Input
              value={item.model}
              onChange={(e) => setAsset({ model: e.target.value })}
              placeholder="M3 · 16 GB · 512 GB · Midnight"
            />
          </Field>
          <Field label="Specifications / description" className="sm:col-span-2">
            <Textarea
              rows={2}
              value={item.specifications}
              onChange={(e) => setAsset({ specifications: e.target.value })}
            />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea rows={2} value={item.notes} onChange={(e) => setAsset({ notes: e.target.value })} />
          </Field>
          <AssetCostFields value={cost} onChange={setCost} />
        </div>
      )}
      {asset && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AssetCostFields value={cost} onChange={setCost} already={savedBills.length} />
          {savedBills.length > 0 && (
            <div className="sm:col-span-2">
              <AssetBills asset={{ ...asset, bills: savedBills }} onRemove={removeBill} />
            </div>
          )}
        </div>
      )}
      {(clash || renameBlocked) && (
        <div className="text-destructive text-xs">
          {clash
            ? `Code or name already used by ${clash.name} (${clash.code}).`
            : `Assets are registered under "${existing?.name}" — deactivate it and add a new type instead of renaming.`}
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          disabled={!valid || saving}
          className="bg-gradient-emerald text-white"
          onClick={submit}
        >
          {saving ? "Saving…" : existing ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </>
  );
}