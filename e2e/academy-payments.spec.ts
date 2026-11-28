import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { santiagoIsoDay } from '../src/lib/academy/check-in';
import { db, disableGuidedTour, owner } from './db';
import { OWNER_STATE } from './support';

test.use({ storageState: OWNER_STATE });

const RECEIPT = {
  name: 'transferencia.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRRoAAAAASUVORK5CYII=', 'base64'),
};

test('la inscripción exige contacto de emergencia y la transferencia paga la cuota tras su revisión', async ({ page, browser, context, baseURL }, testInfo) => {
  test.setTimeout(120_000);
  await disableGuidedTour(context);
  const { companyId } = await owner();
  await context.addInitScript((id) => localStorage.setItem('onboarding-dismissed:' + id, '1'), companyId);
  const company = await db().companyFeatures.findUnique({ where: { companyId }, select: { hasAcademy: true } });
  const settings = await db().companySettings.findUnique({
    where: { companyId },
    select: { academyEnrollmentToken: true, academyAutoApproveEnrollments: true, academyBankTransferInfo: true, khipuApiCredential: true },
  });
  const token = randomBytes(32).toString('hex');
  const group = await db().academyGroup.create({ data: { companyId, name: 'Grupo de pruebas de Academia', monthlyFee: 24_000 }, select: { id: true } });
  const period = santiagoIsoDay(new Date()).slice(0, 7);
  const rut = '12.345.678-5';
  const rutClean = '123456785';
  const studentName = 'Camila Academia E2E';
  const bankInfo = 'Banco de prueba\nCuenta corriente 12345678\nTitular Academia de prueba';
  const publicContext = await browser.newContext({ baseURL, locale: 'es-CL', storageState: { cookies: [], origins: [] }, viewport: { width: 280, height: 720 } });
  const studentPage = await publicContext.newPage();

  try {
    await db().companyFeatures.upsert({ where: { companyId }, create: { companyId, hasAcademy: true }, update: { hasAcademy: true } });
    const paymentSettings = { academyEnrollmentToken: token, academyAutoApproveEnrollments: false, academyBankTransferInfo: bankInfo, khipuApiCredential: null };
    await db().companySettings.upsert({ where: { companyId }, create: { companyId, ...paymentSettings }, update: paymentSettings });

    await studentPage.goto('/academia/inscripcion/' + token);
    await expect(studentPage.getByRole('heading', { name: 'Inscríbete en la academia' })).toBeVisible();
    expect(await studentPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(280);
    await studentPage.screenshot({ path: testInfo.outputPath('inscripcion-280.png'), fullPage: true });
    await studentPage.getByLabel('Nombre completo de la alumna').fill(studentName);
    await studentPage.getByLabel('RUT', { exact: true }).fill(rut);
    await studentPage.getByLabel('Fecha de nacimiento').fill('1999-05-04');
    await studentPage.getByLabel('Teléfono de contacto').fill('+56 9 1234 5678');
    await studentPage.getByText('He leído el aviso de privacidad', { exact: false }).click();
    await studentPage.getByRole('button', { name: 'Enviar inscripción' }).click();
    await expect(studentPage.getByText('Escribe el nombre del contacto de emergencia')).toBeVisible();
    await expect(studentPage.getByText('Ingresa un teléfono de emergencia válido')).toBeVisible();
    await studentPage.getByLabel('Nombre del contacto').fill('Marta Academia');
    await studentPage.getByLabel('Teléfono de emergencia').fill('+56 9 8765 4321');
    await studentPage.getByRole('button', { name: 'Enviar inscripción' }).click();
    await expect(studentPage.getByRole('heading', { name: '¡Recibimos tu inscripción!' })).toBeVisible();

    const application = await db().academyApplication.findFirstOrThrow({ where: { companyId, rutClean, fullName: studentName } });
    expect(application).toMatchObject({ status: 'PENDING', emergencyContactName: 'Marta Academia', emergencyContactPhone: '+56 9 8765 4321' });

    await page.goto('/dashboard/academy?tab=inscripciones');
    const pending = page.getByRole('listitem').filter({ hasText: studentName });
    await pending.getByRole('combobox').selectOption(group.id);
    await pending.getByLabel('Primer mes de cobro').fill(period);
    await pending.getByRole('button', { name: 'Aprobar', exact: true }).click();
    await expect.poll(async () => (await db().academyApplication.findUnique({ where: { id: application.id } }))?.status).toBe('APPROVED');
    const student = await db().academyStudent.findUniqueOrThrow({ where: { companyId_rutClean: { companyId, rutClean } } });

    await page.getByRole('tab', { name: 'Mensualidades' }).click();
    const paymentRow = page.getByRole('region', { name: 'Mensualidades', exact: true }).getByRole('listitem').filter({ hasText: studentName });
    await paymentRow.getByRole('button', { name: 'Compartir enlace' }).click();
    const paymentLink = await page.getByLabel('Enlace de pago para ' + studentName).inputValue();
    await studentPage.goto(paymentLink);
    await expect(studentPage.getByText('Banco de prueba', { exact: false })).toBeVisible();
    await expect(studentPage.getByText('Elegir archivo', { exact: true })).toBeVisible();
    expect(await studentPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(280);
    await studentPage.screenshot({ path: testInfo.outputPath('transferencia-280.png'), fullPage: true });
    await studentPage.setViewportSize({ width: 1440, height: 900 });
    expect(await studentPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);

    await studentPage.getByLabel('Adjunta el comprobante').setInputFiles(RECEIPT);
    await studentPage.getByRole('button', { name: 'Enviar comprobante' }).click();
    await expect(studentPage.getByText('Comprobante en revisión', { exact: true })).toBeVisible();
    const transfer = await db().academyPaymentAttempt.findFirstOrThrow({
      where: { studentId: student.id, period, method: 'TRANSFER' },
      select: { id: true, amount: true, status: true },
    });
    expect(transfer).toMatchObject({ amount: 24_000, status: 'PENDING' });
    expect(await db().academyMonthlyPayment.count({ where: { studentId: student.id } })).toBe(0);

    const receiptPath = '/api/academy/payments/' + transfer.id + '/receipt';
    expect((await publicContext.request.get(receiptPath)).status()).toBe(401);
    const receipt = await context.request.get(receiptPath);
    expect(receipt.status()).toBe(200);
    expect(await receipt.body()).toEqual(RECEIPT.buffer);
    const duplicate = await publicContext.request.post('/api/public/academy/' + paymentLink.split('/').at(-1) + '/payments', {
      multipart: { period, action: 'transfer', receipt: RECEIPT },
    });
    expect(duplicate.status()).toBe(409);

    await page.goto('/dashboard/academy?tab=mensualidades');
    const review = page.getByRole('region', { name: 'Comprobantes por verificar' }).getByRole('listitem').filter({ hasText: studentName });
    await expect(review.getByRole('link', { name: 'Descargar comprobante' })).toBeVisible();
    await review.getByRole('button', { name: 'Aprobar y marcar pagada' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Aprobar y marcar pagada' }).click();
    await expect(paymentRow.getByText(/^Pagada/)).toBeVisible();
    expect(await db().academyMonthlyPayment.findUnique({ where: { studentId_period: { studentId: student.id, period } }, select: { amount: true } })).toEqual({ amount: 24_000 });

    await studentPage.reload();
    await expect(studentPage.getByText('Cuota pagada', { exact: true })).toBeVisible();
    await expect(studentPage.getByLabel('Adjunta el comprobante')).toHaveCount(0);
  } finally {
    await publicContext.close();
    await db().academyApplication.deleteMany({ where: { companyId, fullName: studentName, rutClean } });
    const student = await db().academyStudent.findFirst({ where: { companyId, fullName: studentName, rutClean } });
    if (student) {
      await db().academyMonthlyPayment.deleteMany({ where: { studentId: student.id } });
      await db().academyStudent.delete({ where: { id: student.id } });
    }
    await db().academyGroup.delete({ where: { id: group.id } });
    await db().companyFeatures.update({ where: { companyId }, data: { hasAcademy: company?.hasAcademy ?? false } });
    if (settings) {
      await db().companySettings.update({ where: { companyId }, data: settings });
    } else {
      await db().companySettings.update({ where: { companyId }, data: { academyEnrollmentToken: null, academyBankTransferInfo: null } });
    }
  }
});
