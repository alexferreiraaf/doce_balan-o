'use client';

import { useProducts } from '@/app/lib/hooks/use-products';
import { useProductCategories } from '@/app/lib/hooks/use-product-categories';
import type { AppSettings, DayOfWeek, Product, ProductSize, ProductCategory } from '@/app/lib/types';
import { useMemo, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { Card, CardContent, CardHeader } from '../ui/card';
import { Button } from '../ui/button';
import { Package, ShoppingCart, Tag, Trash2, X, Plus, Minus, Flame, Clock, Percent, ChevronDown, ChevronRight, MapPin, MessageCircle } from 'lucide-react';
import Image from 'next/image';
import { formatCurrency, getProductMinOrderQuantity, isChristmasEveOnlyProduct } from '@/lib/utils';
import { WhiskIcon } from '../icons/whisk-icon';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '../ui/sheet';
import { ScrollArea } from '../ui/scroll-area';
import { AddTransactionSheet } from '../dashboard/add-transaction-sheet';
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { useSettings } from '@/app/lib/hooks/use-settings';
import { Alert, AlertDescription, AlertTitle } from '../ui/alert';
import { ThemeToggle } from '../layout/theme-toggle';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';
import { cn } from '@/lib/utils';
import { useUser, useAuth } from '@/firebase';
import { signInAnonymously } from 'firebase/auth';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../ui/dialog';
import { Badge } from '../ui/badge';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '../ui/carousel';
import Autoplay from 'embla-carousel-autoplay';
import { OrderProgressBar } from './order-progress-bar';
import { useOrderTracking } from '@/app/lib/hooks/use-order-tracking';
import type { Transaction } from '@/app/lib/types';
import Loading from '@/app/loja/loading';


interface CartItem extends Product {
  quantity: number;
}

const weekDayMap: Record<number, DayOfWeek> = {
  0: 'sunday',
  1: 'monday',
  2: 'tuesday',
  3: 'wednesday',
  4: 'thursday',
  5: 'friday',
  6: 'saturday',
};

interface StorefrontClientProps {
  initialProducts?: Product[];
  initialCategories?: ProductCategory[];
  initialSettings?: AppSettings;
}

export function StorefrontClient({
  initialProducts,
  initialCategories,
  initialSettings,
}: StorefrontClientProps = {}) {
  const { products: fetchedProducts, loading: productsLoading } = useProducts();
  const { categories: fetchedCategories, loading: categoriesLoading } = useProductCategories();
  const { settings: fetchedSettings, loading: settingsLoading } = useSettings();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const { toast } = useToast();
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [showPromotions, setShowPromotions] = useState(false);
  
  const autoplayPlugin = useRef(
    Autoplay({ delay: 5000, stopOnInteraction: false })
  );

  // State for size selection
  const [selectedProductForSizes, setSelectedProductForSizes] = useState<Product | null>(null);

  const { user, isUserLoading } = useUser();
  const auth = useAuth();
  const [isClient, setIsClient] = useState(false);
  
  // Tracking state
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [activeOrderUserId, setActiveOrderUserId] = useState<string | null>(null);
  const { transaction: activeOrder } = useOrderTracking(activeOrderId, activeOrderUserId);
  const searchParams = useSearchParams();
  const hasHandledDeepLink = useRef(false);

  const hasInitialProducts = initialProducts && initialProducts.length > 0;
  const hasInitialCategories = initialCategories && initialCategories.length > 0;
  const hasInitialSettings = initialSettings && Object.keys(initialSettings).length > 0;

  const products = (productsLoading && hasInitialProducts) ? initialProducts : fetchedProducts;
  const categories = (categoriesLoading && hasInitialCategories) ? initialCategories : fetchedCategories;
  const settings = (settingsLoading && hasInitialSettings) ? initialSettings : fetchedSettings;

  const isProductsLoading = productsLoading && !hasInitialProducts;
  const isCategoriesLoading = categoriesLoading && !hasInitialCategories;
  const isSettingsLoading = settingsLoading && !hasInitialSettings;
  const loading = isProductsLoading || isCategoriesLoading || isSettingsLoading;

  const [storeStatus, setStoreStatus] = useState<{ isOpen: boolean; message: string; isStatusLoading: boolean }>({
    isOpen: false,
    message: 'Verificando horário...',
    isStatusLoading: true,
  });

  useEffect(() => {
    if (!isClient || isSettingsLoading) {
      setStoreStatus(prev => ({...prev, isStatusLoading: true}));
      return;
    }

    const getStatus = (): { isOpen: boolean; message: string } => {
      if (!settings?.openingHours) {
        return { isOpen: true, message: '' };
      }
    
      const now = new Date();
      const currentDay = weekDayMap[now.getDay()];
      const todaySettings = settings.openingHours[currentDay];
    
      if (!todaySettings || !todaySettings.enabled) {
        return { isOpen: false, message: 'Hoje estamos fechados.' };
      }
    
      const [openHour, openMinute] = todaySettings.open.split(':').map(Number);
      const [closeHour, closeMinute] = todaySettings.close.split(':').map(Number);
      
      const openTime = new Date();
      openTime.setHours(openHour, openMinute, 0, 0);
    
      const closeTime = new Date();
      closeTime.setHours(closeHour, closeMinute, 0, 0);
    
      if (now >= openTime && now < closeTime) {
        return { isOpen: true, message: '' };
      } else if (now < openTime) {
        return { isOpen: false, message: `Abrimos hoje às ${todaySettings.open}.` };
      } else {
         return { isOpen: false, message: `Fechamos hoje às ${todaySettings.close}.` };
      }
    };

    setStoreStatus({ ...getStatus(), isStatusLoading: false });
  }, [settings, isSettingsLoading, isClient]);

  useEffect(() => {
    const productIdFromQuery = searchParams.get('p');
    if (!isProductsLoading && !storeStatus.isStatusLoading && productIdFromQuery && !hasHandledDeepLink.current && products.length > 0) {
      const product = products.find(p => p.id === productIdFromQuery);
      if (product) {
        handleAddToCart(product);
      }
      // Always mark as handled if it's no longer loading, even if not found, to avoid infinite loops
      hasHandledDeepLink.current = true;
    }
  }, [isProductsLoading, storeStatus.isStatusLoading, products, searchParams]);

  useEffect(() => {
    setIsClient(true);
    // Load tracking from localStorage
    if (typeof window !== 'undefined') {
      const savedOrderId = localStorage.getItem('lastOrderId');
      const savedUserId = localStorage.getItem('lastOrderUserId');
      if (savedOrderId && savedUserId) {
        setActiveOrderId(savedOrderId);
        setActiveOrderUserId(savedUserId);
      }

      // Load cart from localStorage
      const savedCart = localStorage.getItem('storeCart');
      if (savedCart) {
        try {
          const parsed: CartItem[] = JSON.parse(savedCart);
          const normalizedCart = parsed.map(item => {
            const minQty = getProductMinOrderQuantity(item);
            return item.quantity < minQty ? { ...item, quantity: minQty } : item;
          });
          setCart(normalizedCart);
        } catch (e) {
          console.error('Failed to parse saved cart', e);
        }
      }
    }
  }, []);

  useEffect(() => {
    if (isClient && cart.length > 0) {
      localStorage.setItem('storeCart', JSON.stringify(cart));
    } else if (isClient && cart.length === 0) {
      localStorage.removeItem('storeCart');
    }
  }, [cart, isClient]);

  useEffect(() => {
    if (auth && !isUserLoading && !user) {
      signInAnonymously(auth).catch((error) => {
        console.error('Failed to sign in anonymously', error);
      });
    }
  }, [auth, user, isUserLoading]);

  const { promotionalProducts, featuredProducts, bestSellerThreshold, regularProducts } = useMemo(() => {
    if (products.length === 0) {
      return { promotionalProducts: [], featuredProducts: [], bestSellerThreshold: 0, regularProducts: [] };
    }

    const availableProducts = products.filter(p => p.isAvailable ?? true);

    const promotions = availableProducts.filter(p => p.isPromotion);
    const featured = availableProducts.filter(p => p.isFeatured).slice(0, 12);

    const salesCounts = availableProducts.map(p => p.salesCount || 0).sort((a, b) => b - a);
    const threshold = salesCounts.length > 3 ? salesCounts[2] : 0;
    
    return { 
      promotionalProducts: promotions,
      featuredProducts: featured,
      bestSellerThreshold: threshold,
      regularProducts: availableProducts,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (selectedCategoryId === 'all') {
      return regularProducts;
    }
    return regularProducts.filter(p => p.categoryId === selectedCategoryId);
  }, [regularProducts, selectedCategoryId]);

  const visibleCategories = useMemo(() => {
    return categories.filter(category => {
      return regularProducts.some(product => product.categoryId === category.id);
    });
  }, [categories, regularProducts]);

  const isChristmasThemeActive = useMemo(() => {
    if (selectedCategoryId === 'all') return false;
    const selectedCat = categories.find(c => c.id === selectedCategoryId);
    return Boolean(selectedCat && selectedCat.name.trim().toLowerCase().includes('natal'));
  }, [categories, selectedCategoryId]);

  const cartTotal = useMemo(() => {
    return cart.reduce((total, item) => total + (item.promotionalPrice ?? item.price) * item.quantity, 0);
  }, [cart]);

  const totalItems = useMemo(() => {
    return cart.reduce((total, item) => total + item.quantity, 0);
  }, [cart]);

  const getCartItemMinQuantity = (item?: CartItem): number => {
    if (!item) return 1;
    const matchedProduct = products.find(
      (p) => p.id === item.id || item.id.startsWith(`${p.id}-`)
    );
    return getProductMinOrderQuantity(matchedProduct ?? item);
  };

  useEffect(() => {
    if (!isClient || products.length === 0) return;
    setCart((currentCart) => {
      let changed = false;
      const updated = currentCart.map((item) => {
        const matchedProduct = products.find(
          (p) => p.id === item.id || item.id.startsWith(`${p.id}-`)
        );
        const minQty = getProductMinOrderQuantity(matchedProduct ?? item);
        if (item.quantity < minQty) {
          changed = true;
          return {
            ...item,
            hasMinOrder: matchedProduct?.hasMinOrder ?? item.hasMinOrder,
            minOrderQuantity: matchedProduct?.minOrderQuantity ?? item.minOrderQuantity,
            quantity: minQty,
          };
        }
        return item;
      });
      return changed ? updated : currentCart;
    });
  }, [products, isClient]);

  const handleAddToCart = (product: Product, size?: ProductSize) => {
    if (product.isAvailable === false) {
      toast({
       variant: 'destructive',
       title: 'Produto em Falta!',
       description: 'Este item não está disponível no momento.',
     });
     return;
   }
    if (storeStatus.isStatusLoading || !storeStatus.isOpen) {
       toast({
        variant: 'destructive',
        title: 'Loja Fechada!',
        description: storeStatus.message,
      });
      return;
    }

    // Se o produto tem tamanhos e nenhum foi escolhido ainda
    if (product.sizes && product.sizes.length > 0 && !size) {
      setSelectedProductForSizes(product);
      return;
    }

    const hasPromo = !size && product.isPromotion && product.promotionalPrice != null && product.promotionalPrice >= 0;
    const isPromoSize = size?.name === "Promoção";
    const effectivePrice = size ? size.price : (hasPromo ? product.promotionalPrice! : product.price);

    const finalProduct = {
      ...product,
      name: size ? `${product.name} (${size.name})` : (hasPromo ? `${product.name} (Promoção)` : product.name),
      price: effectivePrice,
      id: size ? `${product.id}-${size.name}` : (hasPromo ? `${product.id}-promo` : product.id),
      promotionalPrice: (hasPromo || isPromoSize) ? effectivePrice : undefined,
    };

    const minQty = getProductMinOrderQuantity(product);

    setCart(currentCart => {
      const existingItem = currentCart.find(item => item.id === finalProduct.id);
      if (existingItem) {
        return currentCart.map(item =>
          item.id === finalProduct.id ? { ...item, quantity: Math.max(minQty, item.quantity + 1) } : item
        );
      }
      return [...currentCart, { ...finalProduct, quantity: minQty }];
    });

    setSelectedProductForSizes(null);
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (productId: string, quantity: number) => {
    if (quantity > 0) {
      const targetItem = cart.find(item => item.id === productId);
      const minQty = getCartItemMinQuantity(targetItem);
      if (quantity < minQty) {
        toast({
          title: 'Quantidade mínima',
          description: `Este produto possui pedido mínimo de ${minQty} unidades.`,
        });
        return;
      }
    }

    setCart(currentCart => {
      if (quantity <= 0) {
        return currentCart.filter(item => item.id !== productId);
      }
      return currentCart.map(item =>
        item.id === productId ? { ...item, quantity } : item
      );
    });
  };

  const handleFinalizeClick = () => {
    const invalidItem = cart.find(item => item.quantity < getCartItemMinQuantity(item));
    if (invalidItem) {
      const minQty = getCartItemMinQuantity(invalidItem);
      toast({
        variant: 'destructive',
        title: 'Quantidade mínima não atingida',
        description: `O produto "${invalidItem.name}" exige pedido mínimo de ${minQty} unidades.`,
      });
      setCart(currentCart => currentCart.map(item => {
        const min = getCartItemMinQuantity(item);
        return item.quantity < min ? { ...item, quantity: min } : item;
      }));
      return;
    }
    if (storeStatus.isStatusLoading || !storeStatus.isOpen) {
      toast({
        variant: 'destructive',
        title: 'Loja Fechada!',
        description: storeStatus.message,
      });
      return;
    }
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  }

  const handleSaleFinalized = (transaction: Transaction) => {
    setIsCheckoutOpen(false);
    setCart([]);
    
    // Save for tracking
    setActiveOrderId(transaction.id);
    setActiveOrderUserId(transaction.userId);
    localStorage.setItem('lastOrderId', transaction.id);
    localStorage.setItem('lastOrderUserId', transaction.userId);
    localStorage.removeItem('storeCart');

    toast({
      title: "Pedido Recebido!",
      description: "Seu pedido foi enviado. Acompanhe o progresso no topo da página.",
    });
  };

  const handleClearTracking = () => {
    setActiveOrderId(null);
    setActiveOrderUserId(null);
    localStorage.removeItem('lastOrderId');
    localStorage.removeItem('lastOrderUserId');
  }

  const handleWhatsappClick = () => {
    if (!storeStatus.isOpen) {
        toast({
            variant: "destructive",
            title: "Loja Fechada",
            description: "No momento não estamos disponíveis no WhatsApp."
        });
        return;
    }
    const cleanPhone = settings?.phone?.replace(/\D/g, '') || '';
    if (cleanPhone) {
      const message = encodeURIComponent('Olá, gostaria de fazer um pedido!');
      window.open(`https://wa.me/55${cleanPhone}?text=${message}`, '_blank');
    } else {
      toast({
          variant: "destructive",
          title: "Número indisponível",
          description: "O WhatsApp da loja não foi configurado."
      });
    }
  }

  if (loading) {
    return <Loading />;
  }

  const ProductCard = ({ product }: { product: Product }) => {
    const isBestSeller = (product.salesCount || 0) > 0 && (product.salesCount || 0) >= bestSellerThreshold;
    const hasPromo = product.isPromotion && product.promotionalPrice != null && product.promotionalPrice >= 0;
    const hasSizes = product.sizes && product.sizes.length > 0;
    const lowestPrice = hasSizes ? Math.min(...product.sizes!.map(s => s.price)) : product.price;
    const displayPrice = hasPromo ? product.promotionalPrice! : lowestPrice;
    const isAvailable = product.isAvailable ?? true;
    const minQty = getProductMinOrderQuantity(product);
    const productCat = categories.find(c => c.id === product.categoryId);
    const isChristmasProduct = isChristmasThemeActive || Boolean(productCat && productCat.name.trim().toLowerCase().includes('natal'));
    
    return (
       <Card className={cn(
         "overflow-hidden flex flex-col group h-full transition-all duration-300",
         !isAvailable && "opacity-60",
         isChristmasThemeActive && "border-2 border-amber-400/80 bg-gradient-to-b from-white via-red-50/60 to-amber-50/40 dark:from-zinc-900 dark:via-red-950/40 dark:to-emerald-950/30 shadow-[0_10px_28px_rgba(185,28,28,0.22)] hover:shadow-[0_14px_34px_rgba(220,38,38,0.32)] hover:-translate-y-1"
       )}>
            <CardHeader className="p-0">
                <div className="aspect-square bg-muted flex items-center justify-center relative">
                    {!isAvailable && (
                        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-20">
                            <p className="text-white font-bold text-lg">Em Falta</p>
                        </div>
                    )}
                    <div className="absolute top-2 left-2 z-10 flex flex-col gap-1">
                        {isChristmasProduct && (
                            <div className="bg-gradient-to-r from-red-700 via-red-600 to-green-700 text-white border border-amber-300 text-xs font-bold py-1 px-2.5 rounded-full flex items-center gap-1 shadow-md">
                                <span>🎄</span>
                                Especial de Natal
                            </div>
                        )}
                        {isBestSeller && (
                            <div className="bg-black/70 text-white text-xs font-bold py-1 px-2 rounded-full flex items-center gap-1">
                                <Flame className="w-3 h-3 text-orange-400"/>
                                Mais Pedido
                            </div>
                        )}
                        {hasPromo && (
                           <div className="bg-red-600 text-white text-xs font-bold py-1 px-2 rounded-full flex items-center gap-1">
                                <Percent className="w-3 h-3"/>
                                Promoção
                            </div>
                        )}
                    </div>
                {product.imageUrl ? (
                    <Image src={product.imageUrl} alt={product.name} layout="fill" objectFit="cover" className="group-hover:scale-105 transition-transform duration-300" />
                ) : (
                    <Package className="w-16 h-16 text-muted-foreground" />
                )}
                </div>
            </CardHeader>
            <CardContent className="p-4 flex flex-col flex-grow">
                <div className="flex-grow">
                    <h3 className={cn("font-semibold text-lg leading-tight", isChristmasThemeActive && "text-red-950 dark:text-amber-100")}>
                      {product.name}
                    </h3>
                    {minQty > 1 && (
                        <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mt-1">
                            Pedido mínimo: {minQty} unidades
                        </p>
                    )}
                    {isChristmasEveOnlyProduct(product.name) && (
                        <p className="text-xs font-semibold text-red-700 dark:text-amber-300 mt-1.5 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            Exclusivo p/ 24/12 das 16:00 às 18:00
                        </p>
                    )}
                </div>
                <div className="flex justify-between items-end mt-4">
                    <div className="flex flex-col items-start">
                        {hasPromo && (
                            <p className="text-sm text-muted-foreground line-through">{formatCurrency(product.price)}</p>
                        )}
                        <p className={cn("text-xl font-bold text-primary", isChristmasThemeActive && "text-red-700 dark:text-amber-400")}>
                          {hasSizes && !hasPromo ? `A partir de ` : ''}
                          {formatCurrency(displayPrice)}
                        </p>
                    </div>
                    <Button
                      variant={isChristmasThemeActive ? "default" : "outline"}
                      size="sm"
                      onClick={() => handleAddToCart(product)}
                      disabled={!isAvailable}
                      className={cn(
                        isChristmasThemeActive && "rounded-full font-bold bg-gradient-to-b from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white border border-amber-300 shadow-[0_3px_0_0_#14532d,0_4px_10px_rgba(220,38,38,0.3)] active:translate-y-0.5"
                      )}
                    >
                        <ShoppingCart className="w-4 h-4 mr-2" />
                        {isChristmasThemeActive ? 'Pedir 🎁' : 'Pedir'}
                    </Button>
                </div>
            </CardContent>
        </Card>
    )
  }

  const pageSnowflakes = [
    { left: '3%', delay: '0s', duration: '9s', size: 'text-base', char: '❄' },
    { left: '9%', delay: '2.5s', duration: '11s', size: 'text-xs', char: '•' },
    { left: '15%', delay: '1.2s', duration: '8.5s', size: 'text-sm', char: '❅' },
    { left: '22%', delay: '4.1s', duration: '10s', size: 'text-lg', char: '❄' },
    { left: '28%', delay: '0.7s', duration: '12s', size: 'text-xs', char: '•' },
    { left: '35%', delay: '3.3s', duration: '9.5s', size: 'text-base', char: '❆' },
    { left: '42%', delay: '1.8s', duration: '10.5s', size: 'text-sm', char: '❄' },
    { left: '49%', delay: '5.0s', duration: '8.8s', size: 'text-xs', char: '•' },
    { left: '56%', delay: '0.4s', duration: '11.2s', size: 'text-lg', char: '❄' },
    { left: '63%', delay: '2.9s', duration: '9.2s', size: 'text-sm', char: '❅' },
    { left: '70%', delay: '1.5s', duration: '10.8s', size: 'text-xs', char: '•' },
    { left: '77%', delay: '3.8s', duration: '8.6s', size: 'text-base', char: '❄' },
    { left: '84%', delay: '0.9s', duration: '11.5s', size: 'text-sm', char: '❆' },
    { left: '91%', delay: '4.5s', duration: '9.8s', size: 'text-lg', char: '❄' },
    { left: '96%', delay: '2.1s', duration: '10.2s', size: 'text-xs', char: '•' },
  ];

  return (
    <div className="space-y-12 pb-24 relative z-10">
      {/* Tema de Natal: Fundo Festivo, Luzes Pisca-Pisca e Neve Caindo na Página */}
      {isChristmasThemeActive && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 -z-10 pointer-events-none transition-opacity duration-500 bg-gradient-to-b from-[#450a0a] via-[#7f1d1d] to-[#052e16]"
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(251,191,36,0.18),transparent_45%),radial-gradient(circle_at_80%_30%,rgba(220,38,38,0.28),transparent_50%),radial-gradient(circle_at_50%_85%,rgba(21,128,61,0.32),transparent_55%)]" />
          </div>

          <div aria-hidden="true" className="fixed inset-0 pointer-events-none z-40 overflow-hidden">
            {pageSnowflakes.map((flake, idx) => (
              <span
                key={idx}
                className={cn(
                  "absolute top-0 text-white/85 drop-shadow-[0_0_6px_rgba(255,255,255,0.9)] animate-page-snow",
                  flake.size
                )}
                style={{
                  left: flake.left,
                  animationDelay: flake.delay,
                  animationDuration: flake.duration,
                }}
              >
                {flake.char}
              </span>
            ))}
          </div>
        </>
      )}

      {isClient && activeOrder && (
        <OrderProgressBar 
            transaction={activeOrder} 
            onClose={handleClearTracking} 
        />
      )}

      <div className="w-full bg-[#111] dark:bg-black rounded-xl sm:rounded-2xl p-5 sm:p-6 text-white shadow-xl relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-6 border border-white/5">
        {settings?.coverImageUrl && (
          <>
            <Image src={settings.coverImageUrl} alt="Capa" fill style={{ objectFit: 'cover' }} className="opacity-90 object-center" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111] via-[#111]/80 to-[#111]/20 sm:bg-gradient-to-r sm:from-[#111]/95 sm:via-[#111]/40 sm:to-transparent pointer-events-none z-0" />
          </>
        )}
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/20 rounded-full blur-3xl pointer-events-none z-0" />
        <div className="flex flex-col-reverse sm:flex-row gap-6 sm:gap-8 justify-between w-full relative z-10">
          <div className="flex flex-col justify-center gap-4">
            <div>
               <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-2">{settings?.storeName || 'Doçuras da Fran'}</h1>
               <p className="text-sm text-zinc-400 flex items-center gap-1.5 mb-1"><MapPin className="w-4 h-4 text-primary shrink-0"/> {settings?.address || 'Andradas, MG'}</p>
               <p className="text-sm text-zinc-400 flex items-center gap-1.5 mb-3"><Package className="w-4 h-4 text-primary shrink-0"/> Retirada ou Entrega</p>
               {settings?.phone && (
                 <Button 
                   variant="outline" 
                   size="sm" 
                   className="bg-emerald-600 hover:bg-emerald-700 text-white border-none w-fit font-bold shadow-md opacity-90 hover:opacity-100 disabled:opacity-50 disabled:cursor-not-allowed h-8"
                   onClick={handleWhatsappClick}
                   disabled={!storeStatus.isOpen && !storeStatus.isStatusLoading}
                 >
                   <MessageCircle className="w-4 h-4 mr-2" />
                   Falar no WhatsApp
                 </Button>
               )}
            </div>
            
            <div className="flex items-center gap-4 text-sm font-medium">
               {!storeStatus.isStatusLoading && (
                 storeStatus.isOpen ? (
                   <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold border-none px-3 py-1 shadow-md shadow-emerald-900/20">
                     Aberto
                   </Badge>
                 ) : (
                   <Badge className="bg-red-500 hover:bg-red-600 text-white font-bold border-none px-3 py-1 shadow-md shadow-red-900/20 flex items-center gap-1">
                     <X className="w-3 h-3"/> Fechado
                   </Badge>
                 )
               )}
               
               <div className="flex flex-col text-zinc-400 text-xs gap-0.5 font-semibold">
                  {!storeStatus.isOpen && !storeStatus.isStatusLoading && (
                    <span className="text-red-300">{storeStatus.message}</span>
                  )}
               </div>
            </div>
          </div>

          <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between gap-4">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden shadow-lg border border-white/10 shrink-0 bg-white">
               <Image src={settings?.logoUrl || "/logo.png"} alt="Doçuras da Fran" layout="fill" objectFit="contain" className="p-1" />
            </div>
            <div className="flex items-center gap-3">
              <Button 
                variant="secondary" 
                size="sm"
                className={`relative bg-primary/20 text-primary-foreground hover:bg-primary/30 border border-primary/30 transition-all duration-300 ${
                  promotionalProducts.length > 0 
                    ? (showPromotions 
                        ? 'font-bold shadow-md' 
                        : 'animate-pulse font-bold scale-105') 
                    : ''
                }`} 
                onClick={() => setShowPromotions(!showPromotions)} 
                aria-expanded={showPromotions}
              >
                {promotionalProducts.length > 0 && !showPromotions && (
                  <span className="absolute -top-1 -right-1 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                  </span>
                )}
                <Percent className="w-4 h-4 mr-2" />
                Promoções
              </Button>
              <div className="bg-white/10 backdrop-blur-sm rounded-md overflow-hidden border border-white/5">
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>
      </div>

      <Collapsible open={showPromotions} className="w-full">
        <CollapsibleContent className="animate-in fade-in-0 zoom-in-95">
            {promotionalProducts.length > 0 ? (
                <div className='space-y-4'>
                    <h2 className="text-2xl font-bold tracking-tight">✨ Promoções</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {promotionalProducts.map((product) => (
                        <ProductCard key={product.id} product={product} />
                    ))}
                    </div>
                </div>
            ) : (
                <div className="text-center py-10 text-muted-foreground bg-muted/50 rounded-lg">
                <p className="font-semibold">Nenhuma promoção ativa no momento.</p>
                <p className="text-sm">Volte em breve para conferir as novidades!</p>
                </div>
            )}
        </CollapsibleContent>
      </Collapsible>

      {products.length === 0 ? (
        <div className="text-center py-20">
            <Package className="w-16 h-16 mx-auto text-muted-foreground" />
            <h2 className="mt-4 text-2xl font-semibold">Nenhum produto no cardápio</h2>
            <p className="mt-2 text-muted-foreground">Volte em breve para ver nossas delícias!</p>
        </div>
      ) : (
        <div className="space-y-12">
            {featuredProducts.length > 0 && !isChristmasThemeActive && (
                <div className="space-y-4">
                    <h2 className="text-2xl font-bold tracking-tight">✨ Destaques da Casa</h2>
                    <Carousel
                      plugins={[autoplayPlugin.current]}
                      opts={{
                        align: "start",
                        loop: true,
                      }}
                      className="w-full relative"
                      onMouseEnter={autoplayPlugin.current.stop}
                      onMouseLeave={autoplayPlugin.current.reset}
                    >
                      <CarouselContent className="-ml-4 sm:-ml-6 py-2">
                        {featuredProducts.map((product) => (
                          <CarouselItem key={product.id} className="pl-4 sm:pl-6 basis-[85%] sm:basis-1/2 lg:basis-1/3">
                             <ProductCard product={product} />
                          </CarouselItem>
                        ))}
                      </CarouselContent>
                      <div className="hidden sm:block">
                        <CarouselPrevious className="-left-4 sm:-left-12" />
                        <CarouselNext className="-right-4 sm:-right-12" />
                      </div>
                    </Carousel>
                </div>
            )}
          
            <div className='space-y-6'>
                {isChristmasThemeActive ? (
                    <div className="relative overflow-hidden rounded-2xl border-2 border-amber-300/90 bg-gradient-to-r from-red-900 via-red-700 to-green-900 p-6 sm:p-8 text-white shadow-[0_10px_30px_rgba(0,0,0,0.35)] animate-in fade-in-0 zoom-in-95 duration-300">
                        <div className="absolute -top-10 -right-10 w-44 h-44 bg-amber-400/20 rounded-full blur-2xl pointer-events-none" />
                        <div className="absolute -bottom-10 -left-10 w-44 h-44 bg-emerald-400/20 rounded-full blur-2xl pointer-events-none" />
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div className="space-y-2">
                                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-amber-200 text-xs font-bold uppercase tracking-wider">
                                    <span>🎅</span> Edição Especial de Fim de Ano <span>❄️</span>
                                </div>
                                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)] flex items-center gap-2 flex-wrap">
                                    <span>🎄</span> Cardápio Mágico de Natal <span>🎁</span>
                                </h2>
                                <p className="text-sm sm:text-base text-amber-100/95 max-w-2xl">
                                    Celebre o Natal com nossas sobremesas artesanais preparadas especialmente para adoçar a sua ceia e presentear quem você ama!
                                </p>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedCategoryId('all')}
                                className="rounded-full font-bold bg-white/15 hover:bg-white/25 text-white border-amber-300/80 shrink-0 self-start sm:self-center backdrop-blur-sm"
                            >
                                ← Ver todo o cardápio
                            </Button>
                        </div>
                    </div>
                ) : (
                    <h2 className="text-2xl font-bold tracking-tight">Todos os Produtos</h2>
                )}
                <div className="flex flex-wrap gap-2.5">
                    <Button
                        variant={selectedCategoryId === 'all' ? 'default' : 'outline'}
                        size="sm"
                        className={cn(
                            "rounded-full font-semibold px-4 transition-all duration-150 select-none",
                            selectedCategoryId === 'all'
                                ? "bg-gradient-to-b from-primary via-primary to-primary/90 text-primary-foreground border border-primary/80 shadow-[0_4px_0_0_rgba(80,10,45,0.45),0_6px_12px_rgba(157,23,77,0.3)] hover:brightness-105 hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_0_rgba(80,10,45,0.45)]"
                                : "bg-gradient-to-b from-white to-pink-50/90 dark:from-zinc-800 dark:to-zinc-900 text-foreground border border-pink-200/90 dark:border-zinc-700 shadow-[0_4px_0_0_rgba(180,110,140,0.35),0_5px_10px_rgba(0,0,0,0.06)] hover:bg-white hover:text-primary hover:-translate-y-0.5 hover:shadow-[0_5px_0_0_rgba(180,110,140,0.4),0_7px_14px_rgba(0,0,0,0.1)] active:translate-y-0.5 active:shadow-[0_1px_0_0_rgba(180,110,140,0.35)]"
                        )}
                        onClick={() => setSelectedCategoryId('all')}
                    >
                        Todas as categorias
                    </Button>
                    {visibleCategories.map(category => {
                        const isSelected = selectedCategoryId === category.id;
                        const isChristmas = category.name.trim().toLowerCase().includes('natal');

                        if (isChristmas) {
                            const buttonSnowflakes = [
                                { left: '8%', delay: '0s', duration: '2.2s', size: 'text-[9px]', char: '❄' },
                                { left: '20%', delay: '0.9s', duration: '1.8s', size: 'text-[7px]', char: '•' },
                                { left: '34%', delay: '0.4s', duration: '2.5s', size: 'text-[8px]', char: '❄' },
                                { left: '48%', delay: '1.3s', duration: '2.0s', size: 'text-[7px]', char: '•' },
                                { left: '62%', delay: '0.2s', duration: '2.3s', size: 'text-[9px]', char: '❄' },
                                { left: '76%', delay: '1.1s', duration: '1.9s', size: 'text-[7px]', char: '•' },
                                { left: '89%', delay: '0.6s', duration: '2.4s', size: 'text-[8px]', char: '❄' },
                            ];

                            return (
                                <Button
                                    key={category.id}
                                    variant={isSelected ? 'default' : 'outline'}
                                    size="sm"
                                    className={cn(
                                        "rounded-full font-bold px-4 transition-all duration-150 select-none relative overflow-hidden group",
                                        isSelected
                                            ? "bg-gradient-to-b from-red-600 via-red-700 to-green-800 text-white border-2 border-amber-300 ring-2 ring-amber-400/50 shadow-[0_4px_0_0_#14532d,0_6px_14px_rgba(220,38,38,0.45)] hover:brightness-110 hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_0_#14532d]"
                                            : "bg-gradient-to-b from-red-500 via-red-600 to-red-700 text-white border-2 border-amber-300/90 shadow-[0_4px_0_0_#15803d,0_5px_12px_rgba(220,38,38,0.3)] hover:from-red-500 hover:to-red-600 hover:text-amber-100 hover:-translate-y-0.5 hover:shadow-[0_5px_0_0_#15803d,0_7px_16px_rgba(220,38,38,0.4)] active:translate-y-0.5 active:shadow-[0_1px_0_0_#15803d]"
                                    )}
                                    onClick={() => setSelectedCategoryId(category.id)}
                                >
                                    {/* Camada de neve caindo dentro do botão */}
                                    <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                                        {buttonSnowflakes.map((flake, idx) => (
                                            <span
                                                key={idx}
                                                className={cn(
                                                    "absolute top-0 text-white/90 drop-shadow-[0_0_2px_rgba(255,255,255,0.8)] animate-btn-snow",
                                                    flake.size
                                                )}
                                                style={{
                                                    left: flake.left,
                                                    animationDelay: flake.delay,
                                                    animationDuration: flake.duration,
                                                }}
                                            >
                                                {flake.char}
                                            </span>
                                        ))}
                                    </span>

                                    <span className="relative z-10 mr-1.5 text-sm leading-none">🎄</span>
                                    <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">{category.name}</span>
                                    <span className="relative z-10 ml-1.5 text-xs leading-none">✨</span>
                                </Button>
                            );
                        }

                        return (
                            <Button
                                key={category.id}
                                variant={isSelected ? 'default' : 'outline'}
                                size="sm"
                                className={cn(
                                    "rounded-full font-semibold px-4 transition-all duration-150 select-none",
                                    isSelected
                                        ? "bg-gradient-to-b from-primary via-primary to-primary/90 text-primary-foreground border border-primary/80 shadow-[0_4px_0_0_rgba(80,10,45,0.45),0_6px_12px_rgba(157,23,77,0.3)] hover:brightness-105 hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[0_1px_0_0_rgba(80,10,45,0.45)]"
                                        : "bg-gradient-to-b from-white to-pink-50/90 dark:from-zinc-800 dark:to-zinc-900 text-foreground border border-pink-200/90 dark:border-zinc-700 shadow-[0_4px_0_0_rgba(180,110,140,0.35),0_5px_10px_rgba(0,0,0,0.06)] hover:bg-white hover:text-primary hover:-translate-y-0.5 hover:shadow-[0_5px_0_0_rgba(180,110,140,0.4),0_7px_14px_rgba(0,0,0,0.1)] active:translate-y-0.5 active:shadow-[0_1px_0_0_rgba(180,110,140,0.35)]"
                                )}
                                onClick={() => setSelectedCategoryId(category.id)}
                            >
                                {category.name}
                            </Button>
                        );
                    })}
                </div>
            
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {filteredProducts.map(product => (
                        <ProductCard key={product.id} product={product} />
                    ))}
                </div>
            </div>
        </div>
      )}

      {/* Floating Cart Button */}
      {totalItems > 0 && !isCartOpen && (
        <div className="fixed bottom-6 right-6 z-50">
          <Button size="lg" className="rounded-full shadow-lg h-16" onClick={() => setIsCartOpen(true)}>
            <ShoppingCart className="w-6 h-6 mr-3" />
            <div className="text-left">
              <span className="font-bold">{totalItems} {totalItems > 1 ? 'itens' : 'item'}</span>
              <div className="text-sm">{formatCurrency(cartTotal)}</div>
            </div>
          </Button>
        </div>
      )}

      {/* Modal para Seleção de Tamanho */}
      <Dialog open={!!selectedProductForSizes} onOpenChange={(open) => !open && setSelectedProductForSizes(null)}>
        <DialogContent className="max-w-[92vw] sm:max-w-md overflow-hidden">
          <DialogHeader>
            <DialogTitle>Escolha o Tamanho</DialogTitle>
            <DialogDescription className="break-words">
              Selecione a opção desejada para <strong>{selectedProductForSizes?.name}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-4 w-full">
            {selectedProductForSizes?.isPromotion && selectedProductForSizes.promotionalPrice != null && selectedProductForSizes.promotionalPrice >= 0 ? (
              <Button
                variant="outline"
                className="w-full max-w-full justify-between h-auto py-3 px-3.5 text-base font-semibold group border-red-500 bg-red-50 hover:bg-red-100 text-red-700 dark:bg-red-950/30 dark:hover:bg-red-950/50 dark:text-red-400 gap-2"
                onClick={() => handleAddToCart(selectedProductForSizes!, { name: "Promoção", price: selectedProductForSizes.promotionalPrice! })}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Badge className="bg-red-600 hover:bg-red-600 text-white text-xs sm:text-sm px-2.5 py-1 shadow-sm flex items-center gap-1.5 font-bold shrink-0">
                    <Percent className="w-3.5 h-3.5 fill-current shrink-0" />
                    Preço Promocional
                  </Badge>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-extrabold text-lg text-red-600 dark:text-red-400">{formatCurrency(selectedProductForSizes.promotionalPrice)}</span>
                  <ChevronRight className="w-4 h-4 opacity-50 group-hover:translate-x-1 transition-transform shrink-0" />
                </div>
              </Button>
            ) : (
              selectedProductForSizes?.sizes?.map((size) => (
                <Button
                  key={size.name}
                  variant="outline"
                  className="w-full max-w-full justify-between h-auto py-3.5 px-4 text-base font-semibold group gap-2"
                  onClick={() => handleAddToCart(selectedProductForSizes!, size)}
                >
                  <span className="truncate text-left min-w-0">{size.name}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-primary font-bold">{formatCurrency(size.price)}</span>
                    <ChevronRight className="w-4 h-4 opacity-50 group-hover:translate-x-1 transition-transform shrink-0" />
                  </div>
                </Button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Cart Sheet */}
      <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
        <SheetContent className="flex flex-col">
          <SheetHeader>
            <SheetTitle className="text-2xl">Seu Pedido</SheetTitle>
          </SheetHeader>
          {cart.length > 0 ? (
            <>
              <ScrollArea className="flex-grow my-4">
                <div className="space-y-4 pr-6">
                  {cart.map(item => (
                    <div key={item.id} className="flex items-start gap-4">
                      {item.imageUrl ? (
                        <Image src={item.imageUrl} alt={item.name} width={64} height={64} className="rounded-md object-cover aspect-square" />
                      ) : (
                        <div className="w-16 h-16 bg-muted rounded-md flex items-center justify-center">
                          <Package className="w-8 h-8 text-muted-foreground"/>
                        </div>
                      )}
                      <div className="flex-grow">
                        <p className="font-semibold text-sm leading-tight">{item.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatCurrency(item.promotionalPrice ?? item.price)}
                          {getCartItemMinQuantity(item) > 1 && ` • Mín. ${getCartItemMinQuantity(item)} un.`}
                        </p>
                        {isChristmasEveOnlyProduct(item.name) && (
                          <p className="text-[11px] font-medium text-red-700 dark:text-amber-300 mt-0.5">
                            Exclusivo p/ 24/12 das 16:00 às 18:00
                          </p>
                        )}
                        <div className="flex items-center gap-2 mt-2">
                          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handleUpdateQuantity(item.id, item.quantity - 1)}>
                            <Minus className="h-4 w-4" />
                          </Button>
                          <span className="font-bold text-lg w-5 text-center">{item.quantity}</span>
                          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => handleUpdateQuantity(item.id, item.quantity + 1)}>
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-sm">{formatCurrency((item.promotionalPrice ?? item.price) * item.quantity)}</p>
                        <Button variant="ghost" size="icon" className="h-7 w-7 mt-2 text-muted-foreground hover:text-destructive" onClick={() => handleUpdateQuantity(item.id, 0)}>
                           <Trash2 className="h-4 w-4"/>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
              <SheetFooter className="mt-auto pt-4 border-t">
                <div className="w-full space-y-4">
                  <div className="flex justify-between font-bold text-xl">
                    <span>Total</span>
                    <span>{formatCurrency(cartTotal)}</span>
                  </div>
                  <Button variant="outline" size="lg" className="w-full h-12 text-lg" onClick={() => setIsCartOpen(false)}>
                    Continuar Comprando
                  </Button>
                  <Button size="lg" className="w-full h-12 text-lg" onClick={handleFinalizeClick} disabled={storeStatus.isStatusLoading || !storeStatus.isOpen}>
                     {storeStatus.isStatusLoading ? 'Verificando...' : (storeStatus.isOpen ? 'Finalizar Pedido' : 'Loja Fechada')}
                  </Button>
                   {!storeStatus.isStatusLoading && !storeStatus.isOpen && <p className="text-center text-sm text-destructive">{storeStatus.message}</p>}
                </div>
              </SheetFooter>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
              <ShoppingCart className="w-16 h-16 mb-4" />
              <p className="text-lg font-semibold">Seu carrinho está vazio</p>
              <p>Adicione produtos para começar um pedido.</p>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <AddTransactionSheet 
        open={isCheckoutOpen}
        onOpenChange={setIsCheckoutOpen}
        cart={cart}
        cartTotal={cartTotal}
        onSaleFinalized={handleSaleFinalized}
        fromStorefront={true}
      />

    </div>
  );
}
