// Cost and bill of a registered asset: the fields of the Add asset forms, the bill links, and the dialog that
// changes them later. Cost and bill are optional; the cost is what counts as expense.
import { useState } from "react";
import { FileText, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Field } from "@/features/employees/components/CasePieces";
import { assetRegisterApi } from "@/api/assetAssignmentApi";
import { apiErrorMessage } from "@/features/assets/data/assetMasterAdapter";

const MAX_BILLS = 5;
const MAX_BILL_BYTES = 5 * 1024 * 1024;

export const blankCost = () => ({
  cost: "",
  purchaseDate: "",
  vendor: "",
  invoiceNo: "",
  bills: [],
});

export const money = (n) => (n ? `₹${Number(n).toLocaleString("en-IN")}` : "—");

export const hasCost = (v) =>
  !!(
    v.cost ||
    v.purchaseDate ||
    v.vendor.trim() ||
    v.invoiceNo.trim() ||
    v.bills.length
  );

/** Why the chosen files cannot be attached, or "". `already` is the number of bills the asset has. */
export function billError(files, already = 0) {
  if (files.length + already > MAX_BILLS) return `An asset can have at most ${MAX_BILLS} bills`;
  const big = files.find((f) => f.size > MAX_BILL_BYTES);
  if (big) return `${big.name} is larger than 5 MB`;
  const odd = files.find((f) => !/\.(pdf|jpe?g|png)$/i.test(f.name));
  return odd ? `${odd.name}: only PDF, JPG or PNG` : "";
}

/** The request fields; an empty cost is 0 and an empty text clears the value. There is one cost, so no estimate. */
export const costPayload = (v) => ({
  estimated_cost: 0,
  cost: Number(v.cost) || 0,
  purchase_date: v.purchaseDate || null,
  vendor: v.vendor.trim() || null,
  invoice_no: v.invoiceNo.trim() || null,
});

/** Grid cells: place inside a two-column grid. */
export function AssetCostFields({ value, onChange, already = 0 }) {
  const set = (p) => onChange({ ...value, ...p });
  // digits and one decimal point, up to paise (a text box, so there are no arrows and no scroll changes)
  const amount = (e) => set({ cost: e.target.value.replace(/[^\d.]/g, "").match(/^\d*(\.\d{0,2})?/)[0] });
  const addBills = (e) => {
    const added = Array.from(e.target.files ?? []);
    const fresh = added.filter((f) => !value.bills.some((b) => b.name === f.name && b.size === f.size));
    set({ bills: [...value.bills, ...fresh] });
    e.target.value = "";
  };
  return (
    <>
      <div className="border-border border-t pt-3 text-sm font-semibold sm:col-span-2">
        Cost & bill
        <span className="text-muted-foreground text-xs font-normal"> — optional</span>
      </div>
      <Field label="Cost (₹, incl. GST)">
        <Input inputMode="decimal" maxLength={12} value={value.cost} onChange={amount} />
      </Field>
      <Field label="Purchase date">
        <Input
          type="date"
          value={value.purchaseDate}
          onChange={(e) => set({ purchaseDate: e.target.value })}
        />
      </Field>
      <Field label="Vendor / supplier">
        <Input
          maxLength={150}
          value={value.vendor}
          onChange={(e) => set({ vendor: e.target.value })}
        />
      </Field>
      <Field label="Invoice number">
        <Input
          maxLength={100}
          value={value.invoiceNo}
          onChange={(e) => set({ invoiceNo: e.target.value })}
        />
      </Field>
      <Field
        label="Attach bill"
        hint="PDF, JPG or PNG, up to 5 MB each"
        error={billError(value.bills, already) || undefined}
      >
        <div className="space-y-1.5">
          <label className="border-border hover:bg-muted flex cursor-pointer items-center gap-1.5 rounded-md border border-dashed px-3 py-2 text-xs">
            <Paperclip className="h-3.5 w-3.5" /> Choose file
            <input type="file" multiple className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={addBills} />
          </label>
          {value.bills.map((file) => (
            <div
              key={`${file.name}-${file.size}`}
              className="border-border flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
            >
              <FileText className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate" title={file.name}>
                {file.name}
              </span>
              <span className="text-muted-foreground shrink-0">attaches on save</span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                onClick={() => set({ bills: value.bills.filter((b) => b !== file) })}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </Field>
    </>
  );
}

/** The bills of an asset, each opening in a new tab. With `onRemove`, each can be taken off. */
export function AssetBills({ asset, compact, onRemove }) {
  const bills = asset.bills ?? [];
  if (!bills.length)
    return (
      <span className="text-muted-foreground text-xs">{compact ? "—" : "No bill attached"}</span>
    );
  const open = async (index) => {
    try {
      await assetRegisterApi.openBill(asset.id, index);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Unable to open the bill."));
    }
  };
  return (
    <div className="flex flex-wrap gap-1.5">
      {bills.map((bill, index) => (
        <span key={`${bill.name}-${index}`} className="inline-flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            title={bill.name}
            onClick={() => open(index)}
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="max-w-40 truncate">{compact ? `Bill ${index + 1}` : bill.name}</span>
          </Button>
          {onRemove && (
            <Button
              size="icon"
              variant="ghost"
              className="text-destructive h-7 w-7"
              title={`Remove ${bill.name}`}
              onClick={() => onRemove(index)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </span>
      ))}
    </div>
  );
}

/** The saved cost of an asset, as the values of <AssetCostFields>. */
export const costOf = (asset) => ({
  cost: asset.cost || asset.estimatedCost || "", // an older asset may have only an estimate
  purchaseDate: asset.purchaseDate ?? "",
  vendor: asset.vendor === "—" ? "" : asset.vendor,
  invoiceNo: asset.invoiceNo ?? "",
  bills: [],
});

/** The bills already on an asset, and taking one off (saved at once). */
export function useSavedBills(asset, onChanged) {
  const [bills, setBills] = useState(asset?.bills ?? []);
  const remove = async (index) => {
    if (!window.confirm(`Remove "${bills[index].name}" from ${asset.tag}?`)) return;
    try {
      setBills((await assetRegisterApi.removeBill(asset.id, index)).bills);
      onChanged?.();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Unable to remove the bill."));
    }
  };
  return [bills, remove];
}

/** Changes the cost and bills of an asset that is already in the register. */
export function AssetCostDialog({ asset, onClose, onSaved }) {
  return (
    <Dialog open={!!asset} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {asset && <CostForm key={asset.id} asset={asset} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function CostForm({ asset, onClose, onSaved }) {
  const [value, setValue] = useState(() => costOf(asset));
  const [bills, remove] = useSavedBills(asset, onSaved);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await assetRegisterApi.update(asset.id, costPayload(value));
      if (value.bills.length) await assetRegisterApi.uploadBills(asset.id, value.bills);
      toast.success(`${asset.tag} updated`);
      onSaved();
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Unable to save the cost details."));
      onSaved();
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          Cost & bill <span className="text-muted-foreground font-mono text-sm">· {asset.tag}</span>
        </DialogTitle>
        <DialogDescription>{asset.name}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <AssetCostFields value={value} onChange={setValue} already={bills.length} />
        {bills.length > 0 && (
          <div className="sm:col-span-2">
            <AssetBills asset={{ ...asset, bills }} onRemove={remove} />
          </div>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={saving || !!billError(value.bills, bills.length)}
          className="bg-gradient-emerald text-white"
          onClick={save}
        >
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  );
}
