import React, { useState, useEffect, useRef } from 'react';
import { Shield, Save, RefreshCw, Info } from 'lucide-react';
import { employeeService } from '../../services/employees/employeeService';
import { useAuth } from '../../contexts/AuthContext';

const PERMISSION_MODULES = {
  customers: { label: 'Customers', actions: ['view', 'create', 'edit', 'delete'] },
  products: { label: 'Products', actions: ['view', 'create', 'edit', 'delete'] },
  invoices: { label: 'Invoices', actions: ['view', 'create', 'edit', 'cancel'] },
  payments: { label: 'Payments', actions: ['view', 'create', 'edit', 'delete'] },
  collections: { label: 'Collections', actions: ['view'] },
  creditNotes: { label: 'Credit Notes', actions: ['view', 'create', 'edit', 'cancel'] },
  notes: { label: 'Notes', actions: ['view', 'create', 'edit', 'delete'] },
  reports: { label: 'Reports', actions: ['view'] },
  inventory: { label: 'Inventory', actions: ['view', 'create', 'edit', 'delete'] },
  ledger: { label: 'Inventory Ledger', actions: ['view'] },
  suppliers: { label: 'Suppliers', actions: ['view', 'create', 'edit', 'delete'] },
  purchases: { label: 'Purchases', actions: ['view', 'create', 'edit', 'cancel'] },
  debitNotes: { label: 'Debit Notes', actions: ['view', 'create', 'cancel', 'reconcile'] }
};

const ROLES = [
  { id: 'full_access', label: 'Full Access' },
  { id: 'billing_operator', label: 'Billing Operator' },
  { id: 'payment_collector', label: 'Payment Collector' },
  { id: 'inventory_manager', label: 'Inventory Manager' },
  { id: 'viewer', label: 'Viewer' },
  { id: 'custom', label: 'Custom' }
];

const ALL_ACTIONS = ['view', 'create', 'edit', 'delete', 'cancel', 'reconcile'];

// Mirror AuthContext legacy fallback for unconfigured debitNotes permissions (NEVER reconcile)
const resolveEffectiveAction = (permissions, moduleKey, action) => {
  if (permissions[moduleKey] !== undefined) {
    return !!permissions[moduleKey][action];
  }
  if (moduleKey === 'debitNotes' && action !== 'reconcile') {
    return !!permissions.purchases?.[action];
  }
  if (moduleKey === 'collections') {
    return !!permissions.payments?.[action];
  }
  if (moduleKey === 'ledger') {
    return !!permissions.inventory?.[action];
  }
  return false;
};

export default function EmployeePermissionsEditor({ employee, onUpdate }) {
  const { showToast, user } = useAuth();
  const [role, setRole] = useState(employee.role || 'full_access');
  const [permissions, setPermissions] = useState(employee.permissions || {});
  const [isSaving, setIsSaving] = useState(false);
  const roleReqSeqRef = useRef(0);

  useEffect(() => {
    setRole(employee.role || 'full_access');
    setPermissions(employee.permissions || {});
  }, [employee]);

  const handleRoleChange = async (e) => {
    const newRole = e.target.value;
    setRole(newRole);
    if (newRole !== 'custom') {
      const seq = ++roleReqSeqRef.current;
      try {
        setIsSaving(true);
        const data = await employeeService.updatePermissions(employee.id, { role: newRole });
        if (roleReqSeqRef.current !== seq) return;
        if (data.success) {
          setPermissions(data.employee.permissions);
          onUpdate(data.employee);
          showToast('Role preset applied successfully', 'success');
        }
      } catch {
        if (roleReqSeqRef.current === seq) {
          showToast('Failed to apply preset', 'error');
        }
      } finally {
        if (roleReqSeqRef.current === seq) {
          setIsSaving(false);
        }
      }
    }
  };

  const handleCheckboxChange = (moduleKey, action) => {
    setRole('custom');
    setPermissions((prev) => {
      // Materialize inherited fallback flags explicitly before toggling so toggling one flag
      // never silently revokes inherited sibling permissions
      const baseModule =
        prev[moduleKey] !== undefined
          ? { ...prev[moduleKey] }
          : moduleKey === 'debitNotes'
          ? {
              view: !!prev.purchases?.view,
              create: !!prev.purchases?.create,
              cancel: !!prev.purchases?.cancel,
              reconcile: false
            }
          : {};
      return {
        ...prev,
        [moduleKey]: {
          ...baseModule,
          [action]: !baseModule[action]
        }
      };
    });
  };

  const savePermissions = async () => {
    if (isSaving) return;
    try {
      setIsSaving(true);
      const data = await employeeService.updatePermissions(employee.id, { role, permissions });
      if (data.success) {
        onUpdate(data.employee);
        showToast('Permissions saved successfully', 'success');
      }
    } catch {
      showToast('Failed to save permissions', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const modulesToShow = { ...PERMISSION_MODULES };
  if (user?.preferences?.enableBatchTracking) {
    modulesToShow.batches = { label: 'Batches', actions: ['view', 'create', 'edit', 'delete'] };
  }

  const isDebitNotesInherited = permissions.debitNotes === undefined && Boolean(permissions.purchases);

  return (
    <div className="bg-slate-800/50 rounded-xl border border-slate-700 p-5 mt-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <h3 className="text-lg font-semibold text-slate-100 flex items-center gap-2">
          <Shield size={20} className="text-accent-400 shrink-0" />
          Access & Permissions
        </h3>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          <select
            aria-label="Employee role preset"
            value={role}
            onChange={handleRoleChange}
            disabled={isSaving}
            className="bg-slate-900 border border-slate-700 text-slate-100 text-sm rounded-lg focus:ring-blue-500 focus:border-blue-500 p-2.5 min-h-[44px] w-full sm:w-auto disabled:opacity-50"
          >
            {ROLES.map((r) => (
              <option key={r.id} value={r.id}>{r.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={savePermissions}
            disabled={isSaving}
            className="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 min-h-[44px] rounded-lg text-sm font-medium transition-colors active:scale-95 disabled:opacity-50 w-full sm:w-auto shrink-0"
          >
            {isSaving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
            Save Changes
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-700">
              <th className="py-3 px-4 text-sm font-semibold text-slate-400">Module</th>
              {ALL_ACTIONS.map((action) => (
                <th key={action} className="py-3 px-4 text-sm font-semibold text-slate-400 capitalize text-center">
                  {action === 'reconcile' ? (
                    <span
                      className="inline-flex items-center justify-center gap-1 cursor-help"
                      title="Allows updating Supplier Acceptance and Supplier GST Credit Note reconciliation on Purchase Return Debit Notes (never inherited from Purchases)."
                    >
                      Reconcile
                      <Info size={13} className="text-slate-500" />
                    </span>
                  ) : (
                    action
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(modulesToShow).map(([moduleKey, config]) => (
              <tr key={moduleKey} className="border-b border-slate-700/50 hover:bg-slate-800/30">
                <td className="py-3 px-4 text-sm font-medium text-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{config.label}</span>
                    {moduleKey === 'debitNotes' && isDebitNotesInherited && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        title="View/Create/Cancel currently inherited from Purchases until explicitly customized; Reconcile always requires explicit grant."
                      >
                        Inherited from Purchases
                      </span>
                    )}
                  </div>
                </td>
                {ALL_ACTIONS.map((action) => (
                  <td key={action} className="py-2 px-3 text-center">
                    {config.actions.includes(action) ? (
                      <label className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] cursor-pointer">
                        <input
                          type="checkbox"
                          aria-label={`${config.label}: ${action}`}
                          checked={resolveEffectiveAction(permissions, moduleKey, action)}
                          onChange={() => handleCheckboxChange(moduleKey, action)}
                          disabled={isSaving}
                          className="w-4 h-4 bg-slate-900 border-slate-700 rounded text-blue-600 focus:ring-blue-500 focus:ring-offset-slate-900"
                        />
                      </label>
                    ) : (
                      <span className="text-slate-600" aria-hidden="true">-</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
