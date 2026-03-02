import * as React from "react";
import { PCFContext, getXrmNavigation } from "../services/PcfTypes";
import { DV } from "../services/DataverseConfig";
import { DocumentRow, DocumentService } from "../services/DocumentService";

interface FCProps {
  context: PCFContext;
  row: DocumentRow;
  onClose: () => void;
  onUpdated: () => void;
}

const getErrorMessage = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return "Unknown error";
  }
};

export const UploadDialog: React.FC<FCProps> = ({ context, row, onClose, onUpdated }) => {
  const svc = React.useMemo(() => new DocumentService(context), [context]);
  const nav = getXrmNavigation();

  const [status, setStatus] = React.useState<number | "">(
    typeof row.statusValue === "number" ? row.statusValue : ""
  );

  const [expiryDate, setExpiryDate] = React.useState(row.expiryDateRaw ?? "");
  const [comments, setComments] = React.useState(row.comments ?? "");
  const [childCitizenship, setChildCitizenship] = React.useState(row.childCitizenship ?? "");
  const [busy, setBusy] = React.useState(false);

  const category = row.categoryLabel ?? row.categoryValue ?? "";
  const subcategory = row.subcategoryLabel ?? row.subcategoryValue ?? "";

  const requiresExpiry =
    category === "Verifications" &&
    ["Driver’s License", "Immigration Document", "Lease", "Passport"].includes(subcategory);

  const showCitizenship =
    category === "Verifications" && subcategory === "Birth Certificate";

  const canSave = !busy && typeof status === "number" && (!requiresExpiry || expiryDate !== "");

  const save = async () => {
    if (!canSave) return;

    setBusy(true);
    try {
      const patch: ComponentFramework.WebApi.Entity = {};

      if (DV.col.documentStatus && !DV.col.documentStatus.includes("___FILL") && typeof status === "number") {
        patch[DV.col.documentStatus] = status;
      }

      // ExpiryDate only if field exists
      if (DV.col.expiryDate && !DV.col.expiryDate.includes("___FILL")) {
        // If expiry is required, we already validated it above.
        // If not required, allow clearing.
        patch[DV.col.expiryDate] = expiryDate ? expiryDate : null;
      }

      if (DV.col.comments && !DV.col.comments.includes("___FILL")) {
        patch[DV.col.comments] = comments ?? "";
      }

      if (showCitizenship && DV.col.childCitizenship && !DV.col.childCitizenship.includes("___FILL")) {
        patch[DV.col.childCitizenship] = (childCitizenship ?? "").trim();
      }

      await svc.updateRow(row.id, patch);
      onUpdated();
    } catch (e: unknown) {
      const msg = getErrorMessage(e) || "Update failed.";
      if (nav?.openAlertDialog) await nav.openAlertDialog({ text: msg });
      else alert(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mcg-modalOverlay" onMouseDown={onClose}>
      <div className="mcg-miniModal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mcg-miniBody">
          <div className="mcg-miniRow">
            <div className="mcg-miniLabel">Status</div>
            <div className="mcg-miniValue">
              <select
                value={typeof status === "number" ? String(status) : ""}
                onChange={(e) => setStatus(e.target.value === "" ? "" : Number(e.target.value))}
                disabled={busy}
              >
                <option value="">--Select--</option>
                {DV.choices.documentStatus.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Expiry Date (show only for the 4 verification subcategories) */}
          {requiresExpiry && (
            <div className="mcg-miniRow">
              <div className="mcg-miniLabel">Expiry Date *</div>
              <div className="mcg-miniValue">
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
          )}

          {/* If not required, still allow showing (optional) - comment this block out if you want hidden always */}
          {!requiresExpiry && (
            <div className="mcg-miniRow">
              <div className="mcg-miniLabel">Expiry Date</div>
              <div className="mcg-miniValue">
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
          )}

          {showCitizenship && (
            <div className="mcg-miniRow">
              <div className="mcg-miniLabel">Citizenship</div>
              <div className="mcg-miniValue">
                <input
                  type="text"
                  value={childCitizenship}
                  onChange={(e) => setChildCitizenship(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
          )}

          <div className="mcg-miniRow">
            <div className="mcg-miniLabel">Comments</div>
            <div className="mcg-miniValue">
              <input value={comments} onChange={(e) => setComments(e.target.value)} disabled={busy} />
            </div>
          </div>
        </div>

        <div className="mcg-miniFooter">
          <button className="mcg-btn2" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="mcg-btnOk" onClick={() => void save()} disabled={!canSave}>
            {busy ? "Saving..." : "Ok"}
          </button>
        </div>
      </div>
    </div>
  );
};
