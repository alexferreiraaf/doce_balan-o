'use client';
import { useProducts } from '@/app/lib/hooks/use-products';
import { useSettings } from '@/app/lib/hooks/use-settings';
import { generateProductsPDF } from '@/lib/pdf-generator';

import Loading from '@/app/(admin)/loading-component';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { AddProductDialog } from './add-product-dialog';
import { Package, Tag, ImageOff, Star, Percent, FileDown, Loader2, Search, X } from 'lucide-react';

import { formatCurrency, getProductMinOrderQuantity } from '@/lib/utils';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeleteProductButton } from './delete-product-button';
import { EditProductDialog } from './edit-product-dialog';
import type { Product } from '@/app/lib/types';
import { useProductCategories } from '@/app/lib/hooks/use-product-categories';
import { useMemo, useState } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion';
import { AddProductCategoryDialog } from './add-product-category-dialog';
import Image from 'next/image';
import { Switch } from '../ui/switch';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { doc, updateDoc } from 'firebase/firestore';
import { APP_ID } from '@/app/lib/constants';

interface GroupedProducts {
  [categoryName: string]: Product[];
}

export function ProductsClient() {
  const { products, loading: productsLoading } = useProducts();
  const { categories, loading: categoriesLoading } = useProductCategories();
  const { user } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const { settings } = useSettings();
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const loading = productsLoading || categoriesLoading;

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return products;

    return products.filter(product => {
      const category = categories.find(c => c.id === product.categoryId);
      const categoryName = (category ? category.name : 'Sem Categoria').toLowerCase();
      const nameMatch = product.name.toLowerCase().includes(query);
      const descMatch = product.description?.toLowerCase().includes(query) ?? false;
      const categoryMatch = categoryName.includes(query);
      return nameMatch || descMatch || categoryMatch;
    });
  }, [products, categories, searchTerm]);

  const groupedProducts = useMemo(() => {
    const group: GroupedProducts = {};

    filteredProducts.forEach(product => {
      const category = categories.find(c => c.id === product.categoryId);
      const categoryName = category ? category.name : 'Sem Categoria';
      if (!group[categoryName]) {
        group[categoryName] = [];
      }
      group[categoryName].push(product);
    });

    return group;
  }, [filteredProducts, categories]);

  const handleAvailabilityChange = async (product: Product, isAvailable: boolean) => {
    if (!user || !firestore) {
      toast({
        variant: "destructive",
        title: "Erro de autenticação",
        description: "Você precisa estar logado para alterar o produto.",
      });
      return;
    }
    
    const productRef = doc(firestore, `artifacts/${APP_ID}/products/${product.id}`);

    try {
      await updateDoc(productRef, { isAvailable });
      toast({
        title: "Produto atualizado!",
        description: `${product.name} foi ${isAvailable ? 'ativado' : 'desativado'}.`,
      });
    } catch (error) {
      console.error("Error updating product availability:", error);
      toast({
        variant: "destructive",
        title: "Erro ao atualizar",
        description: "Não foi possível alterar a disponibilidade do produto.",
      });
    }
  };

  if (loading) {
    return <Loading />;
  }

  const categoryOrder = Object.keys(groupedProducts).sort((a, b) => {
    if (a === 'Sem Categoria') return 1;
    if (b === 'Sem Categoria') return -1;
    return a.localeCompare(b);
  });

  const totalVariations = products.reduce((acc, p) => acc + (p.sizes && p.sizes.length > 0 ? p.sizes.length : 1), 0);

  return (
    <div className="space-y-8">
       <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex flex-col">
            <h1 className="text-3xl font-bold tracking-tight text-primary flex items-center">
                <Package className="w-8 h-8 mr-3" />
                Meus Produtos
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
                Total cadastrado (incluindo variações): <span className="font-semibold">{totalVariations}</span>
            </p>
        </div>
        <div className="flex items-center gap-2">
            <Button 
                variant="outline" 
                onClick={async () => {
                    setIsGeneratingPDF(true);
                    try {
                        await generateProductsPDF(products, categories, settings?.storeName);
                    } finally {
                        setIsGeneratingPDF(false);
                    }
                }}
                disabled={isGeneratingPDF}
                className="hidden sm:flex"
            >
                {isGeneratingPDF ? (
                    <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Gerando...
                    </>
                ) : (
                    <>
                        <FileDown className="w-4 h-4 mr-2" />
                        Relatório PDF
                    </>
                )}
            </Button>

            <AddProductCategoryDialog isPrimaryButton />
            <AddProductDialog />
        </div>

      </div>
      
      <div className="relative w-full sm:max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          type="text"
          placeholder="Pesquisar produto ou categoria..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-9 pr-9 bg-card"
        />
        {searchTerm && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setSearchTerm('')}
            className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 text-muted-foreground hover:text-foreground"
            title="Limpar pesquisa"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {products.length === 0 ? (
         <Card>
            <CardContent className="p-10 text-center text-muted-foreground">
                <p>Nenhum produto cadastrado ainda.</p>
                <p className="text-sm">Clique em "Novo Produto" para começar.</p>
            </CardContent>
         </Card>
      ) : filteredProducts.length === 0 ? (
         <Card>
            <CardContent className="p-10 text-center text-muted-foreground">
                <p>Nenhum produto encontrado para &quot;{searchTerm}&quot;.</p>
            </CardContent>
         </Card>
      ) : (
        <Accordion key={searchTerm.trim() ? `search-${categoryOrder.join('|')}` : 'all'} type="multiple" defaultValue={categoryOrder} className="w-full space-y-4">
            {categoryOrder.map(categoryName => (
                <AccordionItem value={categoryName} key={categoryName} className="border-b-0">
                    <Card>
                        <AccordionTrigger className="p-6 hover:no-underline">
                            <h2 className="text-lg font-semibold flex items-center gap-2">
                                <Tag className="w-5 h-5 text-muted-foreground" />
                                {categoryName}
                                <span className="text-sm font-normal text-muted-foreground">({groupedProducts[categoryName].length})</span>
                            </h2>
                        </AccordionTrigger>
                        <AccordionContent className="p-0 border-t">
                            <Table>
                                <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[80px] hidden sm:table-cell">Imagem</TableHead>
                                    <TableHead>Produto</TableHead>
                                    <TableHead>Preço</TableHead>
                                    <TableHead>Disponível</TableHead>
                                    <TableHead className="text-right">Ações</TableHead>
                                </TableRow>
                                </TableHeader>
                                <TableBody>
                                {groupedProducts[categoryName].map((product) => (
                                    <TableRow key={product.id}>
                                    <TableCell className="hidden sm:table-cell">
                                      <div className="w-16 h-16 bg-muted rounded-md flex items-center justify-center overflow-hidden relative">
                                        <div className="absolute top-1 right-1 flex flex-col gap-1 z-10">
                                            {product.isFeatured && <Star className="w-4 h-4 text-yellow-400 fill-yellow-400"/>}
                                            {product.isPromotion && <Percent className="w-4 h-4 text-red-500 fill-red-500"/>}
                                        </div>
                                        {product.imageUrl ? (
                                           <Image 
                                             src={product.imageUrl} 
                                             alt={product.name} 
                                             width={64} 
                                             height={64} 
                                             className="object-cover w-full h-full"
                                           />
                                        ) : (
                                          <ImageOff className="w-6 h-6 text-muted-foreground" />
                                        )}
                                      </div>
                                    </TableCell>
                                    <TableCell className="font-medium">
                                      <div className="flex flex-col">
                                        <span>{product.name}</span>
                                        {getProductMinOrderQuantity(product) > 1 && (
                                          <span className="text-xs font-normal text-amber-600 dark:text-amber-400">
                                            Pedido mínimo: {getProductMinOrderQuantity(product)} un.
                                          </span>
                                        )}
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      {product.isPromotion && product.promotionalPrice != null ? (
                                          <div className="flex flex-col">
                                              <span className="text-muted-foreground line-through text-xs">{formatCurrency(product.price)}</span>
                                              <span className="font-bold text-primary">{formatCurrency(product.promotionalPrice)}</span>
                                          </div>
                                      ) : (
                                          formatCurrency(product.price)
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      <Switch
                                        checked={product.isAvailable}
                                        onCheckedChange={(checked) => handleAvailabilityChange(product, checked)}
                                        aria-label="Disponibilidade do produto"
                                      />
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <EditProductDialog product={product} />
                                        <DeleteProductButton productId={product.id} />
                                    </TableCell>
                                    </TableRow>
                                ))}
                                </TableBody>
                            </Table>
                        </AccordionContent>
                    </Card>
                </AccordionItem>
            ))}
        </Accordion>
      )}
    </div>
  );
}

  