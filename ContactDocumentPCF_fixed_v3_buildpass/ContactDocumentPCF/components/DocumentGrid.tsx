import * as React from "react";
import { DocumentRow, DocumentService } from "../services/DocumentService";
import { PCFContext, normalizeGuid } from "../services/PcfTypes";

interface Props {
  context: PCFContext;
  reloadKey: number;
  mode: "contact" | "case" | "sr" | "ref";
  targetId: string;
  showAll: boolean;
  // When showAll=true, show the association column for the given parent entity.
  associatedParent?: "case" | "sr" | "ref";
  selectedId: string | null;
  onSelect: (row: DocumentRow) => void;
  emptyMessage: string;
}

export const DocumentGrid: React.FC<Props> = ({
  context,
  reloadKey,
  mode,
  targetId,
  showAll,
  associatedParent = "case",
  selectedId,
  onSelect,
  emptyMessage,
}) => {
  const [rows, setRows] = React.useState<DocumentRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Dynamics-like grid UX: client-side filtering + sorting
  const [searchText, setSearchText] = React.useState("");
  const [filterCategory, setFilterCategory] = React.useState("");
  const [filterSubcategory, setFilterSubcategory] = React.useState("");
  const [filterStatus, setFilterStatus] = React.useState("");
  const [filterRecordState, setFilterRecordState] = React.useState("");

  const [sortKey, setSortKey] = React.useState<string>("modifiedOn");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("desc");

  const svc = React.useMemo(() => new DocumentService(context), [context]);

  const targetClean = React.useMemo(() => normalizeGuid(targetId ?? ""), [targetId]);
  const hasValidTarget = !!targetClean;

  // Reset filters when switching record/mode
  React.useEffect(() => {
    setSearchText("");
    setFilterCategory("");
    setFilterSubcategory("");
    setFilterStatus("");
    setFilterRecordState("");
    setSortKey("modifiedOn");
    setSortDir("desc");
  }, [mode, targetClean]);

  React.useEffect(() => {
    // If category changes, clear invalid dependent subcategory.
    setFilterSubcategory("");
  }, [filterCategory]);

  const load = React.useCallback(async () => {
    // IMPORTANT: no early return before hooks — we handle “no target” safely here.
    if (!hasValidTarget) {
      setRows([]);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data =
        mode === "case"
          ? await svc.loadByCase(targetClean, showAll)
          : mode === "sr"
            ? await svc.loadByServiceRequest(targetClean, showAll)
            : mode === "ref"
              ? await svc.loadByReferral(targetClean, showAll)
            : await svc.loadByContact(targetClean, showAll);

      setRows(data);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unable to load documents.";
      setError(msg);
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [hasValidTarget, mode, showAll, svc, targetClean]);

  React.useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const columns = React.useMemo(() => {
    const base = [
      { key: "name", label: "Document Name", sortable: true },
      // On non-contact forms (Case / Service Request / Referral) show which Contact the doc belongs to.
      ...(mode !== "contact" ? [{ key: "contact", label: "Contact", sortable: true }] : []),
      { key: "category", label: "Category", sortable: true },
      { key: "subcategory", label: "Sub Category", sortable: true },
      { key: "docStatus", label: "Document Status", sortable: true },
      { key: "expiry", label: "Expiry Date", sortable: true },
      { key: "fileType", label: "File Type", sortable: true },
      { key: "comments", label: "Comments", sortable: true },
      { key: "createdOn", label: "Created On", sortable: true },
      { key: "modifiedOn", label: "Modified Date", sortable: true },
      { key: "modifiedBy", label: "Modified By", sortable: true },
    ];

    // When "Show All" is enabled, include association columns.
    // - On Contact form: show both Associated Case and Associated Service Request.
    // - On Case/SR form: show the relevant parent association column.
    if (showAll) {
      if (mode === "contact") {
        base.push({ key: "associatedCase", label: "Associated Case", sortable: true });
        base.push({ key: "associatedSr", label: "Associated Service Request", sortable: true });
        base.push({ key: "associatedRef", label: "Associated Referral", sortable: true });
      } else {
        base.push({
          key: "associated",
          label:
            associatedParent === "sr"
              ? "Associated Service Request"
              : associatedParent === "ref"
                ? "Associated Referral"
                : "Associated Case",
          sortable: true,
        });
      }
    }

    // Always show Dataverse record state (Active/Inactive)
    base.push({ key: "recordStatus", label: "Status", sortable: true });

    return base;
  }, [showAll, associatedParent, mode]);

  const getCellText = React.useCallback(
    (r: DocumentRow, key: string): string => {
      switch (key) {
        case "name":
          return r.name ?? "";
        case "contact":
          return r.contactName ?? "";
        case "category":
          return (r.categoryLabel ?? r.categoryValue ?? "") as string;
        case "subcategory":
          return (r.subcategoryLabel ?? r.subcategoryValue ?? "") as string;
        case "docStatus":
          return String(r.statusLabel ?? r.statusValue ?? "");
        case "expiry":
          return r.expiryDate ?? "";
        case "fileType":
          return r.fileType ?? "";
        case "comments":
          return r.comments ?? "";
        case "createdOn":
          return r.createdOn ?? "";
        case "modifiedOn":
          return r.modifiedOn ?? "";
        case "modifiedBy":
          return r.modifiedBy ?? "";
        case "associatedCase":
          return r.associatedCaseName ?? "";
        case "associatedSr":
          return r.associatedServiceRequestName ?? "";
        case "associatedRef":
          return r.associatedReferralName ?? "";
        case "associated":
          return associatedParent === "sr"
            ? r.associatedServiceRequestName ?? ""
            : associatedParent === "ref"
              ? r.associatedReferralName ?? ""
              : r.associatedCaseName ?? "";
        case "recordStatus":
          return String(r.recordStateLabel ?? (r.recordStateCode ?? ""));
        default:
          return "";
      }
    },
    [associatedParent],
  );

  const categories = React.useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      const v = String(r.categoryLabel ?? r.categoryValue ?? "").trim();
      if (v) s.add(v);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [rows]);

  const subcategories = React.useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      const cat = String(r.categoryLabel ?? r.categoryValue ?? "").trim();
      if (filterCategory && cat !== filterCategory) continue;
      const v = String(r.subcategoryLabel ?? r.subcategoryValue ?? "").trim();
      if (v) s.add(v);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [rows, filterCategory]);

  const statuses = React.useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      const v = String(r.statusLabel ?? r.statusValue ?? "").trim();
      if (v) s.add(v);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [rows]);

  const recordStates = React.useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) {
      const v = String(r.recordStateLabel ?? r.recordStateCode ?? "").trim();
      if (v) s.add(v);
    }
    return Array.from(s).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [rows]);

  const filteredRows = React.useMemo(() => {
    let list = rows;

    if (filterCategory) {
      list = list.filter(
        (r) => String(r.categoryLabel ?? r.categoryValue ?? "").trim() === filterCategory,
      );
    }
    if (filterSubcategory) {
      list = list.filter(
        (r) =>
          String(r.subcategoryLabel ?? r.subcategoryValue ?? "").trim() ===
          filterSubcategory,
      );
    }
    if (filterStatus) {
      list = list.filter(
        (r) => String(r.statusLabel ?? r.statusValue ?? "").trim() === filterStatus,
      );
    }
    if (filterRecordState) {
      list = list.filter(
        (r) =>
          String(r.recordStateLabel ?? r.recordStateCode ?? "").trim() ===
          filterRecordState,
      );
    }

    const q = (searchText ?? "").trim().toLowerCase();
    if (q) {
      list = list.filter((r) => {
        const hay = [
          r.name,
          r.contactName,
          r.categoryLabel ?? r.categoryValue,
          r.subcategoryLabel ?? r.subcategoryValue,
          r.statusLabel,
          r.fileType,
          r.comments,
          r.createdOn,
          r.modifiedOn,
          r.modifiedBy,
          showAll ? r.associatedCaseName : "",
          showAll ? r.associatedServiceRequestName : "",
          showAll ? r.associatedReferralName : "",
          r.recordStateLabel,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();

        return hay.includes(q);
      });
    }

    return list;
  }, [rows, filterCategory, filterSubcategory, filterStatus, filterRecordState, searchText, showAll]);

  const parseDate = (v: string | undefined): number => {
    if (!v) return 0;
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : 0;
  };

  const getComparable = (r: DocumentRow, key: string): string | number => {
    switch (key) {
      case "createdOn":
        return parseDate(r.createdOnRaw ?? r.createdOn);
      case "modifiedOn":
        return parseDate(r.modifiedOnRaw ?? r.modifiedOn);
      case "expiry":
        return parseDate(r.expiryDateRaw ?? r.expiryDate);
      default:
        return getCellText(r, key);
    }
  };

  const sortedRows = React.useMemo(() => {
    const list = [...filteredRows];
    const mult = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      const va = getComparable(a, sortKey);
      const vb = getComparable(b, sortKey);

      if (typeof va === "number" && typeof vb === "number") {
        return (va - vb) * mult;
      }

      const sa = String(va ?? "");
      const sb = String(vb ?? "");
      return sa.localeCompare(sb, undefined, { sensitivity: "base" }) * mult;
    });
    return list;
  }, [filteredRows, getCellText, sortDir, sortKey]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    // Dates default to descending (most recent first), others asc.
    if (key === "createdOn" || key === "modifiedOn") setSortDir("desc");
    else setSortDir("asc");
  };

  const clearFilters = () => {
    setSearchText("");
    setFilterCategory("");
    setFilterSubcategory("");
    setFilterStatus("");
    setFilterRecordState("");
  };

  return (
    <div className="mcg-grid">
      {error && <div className="mcg-errorBanner">{error}</div>}

      {!hasValidTarget ? (
        <div className="mcg-card">
          <div className="mcg-empty">{emptyMessage}</div>
        </div>
      ) : loading ? (
        <div className="mcg-card">
          <div className="mcg-loading">Loading…</div>
        </div>
      ) : (
        <>
          {/* Filter/Sort bar (Dynamics-like) */}
          {rows.length > 0 && (
            <div className="mcg-gridTools">
              <input
                className="mcg-gridSearch"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search documents…"
              />

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                title="Filter by Category"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={filterSubcategory}
                onChange={(e) => setFilterSubcategory(e.target.value)}
                title="Filter by Sub Category"
                disabled={!subcategories.length}
              >
                <option value="">All Sub Categories</option>
                {subcategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                title="Filter by Document Status"
              >
                <option value="">All Document Status</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={filterRecordState}
                onChange={(e) => setFilterRecordState(e.target.value)}
                title="Filter by Record Status"
              >
                <option value="">All Status</option>
                {recordStates.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="mcg-subgridBtn"
                onClick={clearFilters}
                disabled={!searchText && !filterCategory && !filterSubcategory && !filterStatus && !filterRecordState}
              >
                Clear
              </button>

              <div className="mcg-gridCount" title="Filtered / Total">
                {filteredRows.length} / {rows.length}
              </div>
            </div>
          )}

          {rows.length === 0 ? (
            <div className="mcg-card">
              <div className="mcg-empty">{emptyMessage}</div>
            </div>
          ) : sortedRows.length === 0 ? (
            <div className="mcg-card">
              <div className="mcg-empty">No documents match your filters.</div>
            </div>
          ) : (
            <div className="mcg-tableWrap">
              <table className="mcg-table">
                <thead>
                  <tr>
                    {columns.map((c) => {
                      const isSorted = sortKey === c.key;
                      const icon = isSorted ? (sortDir === "asc" ? "▲" : "▼") : "";
                      return (
                        <th
                          key={c.key}
                          className={c.sortable ? "mcg-thSortable" : undefined}
                          onClick={c.sortable ? () => toggleSort(c.key) : undefined}
                          title={c.sortable ? "Click to sort" : undefined}
                        >
                          {c.label}
                          {icon && <span className="mcg-sortIcon">{icon}</span>}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((r) => {
                    const isSelected = !!selectedId && selectedId === r.id;

                    return (
                      <tr
                        key={r.id}
                        className={isSelected ? "mcg-rowSelected" : ""}
                        onClick={() => onSelect(r)}
                        style={{ cursor: "pointer" }}
                      >
                        <td className="mcg-cellEllipsis">{r.name}</td>
                        {mode !== "contact" && (
                          <td className="mcg-cellEllipsis">{r.contactName ?? ""}</td>
                        )}
                        <td>{r.categoryLabel ?? r.categoryValue ?? ""}</td>
                        <td>{r.subcategoryLabel ?? r.subcategoryValue ?? ""}</td>
                        <td>{r.statusLabel ?? r.statusValue ?? ""}</td>
                        <td>{r.expiryDate ?? ""}</td>
                        <td>{r.fileType ?? ""}</td>
                        <td className="mcg-cellEllipsis">{r.comments ?? ""}</td>
                        <td>{r.createdOn ?? ""}</td>
                        <td>{r.modifiedOn ?? ""}</td>
                        <td>{r.modifiedBy ?? ""}</td>
                        {showAll && mode === "contact" && (
                          <>
                            <td>{r.associatedCaseName ?? ""}</td>
                            <td>{r.associatedServiceRequestName ?? ""}</td>
                            <td>{r.associatedReferralName ?? ""}</td>
                          </>
                        )}
                        {showAll && mode !== "contact" && (
                          <td>
                            {associatedParent === "sr"
                              ? r.associatedServiceRequestName ?? ""
                              : associatedParent === "ref"
                                ? r.associatedReferralName ?? ""
                                : r.associatedCaseName ?? ""}
                          </td>
                        )}
                        <td>{r.recordStateLabel ?? (r.recordStateCode ?? "")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
};
