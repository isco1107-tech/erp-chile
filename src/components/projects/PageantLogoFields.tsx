'use client';

import type { PageantLogo } from '@/lib/events/pageant-logo';
import { ImageField } from './site-editor/ImageField';

/**
 * «Logo del certamen»: el símbolo y el logo completo. Lo comparten el formulario
 * de «Sitio público» y el panel «Diseño» del editor visual (los dos editan el
 * mismo borrador).
 */
export function PageantLogoFields({
  value,
  onChange,
  upload,
  disabled,
}: {
  value: PageantLogo;
  onChange: (patch: Partial<PageantLogo>) => void;
  /** Sube el archivo y devuelve su dirección, o `null` si no se pudo (el aviso ya se mostró). */
  upload: (file: File) => Promise<string | null>;
  disabled: boolean;
}) {
  const uploadTo = (field: keyof PageantLogo) => async (file: File) => {
    const url = await upload(file);
    if (url) onChange({ [field]: url });
  };
  return (
    <div className="space-y-4">
      <ImageField
        shape="logo"
        label="Símbolo"
        url={value.symbolUrl}
        hint="Solo el dibujo, sin letras: va en la portada, la barra superior y la imagen al compartir. Cuadrado, PNG o WEBP con fondo transparente, ideal 1000 × 1000 px."
        disabled={disabled}
        onUpload={uploadTo('symbolUrl')}
        onClear={() => onChange({ symbolUrl: '' })}
      />
      <ImageField
        shape="logo"
        label="Logo completo"
        url={value.fullUrl}
        hint="Con el nombre del certamen: firma el pie de página. Letras claras, porque el fondo es oscuro."
        disabled={disabled}
        onUpload={uploadTo('fullUrl')}
        onClear={() => onChange({ fullUrl: '' })}
      />
    </div>
  );
}
