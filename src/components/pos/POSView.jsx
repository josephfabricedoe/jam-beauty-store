import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, deleteDoc, serverTimestamp, doc, updateDoc, increment, query, orderBy } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../hooks/useAuth';
import { useApp } from '../../contexts/AppContext';
import { useCurrency } from '../../hooks/useCurrency';
import BarcodeScanner from './BarcodeScanner';
import Cart from './Cart';
import ReceiptModal from './ReceiptModal';
import ReceiptsHistoryModal from './ReceiptsHistoryModal';
import { getPriceForMode } from './PricingModeSwitcher';
import { PackageOpen, AlertCircle, ShoppingBag, Check, Image as ImageIcon, Users, CreditCard, Bluetooth, X, Receipt, Filter, RotateCcw, Phone, Bookmark, Clock, Trash2, Play, Truck } from 'lucide-react';
import { connectBluetoothPrinter, getConnectedPrinterName } from '../../utils/bluetoothPrinter';
import { CATEGORIES, getProductPrimaryCategory, getProductSubCategory } from '../public/CustomerCatalog';

export default function POSView() {
  const { currentUser } = useAuth();
  const { exchangeRate, storeSettings } = useApp();
  const categoryConfig = storeSettings?.categoryConfig;
  const { format } = useCurrency();

  const [allProducts, setAllProducts] = useState([]);
  const [customersList, setCustomersList] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerSearchQuery, setCustomerSearchQuery] = useState('');
  const [selectedPosCategory, setSelectedPosCategory] = useState('All');
  const [selectedSubCategory, setSelectedSubCategory] = useState('All');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [posSearchQuery, setPosSearchQuery] = useState('');
  const [cartItems, setCartItems] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [checkoutModal, setCheckoutModal] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [amountPaid, setAmountPaid] = useState('');
  const [completedSale, setCompletedSale] = useState(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptsHistoryOpen, setReceiptsHistoryOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [lastAddedProduct, setLastAddedProduct] = useState(null);
  const [btPrinter, setBtPrinter] = useState(getConnectedPrinterName());

  // Order Discount & Credit Customer State
  const [orderDiscountType, setOrderDiscountType] = useState('percent'); // 'percent' | 'fixed'
  const [orderDiscountValue, setOrderDiscountValue] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');

  // Save for Later (Hold Cart) State
  const [heldCarts, setHeldCarts] = useState([]);
  const [saveLaterModalOpen, setSaveLaterModalOpen] = useState(false);
  const [heldCartsModalOpen, setHeldCartsModalOpen] = useState(false);
  const [holdCustomerName, setHoldCustomerName] = useState('');
  const [holdCustomerPhone, setHoldCustomerPhone] = useState('');
  const [holdReason, setHoldReason] = useState('Waiting on Customer');
  const [holdNote, setHoldNote] = useState('');
  const [savingHold, setSavingHold] = useState(false);

  // Subscribe to live held/saved carts from Firestore (synced across all store devices)
  useEffect(() => {
    const q = query(collection(db, 'heldCarts'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, (snap) => {
      setHeldCarts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
  }, []);

  const handleSaveCartForLater = async (e) => {
    e.preventDefault();
    if (cartItems.length === 0) return;
    setSavingHold(true);
    try {
      const subtotal = cartItems.reduce((sum, i) => sum + (i.total || 0), 0);
      const totalQty = cartItems.reduce((sum, i) => sum + (i.quantity || 1), 0);

      await addDoc(collection(db, 'heldCarts'), {
        customerName: holdCustomerName.trim() || `Saved Order #${heldCarts.length + 1}`,
        customerPhone: holdCustomerPhone.trim(),
        reason: holdReason,
        note: holdNote.trim(),
        total: subtotal,
        itemCount: totalQty,
        savedBy: currentUser?.displayName || currentUser?.email || 'Cashier',
        items: cartItems.map(i => ({
          product: {
            id: i.product.id || i.product.barcode || '',
            barcode: i.product.barcode || i.product.id || '',
            name: i.product.name || '',
            category: i.product.category || '',
            subsidiary: i.product.subsidiary || 'JAM Beauty Store',
            includesMatchingCap: Boolean(i.product.includesMatchingCap),
            capQty: i.product.capQty ?? null,
            retailPrice: Number(i.product.retailPrice || 0),
            halfDozenPrice: Number(i.product.halfDozenPrice || 0),
            dozenPrice: Number(i.product.dozenPrice || 0),
            showroomQty: Number(i.product.showroomQty || 0),
            imageUrl: i.product.imageUrl || '',
          },
          pricingMode: i.pricingMode || 'retail',
          quantity: i.quantity || 1,
          unitPrice: i.unitPrice || 0,
          discountPct: i.discountPct || 0,
          total: i.total || 0,
        })),
        createdAt: serverTimestamp(),
      });

      setCartItems([]);
      setHoldCustomerName('');
      setHoldCustomerPhone('');
      setHoldReason('Waiting on Customer');
      setHoldNote('');
      setSaveLaterModalOpen(false);
      setMobileCartOpen(false);
    } catch (err) {
      alert('Failed to save order for later: ' + err.message);
    } finally {
      setSavingHold(false);
    }
  };

  const handleResumeHeldCart = async (held) => {
    if (cartItems.length > 0) {
      const ok = window.confirm('Your current cart has items. Replace current cart with this saved order?');
      if (!ok) return;
    }

    // Re-link with live product data where available so stock/prices are fresh
    const restoredItems = (held.items || []).map(it => {
      const liveProd = allProducts.find(p => p.id === it.product?.id || p.barcode === it.product?.barcode);
      return {
        ...it,
        product: liveProd || it.product,
      };
    });

    setCartItems(restoredItems);
    if (held.customerName && !held.customerName.startsWith('Saved Order #')) {
      setNewCustomerName(held.customerName);
    }
    if (held.customerPhone) {
      setNewCustomerPhone(held.customerPhone);
    }

    try {
      await deleteDoc(doc(db, 'heldCarts', held.id));
    } catch (err) {
      console.warn('Could not remove resumed held cart:', err);
    }

    setHeldCartsModalOpen(false);
    setMobileCartOpen(true);
  };

  const handleDeleteHeldCart = async (held) => {
    if (!window.confirm(`Delete saved order for "${held.customerName}"?`)) return;
    try {
      await deleteDoc(doc(db, 'heldCarts', held.id));
    } catch (err) {
      alert('Delete failed: ' + err.message);
    }
  };

  // Subscribe to live products from Firestore for instant local search
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'products'), (snap) => {
      const prods = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllProducts(prods);
    });
    return unsub;
  }, []);

  // Subscribe to live customers for customer linking & store credit
  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'customers'), (snap) => {
      const custs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setCustomersList(custs);
    });
    return unsub;
  }, []);

  // Live category counts matching the website categories
  const categoryCounts = React.useMemo(() => {
    const counts = { All: allProducts.length };
    allProducts.forEach(p => {
      const cat = getProductPrimaryCategory(p, categoryConfig);
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return counts;
  }, [allProducts, categoryConfig]);

  // Showroom in-stock count
  const inStockCount = React.useMemo(() => {
    return allProducts.filter(p => (Number(p.showroomQty) || 0) > 0).length;
  }, [allProducts]);

  // Dynamic subcategories for currently active category
  const availableSubCategories = React.useMemo(() => {
    if (selectedPosCategory === 'All') return [];
    const map = new Map();
    allProducts.forEach(p => {
      const primary = getProductPrimaryCategory(p, categoryConfig);
      if (primary === selectedPosCategory) {
        let sub = getProductSubCategory(p, primary, categoryConfig);
        if (sub && sub !== 'All') {
          map.set(sub, (map.get(sub) || 0) + 1);
        }
      }
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [allProducts, selectedPosCategory, categoryConfig]);

  // Unified real-time filtered catalog products
  const displayedCatalogProducts = React.useMemo(() => {
    return allProducts.filter(p => {
      // 1. Showroom stock filter
      if (inStockOnly && (Number(p.showroomQty) || 0) <= 0) {
        return false;
      }

      // 2. Primary category filter (matching website)
      if (selectedPosCategory !== 'All') {
        const primary = getProductPrimaryCategory(p, categoryConfig);
        if (primary !== selectedPosCategory) return false;

        // 3. Subcategory filter
        if (selectedSubCategory !== 'All') {
          let sub = getProductSubCategory(p, primary, categoryConfig);
          if (sub.toLowerCase() !== selectedSubCategory.toLowerCase()) return false;
        }
      }

      // 4. Instant live search filter
      if (posSearchQuery.trim()) {
        const q = posSearchQuery.toLowerCase();
        const matches = (p.name || '').toLowerCase().includes(q) ||
          (p.barcode || p.id || '').toString().toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [allProducts, selectedPosCategory, selectedSubCategory, inStockOnly, posSearchQuery]);

  const resetPosFilters = () => {
    setSelectedPosCategory('All');
    setSelectedSubCategory('All');
    setInStockOnly(false);
    setPosSearchQuery('');
    setSearchResults([]);
    setSearchError('');
  };

  const handleSearch = (rawQuery) => {
    if (!rawQuery) return;
    const q = rawQuery.trim().toLowerCase();
    setSearching(true);
    setSearchError('');

    // 1. Check exact barcode match first
    const exactBarcodeMatch = allProducts.find(p => {
      const b = (p.barcode || p.id || '').toString().trim().toLowerCase();
      return b === q;
    });

    if (exactBarcodeMatch) {
      addToCart(exactBarcodeMatch);
      setSearchResults([]);
      setSearching(false);
      return;
    }

    // 2. Fuzzy case-insensitive search across name, barcode, category
    const matches = allProducts.filter(p => {
      const name = (p.name || '').toLowerCase();
      const barcode = (p.barcode || p.id || '').toString().toLowerCase();
      const category = (p.category || '').toLowerCase();

      // Check if all search words match in name/barcode/category
      const queryWords = q.split(/\s+/).filter(Boolean);
      const allWordsMatch = queryWords.every(word =>
        name.includes(word) || barcode.includes(word) || category.includes(word)
      );

      return allWordsMatch || barcode.includes(q) || name.includes(q);
    });

    if (matches.length === 1) {
      addToCart(matches[0]);
      setSearchResults([]);
    } else if (matches.length > 1) {
      setSearchResults(matches);
    } else {
      setSearchResults([]);
      setSearchError(`No product found matching "${rawQuery}". Ensure barcode is added in Inventory.`);
    }

    setSearching(false);
  };

  // Physical USB / Bluetooth Barcode Scanner Gun Keystroke Interceptor for instant checkout
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e) => {
      const activeEl = document.activeElement;
      const isInput = activeEl?.tagName === 'INPUT' || activeEl?.tagName === 'TEXTAREA';
      const isSearchInput = activeEl?.placeholder?.includes('Search');

      const now = Date.now();
      const diff = now - lastKeyTime;
      lastKeyTime = now;

      if (e.key === 'Enter') {
        if (buffer.length >= 3 && diff < 85) {
          e.preventDefault();
          const clean = buffer.trim();
          handleSearch(clean);
          buffer = '';
        } else {
          buffer = '';
        }
        return;
      }

      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Only capture scanner bursts if outside text fields or inside search
        if (!isInput || isSearchInput) {
          if (diff > 90) {
            buffer = e.key;
          } else {
            buffer += e.key;
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [allProducts]);

  const addToCart = (product) => {
    setCartItems(prev => {
      const existing = prev.findIndex(i => (i.product.id === product.id || i.product.barcode === product.barcode) && i.pricingMode !== 'discount');
      if (existing >= 0) {
        const updated = [...prev];
        const newQty = updated[existing].quantity + 1;
        updated[existing] = {
          ...updated[existing],
          quantity: newQty,
          total: updated[existing].unitPrice * newQty,
        };
        return updated;
      }
      const unitPrice = getPriceForMode(product, 'retail');
      return [
        ...prev,
        { product, pricingMode: 'retail', quantity: 1, unitPrice, total: unitPrice, discountPct: 0 }
      ];
    });

    // Visual indicator of added product
    setLastAddedProduct(product.name);
    setTimeout(() => setLastAddedProduct(null), 2000);
    setSearchResults([]);
  };

  const updateItem = (index, item) => setCartItems(prev => {
    const u = [...prev];
    u[index] = item;
    return u;
  });

  const removeItem = (index) => setCartItems(prev => prev.filter((_, i) => i !== index));

  const subtotal = cartItems.reduce((s, i) => s + i.total, 0);

  const discountVal = parseFloat(orderDiscountValue) || 0;
  const orderDiscountAmount = orderDiscountType === 'percent'
    ? (subtotal * discountVal) / 100
    : Math.min(subtotal, discountVal);
  const finalTotal = Math.max(0, subtotal - orderDiscountAmount);

  const tenderAmount = parseFloat(amountPaid) || 0;
  const isStoreCredit = paymentMethod === 'Store Credit';
  const isPartialPayment = !isStoreCredit && amountPaid !== '' && tenderAmount > 0 && tenderAmount < finalTotal;
  const remainingDue = isStoreCredit ? finalTotal : (isPartialPayment ? finalTotal - tenderAmount : 0);
  const change = (!isStoreCredit && tenderAmount >= finalTotal) ? tenderAmount - finalTotal : 0;

  const handleCheckout = async () => {
    if (!cartItems.length) return;

    const selectedCust = customersList.find(c => c.id === selectedCustomerId);

    // If remaining balance exists (partial payment or store credit), require customer identification
    if (remainingDue > 0) {
      if (!selectedCust && !newCustomerName.trim()) {
        alert(
          `A balance of $${remainingDue.toFixed(2)} remains due on store credit.\n\nPlease select an existing Customer or enter the Customer Name & Phone below so this credit is added to their account.`
        );
        return;
      }
    }

    setProcessing(true);
    try {
      let custId = selectedCust?.id || null;
      let custName = selectedCust?.name || '';
      let custPhone = selectedCust?.phone || '';

      // Auto-create new customer if name or phone was typed in checkout
      if (!custId && (newCustomerName.trim() || newCustomerPhone.trim())) {
        try {
          const newCustDoc = await addDoc(collection(db, 'customers'), {
            name: newCustomerName.trim() || 'Store Customer',
            phone: newCustomerPhone.trim(),
            customerType: 'Regular Retail',
            balanceOwed: remainingDue,
            creditLimit: 0,
            totalSpent: finalTotal,
            source: 'pos_checkout',
            createdAt: serverTimestamp(),
            lastPurchaseDate: serverTimestamp(),
          });
          custId = newCustDoc.id;
        } catch (custCreateErr) {
          console.warn('Customer auto-create permission warning:', custCreateErr);
        }
        custName = newCustomerName.trim() || 'Store Customer';
        custPhone = newCustomerPhone.trim();
      }

      const saleData = {
        items: cartItems.map(i => ({
          productId: i.product.id || i.product.barcode,
          name: i.product.name,
          barcode: i.product.barcode || i.product.id || '',
          subsidiary: i.product.subsidiary || 'JAM Beauty Store',
          pricingMode: i.pricingMode,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          discountPct: i.discountPct || 0,
          total: i.total,
        })),
        subsidiaries: Array.from(new Set(cartItems.map(i => i.product.subsidiary || 'JAM Beauty Store'))),
        subtotal,
        orderDiscount: orderDiscountAmount,
        orderDiscountType,
        orderDiscountValue: discountVal,
        discount: orderDiscountAmount,
        total: finalTotal,
        paymentMethod,
        amountPaid: isStoreCredit ? 0 : (isPartialPayment ? tenderAmount : (tenderAmount || finalTotal)),
        balanceOwed: remainingDue,
        change: isStoreCredit ? 0 : change,
        exchangeRate,
        cashierId: currentUser?.uid || 'staff',
        cashierName: currentUser?.displayName || currentUser?.email || 'Cashier',
        customerId: custId,
        customerName: custName || 'Walk-in Customer',
        customerPhone: custPhone,
        isStoreCredit,
        isPartialCredit: isPartialPayment,
        timestamp: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, 'sales'), saleData);

      // Decrement showroom quantity in inventory (and matching cap count for Packaging Pro sets)
      for (const item of cartItems) {
        try {
          const pId = item.product.id || item.product.barcode;
          if (pId) {
            const updates = { showroomQty: increment(-item.quantity) };
            if (item.product.subsidiary === 'JAM Packaging Pro' && item.product.includesMatchingCap && item.product.capQty != null) {
              updates.capQty = increment(-item.quantity);
            }
            await updateDoc(doc(db, 'products', pId), updates);
          }
        } catch (err) {
          console.warn('Could not decrement product qty:', err);
        }
      }

      // Update customer balance & credit ledger if customer selected or created
      if (custId) {
        try {
          if (selectedCust) {
            if (remainingDue > 0) {
              await updateDoc(doc(db, 'customers', custId), {
                balanceOwed: increment(remainingDue),
                totalSpent: increment(finalTotal),
                lastPurchaseDate: serverTimestamp(),
              });
              await addDoc(collection(db, 'customerTransactions'), {
                customerId: custId,
                customerName: custName,
                type: isPartialPayment ? 'partial_credit_sale' : 'credit_sale',
                amount: remainingDue,
                paidToday: isPartialPayment ? tenderAmount : 0,
                totalSale: finalTotal,
                saleId: docRef.id,
                note: isPartialPayment
                  ? `Partial tender: $${tenderAmount.toFixed(2)} paid, $${remainingDue.toFixed(2)} store credit`
                  : `Store credit invoice #${docRef.id.slice(-6).toUpperCase()}`,
                timestamp: serverTimestamp(),
              });
            } else {
              await updateDoc(doc(db, 'customers', custId), {
                totalSpent: increment(finalTotal),
                lastPurchaseDate: serverTimestamp(),
              });
            }
          } else {
            // Newly created customer
            if (remainingDue > 0) {
              await addDoc(collection(db, 'customerTransactions'), {
                customerId: custId,
                customerName: custName,
                type: isPartialPayment ? 'partial_credit_sale' : 'credit_sale',
                amount: remainingDue,
                paidToday: isPartialPayment ? tenderAmount : 0,
                totalSale: finalTotal,
                saleId: docRef.id,
                note: `Initial credit balance: $${remainingDue.toFixed(2)} due`,
                timestamp: serverTimestamp(),
              });
            }
          }
        } catch (custErr) {
          console.warn('Customer account update warning:', custErr);
        }
      }

      setCompletedSale({ ...saleData, id: docRef.id });
      setCartItems([]);
      setSelectedCustomerId('');
      setCustomerSearchQuery('');
      setNewCustomerName('');
      setNewCustomerPhone('');
      setOrderDiscountValue('');
      setCheckoutModal(false);
      setReceiptOpen(true);
      setAmountPaid('');
    } catch (e) {
      alert('Checkout failed: ' + e.message);
    } finally {
      setProcessing(false);
    }
  };

  const cartTotalQty = cartItems.reduce((sum, item) => sum + (item.quantity || 1), 0);
  const cartSubtotal = cartItems.reduce((sum, item) => sum + (item.total || 0), 0);
  const cartQtyMap = React.useMemo(() => {
    const map = {};
    cartItems.forEach(it => {
      const k = it.product.id || it.product.barcode;
      if (k) map[k] = (map[k] || 0) + (it.quantity || 1);
    });
    return map;
  }, [cartItems]);

  return (
    <div className="h-full flex flex-col md:flex-row gap-0 relative">
      {/* Left: Search & Catalog panel (full screen on mobile!) */}
      <div className="flex-1 md:w-1/2 md:border-r border-stone-200 p-3 sm:p-4 pb-24 md:pb-4 flex flex-col gap-3 overflow-y-auto">
        <BarcodeScanner
          onSearch={handleSearch}
          searchQuery={posSearchQuery}
          onSearchQueryChange={setPosSearchQuery}
        />

        {lastAddedProduct && (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2 rounded-xl text-xs font-semibold">
            <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span className="truncate">Added: <strong>{lastAddedProduct}</strong></span>
          </div>
        )}

        {searching && <p className="text-stone-500 text-sm">Searching...</p>}
        {searchError && (
          <p className="text-red-700 text-sm flex items-center gap-1.5 bg-red-50 border border-red-200 px-3 py-2 rounded-xl">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{searchError}</span>
          </p>
        )}

        {/* Store Catalog with Website-aligned Categories & Subcategories */}
        <div className="flex-1 flex flex-col min-h-0 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
                Catalog ({displayedCatalogProducts.length})
              </span>
              {(selectedPosCategory !== 'All' || selectedSubCategory !== 'All' || inStockOnly || posSearchQuery) && (
                <button
                  type="button"
                  onClick={resetPosFilters}
                  className="text-xs text-[#9a4536] hover:underline font-bold flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Mobile quick tools: Saved, Receipts & Printer */}
            <div className="flex md:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={() => setHeldCartsModalOpen(true)}
                className={`flex items-center gap-1 px-2.5 py-1 border rounded-lg text-xs font-bold transition-colors ${
                  heldCarts.length > 0
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-white hover:bg-stone-100 border-stone-200 text-stone-700'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 text-amber-600" />
                <span>Saved ({heldCarts.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setReceiptsHistoryOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold text-stone-700"
              >
                <Receipt className="w-3.5 h-3.5 text-[#9a4536]" />
                <span>Receipts</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const conn = await connectBluetoothPrinter();
                    setBtPrinter(conn.name);
                  } catch (e) {
                    alert(e.message);
                  }
                }}
                className="flex items-center gap-1 px-2 py-1 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold text-stone-700"
                title="Connect Bluetooth Printer"
              >
                <Bluetooth className={`w-3.5 h-3.5 ${btPrinter ? 'text-emerald-600' : 'text-[#9a4536]'}`} />
              </button>
            </div>
          </div>

          {/* Primary Category Filter Tabs */}
          <div className="flex-shrink-0 flex items-center gap-1.5 overflow-x-auto py-1 no-scrollbar">
            {CATEGORIES.map(cat => {
              const count = categoryCounts[cat.id] || 0;
              const isSelected = selectedPosCategory === cat.id;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedPosCategory(cat.id);
                    setSelectedSubCategory('All');
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0 ${
                    isSelected
                      ? 'bg-[#efaa9b] text-[#45150b] font-bold shadow-md shadow-[#efaa9b]/20 scale-102'
                      : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isSelected ? 'bg-[#45150b]/20 text-[#45150b]' : 'bg-slate-700 text-slate-400'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}

            {/* Quick In-Stock Filter Toggle */}
            <button
              type="button"
              onClick={() => setInStockOnly(v => !v)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 flex-shrink-0 border ${
                inStockOnly
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white border-slate-700/60'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${inStockOnly ? 'bg-white' : 'bg-emerald-400'}`} />
              <span>In Stock Only</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                inStockOnly ? 'bg-emerald-700 text-white' : 'bg-slate-700 text-slate-400'
              }`}>
                {inStockCount}
              </span>
            </button>
          </div>

          {/* Subcategory Pills Bar */}
          {selectedPosCategory !== 'All' && availableSubCategories.length > 0 && (
            <div className="flex-shrink-0 flex items-center gap-1.5 overflow-x-auto py-1.5 px-2 no-scrollbar bg-stone-100 rounded-xl border border-stone-200">
              <span className="text-[10px] uppercase font-bold text-slate-500 mr-1 flex-shrink-0">
                Type:
              </span>
              <button
                type="button"
                onClick={() => setSelectedSubCategory('All')}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex-shrink-0 ${
                  selectedSubCategory === 'All'
                    ? 'bg-slate-200 text-slate-900 font-bold shadow-xs'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                All Types ({categoryCounts[selectedPosCategory] || 0})
              </button>
              {availableSubCategories.map(sub => (
                <button
                  key={sub.name}
                  type="button"
                  onClick={() => setSelectedSubCategory(sub.name)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-all flex items-center gap-1 flex-shrink-0 ${
                    selectedSubCategory.toLowerCase() === sub.name.toLowerCase()
                      ? 'bg-slate-200 text-slate-900 font-bold shadow-xs'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{sub.name}</span>
                  <span className={`text-[10px] px-1 rounded-full ${
                    selectedSubCategory.toLowerCase() === sub.name.toLowerCase()
                      ? 'bg-slate-300 text-slate-900'
                      : 'bg-slate-700/60 text-slate-500'
                  }`}>
                    {sub.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Products Grid */}
          {displayedCatalogProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 py-12 space-y-3 bg-slate-900/30 rounded-2xl border border-slate-800/60">
              <PackageOpen className="w-10 h-10 opacity-40 text-slate-400" />
              <div className="text-center">
                <p className="text-sm font-semibold text-slate-300">No products found</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  No items match category "{selectedSubCategory !== 'All' ? selectedSubCategory : selectedPosCategory}"
                  {posSearchQuery ? ` and search "${posSearchQuery}"` : ''}.
                </p>
              </div>
              <button
                type="button"
                onClick={resetPosFilters}
                className="px-4 py-2 bg-[#efaa9b] text-[#45150b] rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto md:max-h-[calc(100vh-300px)] pr-0.5">
              {displayedCatalogProducts.map(p => {
                const inStock = (Number(p.showroomQty) || 0) > 0;
                const qtyInCart = cartQtyMap[p.id || p.barcode] || 0;

                return (
                  <button
                    key={p.id || p.barcode}
                    onClick={() => addToCart(p)}
                    className={`text-left bg-white hover:bg-stone-50 border rounded-xl p-2.5 transition-all flex items-center gap-2.5 group cursor-pointer shadow-2xs active:scale-[0.99] relative ${
                      qtyInCart > 0
                        ? 'border-[#df9487] ring-1 ring-[#efaa9b]/50 bg-[#fffaf8]'
                        : 'border-stone-200 hover:border-[#df9487]'
                    }`}
                  >
                    {qtyInCart > 0 && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold shadow-xs">
                        {qtyInCart} in cart
                      </span>
                    )}
                    {/* Thumbnail photo */}
                    {p.imageUrl ? (
                      <div className="w-14 h-14 rounded-xl overflow-hidden border border-stone-200 bg-white p-0.5 flex-shrink-0 shadow-2xs">
                        <img src={p.imageUrl} alt={p.name} className="w-full h-full object-contain rounded-lg group-hover:scale-105 transition-transform" />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-xl border border-stone-200 bg-stone-100 flex items-center justify-center flex-shrink-0 text-[#9a4536] font-extrabold text-base">
                        {(p.name || 'P')[0].toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-stone-900 text-sm leading-snug line-clamp-2 group-hover:text-[#9a4536] transition-colors">
                        {p.name}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1 text-xs text-stone-500">
                        <span className="bg-stone-100 text-stone-700 px-1.5 py-0.5 rounded font-semibold truncate max-w-[120px]">
                          {p.category || 'Beauty'}
                        </span>
                        {p.barcode && (
                          <span className="font-mono text-stone-500 truncate">{p.barcode}</span>
                        )}
                      </div>

                      <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t border-stone-200/80">
                        <span className="text-[#9a4536] font-extrabold text-sm">
                          {format(p.retailPrice)}
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-md font-bold ${
                          inStock
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-stone-100 text-stone-500 border border-stone-200'
                        }`}>
                          {inStock ? `${p.showroomQty} left` : 'Out'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right: Desktop Cart panel (side-by-side on tablet/PC) */}
      <div className="hidden md:flex md:w-1/2 p-4 flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-bold text-stone-600 uppercase tracking-wide flex items-center gap-1.5 whitespace-nowrap">
            <ShoppingBag className="w-4 h-4 text-[#9a4536]" /> Cart ({cartTotalQty})
          </h2>
          <div className="flex items-center gap-1.5 flex-wrap">
            {cartItems.length > 0 && (
              <button
                type="button"
                onClick={() => setSaveLaterModalOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg text-xs font-bold text-amber-900 whitespace-nowrap transition-colors"
              >
                <Bookmark className="w-3.5 h-3.5 text-amber-700" />
                <span>Save for Later</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setHeldCartsModalOpen(true)}
              className={`flex items-center gap-1 px-2.5 py-1.5 border rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                heldCarts.length > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white hover:bg-stone-100 border-stone-200 text-stone-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>Saved ({heldCarts.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setReceiptsHistoryOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold text-stone-700 whitespace-nowrap transition-colors"
            >
              <Receipt className="w-3.5 h-3.5 text-[#9a4536]" />
              <span>Receipts</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  const conn = await connectBluetoothPrinter();
                  setBtPrinter(conn.name);
                } catch (e) {
                  alert(e.message);
                }
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg text-xs font-semibold text-stone-700 whitespace-nowrap transition-colors"
            >
              <Bluetooth className={`w-3.5 h-3.5 ${btPrinter ? 'text-emerald-600' : 'text-[#9a4536]'}`} />
              <span>{btPrinter ? btPrinter : 'Printer'}</span>
            </button>
          </div>
        </div>
        <Cart
          items={cartItems}
          onUpdate={updateItem}
          onRemove={removeItem}
          onCheckout={() => setCheckoutModal(true)}
        />
      </div>

      {/* Mobile Sticky Floating Cart Bar (keeps catalog 100% open while picking items!) */}
      {cartItems.length > 0 && (
        <div className="md:hidden fixed bottom-[64px] inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full flex items-center justify-between gap-3 px-4 py-3.5 bg-[#45150b] hover:bg-[#340f07] text-white rounded-2xl shadow-2xl border border-[#efaa9b]/30 active:scale-[0.98] transition-all"
          >
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-[#efaa9b] text-[#45150b] font-extrabold text-sm flex items-center justify-center shadow-sm">
                {cartTotalQty}
              </span>
              <div className="text-left">
                <span className="text-[11px] text-[#efaa9b] font-semibold block leading-tight">
                  {cartTotalQty} {cartTotalQty === 1 ? 'item' : 'items'} selected
                </span>
                <span className="text-base font-extrabold text-white keep-white-text leading-tight">
                  {format(cartSubtotal)}
                </span>
              </div>
            </div>
            <span className="px-3.5 py-2 bg-rose-600 text-white keep-white-text rounded-xl text-xs font-bold shadow-sm">
              Checkout →
            </span>
          </button>
        </div>
      )}

      {/* Mobile Full Cart Review Window (opens when cashier taps the Cart/Checkout bar) */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex flex-col justify-end">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setMobileCartOpen(false)} />
          <div className="relative z-10 bg-white rounded-t-3xl border-t border-stone-200 max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-stone-200 bg-stone-50 flex-shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <ShoppingBag className="w-5 h-5 text-[#9a4536] flex-shrink-0" />
                <h3 className="text-base font-bold text-stone-900 truncate">
                  Cart ({cartTotalQty})
                </h3>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {cartItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSaveLaterModalOpen(true)}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 border border-amber-300 rounded-xl text-xs font-bold text-amber-900"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-amber-700" />
                    <span>Save Later</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileCartOpen(false)}
                  className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-700 hover:bg-stone-100"
                >
                  + Add More
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <Cart
                items={cartItems}
                onUpdate={updateItem}
                onRemove={removeItem}
                onCheckout={() => {
                  setMobileCartOpen(false);
                  setCheckoutModal(true);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Checkout modal */}
      {checkoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setCheckoutModal(false)} />
          <div className="relative bg-slate-800 border border-slate-700 rounded-2xl w-full max-w-md max-h-[90vh] max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden my-auto z-10">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700 flex-shrink-0 bg-slate-800/95">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-semibold text-white">Complete Sale</h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5 overscroll-contain">
              {/* Customer Linking */}
              <div>
                <label className="text-xs text-slate-400 mb-1 flex items-center justify-between">
                  <span>Customer / VIP Account</span>
                  <span className="text-[10px] text-slate-500">Optional for Full Cash, Required for Credit</span>
                </label>
                <select
                  value={selectedCustomerId}
                  onChange={e => {
                    setSelectedCustomerId(e.target.value);
                    if (!e.target.value && paymentMethod === 'Store Credit') {
                      setPaymentMethod('Cash');
                    }
                  }}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-2 text-white text-xs focus:outline-none focus:border-rose-400"
                >
                  <option value="">Walk-in Customer (Retail / Direct)</option>
                  {customersList.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''} - {c.customerType || 'VIP'} {c.balanceOwed > 0 ? `[Owes: $${c.balanceOwed.toFixed(2)}]` : ''}
                    </option>
                  ))}
                </select>

                {/* If Walk-in customer, give cashier instant opportunity to capture customer phone for WhatsApp */}
                {!selectedCustomerId && (
                  <div className="mt-2 p-2.5 bg-slate-900/60 border border-slate-700/60 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-rose-300 flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-rose-400" />
                        Customer WhatsApp / Phone (Optional):
                      </span>
                      <span className="text-[10px] text-slate-400">Enrolls into CRM</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newCustomerName}
                        onChange={e => setNewCustomerName(e.target.value)}
                        placeholder="Customer Name"
                        className="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-rose-400"
                      />
                      <input
                        type="tel"
                        value={newCustomerPhone}
                        onChange={e => setNewCustomerPhone(e.target.value)}
                        placeholder="Phone Number"
                        className="w-full bg-slate-800 border border-slate-600 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-rose-400"
                      />
                    </div>
                  </div>
                )}

                {selectedCustomerId && (() => {
                  const cust = customersList.find(c => c.id === selectedCustomerId);
                  if (!cust) return null;
                  const bal = cust.balanceOwed || 0;
                  const limit = cust.creditLimit || 0;
                  return (
                    <div className="mt-1.5 p-2 rounded-lg bg-slate-900/60 border border-slate-700/60 text-[11px] flex justify-between items-center">
                      <div>
                        <span className="text-slate-300 font-semibold">{cust.name}</span>
                        <span className="text-slate-500 ml-1.5">{cust.phone || 'No phone'}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400">Balance: </span>
                        <span className={bal > limit && limit > 0 ? 'text-red-400 font-bold' : 'text-amber-300 font-medium'}>
                          ${bal.toFixed(2)}
                        </span>
                        {limit > 0 && <span className="text-slate-500 text-[10px]"> / ${limit}</span>}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Order Discount (Amount or Percentage) */}
              <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-700/70 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Order Discount</span>
                  <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setOrderDiscountType('percent')}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${
                        orderDiscountType === 'percent'
                          ? 'bg-[#efaa9b] text-[#45150b]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => setOrderDiscountType('fixed')}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${
                        orderDiscountType === 'fixed'
                          ? 'bg-[#efaa9b] text-[#45150b]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      $
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step={orderDiscountType === 'percent' ? '1' : '0.5'}
                    value={orderDiscountValue}
                    onChange={e => setOrderDiscountValue(e.target.value)}
                    placeholder={orderDiscountType === 'percent' ? 'Discount %' : 'Discount $'}
                    className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-[#efaa9b]"
                  />
                  {orderDiscountAmount > 0 && (
                    <span className="text-xs font-bold text-rose-300 flex-shrink-0">
                      -${orderDiscountAmount.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Payment Method</label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {['Cash', 'MoMo', 'Card', 'Transfer', 'Store Credit'].map(m => {
                    const isCredit = m === 'Store Credit';
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(m);
                          if (m === 'Store Credit') setAmountPaid('');
                        }}
                        className={`py-2 px-1 rounded-lg text-xs font-semibold transition-colors text-center ${
                          paymentMethod === m
                            ? isCredit ? 'bg-amber-500 text-slate-950 shadow-md font-bold' : 'bg-rose-500 text-white shadow-md'
                            : 'bg-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Amount Tendered (when not full Store Credit) */}
              {!isStoreCredit && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs text-slate-400">Amount Tendered (USD)</label>
                    <span className="text-[11px] text-slate-500">Total: ${finalTotal.toFixed(2)}</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    value={amountPaid}
                    onChange={e => setAmountPaid(e.target.value)}
                    placeholder={finalTotal.toFixed(2)}
                    className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
                  />
                </div>
              )}

              {/* Partial Tender / Store Credit Notice & Customer Inputs */}
              {remainingDue > 0 && (
                <div className="p-3 bg-amber-950/40 border-2 border-amber-500/50 rounded-xl text-xs space-y-2.5 animate-fade-in">
                  <div className="flex items-start gap-2 text-amber-300">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-400" />
                    <div>
                      <p className="font-bold text-sm">
                        {isStoreCredit ? 'Full Store Credit Invoice' : 'Partial Payment — Credit Balance Due'}
                      </p>
                      <p className="text-[11px] text-amber-200/90 mt-0.5 leading-relaxed">
                        {isStoreCredit
                          ? `This entire sale ($${finalTotal.toFixed(2)}) will be charged as Store Credit.`
                          : `Tendered $${tenderAmount.toFixed(2)} out of $${finalTotal.toFixed(2)}. The remaining $${remainingDue.toFixed(2)} will be added to customer credit.`}
                      </p>
                    </div>
                  </div>

                  {/* If no customer selected from dropdown, prompt for name and phone on the spot */}
                  {!selectedCustomerId ? (
                    <div className="space-y-2 pt-1 border-t border-amber-800/40">
                      <p className="text-[11px] font-semibold text-amber-200">
                        Enter Customer Details for Customers & VIP Accounts:
                      </p>
                      <input
                        type="text"
                        value={newCustomerName}
                        onChange={e => setNewCustomerName(e.target.value)}
                        placeholder="Customer / VIP Name *"
                        className="w-full bg-slate-800 border border-amber-600/60 rounded-lg px-3 py-1.5 text-white text-xs focus:outline-none focus:border-amber-400"
                      />
                      <input
                        type="text"
                        value={newCustomerPhone}
                        onChange={e => setNewCustomerPhone(e.target.value)}
                        placeholder="Customer Phone"
                        className="w-full bg-slate-800 border border-amber-600/60 rounded-lg px-3 py-1.5 text-white text-xs focus:outline-none focus:border-amber-400"
                      />
                      <p className="text-[10px] text-amber-300/80">
                        ✓ Will automatically create/update an account in <strong>Customers & VIP Accounts</strong> with a balance due of ${remainingDue.toFixed(2)}.
                      </p>
                    </div>
                  ) : (
                    <div className="p-2 bg-slate-900/60 rounded-lg border border-amber-500/30 text-[11px] text-amber-200">
                      Charging <strong>${remainingDue.toFixed(2)}</strong> balance to existing account: <strong>{customersList.find(c => c.id === selectedCustomerId)?.name}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* Change Due (when overpaid) */}
              {change > 0 && (
                <div className="flex justify-between text-sm py-1">
                  <span className="text-slate-400">Change Due:</span>
                  <span className="text-green-400 font-bold">${change.toFixed(2)}</span>
                </div>
              )}

              {/* Order Totals Summary */}
              <div className="space-y-1 border-t border-slate-700 pt-2.5 text-xs">
                {orderDiscountAmount > 0 && (
                  <div className="flex justify-between text-slate-400">
                    <span>Subtotal:</span>
                    <span>${subtotal.toFixed(2)}</span>
                  </div>
                )}
                {orderDiscountAmount > 0 && (
                  <div className="flex justify-between text-rose-300 font-semibold">
                    <span>Order Discount ({orderDiscountType === 'percent' ? `${orderDiscountValue}%` : `$${orderDiscountValue}`}):</span>
                    <span>-${orderDiscountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center font-bold text-white text-sm pt-0.5">
                  <span>Total Due:</span>
                  <span className="text-lg text-rose-300">{format(finalTotal)}</span>
                </div>
                {remainingDue > 0 && !isStoreCredit && (
                  <div className="flex justify-between text-amber-300 font-semibold pt-1 border-t border-slate-700/60">
                    <span>Store Credit Balance:</span>
                    <span>${remainingDue.toFixed(2)}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Fixed Bottom Action Buttons */}
            <div className="p-3.5 sm:p-4 border-t border-slate-700 flex-shrink-0 bg-slate-800/95 flex gap-2">
              <button
                type="button"
                onClick={() => setCheckoutModal(false)}
                className="flex-1 py-2.5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl text-sm font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCheckout}
                disabled={processing}
                className="flex-[2] py-2.5 bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-rose-500/20 flex items-center justify-center gap-2"
              >
                {processing ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <span>Confirm Sale ({format(finalTotal)})</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Order for Later Modal */}
      {saveLaterModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setSaveLaterModalOpen(false)} />
          <div className="relative z-10 bg-white border border-stone-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 bg-stone-50">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-bold text-stone-900">Save Order for Later</h3>
              </div>
              <button type="button" onClick={() => setSaveLaterModalOpen(false)} className="p-1 text-stone-500 hover:text-stone-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCartForLater} className="p-4 space-y-3">
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-2.5 flex items-center justify-between text-xs font-bold">
                <span className="text-stone-600">{cartTotalQty} {cartTotalQty === 1 ? 'item' : 'items'}</span>
                <span className="text-stone-900">{format(cartSubtotal)}</span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Reason</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {['Waiting on Customer', 'Pending Delivery', 'Other'].map(r => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setHoldReason(r)}
                      className={`px-2 py-2 rounded-xl text-[11px] font-bold border transition-all text-center ${
                        holdReason === r
                          ? 'bg-[#efaa9b] text-[#45150b] border-[#df9487]'
                          : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={holdCustomerName}
                    onChange={e => setHoldCustomerName(e.target.value)}
                    placeholder="Customer Name"
                    className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">Phone</label>
                  <input
                    type="tel"
                    value={holdCustomerPhone}
                    onChange={e => setHoldCustomerPhone(e.target.value)}
                    placeholder="Phone Number"
                    className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">Note (Optional)</label>
                <input
                  type="text"
                  value={holdNote}
                  onChange={e => setHoldNote(e.target.value)}
                  placeholder="Delivery location or payment note"
                  className="w-full rounded-xl px-3 py-2 text-sm border border-stone-300"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setSaveLaterModalOpen(false)} className="flex-1 py-2.5 bg-stone-200 text-stone-800 rounded-xl text-xs font-bold">
                  Cancel
                </button>
                <button type="submit" disabled={savingHold} className="flex-[2] py-2.5 bg-[#45150b] text-white keep-white-text rounded-xl text-xs font-bold">
                  {savingHold ? 'Saving...' : 'Save Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Saved / Held Orders List Modal */}
      {heldCartsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setHeldCartsModalOpen(false)} />
          <div className="relative z-10 bg-white border border-stone-200 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200 bg-stone-50 flex-shrink-0">
              <div className="flex items-center gap-2">
                <Bookmark className="w-4 h-4 text-amber-700" />
                <h3 className="text-sm font-bold text-stone-900">Saved Orders ({heldCarts.length})</h3>
              </div>
              <button type="button" onClick={() => setHeldCartsModalOpen(false)} className="p-1 text-stone-500 hover:text-stone-900">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {heldCarts.length === 0 ? (
                <div className="py-10 text-center text-stone-500 text-sm">
                  No saved orders right now.
                </div>
              ) : (
                heldCarts.map(held => {
                  const savedDate = held.createdAt?.toDate ? held.createdAt.toDate() : null;
                  const isDelivery = held.reason === 'Pending Delivery';

                  return (
                    <div key={held.id} className="bg-stone-50 border border-stone-200 rounded-2xl p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-bold text-stone-900 text-sm truncate">{held.customerName}</h4>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mt-0.5">
                            {held.customerPhone && <span>{held.customerPhone}</span>}
                            {savedDate && (
                              <span>{savedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            )}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border flex items-center gap-1 flex-shrink-0 ${
                          isDelivery
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {isDelivery && <Truck className="w-3 h-3" />}
                          <span>{held.reason || 'Saved'}</span>
                        </span>
                      </div>

                      {/* Item preview */}
                      <div className="text-xs text-stone-700 bg-white border border-stone-200 rounded-xl p-2 space-y-1">
                        {(held.items || []).slice(0, 4).map((it, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2">
                            <span className="truncate">{it.quantity}× {it.product?.name}</span>
                            <span className="font-semibold text-stone-900 flex-shrink-0">{format(it.total || 0)}</span>
                          </div>
                        ))}
                        {(held.items || []).length > 4 && (
                          <p className="text-[11px] text-stone-500 font-semibold">+ {held.items.length - 4} more items</p>
                        )}
                      </div>

                      {held.note && (
                        <p className="text-xs text-stone-600 italic">Note: {held.note}</p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-sm font-extrabold text-stone-900">
                          Total: {format(held.total || 0)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteHeldCart(held)}
                            className="p-2 bg-white hover:bg-red-50 border border-stone-200 hover:border-red-200 text-stone-500 hover:text-red-600 rounded-xl"
                            title="Delete saved order"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResumeHeldCart(held)}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#45150b] hover:bg-[#340f07] text-white keep-white-text rounded-xl text-xs font-bold shadow-2xs"
                          >
                            <Play className="w-3.5 h-3.5 text-[#efaa9b]" />
                            <span>Resume Order</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      <ReceiptModal isOpen={receiptOpen} onClose={() => setReceiptOpen(false)} sale={completedSale} />
      <ReceiptsHistoryModal isOpen={receiptsHistoryOpen} onClose={() => setReceiptsHistoryOpen(false)} />
    </div>
  );
}
