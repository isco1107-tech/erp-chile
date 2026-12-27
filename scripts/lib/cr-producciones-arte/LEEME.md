# Ilustraciones del sitio de CR Producciones

Las imágenes están en `public/branding/sitios/cr-producciones/`: viajan con el código y el sitio las pide por su ruta. Son propias, hechas para este sitio con Blender (Cycles). No muestran personas ni marcas y no son fotos: su texto alternativo (`CR_ALTS`) lo dice.

| Archivo | Qué es | Dónde va |
| --- | --- | --- |
| `pasarela.jpg` | Pasarela con marcos de luz, de frente | Inicio (acto I), portada de Academia |
| `pasarela-lado.jpg` | La misma pasarela, desde un costado | Portada de Contacto |
| `pasarela-estrella.jpg` | La pasarela con la estrella de Miss Temuco (la de `src/lib/events/festival-art.ts`) y el público de un estadio | Inicio (acto II), Certámenes (Miss Temuco 2027), Nosotros |
| `corona.jpg` | Corona de cerca | Certámenes (Miss Universo) |
| `corona-petalos.jpg` | Corona entre pétalos, con los colores del afiche de la fiesta | Inicio (acto IV), Certámenes (Fiesta de Primavera) |
| `corona-escenario.jpg` | Corona sobre piso brillante | Cierre de Inicio |
| `compartir.jpg` | `corona-escenario.jpg` con el nombre de la productora (1200 × 630) | Vista previa al compartir el enlace |
| `fiesta-primavera-verano.jpg` | El afiche de la fiesta que publicó la productora, completo y a 1536 px (no es una ilustración de este sitio) | Último cuadro del recorrido de Certámenes, historia de Nosotros |

La corona es la misma de la portada «Gala»: su geometría sale de `src/components/web-sites/site/gala/tiara.ts`.

## Hacer otra vista

```bash
pip install bpy==5.1.2
npx tsx scripts/lib/cr-producciones-arte/blender/geometria.ts
cd scripts/lib/cr-producciones-arte/blender
python corona.py "$PWD/corona.png" 1500 1300 110 macro2
FLORES=1 python corona.py "$PWD/petalos.png" 1300 1130 72 flor
python corona.py "$PWD/escenario.png" 1760 1100 64 final 0 -0.085
python pasarela.py "$PWD/pasarela.png" 1600 1200 90 centro
ESTRELLA=1 python pasarela.py "$PWD/estrella.png" 1440 1080 56 estrella
```

Los números son ancho, alto y muestras por píxel (más muestras, más lento: 3 a 7 minutos por imagen en 4 núcleos). Los PNG salen a 16 bits; las versiones publicadas llevan un resplandor suave en las luces y se guardaron como JPG de calidad 80. `tiara.json` y los PNG no se versionan.

Una imagen que cambia necesita un nombre nuevo, en la carpeta pública y en `scripts/crear-sitio-cr-producciones.ts`: el navegador guarda la anterior por un año y, al actualizar, la biblioteca del sitio se reutiliza por nombre de archivo. No se borra una que el sitio publicado todavía use.
