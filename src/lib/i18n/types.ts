import type { es } from './messages/es';

type Source = typeof es;

/** Forma que toda traducción debe cumplir: las mismas secciones y claves que el español. */
export type Messages = { [S in keyof Source]: { [K in keyof Source[S]]: string } };

type TextSection = Exclude<keyof Messages, 'navGroups' | 'navLinks'>;

/** `sección.clave` de todo texto traducible (el menú se traduce aparte, por id). */
export type MessageKey = { [S in TextSection]: `${S}.${keyof Messages[S] & string}` }[TextSection];

export type MessageVars = Record<string, string | number>;
