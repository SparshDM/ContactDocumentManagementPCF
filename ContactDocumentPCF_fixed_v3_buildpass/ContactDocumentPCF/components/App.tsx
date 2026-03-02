import * as React from "react";
import { DocumentGrid } from "./DocumentGrid";
import { UploadPanel } from "./UploadPanel";
import { UploadDialog } from "./UploadDialog";
import { CaseContactsGrid } from "./CaseContactsGrid";
import { ServiceRequestContactsGrid } from "./ServiceRequestContactsGrid";
import { ReferralContactsGrid } from "./ReferralContactsGrid";
import { DocumentRow, DocumentService } from "../services/DocumentService";
import {
  PCFContext,
  getCurrentEntityId,
  getCurrentEntityLogicalName,
  normalizeGuid,
} from "../services/PcfTypes";

interface AppProps {
  context: PCFContext;
}

type TabKey = "case" | "contact";

interface XrmLike {
  Utility?: {
    showProgressIndicator?: (message: string) => void;
    closeProgressIndicator?: () => void;
  };
  Navigation?: {
    openAlertDialog?: (opts: { text: string }) => Promise<void>;
  };
}


const getXrm = (): XrmLike | undefined => {
  const w = window as unknown as { Xrm?: XrmLike };
  return w.Xrm;
};

export const App: React.FC<AppProps> = ({ context }) => {
  const [reloadKey, setReloadKey] = React.useState(0);
  const [selectedDoc, setSelectedDoc] = React.useState<DocumentRow | null>(null);
  const [showAll, setShowAll] = React.useState(false);

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [updateOpen, setUpdateOpen] = React.useState(false);

  const [selectedContactId, setSelectedContactId] = React.useState("");
  const [tab, setTab] = React.useState<TabKey>("case");

  const refresh = React.useCallback(() => setReloadKey((k) => k + 1), []);

  const docSvc = React.useMemo(() => new DocumentService(context), [context]);

  // entity + record id (PCF sometimes provides late)
  const [entityName, setEntityName] = React.useState<string>(() =>
    (getCurrentEntityLogicalName(context) ?? "").trim(),
  );
  const [recordId, setRecordId] = React.useState<string>(() =>
    normalizeGuid(getCurrentEntityId(context) ?? ""),
  );

  React.useEffect(() => {
    setEntityName((getCurrentEntityLogicalName(context) ?? "").trim());
    setRecordId(normalizeGuid(getCurrentEntityId(context) ?? ""));
  }, [context]);

  React.useEffect(() => {
    if (recordId) return;

    let tries = 0;
    const handle = window.setInterval(() => {
      tries += 1;
      const nextId = normalizeGuid(getCurrentEntityId(context) ?? "");
      if (nextId) {
        setRecordId(nextId);
        window.clearInterval(handle);
        return;
      }
      if (tries >= 10) window.clearInterval(handle);
    }, 300);

    return () => window.clearInterval(handle);
  }, [recordId, context]);

  const isCase = entityName === "incident";
  const isServiceRequest = entityName === "mcg_servicerequest";
  const isReferral = entityName === "mcg_referral";
  const isParentRecord = isCase || isServiceRequest || isReferral;

  const withProgress = React.useCallback(
    async (message: string, fn: () => Promise<void>) => {
      const xrm = getXrm();
      try {
        xrm?.Utility?.showProgressIndicator?.(message);
        await fn();
      } finally {
        xrm?.Utility?.closeProgressIndicator?.();
      }
    },
    [],
  );

  const showError = React.useCallback(async (msg: string) => {
    const xrm = getXrm();
    if (xrm?.Navigation?.openAlertDialog) {
      await xrm.Navigation.openAlertDialog({ text: msg });
      return;
    }
    alert(msg);
  }, []);

  // For Case uploads, ContactId is mandatory => fallback = incident.customerid
  const [caseFallbackContactId, setCaseFallbackContactId] = React.useState("");
  React.useEffect(() => {
    let cancelled = false;

    const loadCaseCustomer = async () => {
      if (!isCase || !recordId) {
        if (!cancelled) setCaseFallbackContactId("");
        return;
      }

      try {
        const res = await context.webAPI.retrieveRecord(
          "incident",
          recordId,
          "?$select=_customerid_value",
        );

        const anyRes = res as unknown as Record<string, unknown>;
        const v = anyRes["_customerid_value"];
        const cid = typeof v === "string" ? normalizeGuid(v) : "";
        if (!cancelled) setCaseFallbackContactId(cid);
      } catch {
        if (!cancelled) setCaseFallbackContactId("");
      }
    };

    void loadCaseCustomer();
    return () => {
      cancelled = true;
    };
  }, [context, isCase, recordId]);

  // Reset parent-record-only UI when on contact form
  React.useEffect(() => {
    if (!isParentRecord) {
      setTab("case");
      setSelectedContactId("");
      setSelectedDoc(null);
    }
  }, [isParentRecord]);

  const openSelectedDocument = React.useCallback(() => {
    const url = (selectedDoc?.documentLink ?? "").trim();
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
  }, [selectedDoc]);

  const associateSelected = React.useCallback(async () => {
    if (!isParentRecord) return;
    if (tab !== "contact") return;
    if (!selectedDoc?.id) return;
    if (!recordId) return;

    try {
      await withProgress("Associating document...", async () => {
        if (isServiceRequest) {
          await docSvc.associateToServiceRequest(selectedDoc.id, recordId);
        } else if (isReferral) {
          await docSvc.associateToReferral(selectedDoc.id, recordId);
        } else {
          await docSvc.associateToCase(selectedDoc.id, recordId);
        }
      });
      setSelectedDoc(null);
      refresh();
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Failed to associate document.";
      await showError(msg);
    }
  }, [docSvc, isParentRecord, isServiceRequest, isReferral, recordId, refresh, selectedDoc, tab, withProgress, showError]);

  const disassociateSelected = React.useCallback(async () => {
    if (!isParentRecord) return;
    if (tab !== "case") return;
    if (!selectedDoc?.id) return;

    try {
      await withProgress("Removing association...", async () => {
        if (isServiceRequest) {
          await docSvc.disassociateFromServiceRequest(selectedDoc.id);
        } else if (isReferral) {
          await docSvc.disassociateFromReferral(selectedDoc.id);
        } else {
          await docSvc.disassociateFromCase(selectedDoc.id);
        }
      });
      setSelectedDoc(null);
      refresh();
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Failed to disassociate document.";
      await showError(msg);
    }
  }, [docSvc, isParentRecord, isServiceRequest, isReferral, refresh, selectedDoc, tab, withProgress, showError]);

  const clearDocSelection = React.useCallback(() => setSelectedDoc(null), []);
  const clearContactSelection = React.useCallback(() => {
    setSelectedContactId("");
    setSelectedDoc(null);
    refresh();
  }, [refresh]);

  // Determine which documents grid should show
  const docTarget = React.useMemo(() => {
    if (!isParentRecord) {
      return {
        mode: "contact" as const,
        id: recordId,
        emptyMessage: recordId
          ? "No documents found."
          : "Save the contact to load documents.",
      };
    }

    if (tab === "case") {
      return {
        mode: (isServiceRequest ? "sr" : isReferral ? "ref" : "case") as "sr" | "case" | "ref",
        id: recordId,
        emptyMessage: recordId
          ? isServiceRequest
            ? "No service request documents found."
            : isReferral
              ? "No referral documents found."
              : "No case documents found."
          : isServiceRequest
            ? "Save the service request to load documents."
            : isReferral
              ? "Save the referral to load documents."
              : "Save the case to load documents.",
      };
    }

    return {
      mode: "contact" as const,
      id: selectedContactId,
      emptyMessage: selectedContactId
        ? "No associated contact documents found."
        : "Select a contact above to view associated contact documents.",
    };
  }, [isParentRecord, isServiceRequest, isReferral, tab, recordId, selectedContactId]);

  // Upload target always current record
  const uploadMode = isCase
    ? ("case" as const)
    : isServiceRequest
      ? ("sr" as const)
      : isReferral
        ? ("ref" as const)
        : ("contact" as const);
  const uploadTargetId = recordId;
  const uploadContactId = isCase
    ? selectedContactId || caseFallbackContactId
    : isServiceRequest
      ? selectedContactId
      : isReferral
        ? selectedContactId
        : recordId;

  return (
    <div className="mcg-root">
      {isCase && (
        <div className="mcg-case-top">
          <CaseContactsGrid
            context={context}
            selectedContactId={selectedContactId}
            onSelectContact={(id) => {
              setSelectedContactId(id);
              setSelectedDoc(null);
              if (tab === "contact") refresh();
            }}
          />
        </div>
      )}

      {isServiceRequest && (
        <div className="mcg-case-top">
          <ServiceRequestContactsGrid
            context={context}
            selectedContactId={selectedContactId}
            onSelectContact={(id) => {
              setSelectedContactId(id);
              setSelectedDoc(null);
              if (tab === "contact") refresh();
            }}
          />
        </div>
      )}

      {isReferral && (
        <div className="mcg-case-top">
          <ReferralContactsGrid
            context={context}
            selectedContactId={selectedContactId}
            referralId={recordId}
            onSelectContact={(id) => {
              setSelectedContactId(id);
              setSelectedDoc(null);
              if (tab === "contact") refresh();
            }}
          />
        </div>
      )}

      {isParentRecord && (
        <div className="mcg-tabRow">
          <button
            type="button"
            className={tab === "case" ? "mcg-tab active" : "mcg-tab"}
            onClick={() => {
              setTab("case");
              setSelectedDoc(null);
              refresh();
            }}
          >
            {isServiceRequest
              ? "Service Request Documents"
              : isReferral
                ? "Referral Documents"
                : "Case Documents"}
          </button>

          <button
            type="button"
            className={tab === "contact" ? "mcg-tab active" : "mcg-tab"}
            onClick={() => {
              setTab("contact");
              setSelectedDoc(null);

              // If no contact selected, don't load
              if (!selectedContactId) return;

              refresh();
            }}
          >
            Associated Contact Documents
          </button>
        </div>
      )}

      <div className="mcg-subgridBar">
        <div className="mcg-subgridLeft">
          {isParentRecord && (
            <button
              type="button"
              className="mcg-subgridBtn"
              onClick={clearContactSelection}
            >
              Clear Contact Selection
            </button>
          )}

          <button
            type="button"
            className="mcg-subgridBtn"
            onClick={clearDocSelection}
            disabled={!selectedDoc}
          >
            Clear Document Selection
          </button>

          <label className="mcg-subgridChk">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => {
                setShowAll(e.target.checked);
                setSelectedDoc(null);
                refresh();
              }}
            />
            <span>Show All</span>
          </label>
        </div>

        <div className="mcg-subgridRight">
          {isParentRecord && tab === "case" && (
            <button
              type="button"
              className="mcg-subgridBtn"
              disabled={!selectedDoc}
              onClick={() => void disassociateSelected()}
              title={!selectedDoc ? "Select a document" : undefined}
            >
              Remove/Disassociate
            </button>
          )}

          {isParentRecord && tab === "contact" && (
            <button
              type="button"
              className="mcg-subgridBtn"
              disabled={!selectedDoc}
              onClick={() => void associateSelected()}
              title={!selectedDoc ? "Select a document" : undefined}
            >
              Associate
            </button>
          )}

          <button
            type="button"
            className="mcg-subgridBtn"
            disabled={!selectedDoc}
            onClick={() => setUpdateOpen(true)}
          >
            Update Document
          </button>

          <button
            type="button"
            className="mcg-subgridBtn"
            disabled={!selectedDoc?.documentLink}
            onClick={openSelectedDocument}
            title={
              !selectedDoc?.documentLink
                ? "Select a document with a link"
                : undefined
            }
          >
            Open Document
          </button>

          <button
            type="button"
            className="mcg-subgridBtn primary"
            disabled={(isServiceRequest && !selectedContactId) || (isParentRecord && tab === "contact" && !selectedContactId)}
            onClick={() => setUploadOpen(true)}
            title={
              (isServiceRequest && !selectedContactId) || (isParentRecord && tab === "contact" && !selectedContactId)
                ? "Select a contact first"
                : undefined
            }
          >
            Upload
          </button>

          <button type="button" className="mcg-subgridBtn" onClick={refresh}>
            Refresh
          </button>
        </div>
      </div>

      {isParentRecord && tab === "contact" && !selectedContactId && (
        <div className="mcg-hint">
          Select a contact from the grid above to view Associated Contact
          Documents.
        </div>
      )}

      {/*
        Client UX: Upload panel should open ABOVE the grid (push grid down).
        When closed, it vanishes and grid returns to the top.
      */}
      {uploadOpen && (
        <UploadPanel
          context={context}
          mode={uploadMode}
          targetId={uploadTargetId}
          contactId={uploadContactId}
          onClose={() => setUploadOpen(false)}
          onUploaded={() => {
            setUploadOpen(false);
            refresh();
          }}
        />
      )}

      <DocumentGrid
        context={context}
        reloadKey={reloadKey}
        mode={docTarget.mode}
        targetId={docTarget.id}
        showAll={showAll}
        associatedParent={isServiceRequest ? "sr" : isReferral ? "ref" : "case"}
        selectedId={selectedDoc?.id ?? null}
        onSelect={setSelectedDoc}
        emptyMessage={docTarget.emptyMessage}
      />

      {updateOpen && selectedDoc && (
        <UploadDialog
          context={context}
          row={selectedDoc}
          onClose={() => setUpdateOpen(false)}
          onUpdated={() => {
            setUpdateOpen(false);
            refresh();
          }}
        />
      )}
    </div>
  );
};
