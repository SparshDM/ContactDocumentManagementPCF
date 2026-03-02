import * as React from "react";
import { PCFContext, getXrmNavigation, isGuid } from "../services/PcfTypes";
import { DV } from "../services/DataverseConfig";
import { DocumentService } from "../services/DocumentService";

interface Props {
  context: PCFContext;
  onClose: () => void;
  onUploaded: () => void;

  mode: "contact" | "case" | "sr" | "ref";
  targetId: string;
  contactId: string;
}

interface ApiResult {
  Success?: boolean;
  Message?: string;
  UploadedDocumentId?: string;
  DocumentLink?: string;
}

interface ExecuteResponseLike {
  ok: boolean;
  json: () => Promise<unknown>;
}
type ExecuteFn = (request: unknown) => Promise<ExecuteResponseLike>;

// Lightweight Xrm.Utility typing for progress indicator (keeps current functionality intact)
interface XrmUtilityLike {
  showProgressIndicator?: (message: string) => void;
  closeProgressIndicator?: () => void;
}

const getXrmUtility = (): XrmUtilityLike | undefined => {
  const w = window as unknown as { Xrm?: { Utility?: XrmUtilityLike } };
  if (w.Xrm?.Utility) return w.Xrm.Utility;
  try {
    const p = window.parent as unknown as { Xrm?: { Utility?: XrmUtilityLike } };
    if (p?.Xrm?.Utility) return p.Xrm.Utility;
  } catch {
    // ignore
  }
  return undefined;
};

const getErrorMessage = (e: unknown): string => {
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return "Unknown error";
  }
};

export const UploadPanel: React.FC<Props> = ({
  context,
  onClose,
  onUploaded,
  mode,
  targetId,
  contactId,
}) => {
  const svc = React.useMemo(() => new DocumentService(context), [context]);

  const [category, setCategory] = React.useState<string>("");
  const [subcategory, setSubcategory] = React.useState<string>("");
  const [childCitizenship, setChildCitizenship] = React.useState<string>("");
  const [comments, setComments] = React.useState("");
  // const [verified, setVerified] = React.useState(false);
  // Top of UploadPanel component
  const categories = React.useMemo(() => DV.categoryMapOrder, []);

  const subcategories = React.useMemo(() => {
    if (!category) return [];
    return DV.categoryMap[category] ?? [];
  }, [category]);

  const targetIdClean = React.useMemo(
    () => (targetId ?? "").replace(/[{}]/g, "").trim(),
    [targetId],
  );
  const contactIdClean = React.useMemo(
    () => (contactId ?? "").replace(/[{}]/g, "").trim(),
    [contactId],
  );

  const [file, setFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);
  const delay = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  const nav = getXrmNavigation();

  // ---- helpers (inside UploadPanel component) ----
  const requiresExpiry =
    category === "Verifications" &&
    ["Driver’s License", "Immigration Document", "Lease", "Passport"].includes(
      subcategory,
    );

  const [expiryDate, setExpiryDate] = React.useState<string>("");

  const showCitizenship =
    category === "Verifications" && subcategory === "Birth Certificate";

  const canSubmit =
    !busy &&
    file !== null &&
    category !== "" &&
    subcategory !== "" &&
    isGuid(contactIdClean) &&
    isGuid(targetIdClean) &&
    (!requiresExpiry || expiryDate !== "");

  const readFileAsBase64 = (f: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Unable to read file."));
      reader.onload = () => {
        const res = String(reader.result ?? "");
        const comma = res.indexOf(",");
        resolve(comma >= 0 ? res.substring(comma + 1) : res);
      };
      reader.readAsDataURL(f);
    });

  const callUploadApi = async (): Promise<ApiResult> => {
    if (!isGuid(targetIdClean)) {
      throw new Error(
        `Target Id missing/invalid. Value: '${String(targetId)}'`,
      );
    }
    if (!file) throw new Error("Missing file.");
    if (!DV.uploadCustomApiName || DV.uploadCustomApiName.includes("___FILL")) {
      throw new Error("Custom API name not configured in DataverseConfig.ts");
    }

    const base64 = await readFileAsBase64(file);
    const apiName = DV.uploadCustomApiName;

    const req: Record<string, unknown> & { getMetadata?: () => unknown } = {};

    if (!isGuid(contactIdClean)) {
      throw new Error(
        `Contact Id missing/invalid. Value: '${String(contactId)}'`,
      );
    }

    req[DV.uploadApiParams.contactId] = contactIdClean;
    // // ✅ Use target id as the primary id
    // req[DV.uploadApiParams.contactId] = targetIdClean;

    req[DV.uploadApiParams.fileName] = file.name;
    req[DV.uploadApiParams.fileCategory] = category;
    req[DV.uploadApiParams.fileSubCategory] = subcategory;
    req[DV.uploadApiParams.expiryDate] = requiresExpiry ? expiryDate : "";

    // EntityName is the logical name of the parent record to which the doc is being uploaded.
    req[DV.uploadApiParams.entityName] =
      mode === "case"
        ? "incident"
        : mode === "sr"
          ? "mcg_servicerequest"
          : mode === "ref"
            ? "mcg_referral"
            : "contact";

    // For parent records (Case/SR) we pass EntityId; for Contact uploads we keep it empty.
    if (mode === "case" || mode === "sr" || mode === "ref") {
      if (!isGuid(targetIdClean)) {
        throw new Error(`Parent Id missing/invalid. Value: '${String(targetId)}'`);
      }
      req[DV.uploadApiParams.entityId] = targetIdClean;
    } else {
      req[DV.uploadApiParams.entityId] = "";
    }

    const bytesKey = DV.uploadApiParams.fileBytesBase64;
    req[bytesKey] = base64;

    req[DV.uploadApiParams.comments] = comments ?? "";
    req[DV.uploadApiParams.verifiedDocument] = "";

    req.getMetadata = () => {
      const pTypes: Record<string, unknown> = {};
      pTypes[DV.uploadApiParams.contactId] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.fileName] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.fileCategory] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.fileSubCategory] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[bytesKey] = { typeName: "Edm.String", structuralProperty: 1 };
      pTypes[DV.uploadApiParams.comments] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.verifiedDocument] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.expiryDate] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.entityName] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };
      pTypes[DV.uploadApiParams.entityId] = {
        typeName: "Edm.String",
        structuralProperty: 1,
      };

      return {
        boundParameter: null,
        parameterTypes: pTypes,
        operationName: apiName,
        operationType: 0,
      };
    };

    const webApiUnknown = context.webAPI as unknown as { execute?: ExecuteFn };
    if (!webApiUnknown.execute)
      throw new Error("context.webAPI.execute not available.");

    const response = await webApiUnknown.execute(req);
    if (!response?.ok) return {};

    const raw = await response.json();
    return raw && typeof raw === "object" ? (raw as ApiResult) : {};
  };

  const waitForNewDocument = async (beforeCount: number): Promise<boolean> => {
    // Client expectation: poll every 2s for up to ~15s (same as SR/Referral UX)
    const totalMs = 15000;
    const intervalMs = 2000;
    const maxTries = Math.max(1, Math.ceil(totalMs / intervalMs));

    for (let i = 0; i < maxTries; i++) {
      await delay(intervalMs);

      const after =
        mode === "case"
          ? await svc.getCountByCase(targetIdClean, true)
          : mode === "sr"
            ? await svc.getCountByServiceRequest(targetIdClean, true)
            : mode === "ref"
              ? await svc.getCountByReferral(targetIdClean, true)
              : await svc.getCountByContact(contactIdClean, true);

      if (after > beforeCount) return true;
    }

    return false;
  };

  const submit = async () => {
    if (!canSubmit) return;

    setBusy(true);
    const util = getXrmUtility();
    let progressOpen = false;
    try {
      const before =
        mode === "case"
          ? await svc.getCountByCase(targetIdClean, true)
          : mode === "sr"
            ? await svc.getCountByServiceRequest(targetIdClean, true)
            : mode === "ref"
              ? await svc.getCountByReferral(targetIdClean, true)
            : await svc.getCountByContact(contactIdClean, true);

      await callUploadApi(); // fire-and-forget result not trusted

      // Show a Dynamics-style progress indicator while we poll for the new record.
      util?.showProgressIndicator?.(
        "Upload submitted. Please wait while the system refreshes the document list...",
      );
      progressOpen = true;

      const success = await waitForNewDocument(before);

      util?.closeProgressIndicator?.();
      progressOpen = false;

      if (success) {
        // Best-effort: update additional fields that are not part of the upload API payload.
        if (showCitizenship && (childCitizenship ?? "").trim()) {
          try {
            const docId = await svc.tryFindLatestUploadedDocumentId({
              contactId: contactIdClean,
              fileName: file?.name ?? "",
              category,
              subcategory,
            });
            if (docId && DV.col.childCitizenship && !DV.col.childCitizenship.includes("___FILL")) {
              const patch: ComponentFramework.WebApi.Entity = {};
              patch[DV.col.childCitizenship] = (childCitizenship ?? "").trim();
              await svc.updateRow(docId, patch);
            }
          } catch {
            // do not block upload success; field can be updated later via Update Document
          }
        }

        onUploaded();
        return;
      }

      // ❌ fail (or flow didn’t create record)
      const msg = "Upload failed. (No new document record found after upload.)";
      if (nav?.openAlertDialog) await nav.openAlertDialog({ text: msg });
      else alert(msg);
    } catch (e) {
      const msg = getErrorMessage(e) || "Upload failed.";
      if (nav?.openAlertDialog) await nav.openAlertDialog({ text: msg });
      else alert(msg);
    } finally {
      if (progressOpen) {
        try {
          util?.closeProgressIndicator?.();
        } catch {
          // ignore
        }
      }
      setBusy(false);
    }
  };

  return (
    <div className="mcg-uploadPanel">
      <div className="mcg-uploadPanelTop">
        <button className="mcg-xBtn" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>

      <div className="mcg-uploadPanelBody">
        <div className="mcg-uploadLeft">
          <div className="mcg-field">
            <label>File Category :</label>
            <select
              value={category}
              onChange={(e) => {
                const next = e.target.value;
                setCategory(next);
                setSubcategory("");
                setChildCitizenship("");
                setExpiryDate("");
              }}
              disabled={busy}
            >
              <option value="">--Select--</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="mcg-field">
            <label>File Sub Category :</label>
            <select
              value={subcategory}
              onChange={(e) => {
                const nextSub = e.target.value;
                setSubcategory(nextSub);
                // Clear citizenship if user changes away from Birth Certificate
                if (!(category === "Verifications" && nextSub === "Birth Certificate")) {
                  setChildCitizenship("");
                }
              }}
              disabled={busy || !category}
            >
              <option value="">--Select--</option>
              {subcategories.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
            {requiresExpiry && (
              <div className="mcg-field">
                <label>Expiry Date : *</label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  disabled={busy}
                />
              </div>
            )}

            {showCitizenship && (
              <div className="mcg-field">
                <label>Citizenship :</label>
                <input
                  type="text"
                  value={childCitizenship}
                  onChange={(e) => setChildCitizenship(e.target.value)}
                  disabled={busy}
                  placeholder="Enter citizenship"
                />
              </div>
            )}
          </div>

          <div className="mcg-field">
            <label>Comments :</label>
            <input
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              disabled={busy}
            />
          </div>

          {/* <div className="mcg-field mcg-inline">
            <label className="mcg-check">
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
                disabled={busy}
              />
              <span>Verified Document</span>
            </label>
          </div> */}
        </div>

        <div className="mcg-uploadRight">
          <div className="mcg-uploadLabel">File Upload :</div>
          <div className="mcg-fileBox">
            <div className="mcg-fileBoxText">
              {file ? file.name : "There is nothing attached."}
            </div>

            <label className="mcg-attach">
              <span>📎</span>
              <span>{file ? "Change file" : "Attach file"}</span>
              <input
                type="file"
                style={{ display: "none" }}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                disabled={busy}
              />
            </label>
          </div>
        </div>
      </div>

      <div className="mcg-uploadPanelFooter">
        <button
          className="mcg-btnOk"
          disabled={!canSubmit}
          onClick={() => void submit()}
        >
          {busy ? "Uploading..." : "OK"}
        </button>
      </div>

      {!isGuid(targetIdClean) && (
        <div style={{ padding: 8, fontSize: 12, opacity: 0.8 }}>
          Target record Id not available yet. Save the record first.
        </div>
      )}
    </div>
  );
};
