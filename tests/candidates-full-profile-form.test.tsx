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
    for (const id of ['insc-fullName', 'insc-rut', 'insc-direccion', 'insc-birthDate', 'insc-heightCm', 'insc-waistCm', 'insc-hipsCm', 'insc-shoeSize', 'insc-hobbies', 'insc-ocupacion', 'insc-phone', 'insc-email', 'insc-instagram']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const id of ['insc-age', 'insc-comuna', 'insc-motivacion']) {
      expect(html).not.toContain(`id="${id}"`);
    }
  });

  it('pregunta la comuna de participación solo si el certamen tiene lista, en ambos formularios', () => {
    for (const fullProfile of [false, true]) {
      const html = renderToStaticMarkup(
        <CandidateApplicationForm
          token="abc"
          requirements={{ ...DEFAULT_REGISTRATION_REQUIREMENTS, fullProfile, participationComunas: ['Temuco', 'Pucón', 'Loncoche'] }}
          privacyHref="/politica-privacidad"
        />
      );
      expect(html).toContain('id="insc-participationComuna"');
      expect(html).toContain('¿En qué comuna participarás?');
      for (const comuna of ['Temuco', 'Pucón', 'Loncoche']) expect(html).toContain(`<option value="${comuna}">${comuna}</option>`);
    }
    expect(render(false)).not.toContain('id="insc-participationComuna"');
    expect(render(true)).not.toContain('id="insc-participationComuna"');
  });

  it('pide declarar que es oriunda o residente, sin preguntar la comuna, solo si el certamen lo exige', () => {
    const html = renderToStaticMarkup(
      <CandidateApplicationForm token="abc" requirements={{ ...DEFAULT_REGISTRATION_REQUIREMENTS, originComuna: 'Temuco', chileanNationality: true }} privacyHref="/politica-privacidad" />
    );
    expect(html).toContain('id="insc-declaraOrigen"');
    expect(html).toContain('Declaro ser oriunda o residente de Temuco.');
    expect(html).toContain('<li>Ser oriunda o residente de Temuco</li>');
    // La casilla ya lo dice: no se pregunta la comuna de nuevo.
    expect(html).not.toContain('id="insc-comuna"');
    expect(html).toContain('id="insc-declaraNacionalidadChilena"');
    expect(render(false)).not.toContain('declaraOrigen');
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
