// components/CaseContactsGrid.tsx
import * as React from "react";
import {
  PCFContext,
  getCurrentEntityId,
  normalizeGuid,
} from "../services/PcfTypes";
import {
  CaseHouseholdService,
  CaseContactRow,
} from "../services/CaseHouseholdService";

interface Props {
  context: PCFContext;
  selectedContactId: string;
  onSelectContact: (contactId: string) => void;
}

export const CaseContactsGrid: React.FC<Props> = ({
  context,
  selectedContactId,
  onSelectContact,
}) => {
  const [rows, setRows] = React.useState<CaseContactRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  const svc = React.useMemo(() => new CaseHouseholdService(context), [context]);
  const caseId = (getCurrentEntityId(context) ?? "")
    .replace(/[{}]/g, "")
    .trim();

  const load = React.useCallback(async () => {
    if (!caseId) return;
    setLoading(true);
    setError("");
    try {
      const data = await svc.loadCaseContacts(caseId);
      setRows(data);
    } catch (e) {
      setRows([]);
      setError(
        e instanceof Error ? e.message : "Failed to load case contacts.",
      );
    } finally {
      setLoading(false);
    }
  }, [svc, caseId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // If there is exactly one active contact and nothing is selected yet,
  // auto-select it (reduces clicks and enables uploads immediately).
  React.useEffect(() => {
    if (rows.length === 1 && !(selectedContactId ?? "").trim()) {
      const only = (rows[0].contactId ?? "").replace(/[{}]/g, "").trim();
      if (only) onSelectContact(only);
    }
  }, [rows, selectedContactId, onSelectContact]);

  if (!caseId)
    return <div className="mcg-card">Save the case to load contacts.</div>;
  if (loading)
    return <div className="mcg-card mcg-loading">Loading case contacts…</div>;

  return (
    <div className="mcg-card">
      {error ? (
        <div style={{ padding: 8, color: "#a4262c" }}>{error}</div>
      ) : null}

      <div className="mcg-tableWrap">
        <table className="mcg-table">
          <thead>
            <tr>
              <th>Contact</th>
              <th>Relationship</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="mcg-empty">
                  No contacts found.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const rowContactId = normalizeGuid(r.contactId ?? "");
                const selectedClean = normalizeGuid(selectedContactId ?? "");
                const isSelected =
                  !!rowContactId && rowContactId === selectedClean;

                return (
                  <tr
                    key={r.id}
                    className={isSelected ? "mcg-rowSelected" : ""}
                    onClick={() =>
                      rowContactId && onSelectContact(rowContactId)
                    }
                    style={{ cursor: "pointer" }}
                  >
                    <td className="mcg-cellEllipsis">{r.contactName}</td>
                    <td className="mcg-cellEllipsis">{r.relationship}</td>
                    <td>{r.status}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mcg-footNote">Rows: {rows.length}</div>
    </div>
  );
};
