import React, { useContext } from 'react';
import { Truck } from 'lucide-react';
import AuthContext from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useSettings } from '../../context/SettingsContext';
import VendorLocalCodPanel from './VendorLocalCodPanel';

const VendorLocalCodPage = () => {
  const { user } = useContext(AuthContext);
  const toast = useToast();
  const { formatPrice } = useSettings();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <Truck size={22} className="text-emerald-600" /> Commandes Locales COD &amp; Mes Livreurs
        </h2>
        <p className="text-xs text-gray-500">
          Confirmez vos commandes locales, préparez les colis, affectez vos propres livreurs ou ceux du marketplace et suivez vos encaissements COD.
        </p>
      </div>
      <VendorLocalCodPanel token={user?.token} toast={toast} formatPrice={formatPrice} />
    </div>
  );
};

export default VendorLocalCodPage;
