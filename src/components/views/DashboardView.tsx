import React from 'react';
import { useAuth } from '../../context/AuthContext';
import { DynamicErpDashboard } from '../dashboards/DynamicErpDashboard';
import { CustomerPortalView } from './CustomerPortalView';
import { FieldLocationSharer } from '../tracking/FieldLocationSharer';

export const DashboardView: React.FC = () => {
  const { currentRole, isCustomer, hasPlanModuleAccess } = useAuth();

  if (isCustomer || currentRole === 'Customer') {
    return <CustomerPortalView />;
  }

  return (
    <div className="space-y-6">
      {hasPlanModuleAccess('live_tracking') && <FieldLocationSharer />}
      <DynamicErpDashboard />
    </div>
  );
};
