import { prisma } from '@/lib/prisma';
import { checkInTicket } from '@/modules/ticketing/services/ticketing.service';

/**
 * Auditoría 2026-11-28: la misma entrada escaneada a la vez en dos puertas
 * (una captura de pantalla repartida) dejaba pasar a las dos personas: ambas
 * lecturas veían la entrada sin ingreso. Solo el UPDATE condicionado decide.
 */

afterEach(() => jest.restoreAllMocks());

const paidSale = { id: 's1', companyId: 'c1', qrCode: 'qr', paymentStatus: 'PAID', checkedInAt: null };

describe('checkInTicket', () => {
  it('si otra puerta marcó el ingreso entre la lectura y la escritura, informa «ya ingresó»', async () => {
    jest.spyOn(prisma.ticketSale, 'findFirst')
      .mockResolvedValueOnce(paidSale as never)
      .mockResolvedValueOnce({ ...paidSale, checkedInAt: new Date() } as never);
    const update = jest.spyOn(prisma.ticketSale, 'updateMany').mockResolvedValue({ count: 0 } as never);

    const result = await checkInTicket('c1', 'qr');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's1', companyId: 'c1', checkedInAt: null } }));
    expect(result.alreadyCheckedIn).toBe(true);
  });

  it('la primera lectura marca el ingreso', async () => {
    jest.spyOn(prisma.ticketSale, 'findFirst')
      .mockResolvedValueOnce(paidSale as never)
      .mockResolvedValueOnce({ ...paidSale, checkedInAt: new Date() } as never);
    jest.spyOn(prisma.ticketSale, 'updateMany').mockResolvedValue({ count: 1 } as never);

    const result = await checkInTicket('c1', 'qr');
    expect(result.alreadyCheckedIn).toBe(false);
  });

  it('una entrada sin pago no ingresa', async () => {
    jest.spyOn(prisma.ticketSale, 'findFirst').mockResolvedValueOnce({ ...paidSale, paymentStatus: 'UNPAID' } as never);
    await expect(checkInTicket('c1', 'qr')).rejects.toThrow('pago confirmado');
  });
});
