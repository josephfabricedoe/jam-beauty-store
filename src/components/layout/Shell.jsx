
import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useApp } from '../../contexts/AppContext';
import { useAuth } from '../../hooks/useAuth';
import Sidebar from './Sidebar';
import BottomNav from './BottomNav';
import CurrencyToggle from '../shared/CurrencyToggle';
import NotificationBell from '../shared/NotificationBell';
import FontSizeSlider from '../shared/FontSizeSlider';
import POSView from '../pos/POSView';
import PwaInstallPrompt from '../shared/PwaInstallPrompt';
import TerminalPinModal from '../auth/TerminalPinModal';

const InventoryView = lazy(() => import('../inventory/InventoryView'));
const SuppliersView = lazy(() => import('../suppliers/SuppliersView'));
const MarketingView = lazy(() => import('../marketing/MarketingView'));
const FinanceView = lazy(() => import('../finance/FinanceView'));
const DeliveryBoard = lazy(() => import('../delivery/DeliveryBoard'));
const StaffView = lazy(() => import('../staff/StaffView'));
const SettingsView = lazy(() => import('../settings/SettingsView'));
const CustomerAccountsView = lazy(() => import('../customers/CustomerAccountsView'));
import { 
  LogOut, 
  ShieldAlert, 
  ShoppingBag, 
  Menu, 
  X, 
  ShoppingCart, 
  Package, 
  Building2, 
  MessageCircle, 
  BarChart3, 
  HeartHandshake, 
  Truck, 
  UserCog, 
  Settings,
  Lock
} from 'lucide-react';
import { canAccessModule, normalizeRole, getDefaultModuleForRole, ROLE_DEFINITIONS } from '../../utils/rbac';

const MODULE_VIEWS = {
  pos:        POSView,
  inventory:  InventoryView,
  suppliers:  SuppliersView,
  marketing:  MarketingView,
  finance:    FinanceView,
  customers:  CustomerAccountsView,
  delivery:   DeliveryBoard,
  staff:      StaffView,
  settings:   SettingsView,
};

const MODULE_LABELS = {
  pos:        'POS',
  inventory:  'Inventory',
  suppliers:  'Suppliers',
  marketing:  'Marketing',
  finance:    'Finance',
  customers:  'Customers',
  delivery:   'Delivery',
  staff:      'Staff',
  settings:   'Settings',
};

const ALL_MOBILE_MODULES = [
  { id: 'pos',        label: 'Point of Sale',    icon: ShoppingCart },
  { id: 'inventory',  label: 'Inventory',        icon: Package },
  { id: 'finance',    label: 'Finance',          icon: BarChart3 },
  { id: 'customers',  label: 'Customers & VIP',  icon: HeartHandshake },
  { id: 'delivery',   label: 'Delivery',         icon: Truck },
  { id: 'suppliers',  label: 'Suppliers',        icon: Building2 },
  { id: 'marketing',  label: 'Marketing',        icon: MessageCircle },
  { id: 'staff',      label: 'Staff',            icon: UserCog },
  { id: 'settings',   label: 'Settings',         icon: Settings },
];

export default function Shell({ onGoToCatalog }) {
  const { activeModule, setActiveModule, fontSizePx } = useApp();
  const { 
    userProfile, 
    signOut, 
    isSharedTerminal, 
    isTerminalLocked, 
    lockTerminalStaff, 
    terminalStaff 
  } = useAuth();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Apply staff-selected font size to the management interface
  useEffect(() => {
    document.documentElement.style.fontSize = `${fontSizePx}px`;
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [fontSizePx]);

  const userRole = normalizeRole(userProfile?.role);
  const roleDef = ROLE_DEFINITIONS[userRole] || ROLE_DEFINITIONS.cashier;
  const isBlocked = !canAccessModule(userRole, activeModule);

  // Auto-redirect if user opens or is on a restricted module
  useEffect(() => {
    if (!canAccessModule(userRole, activeModule)) {
      const defaultMod = getDefaultModuleForRole(userRole);
      if (activeModule !== defaultMod) {
        setActiveModule(defaultMod);
      }
    }
  }, [userRole, activeModule, setActiveModule]);

  let ActiveView = MODULE_VIEWS[activeModule] || POSView;

  return (
    <div className="jam-admin-theme flex h-[100dvh] bg-[#f6f4f0] text-stone-900 overflow-hidden">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="flex-shrink-0 flex items-center gap-2 px-3 sm:px-5 py-2.5 bg-white border-b border-stone-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="md:hidden p-2 rounded-xl bg-stone-100 text-stone-700 hover:bg-stone-200 border border-stone-200 flex-shrink-0"
            aria-label="Open Navigation Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <img
            src="/jam-logo-blush.jpg"
            alt="JAM Beauty"
            className="hidden sm:block w-8 h-8 rounded-full object-cover border border-[#efaa9b]/60 flex-shrink-0"
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-stone-900 truncate">
                {MODULE_LABELS[activeModule] || 'JAM Beauty'}
              </h1>
              <span className={`hidden sm:inline-flex text-[10px] px-2 py-0.5 rounded-full font-bold border ${roleDef.badgeColor}`}>
                {roleDef.badge}
              </span>
            </div>
          </div>
          
          {onGoToCatalog && (
            <button
              type="button"
              onClick={onGoToCatalog}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-200 text-[#45150b] rounded-xl text-xs font-semibold transition-colors flex-shrink-0"
              title="Storefront"
            >
              <ShoppingBag className="w-4 h-4 text-[#9a4536]" />
              <span className="hidden sm:inline">Storefront</span>
            </button>
          )}

          {isSharedTerminal && (
            <button
              type="button"
              onClick={lockTerminalStaff}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-800 rounded-xl text-xs font-bold transition-all flex-shrink-0"
              title="Switch Staff"
            >
              <Lock className="w-3.5 h-3.5 text-amber-700" />
              <span className="hidden sm:inline">Switch Staff</span>
            </button>
          )}

          <CurrencyToggle />
          <NotificationBell />
        </header>

        <PwaInstallPrompt />

        <main className="flex-1 overflow-y-auto pb-20 md:pb-4">
          {isBlocked ? (
            <div className="flex flex-col items-center justify-center h-full p-8 text-center">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-4">
                <ShieldAlert className="w-8 h-8 text-amber-400" />
              </div>
              <h2 className="text-lg font-bold text-white mb-1">Restricted Access Module</h2>
              <p className="text-slate-400 text-sm max-w-md mb-2">
                This section is protected by store confidentiality rules and is not accessible with your current authority level ({roleDef.badge}).
              </p>
              <p className="text-xs text-amber-300/80 mb-6">
                {activeModule === 'suppliers' || activeModule === 'settings' || activeModule === 'staff'
                  ? '🔒 Requires Level 4: Owner / CEO clearance.'
                  : '🔒 Requires Level 3: Store Manager or Level 4: Owner clearance.'}
              </p>
              <button
                onClick={() => setActiveModule(getDefaultModuleForRole(userRole))}
                className="px-5 py-2.5 bg-rose-500 hover:bg-rose-400 text-white rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-rose-500/25"
              >
                Return to {MODULE_LABELS[getDefaultModuleForRole(userRole)]}
              </button>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-24">
                  <div className="w-8 h-8 rounded-full border-3 border-[#efaa9b]/30 border-t-[#df9487] animate-spin" />
                </div>
              }
            >
              <ActiveView />
            </Suspense>
          )}
        </main>
      </div>
      <BottomNav />

      {/* Mobile slide-over navigation drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />

          {/* Drawer content */}
          <div className="relative w-72 max-w-[82vw] bg-white border-r border-stone-200 h-full flex flex-col p-4 shadow-2xl z-10">
            <div className="flex items-center justify-between pb-3.5 border-b border-stone-200">
              <div className="flex items-center gap-2.5">
                <img
                  src="/jam-logo-blush.jpg"
                  alt="JAM Beauty"
                  className="w-9 h-9 rounded-full object-cover border border-[#efaa9b]/60"
                />
                <div>
                  <span className="font-extrabold text-[#45150b] text-sm block leading-tight">JAM BEAUTY</span>
                  <span className="text-[11px] text-stone-500 font-medium block">Management</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 py-3 space-y-1 overflow-y-auto">
              {ALL_MOBILE_MODULES.filter(m => canAccessModule(userRole, m.id)).map(item => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      active
                        ? 'bg-[#efaa9b]/30 text-[#45150b] border border-[#df9487]/50 font-bold'
                        : 'text-stone-700 hover:text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    <Icon className={`w-5 h-5 flex-shrink-0 ${active ? 'text-[#9a4536]' : 'text-stone-500'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-stone-200 space-y-2.5">
              <FontSizeSlider compact />
              <div className="flex items-center gap-2 px-2 py-1">
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-rose-400 to-amber-400 flex items-center justify-center font-bold text-xs text-white">
                  {(userProfile?.displayName || userProfile?.email || 'U')[0].toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-white truncate">{userProfile?.displayName || userProfile?.email}</p>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold border block mt-0.5 w-fit ${roleDef.badgeColor}`}>
                    {roleDef.badge}
                  </span>
                </div>
              </div>
              {isSharedTerminal && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    lockTerminalStaff();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-colors font-medium"
                >
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>Switch Staff / Lock</span>
                </button>
              )}

              <button
                onClick={signOut}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-red-400 hover:bg-red-950/30 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Terminal PIN Kiosk Modal */}
      <TerminalPinModal isOpen={isTerminalLocked} />
    </div>
  );
}
