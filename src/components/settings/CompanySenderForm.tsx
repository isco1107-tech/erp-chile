'use client';

import { useState } from 'react';
import { confirmCompanySender, requestCompanySender } from '@/lib/actions/company-sender';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function CompanySenderForm({ savedEmail, suggestedEmail }: {
  savedEmail: string | null;
  suggestedEmail: string;
}) {
  const [address, setAddress] = useState(savedEmail ?? suggestedEmail);
  const [pending, setPending] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  return (
    <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setMessage('');
      try {
        const result = pending ? await confirmCompanySender(pending, code) : await requestCompanySender(address.trim());
        if (result.state === 'error') {
          setMessage(result.message);
        } else {
          setAddress(result.email);
          setPending(result.state === 'pending' ? result.email : '');
          setCode('');
          setMessage(result.state === 'pending' ? 'Revisa tu buzón e ingresa el código de verificación.'
            : result.email ? 'Remitente de la empresa guardado.' : 'Se usará el remitente predeterminado.');
        }
      } catch {
        setMessage('No se pudo guardar. Vuelve a intentarlo.');
      } finally {
        setBusy(false);
      }
    }}>
      <Label htmlFor="companySender">Correo remitente de la empresa</Label>
      <Input id="companySender" type="email" maxLength={200} value={address} disabled={busy}
        onChange={(event) => { setAddress(event.target.value); setPending(''); setCode(''); setMessage(''); }} />
      <p className="text-xs text-muted-foreground">
        {savedEmail ? `Actual: ${savedEmail}. Borra el campo para volver al remitente predeterminado.` : 'Actualmente se usa el remitente predeterminado.'}
        {' '}Si usas una dirección @gmail.com, @outlook.com u otro dominio sin autenticar, el proveedor puede mostrar otra dirección.
      </p>
      {pending && <div className="space-y-1">
        <Label htmlFor="companySenderCode">Código recibido en {pending}</Label>
        <Input id="companySenderCode" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
          required maxLength={6} value={code} disabled={busy} onChange={(event) => setCode(event.target.value)} />
      </div>}
      <Button size="sm" disabled={busy} type="submit">{pending ? 'Confirmar código' : 'Guardar remitente'}</Button>
      {pending && <Button type="button" variant="ghost" size="sm" disabled={busy}
        onClick={() => { setPending(''); setCode(''); setMessage(''); }}>Volver</Button>}
      <p role="status" className="text-sm">{message}</p>
    </form>
  );
}
