import { renderToStaticMarkup } from 'react-dom/server';
import { CandidateApplicationForm } from '@/components/public/pageant/CandidateApplicationForm';
import { DEFAULT_REGISTRATION_REQUIREMENTS } from '@/lib/events/registration-requirements';

/** El formulario público cambia de campos según la «ficha ampliada» del certamen. */
function render(fullProfile: boolean) {
  return renderToStaticMarkup(
    <CandidateApplicationForm token="abc" requirements={{ ...DEFAULT_REGISTRATION_REQUIREMENTS, fullProfile }} privacyHref="/politica-privacidad" />
  );
}

describe('CandidateApplicationForm — ficha ampliada', () => {
  it('con la ficha ampliada pide dirección, fecha de nacimiento, medidas, calzado, hobbies y actividad', () => {
    const html = render(true);
    for (const id of ['insc-fullName', 'insc-rut', 'insc-direccion', 'insc-birthDate', 'insc-heightCm', 'insc-waistCm', 'insc-hipsCm', 'insc-shoeSize', 'insc-hobbies', 'insc-ocupacion', 'insc-phone', 'insc-instagram']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const id of ['insc-age', 'insc-comuna', 'insc-email', 'insc-motivacion']) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it('sin ella sigue siendo el formulario de siempre', () => {
    const html = render(false);
    for (const id of ['insc-age', 'insc-comuna', 'insc-email', 'insc-motivacion', 'insc-instagram']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const id of ['insc-direccion', 'insc-birthDate', 'insc-waistCm', 'insc-hipsCm', 'insc-hobbies']) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });
});
