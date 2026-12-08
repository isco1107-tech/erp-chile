'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { acceptProcessingAgreementAction, savePrivacyProfileAction } from '@/modules/data-protection/actions/data-protection.actions';
import type { CompanyPolicyProfile } from '@/lib/privacy/company-policy';

interface Props {
  initialProfile: CompanyPolicyProfile | null;
  initialGaps: string[];
  policyUrl: string | null;
  agreement: { currentVersion: string; acceptedAt: string | null; acceptedByEmail: string | null };
}

const dateLabel = (date: string) => new Date(date).toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'long', year: 'numeric' });

/** Política de privacidad pública de la empresa (art. 14 ter) y aceptación del contrato de encargo (art. 15 bis). */
export default function PolicyPanel({ initialProfile, initialGaps, policyUrl, agreement }: Props) {
  const [busy, setBusy] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState(agreement.acceptedAt);
  const [gaps, setGaps] = useState(initialGaps);
  const [form, setForm] = useState({
    rightsEmail: initialProfile?.rightsEmail ?? '',
    rightsAddress: initialProfile?.rightsAddress ?? '',
    representativeName: initialProfile?.representativeName ?? '',
    dpoName: initialProfile?.dpoName ?? '',
    dpoEmail: initialProfile?.dpoEmail ?? '',
    usesAi: initialProfile?.usesAi ?? false,
    aiProviders: initialProfile?.aiProviders ?? '',
    usesProfiling: initialProfile?.usesProfiling ?? false,
    profilingLogic: initialProfile?.profilingLogic ?? '',
    retentionNotes: initialProfile?.retentionNotes ?? '',
  });

  async function save() {
    setBusy(true);
    try {
      const result = await savePrivacyProfileAction(form);
      if (!result.success) return void toast.error(result.error);
      toast.success(result.message ?? 'Guardado');
      setGaps((current) => current.filter((gap) => !(gap.includes('correo') && form.rightsEmail.trim())));
    } finally {
      setBusy(false);
    }
  }

  async function accept() {
    setBusy(true);
    try {
      const result = await acceptProcessingAgreementAction();
      if (!result.success) return void toast.error(result.error);
      setAcceptedAt(new Date(result.data.acceptedAt).toISOString());
      toast.success(result.message ?? 'Aceptado');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Contrato de encargo de tratamiento (art. 15 bis)</h2>
          {acceptedAt ? <StatusBadge tone="success">Aceptado el {dateLabel(acceptedAt)}</StatusBadge> : <StatusBadge tone="warning">Sin aceptar</StatusBadge>}
        </div>
        <p className="text-xs text-muted-foreground">
          Regula cómo Aether trata los datos que tu empresa carga. Léelo en <a className="underline" href="/aether/encargado" target="_blank" rel="noreferrer">/aether/encargado</a> (versión {agreement.currentVersion}) y acéptalo para dejar constancia.
          {acceptedAt && agreement.acceptedByEmail ? ` Lo aceptó ${agreement.acceptedByEmail}.` : ''}
        </p>
        {!acceptedAt && <Button type="button" size="sm" disabled={busy} onClick={accept}>Acepto el contrato de encargo</Button>}
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Política de privacidad pública de tu empresa (art. 14 ter)</h2>
          {policyUrl && <a className="text-xs underline" href={policyUrl} target="_blank" rel="noreferrer">Ver política publicada</a>}
        </div>
        <p className="text-xs text-muted-foreground">Se arma con lo que tu sistema hace de verdad más los datos que escribas aquí. Lo que no completes aparece como «No definido». Genera antes el enlace del formulario de derechos en «Solicitudes de titulares». Revisa el texto con tu asesoría legal.</p>
        {gaps.length > 0 && (
          <p className="rounded-lg bg-warning-soft p-2 text-xs text-warning">Falta completar: {gaps.join('; ')}.</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="ppRightsEmail">Correo para ejercer derechos</Label><Input id="ppRightsEmail" type="email" value={form.rightsEmail} onChange={(e) => setForm({ ...form, rightsEmail: e.target.value })} /></div>
          <div><Label htmlFor="ppAddress">Domicilio (si es distinto al del perfil)</Label><Input id="ppAddress" value={form.rightsAddress} onChange={(e) => setForm({ ...form, rightsAddress: e.target.value })} /></div>
          <div><Label htmlFor="ppRep">Representante legal</Label><Input id="ppRep" value={form.representativeName} onChange={(e) => setForm({ ...form, representativeName: e.target.value })} /></div>
          <div><Label htmlFor="ppDpoName">Delegado de protección de datos (nombre)</Label><Input id="ppDpoName" value={form.dpoName} onChange={(e) => setForm({ ...form, dpoName: e.target.value })} /></div>
          <div><Label htmlFor="ppDpoEmail">Correo del delegado</Label><Input id="ppDpoEmail" type="email" value={form.dpoEmail} onChange={(e) => setForm({ ...form, dpoEmail: e.target.value })} /></div>
          <div className="sm:col-span-2"><Label htmlFor="ppRetention">Plazos de conservación (observaciones)</Label><Input id="ppRetention" value={form.retentionNotes} onChange={(e) => setForm({ ...form, retentionNotes: e.target.value })} placeholder="Ej.: conservamos los documentos tributarios 6 años y las postulaciones rechazadas 12 meses" /></div>
          <label className="flex items-center gap-2 text-xs sm:col-span-2"><input type="checkbox" checked={form.usesAi} onChange={(e) => setForm({ ...form, usesAi: e.target.checked })} /> Usamos inteligencia artificial con datos personales</label>
          {form.usesAi && <div className="sm:col-span-2"><Label htmlFor="ppAi">Proveedores de IA</Label><Input id="ppAi" value={form.aiProviders} onChange={(e) => setForm({ ...form, aiProviders: e.target.value })} placeholder="Ej.: Google Gemini" /></div>}
          <label className="flex items-center gap-2 text-xs sm:col-span-2"><input type="checkbox" checked={form.usesProfiling} onChange={(e) => setForm({ ...form, usesProfiling: e.target.checked })} /> Elaboramos perfiles o puntajes de personas (por ejemplo, de clientes)</label>
          {form.usesProfiling && <div className="sm:col-span-2"><Label htmlFor="ppProfiling">Lógica y consecuencias del perfilamiento</Label><Input id="ppProfiling" value={form.profilingLogic} onChange={(e) => setForm({ ...form, profilingLogic: e.target.value })} placeholder="Qué datos se usan, cómo se calcula y para qué se usa el resultado" /></div>}
        </div>
        <Button type="button" size="sm" disabled={busy} onClick={save}>Guardar política</Button>
      </section>
    </div>
  );
}
