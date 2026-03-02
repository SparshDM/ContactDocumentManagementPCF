import * as React from "react";
import { PCFContext, getCurrentEntityId, normalizeGuid } from "../services/PcfTypes";
import { ServiceRequestContactsService, ServiceRequestContactRow } from "../services/ServiceRequestContactsService";

interface Props {
  context: PCFContext;
  selectedContactId: string;
  onSelectContact: (contactId: string) => void;
}

export const ServiceRequestContactsGrid: React.FC<Props> = ({
  context,
  selectedContactId,
  onSelectContact,
}) => {
  const [rows, setRows] = React.useState<ServiceRequestContactRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");

  const svc = React.useMemo(() => new ServiceRequestContactsService(context), [context]);
  const srId = normalizeGuid(getCurrentEntityId(context) ?? "");

  const load = React.useCallback(async () => {
    if (!srId) return;
    setLoading(true);
    setError("");
    try {
      const data = await svc.loadServiceRequestContacts(srId);
      setRows(data);
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Failed to load service request contacts.");
    } finally {
      setLoading(false);
    }
  }, [svc, srId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Auto-select when exactly one active row and nothing selected.
  React.useEffect(() => {
    if (rows.length === 1 && !(selectedContactId ?? "").trim()) {
      const only = normalizeGuid(rows[0].contactId ?? "");
      if (only) onSelectContact(only);
    }
  }, [rows, selectedContactId, onSelectContact]);

  if (!srId) return <div className="mcg-card">Save the service request to load contacts.</div>;
  if (loading) return <div className="mcg-card mcg-loading">Loading service request contacts…</div>;

  return (
    <div className="mcg-card">
      {error ? <div style={{ padding: 8, color: "#a4262c" }}>{error}</div> : null}

      <div className="mcg-tableWrap">
        <table className="mcg-table">
          <thead>
            <tr>
              <th>Contact</th>
              <th>Verified</th>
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
                const isSelected = !!rowContactId && rowContactId === selectedClean;

                return (
                  <tr
                    key={r.id}
                    className={isSelected ? "mcg-rowSelected" : ""}
                    onClick={() => rowContactId && onSelectContact(rowContactId)}
                    style={{ cursor: "pointer" }}
                  >
                    <td className="mcg-cellEllipsis">{r.contactName}</td>
                    <td>{r.verifiedLabel}</td>
                    <td>{r.statusLabel}</td>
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
