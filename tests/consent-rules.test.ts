import { ageOn, consentRequirement } from '@/lib/privacy/consent';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const NOW = d('2027-10-20');

describe('edad y consentimiento (art. 16 quáter)', () => {
  it('calcula la edad cumplida, sin adelantar el cumpleaños', () => {
    expect(ageOn(d('2013-10-20'), NOW)).toBe(14);
    expect(ageOn(d('2013-10-21'), NOW)).toBe(13);
    expect(ageOn(d('2000-01-01'), NOW)).toBe(27);
  });

  it('menores de 14: siempre el padre, madre o tutor', () => {
    expect(consentRequirement({ birthDate: d('2014-01-01'), sensitive: false, now: NOW })).toBe('GUARDIAN');
    expect(consentRequirement({ birthDate: d('2014-01-01'), sensitive: true, now: NOW })).toBe('GUARDIAN');
  });

  it('de 14 y 15: solos, salvo datos sensibles', () => {
    expect(consentRequirement({ birthDate: d('2012-06-01'), sensitive: false, now: NOW })).toBe('SUBJECT');
    expect(consentRequirement({ birthDate: d('2012-06-01'), sensitive: true, now: NOW })).toBe('GUARDIAN');
  });

  it('de 16 en adelante: la persona misma', () => {
    expect(consentRequirement({ birthDate: d('2011-10-20'), sensitive: true, now: NOW })).toBe('SUBJECT');
    expect(consentRequirement({ birthDate: d('1990-05-05'), sensitive: true, now: NOW })).toBe('SUBJECT');
  });

  it('sin fecha de nacimiento no se asume nada', () => {
    expect(consentRequirement({ birthDate: null, sensitive: false })).toBe('UNKNOWN');
  });
});
