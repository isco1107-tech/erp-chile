import fs from 'node:fs';
import path from 'node:path';
import { aulaDayLabel, groupSessionsByDay } from '@/lib/academy/aula';
import { DOOR_OUTCOME_TEXT, doorCounters, normalizeTicketCode, shouldSubmitScan } from '@/lib/ticketing/door';
import { APPS } from '@/lib/apps/registry';
import { APP_CATALOG } from '@/lib/apps/catalog';

const root = path.join(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

describe('Aether Aula', () => {
  it('agrupa por día en orden y ordena por hora y grupo', () => {
    const days = groupSessionsByDay([
      { id: 'c', date: '2026-12-14', startTime: '10:00', groupName: 'B' },
      { id: 'a', date: '2026-12-12', startTime: '18:00', groupName: 'Junior' },
      { id: 'b', date: '2026-12-12', startTime: '09:00', groupName: 'Senior' },
      { id: 'd', date: '2026-12-12', startTime: '09:00', groupName: 'Avanzado' },
    ]);
    expect(days.map((day) => day.date)).toEqual(['2026-12-12', '2026-12-14']);
    expect(days[0]!.sessions.map((s) => s.id)).toEqual(['d', 'b', 'a']);
  });

  it('rotula hoy, mañana y los demás días con el día de la semana', () => {
    expect(aulaDayLabel('2026-12-12', '2026-12-12')).toBe('hoy, sábado 12 de diciembre');
    expect(aulaDayLabel('2026-12-13', '2026-12-12')).toBe('mañana, domingo 13 de diciembre');
    expect(aulaDayLabel('2027-01-04', '2026-12-12')).toBe('lunes 4 de enero');
  });

  it('su alcance no pisa las páginas públicas de la academia', () => {
    expect(APPS.aula.scope).toBe('/aula');
    expect('/academia/mi-academia'.startsWith(`${APPS.aula.scope}/`)).toBe(false);
  });
});

describe('Aether Puerta', () => {
  const uuid = '3f2b8c1a-9d4e-4f6a-8b7c-1e2d3c4b5a69';

  it('reconoce el código de la entrada con espacios, mayúsculas o dentro de un enlace', () => {
    expect(normalizeTicketCode(` ${uuid.toUpperCase()} `)).toBe(uuid);
    expect(normalizeTicketCode(`https://x.cl/api/verify/ticket/${uuid}/qr`)).toBe(uuid);
    expect(normalizeTicketCode('hola')).toBeNull();
    expect(normalizeTicketCode('')).toBeNull();
  });

  it('no reenvía el mismo QR mientras sigue en cuadro', () => {
    expect(shouldSubmitScan(uuid, null, 1000)).toBe(true);
    expect(shouldSubmitScan(uuid, { code: uuid, at: 1000 }, 2000)).toBe(false);
    expect(shouldSubmitScan(uuid, { code: uuid, at: 1000 }, 5000)).toBe(true);
    expect(shouldSubmitScan('otro', { code: uuid, at: 1000 }, 1100)).toBe(true);
  });

  it('cuenta personas (no órdenes) en el contador', () => {
    expect(doorCounters([{ checkedInPeople: 3, quantityConfirmed: 10 }, { checkedInPeople: 1, quantityConfirmed: 2 }])).toEqual({ checkedIn: 4, confirmed: 12 });
  });

  it('solo «Entrada válida» es verde', () => {
    for (const [outcome, text] of Object.entries(DOOR_OUTCOME_TEXT)) expect(text.tone === 'success').toBe(outcome === 'ADMITTED');
  });

  it('el ingreso es atómico: se marca condicionado a que no tenga check-in', () => {
    const service = read('src/modules/ticketing/services/ticketing.service.ts');
    const door = service.slice(service.indexOf('export async function doorCheckIn'));
    expect(door).toMatch(/updateMany\(\{\s*where: \{ id: sale\.id, companyId, checkedInAt: null, paymentStatus: 'PAID' \}/);
    expect(door).toContain('claimed.count === 1');
    // Lo que vuelve a la puerta no trae datos de contacto ni montos del comprador.
    const select = door.slice(door.indexOf('select: {'), door.indexOf('});'));
    expect(select).not.toMatch(/buyerEmail|buyerPhone|totalAmount|paidAmount/);
    const legacy = service.slice(service.indexOf('export async function checkInTicket'), service.indexOf('export interface ProjectSelectOption'));
    expect(legacy).toContain('checkedInAt: null');
  });

  it('la acción exige el permiso de control de acceso y la empresa sale de la sesión', () => {
    const actions = read('src/modules/ticketing/actions/ticketing.actions.ts');
    const door = actions.slice(actions.indexOf('export async function doorCheckInAction'));
    expect(door.indexOf("requireAuthWithPermission('ticketing:write')")).toBeGreaterThan(-1);
    expect(door).toContain('ticketingService.doorCheckIn(session.companyId');
  });

  it('solo Bodega y Puerta abren la cámara', () => {
    const config = read('next.config.js');
    const opened = [...config.matchAll(/source: '([^']+)',\s*headers: \[\s*\{ key: 'Permissions-Policy', value: '([^']+)' \}/g)]
      .filter((match) => match[2]!.includes('camera=(self)'))
      .map((match) => match[1]);
    expect(opened.sort()).toEqual(['/bodega/:path*', '/puerta/:path*']);
  });
});

describe('apps nuevas en el centro de aplicaciones y en el ingreso', () => {
  it('aparecen en el catálogo', () => {
    const ids = APP_CATALOG.map((app) => app.id);
    expect(ids).toContain('aula');
    expect(ids).toContain('puerta');
  });

  it('el ingreso vuelve a la app y la proxy manda sin sesión a su propio ingreso', () => {
    const login = read('src/components/auth/LoginPage.tsx');
    expect(login).toContain("callbackUrl === '/aula'");
    expect(login).toContain("callbackUrl === '/puerta'");
    const proxy = read('src/proxy.ts');
    expect(proxy).toContain("const OWN_LOGIN_APPS = ['/aula', '/puerta'] as const;");
    for (const app of ['aula', 'puerta']) {
      expect(fs.existsSync(path.join(root, 'src/app', app, 'ingresar/page.tsx'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'src/app', app, '(app)/page.tsx'))).toBe(true);
    }
  });
});
