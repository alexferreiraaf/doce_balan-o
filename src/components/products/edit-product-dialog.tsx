'use client';

import { useState, useTransition, useEffect } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Loader2, Edit, X, Trash2, Plus } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import Image from 'next/image';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input, CurrencyInput } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { APP_ID } from '@/app/lib/constants';
import { useUser, useFirestore } from '@/firebase';
import { FirestorePermissionError } from '@/firebase/errors';
import { errorEmitter } from '@/firebase/error-emitter';
import type { Product } from '@/app/lib/types';
import { useProductCategories } from '@/app/lib/hooks/use-product-categories';
import { AddProductCategoryDialog } from './add-product-category-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Switch } from '../ui/switch';
import { useOptionals } from '@/app/lib/hooks/use-optionals';
import { getProductMinOrderQuantity, imageFileToBase64 } from '@/lib/utils';
import { Separator } from '../ui/separator';
import { Checkbox } from '../ui/checkbox';

const sizeSchema = z.object({
  name: z.string().min(1, 'Nome do tamanho é obrigatório.'),
  price: z.coerce.number().positive('O preço deve ser maior que zero.'),
  cost: z.preprocess(
    (val) => (val === undefined || val === null || val === '' ? 0 : val),
    z.coerce.number().min(0, 'O custo deve ser zero ou maior.')
  ).default(0),
});

const formSchema = z.object({
  name: z.string().min(2, 'O nome do produto deve ter pelo menos 2 caracteres.'),
  price: z.coerce.number().min(0, 'O preço base deve ser zero ou maior.'),
  cost: z.coerce.number().min(0, 'O custo deve ser zero ou maior.').optional(),
  promotionalPrice: z.coerce.number().optional(),
  categoryId: z.string().optional(),
  imageUrl: z.string().optional(),
  isFeatured: z.boolean().default(false),
  isPromotion: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
  imageFile: z.any().optional(),
  hasSizes: z.boolean().default(false),
  sizes: z.array(sizeSchema).optional(),
  hasOptionals: z.boolean().default(false),
  allowedOptionals: z.array(z.string()).default([]),
  hasMinOrder: z.boolean().default(false),
  minOrderQuantity: z.preprocess(
    (val) => (val === undefined || val === null || val === '' ? undefined : Number(val)),
    z.number().optional()
  ),
}).superRefine((data, ctx) => {
  if (data.hasMinOrder) {
    if (data.minOrderQuantity === undefined || !Number.isFinite(data.minOrderQuantity)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Informe a quantidade mínima do pedido.',
        path: ['minOrderQuantity'],
      });
    } else if (!Number.isInteger(data.minOrderQuantity) || data.minOrderQuantity < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A quantidade mínima deve ser um número inteiro maior ou igual a 1.',
        path: ['minOrderQuantity'],
      });
    }
  }
});


type ProductFormValues = z.infer<typeof formSchema>;

interface EditProductDialogProps {
    product: Product;
}

export function EditProductDialog({ product }: EditProductDialogProps) {
  const { user, isUserLoading: isAuthLoading } = useUser();
  const firestore = useFirestore();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const { categories, loading: categoriesLoading } = useProductCategories();
  const { optionals, loading: optionalsLoading } = useOptionals();
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const resolvedMinQty = getProductMinOrderQuantity(product);
  const initialHasMinOrder = product.hasMinOrder !== undefined ? Boolean(product.hasMinOrder) : resolvedMinQty > 1;
  const initialMinOrderQuantity = product.minOrderQuantity ?? (resolvedMinQty > 1 ? resolvedMinQty : 2);

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: product.name,
      price: product.price,
      cost: product.cost || 0,
      promotionalPrice: product.promotionalPrice || 0,
      categoryId: product.categoryId || '',
      imageUrl: product.imageUrl || '',
      isFeatured: product.isFeatured || false,
      isPromotion: product.isPromotion || false,
      isAvailable: product.isAvailable ?? true,
      hasSizes: product.sizes && product.sizes.length > 0 ? true : false,
      sizes: (product.sizes || []).map((s) => ({
        name: s.name || '',
        price: Number(s.price) || 0,
        cost: Number(s.cost) || 0,
      })),
      hasOptionals: product.hasOptionals || false,
      allowedOptionals: product.allowedOptionals || [],
      hasMinOrder: initialHasMinOrder,
      minOrderQuantity: initialMinOrderQuantity,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "sizes",
  });

  const isPromotion = form.watch("isPromotion");
  const hasSizes = form.watch("hasSizes");
  const hasMinOrder = form.watch("hasMinOrder");

  const resetFormState = () => {
    const nextResolvedMinQty = getProductMinOrderQuantity(product);
    const nextHasMinOrder = product.hasMinOrder !== undefined ? Boolean(product.hasMinOrder) : nextResolvedMinQty > 1;
    const nextMinOrderQuantity = product.minOrderQuantity ?? (nextResolvedMinQty > 1 ? nextResolvedMinQty : 2);

    form.reset({
        name: product.name,
        price: product.price,
        cost: product.cost || 0,
        promotionalPrice: product.promotionalPrice || 0,
        categoryId: product.categoryId || '',
        imageUrl: product.imageUrl || '',
        isFeatured: product.isFeatured || false,
        isPromotion: product.isPromotion || false,
        isAvailable: product.isAvailable ?? true,
        hasSizes: !!(product.sizes && product.sizes.length > 0),
        sizes: (product.sizes || []).map((s) => ({
          name: s.name || '',
          price: Number(s.price) || 0,
          cost: Number(s.cost) || 0,
        })),
        hasOptionals: product.hasOptionals || false,
        allowedOptionals: product.allowedOptionals || [],
        hasMinOrder: nextHasMinOrder,
        minOrderQuantity: nextMinOrderQuantity,
    });
    setImagePreview(product.imageUrl || null);
    const fileInput = document.getElementById(`file-upload-${product.id}`) as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  }

  useEffect(() => {
    if (open) {
      resetFormState();
    }
  }, [open, product]);

  useEffect(() => {
    if (!isPromotion) {
      form.setValue('promotionalPrice', 0);
    }
  }, [isPromotion, form]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    form.setValue('imageFile', file);
    if (file) {
      const previewUrl = URL.createObjectURL(file);
      setImagePreview(previewUrl);
    } else {
      setImagePreview(product.imageUrl || null);
    }
  };
  
  const clearImage = () => {
    setImagePreview(null);
    form.setValue('imageFile', null);
    form.setValue('imageUrl', '');
    const fileInput = document.getElementById(`file-upload-${product.id}`) as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  }


  const onSubmit = async (data: ProductFormValues) => {
    if (!user || !firestore) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Usuário não autenticado.' });
      return;
    }

    setLoading(true);
    let imageUrl: string | undefined = data.imageUrl;

    try {
      if (data.imageFile) {
        const file = data.imageFile as File;
        imageUrl = await imageFileToBase64(file);
      }
      
      const docPath = `artifacts/${APP_ID}/products/${product.id}`;
      const productRef = doc(firestore, docPath);

      const sanitizedSizes = data.hasSizes && Array.isArray(data.sizes)
        ? data.sizes.map((s) => ({
            name: String(s.name || '').trim(),
            price: Number(s.price) || 0,
            cost: Number(s.cost) || 0,
          }))
        : [];

      const productData = {
        name: data.name,
        price: sanitizedSizes.length > 0 ? sanitizedSizes[0].price : (Number(data.price) || 0),
        cost: sanitizedSizes.length > 0 ? sanitizedSizes[0].cost : (Number(data.cost) || 0),
        categoryId: data.categoryId || '',
        imageUrl: imageUrl || '',
        isFeatured: Boolean(data.isFeatured),
        isPromotion: Boolean(data.isPromotion),
        isAvailable: data.isAvailable ?? true,
        promotionalPrice: data.isPromotion ? (Number(data.promotionalPrice) || 0) : null,
        sizes: sanitizedSizes,
        hasOptionals: Boolean(data.hasOptionals),
        allowedOptionals: data.hasOptionals && Array.isArray(data.allowedOptionals)
          ? data.allowedOptionals.filter((id): id is string => typeof id === 'string' && id.length > 0)
          : [],
        hasMinOrder: Boolean(data.hasMinOrder),
        minOrderQuantity: data.hasMinOrder ? Math.max(1, Math.floor(Number(data.minOrderQuantity) || 1)) : null,
      };

      setOpen(false);
      await updateDoc(productRef, productData);
      toast({ title: 'Sucesso!', description: 'Produto atualizado.' });
    } catch (error: any) {
      console.error('Error updating product: ', error);
      if (error.code?.includes('storage/')) {
        toast({ variant: 'destructive', title: 'Erro no Upload', description: 'Não foi possível processar a imagem.'});
      } else {
        toast({
          variant: 'destructive',
          title: 'Erro ao atualizar produto',
          description: error?.message || 'Não foi possível salvar as alterações do produto.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon">
          <Edit className="w-4 h-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg overflow-y-auto max-h-[90vh]">
        <DialogHeader>
          <DialogTitle>Editar Produto</DialogTitle>
          <DialogDescription>
            Atualize as informações, tamanhos e preços do produto.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome do Produto</FormLabel>
                  <FormControl>
                    <Input placeholder="Ex: Bolo de Chocolate" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="hasSizes"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-muted/20">
                  <div className="space-y-0.5">
                    <FormLabel>Este produto tem tamanhos diferentes?</FormLabel>
                    <FormDescription>Ex: Pequeno, Médio, Grande</FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            {hasSizes ? (
              <div className="space-y-4 border p-4 rounded-lg">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-sm">Tamanhos e Preços</h4>
                  <Button type="button" variant="outline" size="sm" onClick={() => append({ name: '', price: 0, cost: 0 })}>
                    <Plus className="w-4 h-4 mr-1" /> Add Tamanho
                  </Button>
                </div>
                <Separator />
                {fields.map((field, index) => (
                  <div key={field.id} className="flex items-end gap-2 animate-in slide-in-from-top-2">
                    <FormField
                      control={form.control}
                      name={`sizes.${index}.name`}
                      render={({ field }) => (
                        <FormItem className="flex-1">
                          <FormLabel className="text-xs">Tamanho</FormLabel>
                          <FormControl>
                            <Input placeholder="Nome" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name={`sizes.${index}.price`}
                      render={({ field }) => (
                        <FormItem className="w-28">
                          <FormLabel className="text-xs">Preço (R$)</FormLabel>
                          <FormControl>
                            <CurrencyInput placeholder="0,00" {...field} onValueChange={(val) => field.onChange(val)} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name={`sizes.${index}.cost`}
                      render={({ field }) => (
                        <FormItem className="w-28">
                          <FormLabel className="text-xs">Custo (R$)</FormLabel>
                          <FormControl>
                            <CurrencyInput placeholder="0,00" {...field} onValueChange={(val) => field.onChange(val)} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <Button type="button" variant="ghost" size="icon" className="mb-0.5 text-muted-foreground hover:text-destructive" onClick={() => remove(index)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
                {fields.length === 0 && <p className="text-center text-xs text-muted-foreground py-2">Nenhum tamanho adicionado.</p>}
              </div>
            ) : (
              <div className="flex gap-4">
                <FormField
                  control={form.control}
                  name="price"
                  render={({ field }) => (
                    <FormItem className="flex-1">
                      <FormLabel>Preço de Venda (R$)</FormLabel>
                      <FormControl>
                        <CurrencyInput placeholder="R$ 25,00" {...field} onValueChange={(value) => field.onChange(value)} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="cost"
                  render={({ field }) => (
                    <FormItem className="flex-1">
                      <FormLabel>Custo (R$)</FormLabel>
                      <FormControl>
                        <CurrencyInput placeholder="R$ 10,00" {...field} onValueChange={(value) => field.onChange(value)} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            <FormField
              control={form.control}
              name="imageFile"
              render={({ field: { onChange, value, ...rest } }) => (
                <FormItem>
                  <FormLabel>Imagem do Produto</FormLabel>
                  <FormControl>
                    <Input 
                      id={`file-upload-${product.id}`}
                      type="file" 
                      accept="image/png, image/jpeg, image/webp" 
                      onChange={handleFileChange}
                      {...rest} 
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            {imagePreview && (
              <div className="mt-4 relative w-32 h-32">
                  <Image src={imagePreview} alt="Pré-visualização" layout="fill" objectFit="cover" className="rounded-md" />
                  <Button type="button" variant="destructive" size="icon" className="absolute -top-2 -right-2 h-6 w-6 rounded-full" onClick={clearImage}>
                      <X className="h-4 w-4" />
                  </Button>
              </div>
            )}

            <FormField
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <FormItem>
                   <div className="flex justify-between items-center">
                     <FormLabel>Categoria (Opcional)</FormLabel>
                     <AddProductCategoryDialog />
                   </div>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger disabled={categoriesLoading}>
                        <SelectValue placeholder={categoriesLoading ? "Carregando..." : "Selecione uma categoria"} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isFeatured"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Destacar produto na loja</FormLabel>
                    <FormMessage />
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isPromotion"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Marcar como promoção</FormLabel>
                    <FormMessage />
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isAvailable"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Disponível para venda</FormLabel>
                    <FormDescription>
                      Se desativado, o produto aparecerá como &apos;Em Falta&apos; na loja.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="hasMinOrder"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Habilitar pedido mínimo</FormLabel>
                    <FormDescription>
                      Define uma quantidade mínima obrigatória para pedidos deste produto na loja.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={(checked) => {
                        field.onChange(checked);
                        const currentQty = Number(form.getValues('minOrderQuantity'));
                        if (checked && (!Number.isFinite(currentQty) || currentQty < 1)) {
                          form.setValue('minOrderQuantity', 2);
                        }
                      }}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            {hasMinOrder && (
              <FormField
                control={form.control}
                name="minOrderQuantity"
                render={({ field }) => (
                  <FormItem className="rounded-lg border p-3 bg-muted/20 animate-in slide-in-from-top-2">
                    <FormLabel>Quantidade mínima do pedido</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="Ex: 5"
                        value={field.value ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          field.onChange(raw === '' ? '' : Number(raw));
                        }}
                      />
                    </FormControl>
                    <FormDescription>
                      Quantidade mínima de unidades que o cliente precisa pedir.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <Separator className="my-4" />
            <FormField
              control={form.control}
              name="hasOptionals"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                  <div className="space-y-0.5">
                    <FormLabel>Habilitar Opcionais para este Produto</FormLabel>
                    <FormDescription>
                      Permite que os clientes escolham acompanhamentos extras para este produto.
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            {form.watch('hasOptionals') && (
               <FormField
               control={form.control}
               name="allowedOptionals"
               render={() => (
                 <FormItem className="space-y-3">
                    <FormLabel>Quais opcionais este produto aceita?</FormLabel>
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      {optionalsLoading ? (
                         <p className="text-sm text-muted-foreground">Carregando opcionais...</p>
                      ) : optionals.map((opt) => (
                         <FormField
                           key={opt.id}
                           control={form.control}
                           name="allowedOptionals"
                           render={({ field }) => {
                             return (
                               <FormItem
                                 key={opt.id}
                                 className="flex flex-row items-center space-x-3 space-y-0 rounded-md border p-4"
                               >
                                 <FormControl>
                                   <Checkbox
                                     checked={(field.value || []).includes(opt.id)}
                                     onCheckedChange={(checked) => {
                                       return checked
                                         ? field.onChange([...(field.value || []), opt.id])
                                         : field.onChange(
                                             (field.value || []).filter(
                                               (value: string) => value !== opt.id
                                             )
                                           )
                                     }}
                                   />
                                 </FormControl>
                                 <div className="space-y-1 leading-none">
                                   <FormLabel className="text-sm font-medium cursor-pointer">
                                     {opt.name}
                                   </FormLabel>
                                 </div>
                               </FormItem>
                             )
                           }}
                         />
                      ))}
                    </div>
                 </FormItem>
               )}
             />
            )}
            
             {isPromotion && (
                <FormField
                    control={form.control}
                    name="promotionalPrice"
                    render={({ field }) => (
                    <FormItem>
                        <FormLabel>Preço Promocional (R$)</FormLabel>
                        <FormControl>
                        <CurrencyInput placeholder="R$ 19,90" {...field} onValueChange={(value) => field.onChange(value)} />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                    )}
                />
            )}
            <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
                </Button>
                <Button type="submit" disabled={loading || isAuthLoading}>
                {(loading || isAuthLoading) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                 Salvar Alterações
                </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
