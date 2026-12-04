import { prisma } from '../../src/lib/prisma';
import { contactCreateSchema } from '../../src/modules/contacts/schema';
import { createContact } from '../../src/modules/contacts/services/contacts.service';
import { consignmentReceiveSchema, productCreateSchema, settlementGenerateSchema } from '../../src/modules/inventory/schema';
import { createProduct } from '../../src/modules/inventory/services/products.service';
import { receiveConsignedStock } from '../../src/modules/inventory/services/consignment.service';
import { generateSettlement } from '../../src/modules/inventory/services/consignment-settlement.service';
import { salesDocumentCreateSchema } from '../../src/modules/sales/schema';
import { createSalesDocument } from '../../src/modules/sales/services/sales.service';
import { formatRut } from '../../src/lib/chile/rut';
import { rutDv, type DemoContext } from './context';

const SELLERS = [
  {
    razonSocial: 'Dulces Doña Marta SpA',
    body: 76211345,
    commissionBps: 1800,
    products: [
      { sku: 'DUL-ALF', name: 'Alfajores artesanales (caja x6)', netPrice: 6_900, units: 40 },
      { sku: 'DUL-MER', name: 'Mermelada de mora 250 g', netPrice: 3_800, units: 30 },
    ],
  },
  {
    razonSocial: 'Quesos Artesanales Pehuén Limitada',
    body: 77310458,
    commissionBps: 1500,
    products: [
      { sku: 'QUE-CHA', name: 'Queso chanco laminado 500 g', netPrice: 7_400, units: 24 },
      { sku: 'QUE-CAB', name: 'Queso de cabra 250 g', netPrice: 9_200, units: 18 },
    ],
  },
];

/** Dos sellers con su mercadería en consignación, ventas y una liquidación ya generada. */
export async function stageConsignment(ctx: DemoContext): Promise<void> {
  const { companyId, centralId } = ctx;
  if (await prisma.contact.findFirst({ where: { companyId, isConsignor: true }, select: { id: true } })) {
    console.log('ya cargado');
    return;
  }
  const category = await prisma.category.findFirstOrThrow({ where: { companyId, name: 'Insumos' }, select: { id: true } });
  const consumer = await prisma.contact.findFirstOrThrow({ where: { companyId, razonSocial: 'Consumidor Final' }, select: { id: true } });
  const sellerIds: string[] = [];
  const sold: { productId: string; sku: string; name: string; netPrice: number }[] = [];

  for (const seller of SELLERS) {
    const contact = await createContact(
      companyId,
      contactCreateSchema.parse({ rut: formatRut(`${seller.body}${rutDv(seller.body)}`), razonSocial: seller.razonSocial, isCustomer: false, isSupplier: false, isConsignor: true, consignmentCommissionBps: seller.commissionBps, email: 'ventas@productor.example.cl', comuna: 'Santiago' })
    );
    sellerIds.push(contact.id);
    for (const p of seller.products) {
      const product = await createProduct(companyId, productCreateSchema.parse({ sku: p.sku, name: p.name, categoryId: category.id, netPrice: p.netPrice, minStock: 6, isTrackable: true, consignorId: contact.id }));
      await receiveConsignedStock(companyId, ctx.userId, consignmentReceiveSchema.parse({ productId: product.id, warehouseId: centralId, quantity: p.units, reference: 'Recepción en consignación' }));
      sold.push({ productId: product.id, sku: p.sku, name: p.name, netPrice: p.netPrice });
    }
  }

  const sale = (lines: [string, number][]) =>
    createSalesDocument(
      companyId,
      salesDocumentCreateSchema.parse({
        contactId: consumer.id,
        warehouseId: centralId,
        dteType: 'BOLETA_39',
        paymentMethod: 'EFECTIVO',
        sellerId: ctx.userId,
        items: lines.map(([sku, quantity]) => {
          const p = sold.find((item) => item.sku === sku)!;
          return { productId: p.productId, sku, description: p.name, quantity, unitPrice: p.netPrice };
        }),
      }),
      'ISSUED'
    );
  // Primer seller: vendió y ya se le liquidó. Segundo: queda lo vendido por liquidar.
  await sale([['DUL-ALF', 12], ['DUL-MER', 8]]);
  await sale([['DUL-ALF', 6]]);
  await generateSettlement(companyId, ctx.userId, settlementGenerateSchema.parse({ consignorId: sellerIds[0], note: 'Liquidación de noviembre' }));
  await sale([['DUL-ALF', 5], ['DUL-MER', 4]]);
  await sale([['QUE-CHA', 7], ['QUE-CAB', 4]]);
  await sale([['QUE-CHA', 5]]);
  console.log('2 sellers, mercadería recibida, ventas y 1 liquidación');
}
