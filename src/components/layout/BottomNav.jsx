import React from 'react';
import { useApp } from '../../contexts/AppContext';
import { useAuth } from '../../hooks/useAuth';
import { 
  ShoppingCart, 
  Package, 
  BarChart3, 
  Users, 
  Truck, 
  HeartHandshake, 
  MessageCircle, 
  Building2,
  Settings
} from 'lucide-react';
import { canAccessModule, normalizeRole } from '../../utils/rbac';

const ALL_NAV_ITEMS = [
  { id: 'pos',        label: 'POS',       icon: ShoppingCart },
  { id: 'delivery',   label: 'Delivery',  icon: Truck },
  { id: 'customers',  label: 'VIP Accts', icon: HeartHandshake },
  { id: 'inventory',  label: 'Stock',     icon: Package },
  { id: 'finance',    label: 'Finance',   icon: BarChart3 },
  { id: 'marketing',  label: 'Marketing', icon: MessageCircle },
  { id: 'suppliers',  label: 'Suppliers', icon: Building2 },
];

export default function BottomNav() {
  const { activeModule, setActiveModule } = useApp();
  const { userProfile } = useAuth();
  const role = normalizeRole(userProfile?.role);

  // Filter items accessible to this role, take up to 5 for clean mobile display
  const navItems = ALL_NAV_ITEMS.filter(item => canAccessModule(role, item.id)).slice(0, 5);

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-sm border-t border-stone-200 shadow-lg safe-bottom md:hidden">
      <div className="flex">
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveModule(id)}
            className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-xs font-semibold transition-colors relative ${
              activeModule === id ? 'text-[#45150b]' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            <Icon className={`w-5 h-5 ${activeModule === id ? 'text-[#b85d4c]' : ''}`} />
            <span className="truncate max-w-[64px]">{label}</span>
            {activeModule === id && <div className="absolute top-0 w-9 h-0.5 bg-[#b85d4c] rounded-b-full" />}
          </button>
        ))}
      </div>
    </nav>
  );
}

