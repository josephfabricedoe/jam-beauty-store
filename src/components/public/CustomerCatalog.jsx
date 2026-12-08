import React, { useState, useEffect, useRef } from 'react';
import {
  collection,
  addDoc,
  serverTimestamp,
  getDocs,
  getDocsFromCache,
  query,
  orderBy,
  limit,
  startAfter,
  documentId,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useApp } from '../../contexts/AppContext';
import {
  Search, ShoppingBag, MessageCircle, MapPin, Phone,
  Sparkles, Check, ChevronRight, X, ArrowUpRight, ShieldCheck,
  Truck, Plus, Minus, Trash2, ArrowRight, CheckCircle2,
  SlidersHorizontal, ArrowUpDown, RotateCcw, Filter,
  ZoomIn, Maximize2
} from 'lucide-react';

export const CATEGORIES = [
  { id: 'All', label: 'All' },
  { id: 'Bestsellers', label: '🔥 Bestsellers' },
  { id: 'Perfume', label: 'Perfume' },
  { id: 'Skincare', label: 'Skincare' },
  { id: 'Body Lotion', label: 'Body Lotion' },
  { id: 'Body Care', label: 'Body Care' },
  { id: 'Hair', label: 'Hair' },
  { id: 'Wholesale Sets', label: 'Wholesale Sets' },
  { id: 'Other Products', label: 'Other Products' },
];

export function getProductPrimaryCategory(product, customConfig = null) {
  const pId = product.id || product.barcode;
  // 1. Direct product override from Settings
  if (customConfig?.productOverrides?.[pId]?.category) {
    return customConfig.productOverrides[pId].category;
  }
  // 2. Direct product field set on doc
  if (product.primaryCategory) {
    return product.primaryCategory;
  }
  // 3. Raw category mapping from Settings
  const rawCat = (product.category || product.type || '').trim();
  if (customConfig?.rawTypeMappings?.[rawCat]?.category) {
    return customConfig.rawTypeMappings[rawCat].category;
  }

  const cat = rawCat.toLowerCase();
  // Default recognition: amazon, genie lasgidi, story of love, air freshner are grouped under Perfume
  if (
    cat.includes('perfume') || 
    cat.includes('fragrance') || 
    cat.includes('cologne') || 
    cat.includes('body spray') || 
    cat.includes('roll-on') || 
    cat.includes('mist') ||
    cat.includes('amazon') ||
    cat.includes('genie') ||
    cat.includes('lasgidi') ||
    cat.includes('story of love') ||
    cat.includes('air freshner') ||
    cat.includes('air freshener')
  ) {
    return 'Perfume';
  }
  if (cat.includes('serum') || cat.includes('face') || cat.includes('sunscreen') || cat.includes('toner') || cat.includes('treatment')) return 'Skincare';
  if (cat.includes('body lotion') || (cat.includes('lotion') && !cat.includes('oil'))) return 'Body Lotion';
  if (cat.includes('body oil') || cat.includes('oil') || cat.includes('body wash') || cat.includes('soap') || cat.includes('scrub')) return 'Body Care';
  if (cat.includes('hair')) return 'Hair';
  if (cat.includes('package set') || cat.includes('maria bel') || cat.includes('set') || cat.includes('wholesale')) return 'Wholesale Sets';
  return 'Other Products';
}

export function getProductSubCategory(product, primaryCategory = null, customConfig = null) {
  const pId = product.id || product.barcode;
  // 1. Direct product override from Settings
  if (customConfig?.productOverrides?.[pId]?.subTab) {
    return customConfig.productOverrides[pId].subTab;
  }
  // 2. Direct product subCategory property on doc
  if (product.subCategory && product.subCategory !== 'All') {
    return product.subCategory;
  }
  // 3. Raw category mapping from Settings
  const rawCat = (product.category || product.type || '').trim();
  if (customConfig?.rawTypeMappings?.[rawCat]?.subTab) {
    return customConfig.rawTypeMappings[rawCat].subTab;
  }

  const primaryCat = primaryCategory || getProductPrimaryCategory(product, customConfig);
  const cat = rawCat.toLowerCase();
  const name = (product.name || '').toLowerCase();

  // If Perfume
  if (primaryCat === 'Perfume') {
    if (cat.includes('amazon') || name.includes('amazon')) return 'Amazon';
    if (cat.includes('genie') || cat.includes('lasgidi') || name.includes('genie lasgidi')) return 'Genie Lasgidi';
    if (cat.includes('story of love') || name.includes('story of love')) return 'Story Of Love';
    if (cat.includes('roll-on') || name.includes('roll-on') || name.includes('roll on')) return 'Roll-on';
    if (cat.includes('body spray') || name.includes('body spray') || cat.includes('mist')) return 'Body Spray';
    if (cat.includes('air freshner') || cat.includes('air freshener')) return 'Air Freshener';
    if (rawCat && rawCat !== 'Perfume' && rawCat !== 'Fragrance') return rawCat;
    return 'Eau De Parfum';
  }

  // If Skincare
  if (primaryCat === 'Skincare') {
    if (cat.includes('serum') || name.includes('serum')) return 'Serum';
    if (cat.includes('face wash') || name.includes('face wash')) return 'Face Wash';
    if (cat.includes('face cream') || name.includes('face cream')) return 'Face Cream';
    if (cat.includes('toner') || name.includes('toner')) return 'Toner';
    if (cat.includes('treatment') || name.includes('treatment')) return 'Treatment';
    if (cat.includes('sunscreen') || name.includes('sunscreen')) return 'Sunscreen';
    if (rawCat && rawCat !== 'Skincare') return rawCat;
    return 'Face Care';
  }

  // If Body Care
  if (primaryCat === 'Body Care') {
    if (cat.includes('soap') || name.includes('soap')) return 'Soap';
    if (cat.includes('body wash') || name.includes('body wash') || cat.includes('shower gel')) return 'Body Wash';
    if (cat.includes('body oil') || name.includes('body oil')) return 'Body Oil';
    if (cat.includes('scrub') || name.includes('scrub')) return 'Scrub';
    if (rawCat && rawCat !== 'Body Care') return rawCat;
    return 'Body Wash & Soap';
  }

  // If Wholesale Sets
  if (primaryCat === 'Wholesale Sets') {
    if (cat.includes('package set 50') || name.includes('50')) return 'Package Set 50';
    if (cat.includes('package set 12') || name.includes('12')) return 'Package Set 12';
    if (cat.includes('package set 24') || name.includes('24')) return 'Package Set 24';
    if (rawCat && rawCat !== 'Wholesale Sets') return rawCat;
    return 'Package Sets';
  }

  // If Hair
  if (primaryCat === 'Hair') {
    if (cat.includes('shampoo') || name.includes('shampoo')) return 'Shampoo';
    if (cat.includes('conditioner') || name.includes('conditioner')) return 'Conditioner';
    if (cat.includes('treatment') || name.includes('treatment')) return 'Treatment';
    if (rawCat && rawCat !== 'Hair') return rawCat;
    return 'Hair Care';
  }

  // Fallback to raw category or 'General'
  if (!rawCat || rawCat.toLowerCase() === 'other' || rawCat.toLowerCase() === 'other products') {
    return 'General';
  }
  return rawCat.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

function cleanWhatsAppPhone(phone) {
  let cleaned = (phone || '0778433270').replace(/[^0-9]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '231' + cleaned.slice(1);
  } else if (!cleaned.startsWith('231')) {
    cleaned = '231' + cleaned;
  }
  return cleaned || '231778433270';
}

function isCatalogEligible(product) {
  const hasPhoto = Boolean(product?.imageUrl && String(product.imageUrl).trim().length > 0);
  const availableQty = (Number(product?.showroomQty) || 0) + (Number(product?.storeroomQty) || 0);
  return hasPhoto && availableQty > 0;
}

export default function CustomerCatalog({ onGoToLogin }) {
  const [products, setProducts] = useState([]);
  const [salesList, setSalesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncingMore, setSyncingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [visibleCount, setVisibleCount] = useState(24);
  const loadMoreRef = useRef(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [activeSubCategory, setActiveSubCategory] = useState('All');
  
  // Refined Product Filters & Sorting
  const [inStockOnly, setInStockOnly] = useState(false);
  const [priceBracket, setPriceBracket] = useState('all'); // 'all' | 'under-10' | '10-20' | '20-35' | '35-plus'
  const [sortBy, setSortBy] = useState('featured'); // 'featured' | 'price-asc' | 'price-desc' | 'name-asc' | 'instock-first'
  const [selectedRawCategory, setSelectedRawCategory] = useState('All');
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  // VIP Club Newsletter State
  const [vipName, setVipName] = useState('');
  const [vipPhone, setVipPhone] = useState('');
  const [vipEmail, setVipEmail] = useState('');
  const [vipSubmitted, setVipSubmitted] = useState(false);
  const [vipSubmitting, setVipSubmitting] = useState(false);

  const { exchangeRate, storeSettings } = useApp();

  // Multi-item Shopping Cart with localStorage persistence
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('jam_beauty_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isBagOpen, setIsBagOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [orderSubmitted, setOrderSubmitted] = useState(false);
  const [showcaseProduct, setShowcaseProduct] = useState(null);
  const [showcaseZoom, setShowcaseZoom] = useState(false);

  const openProductShowcase = (product) => {
    setShowcaseZoom(false);
    setShowcaseProduct(product);
  };

  // Close 3x Showcase Modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowcaseProduct(null);
      }
    };
    if (showcaseProduct) {
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, [showcaseProduct]);

  // Dynamic store configuration from CMS (or defaults)
  const businessWhatsApp = storeSettings?.whatsappNumber || '0778433270';
  const displayPhone = storeSettings?.storePhone || businessWhatsApp;
  const storeLocation = storeSettings?.storeLocation || storeSettings?.address || 'Monrovia, Liberia';
  const heroLabel = storeSettings?.heroLabel || 'NEW SEASON';
  const heroTitle = storeSettings?.heroTitle || 'Beauty essentials, delivered in Monrovia';
  const heroSubtitle = storeSettings?.heroSubtitle || 'Authentic skincare and fragrance, hand-picked for Liberian skin.';
  const deliveryNote = storeSettings?.deliveryNote || 'Same-Day Monrovia Rider Delivery';
  const storeHours = storeSettings?.storeHours || 'Mon - Sat: 8:30 AM - 6:30 PM';

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);

    const toLightProduct = (docSnap) => {
      const data = docSnap.data();
      // Drop originalImageUrl backup in public storefront to halve phone RAM usage
      const { originalImageUrl, ...rest } = data;
      return { id: docSnap.id, ...rest };
    };

    const loadCatalogProgressively = async () => {
      let hasRenderedAny = false;

      // 1. Instant local cache check (< 50ms for returning visits)
      try {
        const cachedSnap = await getDocsFromCache(collection(db, 'products'));
        if (!cancelled && !cachedSnap.empty) {
          const cachedEligible = cachedSnap.docs
            .map(toLightProduct)
            .filter(isCatalogEligible);
          if (cachedEligible.length > 0) {
            setProducts(cachedEligible);
            setLoading(false);
            hasRenderedAny = true;
          }
        }
      } catch {
        // Cache miss on fresh install — proceed immediately to batched fetch
      }

      // 2. Stream fresh products in small 25-doc batches so first products appear in 1-2s
      // instead of waiting on one giant multi-megabyte RPC response
      try {
        setSyncingMore(true);
        const BATCH_SIZE = 25;
        let lastDoc = null;
        const freshMap = new Map();

        while (!cancelled) {
          const q = lastDoc
            ? query(collection(db, 'products'), orderBy(documentId()), startAfter(lastDoc), limit(BATCH_SIZE))
            : query(collection(db, 'products'), orderBy(documentId()), limit(BATCH_SIZE));

          const snap = await getDocs(q);
          if (cancelled) return;

          if (snap.empty) break;

          let addedInBatch = 0;
          snap.docs.forEach((d) => {
            const prod = toLightProduct(d);
            if (isCatalogEligible(prod)) {
              freshMap.set(prod.id, prod);
              addedInBatch++;
            }
          });

          // Paint products to screen as soon as ANY eligible items arrive
          if (addedInBatch > 0) {
            setProducts(Array.from(freshMap.values()));
            if (!hasRenderedAny) {
              setLoading(false);
              hasRenderedAny = true;
            }
          }

          if (snap.docs.length < BATCH_SIZE) break;
          lastDoc = snap.docs[snap.docs.length - 1];
        }

        if (!cancelled) {
          setProducts(Array.from(freshMap.values()));
          setLoading(false);
          setSyncingMore(false);
        }
      } catch (err) {
        console.warn('Products batch load notice:', err?.message || err);
        if (!cancelled) {
          setLoading(false);
          setSyncingMore(false);
          if (!hasRenderedAny) setLoadError(true);
        }
      }
    };

    loadCatalogProgressively();

    // Defer lightweight bestseller lookup (last 80 sales, one-time read) so products load first with 100% bandwidth
    const salesTimer = setTimeout(() => {
      getDocs(query(collection(db, 'sales'), orderBy('timestamp', 'desc'), limit(80)))
        .then((snap) => {
          if (!cancelled) {
            setSalesList(snap.docs.map(d => ({ id: d.id, ...d.data() })));
          }
        })
        .catch((err) => {
          console.warn('Sales lookup notice:', err);
        });
    }, 1500);

    // Deep Linking: Parse URL query parameters
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const filterParam = urlParams.get('filter') || urlParams.get('tab');
      const catParam = urlParams.get('category');
      const searchParam = urlParams.get('search');

      if (filterParam === 'bestsellers' || (catParam && catParam.toLowerCase() === 'bestsellers')) {
        setActiveCategory('Bestsellers');
        setTimeout(() => {
          const el = document.getElementById('catalog-grid');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }, 350);
      } else if (catParam) {
        const found = CATEGORIES.find(
          c => c.id.toLowerCase() === catParam.toLowerCase() || c.label.toLowerCase().includes(catParam.toLowerCase())
        );
        if (found) {
          setActiveCategory(found.id);
          setTimeout(() => {
            const el = document.getElementById('catalog-grid');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }, 350);
        }
      }

      if (searchParam) {
        setSearchTerm(searchParam);
        setTimeout(() => {
          const el = document.getElementById('catalog-grid');
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }, 350);
      }
    } catch (e) {
      console.warn('URL parsing notice:', e);
    }

    return () => {
      cancelled = true;
      clearTimeout(salesTimer);
    };
  }, [reloadTick]);

  useEffect(() => {
    try {
      localStorage.setItem('jam_beauty_cart', JSON.stringify(cart));
    } catch (e) {
      console.warn('Could not save cart to localStorage', e);
    }
  }, [cart]);

  // Cart operations
  const addToCart = (product) => {
    setCart(prev => {
      const pId = product.id || product.barcode;
      const existing = prev.find(item => (item.product.id || item.product.barcode) === pId);
      if (existing) {
        return prev.map(item =>
          (item.product.id || item.product.barcode) === pId
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQuantity = (pId, newQty) => {
    if (newQty <= 0) {
      removeFromCart(pId);
      return;
    }
    setCart(prev =>
      prev.map(item =>
        (item.product.id || item.product.barcode) === pId
          ? { ...item, quantity: newQty }
          : item
      )
    );
  };

  const removeFromCart = (pId) => {
    setCart(prev => prev.filter(item => (item.product.id || item.product.barcode) !== pId));
  };

  const clearCart = () => setCart([]);

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const totalCartUSD = cart.reduce((sum, item) => sum + (Number(item.product.retailPrice || 0) * item.quantity), 0);
  const totalCartLRD = (totalCartUSD * (exchangeRate || 197)).toLocaleString(undefined, { maximumFractionDigits: 0 });

  // Distinct raw categories extracted from database with live counts
  const allRawCategories = React.useMemo(() => {
    const map = new Map();
    products.forEach(p => {
      let cat = (p.category || 'Other').trim();
      if (cat) {
        map.set(cat, (map.get(cat) || 0) + 1);
      }
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [products]);

  // Count of items in stock (showroom shelves or storeroom)
  const inStockCount = React.useMemo(() => {
    return products.filter(p => ((Number(p.showroomQty) || 0) + (Number(p.storeroomQty) || 0)) > 0).length;
  }, [products]);

  // Active filter count indicator
  const activeFiltersCount = (inStockOnly ? 1 : 0) +
    (priceBracket !== 'all' ? 1 : 0) +
    (selectedRawCategory !== 'All' ? 1 : 0) +
    (activeSubCategory !== 'All' ? 1 : 0) +
    (sortBy !== 'featured' ? 1 : 0);

  const clearAllFilters = () => {
    setInStockOnly(false);
    setPriceBracket('all');
    setSortBy('featured');
    setSelectedRawCategory('All');
    setActiveCategory('All');
    setActiveSubCategory('All');
    setSearchTerm('');
  };

  const categoryConfig = storeSettings?.categoryConfig || {};

  // Dynamically extract all distinct sub-tabs for the currently selected activeCategory
  const currentCategorySubTabs = React.useMemo(() => {
    if (activeCategory === 'All' || activeCategory === 'Bestsellers') return [];

    const map = new Map();
    // Pre-populate any custom sub-tabs configured for this category in settings
    const configuredTabs = categoryConfig.customSubTabs?.[activeCategory] || [];
    configuredTabs.forEach(tab => {
      if (tab && tab !== 'All') {
        map.set(tab, 0);
      }
    });

    // Count products belonging to this category
    products.forEach(p => {
      const primaryCat = getProductPrimaryCategory(p, categoryConfig);
      if (primaryCat === activeCategory) {
        const sub = getProductSubCategory(p, primaryCat, categoryConfig);
        if (sub && sub !== 'All') {
          map.set(sub, (map.get(sub) || 0) + 1);
        }
      }
    });

    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .filter(item => item.count > 0 || configuredTabs.includes(item.name))
      .sort((a, b) => b.count - a.count);
  }, [products, activeCategory, categoryConfig]);

  // Total products in currently active category
  const activeCategoryTotalCount = React.useMemo(() => {
    if (activeCategory === 'All') return products.length;
    return products.filter(p => getProductPrimaryCategory(p, categoryConfig) === activeCategory).length;
  }, [products, activeCategory, categoryConfig]);

  // Compute top 20 bestsellers by sales frequency & quantity
  const { top20BestsellerIds, top20BestsellerSet } = React.useMemo(() => {
    const productSoldQtyMap = {};
    salesList.forEach(sale => {
      if (Array.isArray(sale.items)) {
        sale.items.forEach(it => {
          const key = it.productId || it.barcode || it.name;
          if (key) {
            productSoldQtyMap[key] = (productSoldQtyMap[key] || 0) + (Number(it.quantity) || 1);
          }
        });
      }
    });

    // Rank products by total units sold
    const ranked = [...products].sort((a, b) => {
      const soldA = (productSoldQtyMap[a.id] || 0) + (productSoldQtyMap[a.barcode] || 0) + (productSoldQtyMap[a.name] || 0);
      const soldB = (productSoldQtyMap[b.id] || 0) + (productSoldQtyMap[b.barcode] || 0) + (productSoldQtyMap[b.name] || 0);
      if (soldB !== soldA) return soldB - soldA;
      // Fallback: showroom quantity higher or has photo
      const qtyA = (a.showroomQty || 0) + (a.storeroomQty || 0);
      const qtyB = (b.showroomQty || 0) + (b.storeroomQty || 0);
      return qtyB - qtyA;
    });

    const top20 = ranked.slice(0, 20).map(p => p.id || p.barcode);
    return {
      top20BestsellerIds: top20,
      top20BestsellerSet: new Set(top20),
    };
  }, [salesList, products]);

  // Comprehensive Filtering & Sorting
  const filtered = React.useMemo(() => {
    let result = products.filter(p => {
      const pId = p.id || p.barcode;

      // 1. Text Search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matches = (p.name || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q);
        if (!matches) return false;
      }

      // 2. In Stock Only
      const inStock = ((Number(p.showroomQty) || 0) + (Number(p.storeroomQty) || 0)) > 0;
      if (inStockOnly && !inStock) return false;

      // 3. Price Bracket
      const price = Number(p.retailPrice || 0);
      if (priceBracket === 'under-10' && price >= 10) return false;
      if (priceBracket === '10-20' && (price < 10 || price > 20)) return false;
      if (priceBracket === '20-35' && (price < 20 || price > 35)) return false;
      if (priceBracket === '35-plus' && price <= 35) return false;

      // 4. Raw Category filter (if selected from drawer)
      if (selectedRawCategory && selectedRawCategory !== 'All') {
        if ((p.category || '').trim().toLowerCase() !== selectedRawCategory.toLowerCase()) return false;
      }

      // 5. Category Navigation filter
      if (activeCategory === 'Bestsellers') {
        const isBestseller = top20BestsellerSet.has(pId) || top20BestsellerSet.has(p.id) || top20BestsellerSet.has(p.barcode);
        if (!isBestseller) return false;
      } else if (activeCategory !== 'All' && (!selectedRawCategory || selectedRawCategory === 'All')) {
        const primaryCat = getProductPrimaryCategory(p, categoryConfig);
        if (primaryCat !== activeCategory) return false;
        if (activeSubCategory !== 'All') {
          const sub = getProductSubCategory(p, primaryCat, categoryConfig);
          if (sub.toLowerCase() !== activeSubCategory.toLowerCase()) return false;
        }
      }

      return true;
    });

    // 6. Sorting
    return [...result].sort((a, b) => {
      const priceA = Number(a.retailPrice || 0);
      const priceB = Number(b.retailPrice || 0);
      const stockA = (a.showroomQty || 0) > 0 ? 1 : 0;
      const stockB = (b.showroomQty || 0) > 0 ? 1 : 0;
      const nameA = (a.name || '').toLowerCase();
      const nameB = (b.name || '').toLowerCase();

      switch (sortBy) {
        case 'price-asc':
          return priceA - priceB;
        case 'price-desc':
          return priceB - priceA;
        case 'name-asc':
          return nameA.localeCompare(nameB);
        case 'instock-first':
          if (stockA !== stockB) return stockB - stockA;
          return nameA.localeCompare(nameB);
        default:
          // featured: prioritize in-stock items, then name
          if (stockA !== stockB) return stockB - stockA;
          return 0;
      }
    });
  }, [products, searchTerm, inStockOnly, priceBracket, selectedRawCategory, activeCategory, activeSubCategory, sortBy, categoryConfig]);

  // Reset pagination to 24 whenever filters/search change so mobile renders stay fast
  useEffect(() => {
    setVisibleCount(24);
  }, [searchTerm, inStockOnly, priceBracket, selectedRawCategory, activeCategory, activeSubCategory, sortBy]);

  // Auto-load next 24 items smoothly as customer scrolls down
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || visibleCount >= filtered.length) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount(prev => Math.min(prev + 24, filtered.length));
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount, filtered.length]);

  const visibleProducts = React.useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  // Handle final WhatsApp Checkout
  const handleCompleteWhatsAppOrder = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!customerName.trim()) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!customerPhone.trim()) {
      setFormError('Please enter your local contact cell phone number.');
      return;
    }
    if (!deliveryLocation.trim()) {
      setFormError('Please enter your delivery location/address in Monrovia.');
      return;
    }
    if (cart.length === 0) {
      setFormError('Your cart is empty.');
      return;
    }

    // Build the clean WhatsApp message
    let itemsText = cart.map((item, idx) => {
      const p = item.product;
      const unitUSD = Number(p.retailPrice || 0).toFixed(2);
      const lineUSD = (Number(p.retailPrice || 0) * item.quantity).toFixed(2);
      return `${idx + 1}. *${p.name}* (Qty: ${item.quantity}) - $${lineUSD} USD`;
    }).join('\n');

    const message = [
      `✨ *NEW ORDER - JAM BEAUTY STORE* ✨`,
      `---------------------------------`,
      `👤 *Customer Name:* ${customerName.trim()}`,
      `📞 *Contact Phone:* ${customerPhone.trim()}`,
      `📍 *Delivery Location:* ${deliveryLocation.trim()}`,
      orderNotes.trim() ? `📝 *Special Notes:* ${orderNotes.trim()}` : null,
      ``,
      `🛍️ *ITEMS ORDERED (${totalCartCount} pcs):*`,
      itemsText,
      ``,
      `💰 *ORDER TOTAL:* $${totalCartUSD.toFixed(2)} USD (approx. L$${totalCartLRD} LRD)`,
      `---------------------------------`,
      `Please confirm my order and let me know when the delivery rider departs!`
    ].filter(Boolean).join('\n');

    // Save online order record into Firestore for store manager tracking
    try {
      await addDoc(collection(db, 'onlineOrders'), {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryLocation: deliveryLocation.trim(),
        orderNotes: orderNotes.trim(),
        items: cart.map(i => ({
          productId: i.product.id || i.product.barcode,
          name: i.product.name,
          quantity: i.quantity,
          unitPrice: Number(i.product.retailPrice || 0),
          total: Number(i.product.retailPrice || 0) * i.quantity,
        })),
        totalUSD: totalCartUSD,
        totalLRD: Number(totalCartUSD * (exchangeRate || 197)),
        exchangeRate: exchangeRate || 197,
        status: 'pending_whatsapp',
        timestamp: serverTimestamp(),
      });

      // Save customer into customers collection for CRM & WhatsApp marketing
      await addDoc(collection(db, 'customers'), {
        name: customerName.trim(),
        phone: customerPhone.trim(),
        deliveryLocation: deliveryLocation.trim(),
        source: 'website_order',
        customerType: 'Online Store Customer',
        totalSpent: totalCartUSD,
        orderCount: 1,
        lastPurchaseDate: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Order/Customer logging notice:', err);
    }

    const waPhone = cleanWhatsAppPhone(businessWhatsApp);
    const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
    
    // Open WhatsApp
    window.open(waUrl, '_blank');
    setOrderSubmitted(true);
    clearCart();
  };

  // Handle VIP Club Newsletter Registration
  const handleVipSubmit = async (e) => {
    e.preventDefault();
    if (!vipPhone.trim()) return;

    setVipSubmitting(true);
    try {
      await addDoc(collection(db, 'customers'), {
        name: vipName.trim() || 'VIP Club Member',
        phone: vipPhone.trim(),
        email: vipEmail.trim() || null,
        source: 'website_vip_club',
        customerType: 'VIP Client',
        notes: 'Subscribed on website for WhatsApp secret drops & promotions',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setVipSubmitted(true);
      setVipName('');
      setVipPhone('');
      setVipEmail('');
    } catch (err) {
      console.warn('VIP club subscription error:', err);
      setVipSubmitted(true);
    } finally {
      setVipSubmitting(false);
    }
  };

  const scrollToCatalog = () => {
    const el = document.getElementById('catalog-grid');
    if (el) {
      const headerOffset = 110;
      const elementPosition = el.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#faf8f5] text-[#292524] font-sans antialiased flex flex-col selection:bg-[#efaa9b]/30">
      
      {/* 1. TOP HEADER */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#f0ebe4] shadow-[0_2px_10px_rgba(0,0,0,0.02)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          
          {/* Left: Search Bar */}
          <div className="w-44 sm:w-80 relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search skincare, fragrance, makeup..."
              className="w-full bg-[#f6f3ee] border border-transparent focus:border-[#efaa9b] rounded-full pl-9 pr-8 py-1.5 sm:py-2 text-xs text-stone-800 placeholder-stone-400 focus:outline-none focus:bg-white transition-all shadow-inner"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Center: Logo */}
          <div className="text-center flex-shrink-0 cursor-pointer" onClick={() => { setActiveCategory('All'); setSearchTerm(''); }}>
            <div className="flex items-center justify-center gap-2">
              <img
                src="/jam-logo-blush.jpg"
                alt="JAM Beauty"
                className="w-7 h-7 rounded-full object-cover border border-[#efaa9b]/40 shadow-sm"
              />
              <span className="font-serif text-xl sm:text-2xl font-bold tracking-[0.2em] text-[#3b1912] uppercase">
                JAM
              </span>
            </div>
            <span className="text-[9px] uppercase tracking-[0.35em] text-[#8c655d] font-medium block -mt-0.5">
              BEAUTY STORE
            </span>
          </div>

          {/* Right: Cart Button & Staff Portal */}
          <div className="flex items-center gap-2 sm:gap-3 justify-end">
            <a
              href={`https://wa.me/${cleanWhatsAppPhone(businessWhatsApp)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366]/10 text-[#128C7E] hover:bg-[#25D366]/20 rounded-full text-xs font-semibold transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
              <span>{businessWhatsApp}</span>
            </a>

            {/* Shopping Bag Button with Live Item Count */}
            <button
              type="button"
              onClick={() => setIsBagOpen(true)}
              className="relative p-2 text-stone-700 hover:text-[#45150b] transition-colors flex items-center gap-1"
              title="View Shopping Bag"
            >
              <ShoppingBag className="w-5 h-5 stroke-[1.5]" />
              {totalCartCount > 0 ? (
                <span className="w-5 h-5 bg-[#df9487] text-white font-bold text-[10px] rounded-full flex items-center justify-center shadow-sm">
                  {totalCartCount}
                </span>
              ) : (
                <span className="hidden sm:inline text-xs text-stone-500 font-medium">Bag</span>
              )}
            </button>

            {onGoToLogin && (
              <button
                type="button"
                onClick={onGoToLogin}
                className="text-[11px] font-semibold text-stone-500 hover:text-[#45150b] border border-stone-300 hover:border-[#efaa9b] px-2.5 py-1 rounded-full transition-colors hidden sm:block"
              >
                Staff Portal
              </button>
            )}
          </div>
        </div>

        {/* 2. CATEGORY NAVIGATION SUBHEADER */}
        <div className="border-t border-[#f2ece4] bg-white/95 backdrop-blur-md shadow-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 relative">
            <div className="overflow-x-auto no-scrollbar scrollbar-none py-2 sm:py-2.5 flex items-center justify-start md:justify-center gap-2 sm:gap-2.5">
              {CATEGORIES.map(cat => {
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.id);
                      setActiveSubCategory('All');
                      scrollToCatalog();
                    }}
                    className={`px-3.5 sm:px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-all ${
                      isActive
                        ? 'bg-[#45150b] text-white shadow-sm ring-2 ring-[#45150b]/20 font-bold'
                        : 'bg-stone-50/90 hover:bg-stone-100 text-stone-600 hover:text-stone-900 border border-stone-200/80'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      {/* 3. HERO BANNER (Editable from CMS) */}
      <section className="relative overflow-hidden bg-[#f7f2eb] border-b border-[#ede6dc]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 sm:py-20 flex flex-col md:flex-row items-center justify-between gap-8 sm:gap-12">
          
          <div className="max-w-xl text-left space-y-4 sm:space-y-6">
            <span className="text-[11px] uppercase tracking-[0.25em] font-semibold text-stone-500 block">
              {heroLabel}
            </span>
            
            <h2 className="font-serif text-4xl sm:text-6xl text-[#292220] font-normal leading-[1.08] tracking-tight">
              {heroTitle}
            </h2>
            
            <p className="text-sm sm:text-base text-stone-600 font-normal leading-relaxed max-w-md">
              {heroSubtitle}
            </p>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={scrollToCatalog}
                className="px-6 py-3.5 bg-[#df9487] hover:bg-[#d48476] text-white text-xs uppercase tracking-[0.18em] font-bold rounded shadow-md shadow-[#df9487]/25 transition-all active:scale-98"
              >
                SHOP THE CATALOG
              </button>
              
              <button
                type="button"
                onClick={() => setIsBagOpen(true)}
                className="px-4 py-3.5 text-stone-700 hover:text-[#45150b] text-xs uppercase tracking-[0.15em] font-semibold transition-colors flex items-center gap-1.5"
              >
                <span>View Bag ({totalCartCount})</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="pt-4 flex flex-wrap items-center gap-4 text-[11px] text-stone-500">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#df9487]" />
                <span>100% Authentic Products</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-[#df9487]" />
                <span>{deliveryNote}</span>
              </div>
            </div>
          </div>

          {/* Right Hero: JAM Beauty VIP Club Signup Card (Prominently Placed Above the Fold) */}
          <div className="relative w-full md:w-1/2 max-w-lg">
            <div className="absolute inset-0 bg-gradient-to-tr from-[#efaa9b]/30 via-white/40 to-[#efaa9b]/15 rounded-3xl blur-2xl pointer-events-none" />
            <div className="relative z-10 w-full rounded-2xl overflow-hidden border border-[#ede3d7] bg-white/95 shadow-xl p-6 sm:p-7 text-left">
              
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#efaa9b]/25 text-[#45150b]">
                  <Sparkles className="w-3.5 h-3.5 text-[#df9487]" />
                  JAM Beauty VIP Club
                </span>
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Free VIP Access
                </span>
              </div>

              <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#45150b] tracking-tight leading-snug">
                Get Secret WhatsApp Drop Alerts & Special VIP Offers
              </h3>

              <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                Be the first to know when rare perfumes restock, claim members-only flash discounts, and get instant access to new arrivals on WhatsApp.
              </p>

              {vipSubmitted ? (
                <div className="mt-4 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-2">
                  <div className="w-9 h-9 mx-auto rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <h4 className="font-serif text-base font-bold text-emerald-900">
                    🎉 Welcome to the VIP Club!
                  </h4>
                  <p className="text-xs text-emerald-700 leading-relaxed max-w-xs mx-auto">
                    You're officially registered! We'll send our secret drops and exclusive offers directly to your WhatsApp.
                  </p>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={scrollToCatalog}
                      className="px-4 py-2 bg-[#45150b] text-white rounded-lg text-xs font-semibold hover:bg-[#341008] transition-all"
                    >
                      Shop Featured Products ↓
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleVipSubmit} className="mt-4 space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                      Your Full Name
                    </label>
                    <input
                      type="text"
                      value={vipName}
                      onChange={e => setVipName(e.target.value)}
                      placeholder="e.g. Marie Claire"
                      className="w-full bg-stone-50/70 hover:bg-white focus:bg-white border border-stone-300 focus:border-[#45150b] rounded-xl px-3 py-2 text-xs text-stone-900 placeholder-stone-400 focus:outline-none transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        WhatsApp Number <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={vipPhone}
                        onChange={e => setVipPhone(e.target.value)}
                        placeholder="e.g. 0770 000 000"
                        className="w-full bg-stone-50/70 hover:bg-white focus:bg-white border border-stone-300 focus:border-[#45150b] rounded-xl px-3 py-2 text-xs text-stone-900 placeholder-stone-400 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Email Address <span className="text-stone-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="email"
                        value={vipEmail}
                        onChange={e => setVipEmail(e.target.value)}
                        placeholder="you@email.com"
                        className="w-full bg-stone-50/70 hover:bg-white focus:bg-white border border-stone-300 focus:border-[#45150b] rounded-xl px-3 py-2 text-xs text-stone-900 placeholder-stone-400 focus:outline-none transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={vipSubmitting}
                    className="w-full py-2.5 bg-[#45150b] hover:bg-[#341008] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-[#45150b]/20 active:scale-98 flex items-center justify-center gap-2 mt-1"
                  >
                    {vipSubmitting ? (
                      <span>Joining VIP Club...</span>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#efaa9b]" />
                        <span>Join VIP Club via WhatsApp</span>
                      </>
                    )}
                  </button>

                  <p className="text-[10px] text-center text-stone-400 leading-normal pt-0.5">
                    🔒 No spam. Only rare drops & VIP flash discounts. Unsubscribe anytime.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4. "SHOP BY CATEGORY" SECTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 py-10 w-full">
        <div className="flex items-baseline justify-between mb-6">
          <h3 className="font-serif text-2xl sm:text-3xl text-stone-900 font-normal">
            Shop by category
          </h3>
          <button
            type="button"
            onClick={() => { setActiveCategory('All'); scrollToCatalog(); }}
            className="text-xs font-semibold text-[#8c655d] hover:text-[#45150b] uppercase tracking-wider flex items-center gap-1"
          >
            <span>View All ({products.length})</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3 sm:gap-4">
          {[
            { id: 'Perfume', title: 'Perfume', subtitle: 'Luxury Fragrance & Sprays' },
            { id: 'Skincare', title: 'Skincare', subtitle: 'Serums, Creams & Wash' },
            { id: 'Body Lotion', title: 'Body Lotion', subtitle: 'Silky Daily Moisture' },
            { id: 'Body Care', title: 'Body Care', subtitle: 'Oils, Washes & Soaps' },
            { id: 'Hair', title: 'Hair Care', subtitle: 'Bundles & Treatments' },
            { id: 'Wholesale Sets', title: 'Wholesale Sets', subtitle: 'Package Packs & Bundles' },
            { id: 'Other Products', title: 'Other Products', subtitle: 'Explore All Categories' },
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => {
                setActiveCategory(cat.id);
                setSelectedRawCategory('All');
                setActiveSubCategory('All');
                scrollToCatalog();
              }}
              className={`text-left p-4 rounded-xl border transition-all flex flex-col justify-between group ${
                activeCategory === cat.id
                  ? 'bg-white border-[#45150b] shadow-md ring-1 ring-[#45150b]/20'
                  : 'bg-white/80 hover:bg-white border-[#eee7de] hover:border-[#df9487] shadow-sm'
              }`}
            >
              <div>
                <p className="font-serif text-base text-stone-900 font-medium group-hover:text-[#45150b] transition-colors">
                  {cat.title}
                </p>
                <p className="text-[10px] text-stone-500 mt-0.5">{cat.subtitle}</p>
              </div>
              <div className="mt-4 flex items-center justify-between text-[11px] font-semibold text-[#df9487]">
                <span>Browse</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 5. LIVE PRODUCTS CATALOG GRID WITH "ADD TO BAG" */}
      <section id="catalog-grid" className="max-w-7xl mx-auto px-4 sm:px-8 py-8 w-full flex-1">
        
        {/* Title & Stats */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eee7de] pb-4 mb-4">
          <div>
            <h4 className="font-serif text-xl sm:text-2xl text-stone-900">
              {selectedRawCategory !== 'All'
                ? selectedRawCategory
                : activeCategory === 'All'
                  ? 'All Beauty Essentials'
                  : activeSubCategory === 'All'
                    ? activeCategory
                    : `${activeCategory} · ${activeSubCategory}`}
            </h4>
            <p className="text-xs text-stone-500 mt-0.5">
              Showing <span className="font-semibold text-stone-800">{filtered.length}</span> product{filtered.length !== 1 ? 's' : ''} · Exchange Rate: 1 USD = {exchangeRate} LRD
            </p>
          </div>

          <div className="flex items-center gap-2">
            {activeFiltersCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-semibold text-[#8c655d] hover:text-[#45150b] flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset ({activeFiltersCount})</span>
              </button>
            )}

            {/* Mobile & Desktop Drawer Trigger */}
            <button
              type="button"
              onClick={() => setIsFilterDrawerOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#45150b] text-white hover:bg-[#340f07] rounded-full text-xs font-bold transition-all shadow-sm active:scale-95"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#efaa9b]" />
              <span>All Filters</span>
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 bg-[#efaa9b] text-[#45150b] text-[10px] font-extrabold rounded-full flex items-center justify-center ml-0.5">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Interactive Filter & Sort Toolbar */}
        <div className="bg-white border border-[#ede6dc] rounded-2xl p-3 sm:p-4 shadow-xs mb-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            
            {/* Left: Quick In-Stock Switch */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInStockOnly(prev => !prev)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 border ${
                  inStockOnly
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-300'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${inStockOnly ? 'bg-white' : 'bg-emerald-500'}`} />
                <span>In Stock Only</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${inStockOnly ? 'bg-emerald-700 text-white' : 'bg-stone-200 text-stone-600'}`}>
                  {inStockCount}
                </span>
              </button>
            </div>

            {/* Right: Sort By Selector */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-stone-400 font-medium hidden sm:inline flex items-center gap-1">
                <ArrowUpDown className="w-3 h-3 text-stone-400" />
                <span>Sort:</span>
              </span>
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value)}
                className="bg-stone-50 hover:bg-stone-100 border border-stone-300 rounded-full px-3 py-1.5 text-xs text-stone-800 font-medium focus:outline-none focus:border-[#df9487] transition-all cursor-pointer"
              >
                <option value="featured">Featured / Recommended</option>
                <option value="instock-first">In Stock First</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
                <option value="name-asc">Name: A to Z</option>
              </select>
            </div>
          </div>

          {/* Price Range Quick Chips */}
          <div className="pt-2 border-t border-stone-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar scrollbar-none">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 mr-1 flex-shrink-0">
              Price:
            </span>
            {[
              { id: 'all', label: 'All Prices' },
              { id: 'under-10', label: 'Under $10' },
              { id: '10-20', label: '$10 – $20' },
              { id: '20-35', label: '$20 – $35' },
              { id: '35-plus', label: '$35+' },
            ].map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPriceBracket(p.id)}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all flex-shrink-0 ${
                  priceBracket === p.id
                    ? 'bg-[#df9487] text-white shadow-xs'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200 border border-transparent'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Active Filter Tags */}
          {(activeFiltersCount > 0 || searchTerm) && (
            <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[11px] text-stone-400 font-semibold mr-1">Active:</span>

              {searchTerm && (
                <span className="inline-flex items-center gap-1 bg-[#efaa9b]/25 text-[#45150b] px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                  Search: "{searchTerm}"
                  <button onClick={() => setSearchTerm('')}><X className="w-3 h-3 hover:text-black" /></button>
                </span>
              )}

              {inStockOnly && (
                <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                  In Stock Only
                  <button onClick={() => setInStockOnly(false)}><X className="w-3 h-3 hover:text-black" /></button>
                </span>
              )}

              {priceBracket !== 'all' && (
                <span className="inline-flex items-center gap-1 bg-[#efaa9b]/25 text-[#45150b] px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                  Price: {priceBracket === 'under-10' ? 'Under $10' : priceBracket === '10-20' ? '$10 – $20' : priceBracket === '20-35' ? '$20 – $35' : '$35+'}
                  <button onClick={() => setPriceBracket('all')}><X className="w-3 h-3 hover:text-black" /></button>
                </span>
              )}

              {selectedRawCategory !== 'All' && (
                <span className="inline-flex items-center gap-1 bg-[#45150b] text-white px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                  Category: {selectedRawCategory}
                  <button onClick={() => setSelectedRawCategory('All')}><X className="w-3 h-3 hover:text-[#efaa9b]" /></button>
                </span>
              )}

              {activeSubCategory !== 'All' && (
                <span className="inline-flex items-center gap-1 bg-[#45150b] text-white px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                  Type: {activeSubCategory}
                  <button onClick={() => setActiveSubCategory('All')}><X className="w-3 h-3 hover:text-[#efaa9b]" /></button>
                </span>
              )}

              {sortBy !== 'featured' && (
                <span className="inline-flex items-center gap-1 bg-stone-200 text-stone-700 px-2.5 py-0.5 rounded-full text-[11px] font-medium">
                  Sort: {sortBy === 'price-asc' ? 'Low to High' : sortBy === 'price-desc' ? 'High to Low' : sortBy === 'name-asc' ? 'A to Z' : 'In Stock'}
                  <button onClick={() => setSortBy('featured')}><X className="w-3 h-3 hover:text-black" /></button>
                </span>
              )}

              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[11px] text-[#8c655d] hover:text-[#45150b] underline font-semibold ml-1 cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}
        </div>

        {/* Dynamic subcategory pills directly above grid for any active category */}
        {activeCategory !== 'All' && activeCategory !== 'Bestsellers' && currentCategorySubTabs.length > 0 && (
          <div className="bg-white border border-[#ede6dc] rounded-2xl p-3.5 sm:p-4 shadow-sm mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-[#45150b] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#df9487]" />
                <span>Filter {activeCategory} By Type:</span>
              </span>
              <span className="text-xs text-stone-500 font-medium">
                {activeSubCategory === 'All' ? `All ${activeCategory} (${activeCategoryTotalCount})` : `Active: ${activeSubCategory}`}
              </span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scrollbar-none pb-2 pt-0.5 touch-pan-x">
              <button
                type="button"
                onClick={() => setActiveSubCategory('All')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-all ${
                  activeSubCategory === 'All'
                    ? 'bg-[#45150b] text-white shadow-sm ring-2 ring-[#45150b]/20 font-bold'
                    : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border border-stone-200 hover:border-[#df9487] hover:text-[#45150b]'
                }`}
              >
                All ({activeCategoryTotalCount})
              </button>
              {currentCategorySubTabs.map(sub => (
                <button
                  key={sub.name}
                  type="button"
                  onClick={() => setActiveSubCategory(sub.name)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap flex-shrink-0 transition-all ${
                    activeSubCategory.toLowerCase() === sub.name.toLowerCase()
                      ? 'bg-[#45150b] text-white shadow-sm ring-2 ring-[#45150b]/20 font-bold'
                      : 'bg-stone-50 hover:bg-stone-100 text-stone-700 border border-stone-200 hover:border-[#df9487] hover:text-[#45150b]'
                  }`}
                >
                  {sub.name} ({sub.count})
                </button>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="bg-white rounded-xl border border-[#eee7de] overflow-hidden animate-pulse">
                <div className="aspect-square bg-stone-100" />
                <div className="p-3.5 space-y-2.5">
                  <div className="h-3.5 bg-stone-200 rounded w-4/5" />
                  <div className="h-3 bg-stone-100 rounded w-1/2" />
                  <div className="h-8 bg-stone-100 rounded-lg mt-2" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length > 0 ? (
          <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
            {visibleProducts.map((product, idx) => {
              const usd = Number(product.retailPrice || 0).toFixed(2);
              const lrd = (Number(product.retailPrice || 0) * (exchangeRate || 197)).toLocaleString(undefined, { maximumFractionDigits: 0 });
              const inStock = ((Number(product.showroomQty) || 0) + (Number(product.storeroomQty) || 0)) > 0;
              const pId = product.id || product.barcode;
              const itemInCart = cart.find(i => (i.product.id || i.product.barcode) === pId);

              return (
                <div
                  key={pId}
                  className="bg-white rounded-xl border border-[#eee7de] hover:border-[#df9487]/60 overflow-hidden flex flex-col justify-between transition-all hover:shadow-lg group"
                >
                  {/* Photo area with 2x Expanded Showcase Zoom */}
                  <div
                    onClick={() => openProductShowcase(product)}
                    className="relative aspect-square bg-white overflow-hidden flex items-center justify-center cursor-zoom-in"
                    title={`Click to view enlarged showcase of ${product.name}`}
                  >
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading={idx < 4 ? 'eager' : 'lazy'}
                        decoding="async"
                        fetchPriority={idx < 4 ? 'high' : 'auto'}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-stone-400 bg-[#fbf9f6]">
                        <ShoppingBag className="w-10 h-10 stroke-1 text-stone-400" />
                        <span className="text-[10px] tracking-wider uppercase font-semibold text-stone-400 mt-1">JAM Beauty</span>
                      </div>
                    )}

                    {/* Quick 3x Enlarge Pill on Hover */}
                    <div className="absolute inset-0 bg-stone-900/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                      <span className="px-2.5 py-1 bg-stone-900/80 backdrop-blur-sm text-white text-[10px] font-semibold rounded-full flex items-center gap-1.5 shadow-md transform translate-y-1 group-hover:translate-y-0 transition-transform">
                        <Maximize2 className="w-3 h-3 text-[#efaa9b]" />
                        <span>View 3x Size</span>
                      </span>
                    </div>

                    <div className="absolute top-2 left-2 flex flex-col gap-1 items-start">
                      {(top20BestsellerSet.has(pId) || top20BestsellerSet.has(product.id) || top20BestsellerSet.has(product.barcode)) && (
                        <span className="px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wider bg-rose-600 text-white shadow-xs">
                          🔥 Bestseller
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                        inStock ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'
                      }`}>
                        {inStock ? 'In Stock' : 'Order on Req'}
                      </span>
                    </div>

                    <div className="absolute top-2 right-2">
                      <span className="px-2 py-0.5 rounded text-[9px] font-medium bg-white/80 backdrop-blur-sm text-stone-600">
                        {product.category || 'Beauty'}
                      </span>
                    </div>
                  </div>

                  {/* Product Details */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div>
                      <h5 
                        onClick={() => openProductShowcase(product)}
                        className="font-medium text-xs sm:text-sm text-stone-900 line-clamp-2 leading-snug group-hover:text-[#45150b] transition-colors cursor-pointer"
                        title={`Click to view enlarged showcase of ${product.name}`}
                      >
                        {product.name}
                      </h5>
                      {product.barcode && (
                        <p className="text-[10px] text-stone-400 font-mono mt-0.5">
                          Code: {product.barcode}
                        </p>
                      )}
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-[#f4efe8]">
                      <div className="flex items-baseline justify-between mb-2">
                        <span className="text-base sm:text-lg font-bold text-stone-900">
                          ${usd}
                        </span>
                        <span className="text-xs font-medium text-stone-500">
                          L${lrd}
                        </span>
                      </div>

                      {/* Multi-item Bag Controls */}
                      {itemInCart ? (
                        <div className="flex items-center justify-between bg-[#fbf5f4] border border-[#efaa9b]/60 rounded-lg p-1">
                          <button
                            type="button"
                            onClick={() => updateQuantity(pId, itemInCart.quantity - 1)}
                            className="w-7 h-7 bg-white hover:bg-[#efaa9b] hover:text-white rounded text-stone-700 flex items-center justify-center transition-colors shadow-sm"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-extrabold text-[#45150b]">
                            {itemInCart.quantity} in Bag
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(pId, itemInCart.quantity + 1)}
                            className="w-7 h-7 bg-white hover:bg-[#efaa9b] hover:text-white rounded text-stone-700 flex items-center justify-center transition-colors shadow-sm"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => addToCart(product)}
                          className="w-full py-2 px-2.5 bg-[#df9487] hover:bg-[#d48476] text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-98"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Add to Bag</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {visibleCount < filtered.length && (
            <div ref={loadMoreRef} className="mt-8 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleCount(prev => Math.min(prev + 24, filtered.length))}
                className="px-6 py-2.5 bg-white hover:bg-[#faf7f2] border border-[#df9487] text-[#45150b] rounded-full text-xs font-bold shadow-xs transition-all active:scale-95"
              >
                Load More Products ({filtered.length - visibleCount} remaining)
              </button>
            </div>
          )}
          {syncingMore && (
            <div className="mt-6 flex items-center justify-center gap-2 text-xs text-stone-500">
              <div className="w-3.5 h-3.5 rounded-full border-2 border-[#df9487]/30 border-t-[#df9487] animate-spin" />
              <span>Loading more items...</span>
            </div>
          )}
          </>
        ) : loadError && products.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-[#eee7de] p-8 space-y-3">
            <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
            <h5 className="font-serif text-lg text-stone-800">Connection slow or interrupted</h5>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              Tap below to reload the catalog.
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setReloadTick(t => t + 1);
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#df9487] hover:bg-[#d48476] text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-95 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reload Catalog</span>
            </button>
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-2xl border border-[#eee7de] p-8 space-y-3">
            <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
            <h5 className="font-serif text-lg text-stone-800">No products match your filters</h5>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              We couldn't find any products matching your current filters and search criteria.
            </p>
            <button
              type="button"
              onClick={clearAllFilters}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-[#df9487] hover:bg-[#d48476] text-white rounded-lg text-xs font-bold transition-all shadow-sm active:scale-98 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All Filters</span>
            </button>
          </div>
        )}
      </section>



      {/* 6. STORE FOOTER */}
      <footer className="bg-white border-t border-[#eee7de] mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-xs text-stone-600">
          <div>
            <span className="font-serif text-lg font-bold tracking-widest text-[#45150b]">JAM BEAUTY STORE</span>
            <p className="text-stone-500 leading-relaxed max-w-sm mt-2">
              Your premier boutique in Monrovia for original French & Arabian perfumery, luxury cosmetics, and salon-grade haircare.
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">Location & Delivery</p>
            <p className="flex items-center gap-1.5 text-stone-600">
              <MapPin className="w-3.5 h-3.5 text-[#df9487] flex-shrink-0" />
              <span>{storeLocation}</span>
            </p>
            <p className="flex items-center gap-1.5 text-stone-600">
              <Phone className="w-3.5 h-3.5 text-[#df9487] flex-shrink-0" />
              <span>Hotline & WhatsApp: {displayPhone}</span>
            </p>
            <p className="text-stone-500 text-[11px] pt-1">
              Store Hours: {storeHours}
            </p>
          </div>

          <div className="space-y-2 md:text-right">
            <p className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">Staff Management Portal</p>
            <p className="text-stone-500">
              Cashiers & Managers access POS, Inventory & Reports:
            </p>
            {onGoToLogin && (
              <button
                type="button"
                onClick={onGoToLogin}
                className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition-colors"
              >
                Access Staff Portal
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[#f4efe8] py-4 px-4 text-center text-[11px] text-stone-400">
          JAM Beauty Store &copy; {new Date().getFullYear()} · jambeautystore.com · All Rights Reserved
        </div>
      </footer>

      {/* 7. FLOATING ACTION BUTTONS */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2.5">
        {/* Floating Bag button */}
        <button
          type="button"
          onClick={() => setIsBagOpen(true)}
          className="relative w-12 h-12 rounded-full bg-[#df9487] hover:bg-[#d48476] text-white flex items-center justify-center shadow-lg shadow-[#df9487]/30 transition-transform active:scale-95"
          title="Open Shopping Bag"
        >
          <ShoppingBag className="w-5 h-5 stroke-[2]" />
          {totalCartCount > 0 && (
            <span className="absolute -top-1 -right-1 w-5 h-5 bg-[#45150b] text-white text-[10px] font-extrabold rounded-full flex items-center justify-center shadow">
              {totalCartCount}
            </span>
          )}
        </button>

        {/* Floating WhatsApp button */}
        <a
          href={`https://wa.me/${cleanWhatsAppPhone(businessWhatsApp)}?text=${encodeURIComponent("Hello JAM Beauty Store! I am browsing your online catalog at jambeautystore.com and have a question.")}`}
          target="_blank"
          rel="noopener noreferrer"
          className="w-12 h-12 rounded-full bg-[#25D366] hover:bg-[#20ba5a] text-white flex items-center justify-center shadow-lg shadow-[#25D366]/30 transition-transform active:scale-95"
          title="Direct WhatsApp"
        >
          <MessageCircle className="w-6 h-6 fill-current" />
        </a>
      </div>

      {/* 8. SHOPPING BAG SLIDE-OVER DRAWER WITH CUSTOMER DELIVERY FORM */}
      {isBagOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsBagOpen(false)} />
          
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-[#faf8f5]">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#df9487]" />
                <h3 className="font-serif text-lg font-bold text-stone-900">Your Beauty Bag</h3>
                <span className="text-xs bg-[#efaa9b]/30 text-[#45150b] px-2 py-0.5 rounded-full font-bold">
                  {totalCartCount} item{totalCartCount !== 1 ? 's' : ''}
                </span>
              </div>
              <button
                onClick={() => setIsBagOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <ShoppingBag className="w-12 h-12 text-stone-300 mx-auto" />
                  <h4 className="font-serif text-lg text-stone-700">Your bag is empty</h4>
                  <p className="text-xs text-stone-500 max-w-xs mx-auto">
                    Browse our perfumes, haircare, and cosmetics and tap "Add to Bag" to get started.
                  </p>
                  <button
                    type="button"
                    onClick={() => { setIsBagOpen(false); scrollToCatalog(); }}
                    className="px-5 py-2.5 bg-[#df9487] text-white rounded-lg text-xs font-bold uppercase tracking-wider shadow-sm"
                  >
                    Start Shopping
                  </button>
                </div>
              ) : (
                <>
                  {/* Cart Items List */}
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs font-semibold text-stone-500 uppercase tracking-wider pb-1 border-b border-stone-100">
                      <span>Selected Items</span>
                      <button onClick={clearCart} className="text-red-500 hover:underline normal-case">Clear bag</button>
                    </div>

                    <div className="space-y-2.5">
                      {cart.map(item => {
                        const p = item.product;
                        const pId = p.id || p.barcode;
                        const lineTotal = (Number(p.retailPrice || 0) * item.quantity).toFixed(2);

                        return (
                          <div key={pId} className="flex gap-3 p-2.5 rounded-xl border border-stone-200 bg-[#fdfcfb]">
                            {/* Image */}
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt={p.name} className="w-14 h-14 object-contain bg-white p-1 rounded-lg border border-stone-200 flex-shrink-0" />
                            ) : (
                              <div className="w-14 h-14 bg-stone-100 rounded-lg flex items-center justify-center text-stone-400 flex-shrink-0">
                                <ShoppingBag className="w-6 h-6" />
                              </div>
                            )}

                            {/* Details */}
                            <div className="flex-1 min-w-0 flex flex-col justify-between">
                              <div className="flex justify-between items-start gap-1">
                                <h5 className="font-medium text-xs text-stone-900 line-clamp-1">{p.name}</h5>
                                <button
                                  type="button"
                                  onClick={() => removeFromCart(pId)}
                                  className="text-stone-400 hover:text-red-500 p-0.5"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <p className="text-[11px] text-stone-500">${Number(p.retailPrice || 0).toFixed(2)} each</p>

                              <div className="flex items-center justify-between mt-1">
                                <div className="flex items-center gap-2 bg-white border border-stone-300 rounded-lg px-2 py-0.5">
                                  <button onClick={() => updateQuantity(pId, item.quantity - 1)} className="text-stone-500 hover:text-stone-900">
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="text-xs font-bold text-stone-900 w-4 text-center">{item.quantity}</span>
                                  <button onClick={() => updateQuantity(pId, item.quantity + 1)} className="text-stone-500 hover:text-stone-900">
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                                <span className="font-bold text-xs text-stone-900">${lineTotal} USD</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Cart Total Box */}
                  <div className="p-3.5 bg-[#fbf5f4] rounded-xl border border-[#efaa9b]/40 space-y-1 text-xs">
                    <div className="flex justify-between text-stone-600">
                      <span>Total Items:</span>
                      <span className="font-bold text-stone-900">{totalCartCount}</span>
                    </div>
                    <div className="flex justify-between text-base font-extrabold text-[#45150b] pt-1 border-t border-[#efaa9b]/30">
                      <span>Subtotal USD:</span>
                      <span>${totalCartUSD.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-stone-600">
                      <span>Approx. in LRD:</span>
                      <span className="font-bold text-stone-800">L${totalCartLRD} LRD</span>
                    </div>
                    <p className="text-[10px] text-stone-500 pt-1">
                      * Monrovia rider delivery fee confirmed upon dispatch.
                    </p>
                  </div>

                  {/* Customer Information & Delivery Form */}
                  <form onSubmit={handleCompleteWhatsAppOrder} className="space-y-3 pt-2 border-t border-stone-200">
                    <div className="flex items-center justify-between">
                      <h4 className="font-serif text-sm font-bold text-stone-900">
                        Delivery & Customer Details
                      </h4>
                      <span className="text-[10px] text-[#df9487] font-semibold">Required for Delivery</span>
                    </div>

                    {formError && (
                      <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs font-medium">
                        {formError}
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={e => setCustomerName(e.target.value)}
                        placeholder="e.g. Sarah Kollie"
                        required
                        className="w-full bg-[#f8f6f2] border border-stone-300 rounded-lg px-3 py-2 text-xs text-stone-900 focus:outline-none focus:border-[#df9487] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Contact Cell Phone * (for delivery rider)
                      </label>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={e => setCustomerPhone(e.target.value)}
                        placeholder="e.g. 0778 000 000 / 088 000 000"
                        required
                        className="w-full bg-[#f8f6f2] border border-stone-300 rounded-lg px-3 py-2 text-xs text-stone-900 focus:outline-none focus:border-[#df9487] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Delivery Address & Landmark *
                      </label>
                      <input
                        type="text"
                        value={deliveryLocation}
                        onChange={e => setDeliveryLocation(e.target.value)}
                        placeholder="e.g. Sinkor 14th Street, opposite Catholic Hospital"
                        required
                        className="w-full bg-[#f8f6f2] border border-stone-300 rounded-lg px-3 py-2 text-xs text-stone-900 focus:outline-none focus:border-[#df9487] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Special Instructions / Notes (Optional)
                      </label>
                      <input
                        type="text"
                        value={orderNotes}
                        onChange={e => setOrderNotes(e.target.value)}
                        placeholder="e.g. Call before coming, or In-Store Pickup"
                        className="w-full bg-[#f8f6f2] border border-stone-300 rounded-lg px-3 py-2 text-xs text-stone-900 focus:outline-none focus:border-[#df9487] focus:bg-white"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-3 px-4 bg-[#25D366] hover:bg-[#20ba5a] text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#25D366]/25 mt-4"
                    >
                      <MessageCircle className="w-4 h-4 fill-current" />
                      <span>Complete Order on WhatsApp</span>
                    </button>

                    <p className="text-[10px] text-center text-stone-400 mt-1">
                      Directly connects you with JAM Beauty Store WhatsApp ({businessWhatsApp}) with your items pre-filled!
                    </p>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 9. MOBILE & DESKTOP FILTER SLIDE-OVER DRAWER */}
      {isFilterDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setIsFilterDrawerOpen(false)}
          />

          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-[#faf8f5]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-[#df9487]" />
                <h3 className="font-serif text-lg font-bold text-stone-900">Filter & Sort</h3>
                {activeFiltersCount > 0 && (
                  <span className="text-xs bg-[#efaa9b]/30 text-[#45150b] px-2 py-0.5 rounded-full font-bold">
                    {activeFiltersCount} active
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {activeFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="text-xs font-semibold text-[#8c655d] hover:text-[#45150b] underline mr-1"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsFilterDrawerOpen(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Filter Options */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              
              {/* 1. Stock Status */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2.5">
                  Stock Availability
                </label>
                <div
                  onClick={() => setInStockOnly(v => !v)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                    inStockOnly
                      ? 'bg-emerald-50 border-emerald-500 shadow-xs'
                      : 'bg-stone-50 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`w-3 h-3 rounded-full ${inStockOnly ? 'bg-emerald-500 ring-4 ring-emerald-200' : 'bg-stone-300'}`} />
                    <div>
                      <p className="text-xs font-bold text-stone-900">In Stock in Showroom</p>
                      <p className="text-[10px] text-stone-500">Only items available for immediate pickup or delivery</p>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${inStockOnly ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-700'}`}>
                    {inStockCount}
                  </span>
                </div>
              </div>

              {/* 2. Sort Options */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2.5">
                  Sort Products By
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'featured', label: 'Featured / Recommended' },
                    { id: 'instock-first', label: 'In Stock First' },
                    { id: 'price-asc', label: 'Price: Low to High' },
                    { id: 'price-desc', label: 'Price: High to Low' },
                    { id: 'name-asc', label: 'Name: A to Z' },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSortBy(opt.id)}
                      className={`p-2.5 rounded-xl text-xs font-semibold text-left border transition-all ${
                        sortBy === opt.id
                          ? 'bg-[#45150b] text-white border-[#45150b] shadow-xs'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Price Range */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2.5">
                  Price Range
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'all', label: 'All Prices' },
                    { id: 'under-10', label: 'Under $10' },
                    { id: '10-20', label: '$10 – $20' },
                    { id: '20-35', label: '$20 – $35' },
                    { id: '35-plus', label: '$35+' },
                  ].map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPriceBracket(p.id)}
                      className={`p-2.5 rounded-xl text-xs font-semibold text-center border transition-all ${
                        priceBracket === p.id
                          ? 'bg-[#df9487] text-white border-[#df9487] shadow-xs font-bold'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 4. Filter by Specific Inventory Category */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-stone-500">
                    Specific Category ({allRawCategories.length})
                  </label>
                  {selectedRawCategory !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setSelectedRawCategory('All')}
                      className="text-[11px] text-[#8c655d] hover:text-[#45150b] underline font-semibold"
                    >
                      Show All
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto p-1 border border-stone-200 rounded-xl bg-stone-50">
                  <button
                    type="button"
                    onClick={() => setSelectedRawCategory('All')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      selectedRawCategory === 'All'
                        ? 'bg-[#45150b] text-white shadow-xs'
                        : 'bg-white text-stone-700 border border-stone-200 hover:border-stone-400'
                    }`}
                  >
                    All ({products.length})
                  </button>
                  {allRawCategories.map(cat => (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => setSelectedRawCategory(cat.name)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                        selectedRawCategory === cat.name
                          ? 'bg-[#45150b] text-white shadow-xs font-bold'
                          : 'bg-white text-stone-700 border border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <span>{cat.name}</span>
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        selectedRawCategory === cat.name ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-500'
                      }`}>
                        {cat.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

            </div>

            {/* Sticky Bottom Actions */}
            <div className="p-4 border-t border-stone-200 bg-[#faf8f5] flex items-center gap-3">
              <button
                type="button"
                onClick={clearAllFilters}
                className="w-1/3 py-3 px-3 border border-stone-300 hover:border-stone-400 text-stone-700 rounded-xl text-xs font-bold transition-all text-center"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsFilterDrawerOpen(false);
                  scrollToCatalog();
                }}
                className="w-2/3 py-3 px-4 bg-[#df9487] hover:bg-[#d48476] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-[#df9487]/30 text-center active:scale-98"
              >
                Show {filtered.length} Product{filtered.length !== 1 ? 's' : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2X EXPANDED HIGH-DEFINITION PRODUCT SHOWCASE LIGHTBOX MODAL */}
      {showcaseProduct && (
        <div 
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 md:p-6 animate-fade-in"
          onClick={() => setShowcaseProduct(null)}
        >
          <div 
            className="bg-white rounded-3xl max-w-5xl w-full max-h-[94vh] sm:max-h-[90vh] overflow-y-auto shadow-2xl border border-stone-200 flex flex-col md:flex-row overflow-hidden relative"
            onClick={e => e.stopPropagation()}
          >
            {/* Close button */}
            <button
              type="button"
              onClick={() => setShowcaseProduct(null)}
              className="absolute top-3.5 right-3.5 z-30 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-stone-800 shadow-lg flex items-center justify-center transition-all hover:scale-110 border border-stone-200"
              title="Close preview (Esc)"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Crisp 1:1 Square HD Product Showcase Area */}
            <div className="md:w-3/5 lg:w-[60%] bg-[#faf7f2] aspect-square md:aspect-auto md:min-h-[500px] lg:min-h-[580px] flex items-center justify-center relative overflow-hidden select-none">
              
              {/* Zoom 2x Toggle Button */}
              <button
                type="button"
                onClick={() => setShowcaseZoom(prev => !prev)}
                className="absolute top-3 left-3 z-20 px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-stone-800 shadow-md text-xs font-bold flex items-center gap-1.5 border border-stone-200 transition-all hover:scale-105"
                title="Toggle 2x Zoom"
              >
                <ZoomIn className={`w-3.5 h-3.5 ${showcaseZoom ? 'text-[#9a4536]' : 'text-stone-700'}`} />
                <span>{showcaseZoom ? 'Reset Zoom' : 'Zoom 2x'}</span>
              </button>

              {showcaseProduct.imageUrl ? (
                <div 
                  className={`w-full h-full flex items-center justify-center transition-transform duration-300 ${
                    showcaseZoom ? 'scale-[2] cursor-zoom-out' : 'cursor-zoom-in'
                  }`}
                  onClick={() => setShowcaseZoom(prev => !prev)}
                  title={showcaseZoom ? 'Tap to reset zoom' : 'Tap to zoom 2x'}
                >
                  <img
                    src={showcaseProduct.imageUrl}
                    alt={showcaseProduct.name}
                    className="w-full h-full object-cover select-none"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center text-stone-400 py-16">
                  <ShoppingBag className="w-20 h-20 stroke-1 mb-2 text-stone-300" />
                  <span className="text-xs uppercase tracking-widest font-semibold text-stone-400">JAM Beauty Store</span>
                </div>
              )}
            </div>

            {/* Product Details & Actions */}
            <div className="md:w-2/5 lg:w-[40%] p-6 sm:p-8 flex flex-col justify-between bg-white overflow-y-auto">
              <div className="space-y-4">
                
                {/* Badges */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#efaa9b]/20 text-[#8c655d] uppercase tracking-wider">
                    {showcaseProduct.category || 'Beauty'}
                  </span>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                    ((Number(showcaseProduct.showroomQty) || 0) + (Number(showcaseProduct.storeroomQty) || 0)) > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'
                  }`}>
                    {((Number(showcaseProduct.showroomQty) || 0) + (Number(showcaseProduct.storeroomQty) || 0)) > 0 ? 'In Stock' : 'Order on Req'}
                  </span>
                </div>

                {/* Title & SKU */}
                <div>
                  <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[#3b1912] leading-tight">
                    {showcaseProduct.name}
                  </h3>

                  {showcaseProduct.barcode && (
                    <p className="text-xs text-stone-400 font-mono mt-1.5 flex items-center gap-1">
                      <span>Code:</span>
                      <strong className="text-stone-600">{showcaseProduct.barcode}</strong>
                    </p>
                  )}
                </div>

                {/* Dual Price Box */}
                <div className="p-4 sm:p-5 bg-[#faf8f5] rounded-2xl border border-[#f0ebe4]">
                  <span className="text-[11px] uppercase tracking-wider text-stone-500 font-bold block mb-1">
                    Price (USD & Liberian Dollars)
                  </span>
                  <div className="flex items-baseline gap-2.5 flex-wrap">
                    <span className="text-3xl sm:text-4xl font-extrabold text-[#3b1912]">
                      ${Number(showcaseProduct.retailPrice || 0).toFixed(2)}
                    </span>
                    <span className="text-sm sm:text-base font-bold text-stone-600">
                      (L${(Number(showcaseProduct.retailPrice || 0) * (exchangeRate || 197)).toLocaleString(undefined, { maximumFractionDigits: 0 })})
                    </span>
                  </div>
                  <span className="text-[10px] text-stone-400 font-medium mt-1 block">
                    Calculated at live store rate: 1 USD = {exchangeRate || 197} LRD
                  </span>
                </div>

                {/* Store Guarantee Checklist */}
                <div className="space-y-1.5 text-xs text-stone-600 pt-1">
                  <p className="flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>100% Authentic Guaranteed Product</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#df9487] flex-shrink-0" />
                    <span>Same-day Monrovia rider delivery available</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-stone-400 flex-shrink-0" />
                    <span>In-store pickup at SKD Boulevard Junction</span>
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-3 pt-6 mt-6 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => {
                    addToBag(showcaseProduct);
                    setIsBagOpen(true);
                    setShowcaseProduct(null);
                  }}
                  className="w-full py-3.5 px-5 bg-[#df9487] hover:bg-[#d48476] active:scale-98 text-white rounded-xl text-sm font-bold uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Add to Shopping Bag</span>
                </button>

                <a
                  href={`https://wa.me/${cleanWhatsAppPhone(businessWhatsApp)}?text=${encodeURIComponent(`Hi JAM Beauty Store! I'm interested in: ${showcaseProduct.name} (Code: ${showcaseProduct.barcode || ''}) priced at $${showcaseProduct.retailPrice}. Is it in stock?`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 px-5 bg-[#25D366]/10 hover:bg-[#25D366]/20 text-[#128C7E] rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-[#25D366]" />
                  <span>Inquire on WhatsApp</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
